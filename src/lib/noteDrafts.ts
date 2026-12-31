import { db, type Note } from './db'
import { keepVersion } from './noteHistory'
import { sameTag } from './noteText'

/**
 * Saving notes when the same notes may be open in more than one tab.
 *
 * A tab never writes a whole note back, because its copy can be old. It keeps a
 * draft of the fields that were changed here, plus the text those changes were
 * made from, and each save applies only that to what is stored now. If another
 * tab rewrote the same text in the meantime, both versions are kept.
 */

export type NoteChange = Partial<Pick<Note, 'title' | 'body' | 'pinned' | 'tags'>>

export type NoteDraft = {
  id: string
  /** The text this tab was showing when the change began. */
  base: Pick<Note, 'title' | 'body' | 'tags'>
  change: NoteChange
}

export type SavedDraft = {
  /** The note as it is stored now, or null if it was deleted and there was no text to keep. */
  note: Note | null
  /** True when another tab changed the same text, so this version became a second note. */
  split: boolean
}

const TEXT = ['title', 'body'] as const

function hasNewText({ base, change }: NoteDraft): boolean {
  return TEXT.some((key) => change[key] !== undefined && change[key] !== base[key])
}

/** Tags added or taken off here, applied to the tags as they are stored now. */
function mergeTags(stored: string[] = [], base: string[] = [], mine: string[] = []): string[] {
  const has = (list: string[], tag: string) => list.some((other) => sameTag(other, tag))
  const left = stored.filter((tag) => has(mine, tag) || !has(base, tag))
  return [...left, ...mine.filter((tag) => !has(base, tag) && !has(left, tag))]
}

const sameTags = (a: string[] = [], b: string[] = []) => a.length === b.length && a.every((tag, at) => tag === b[at])

/** Safari and Chrome use the name, older Firefox a name of its own. */
const isFull = (error: unknown) =>
  /quota/i.test(`${(error as Error | null)?.name} ${(error as { inner?: Error } | null)?.inner?.name}`)

/** Saves one draft. When the device is full, earlier versions make room for what is being written now. */
export async function saveDraft(draft: NoteDraft, splitTitle = (title: string) => `${title} (2)`): Promise<SavedDraft> {
  try {
    return await applyDraft(draft, splitTitle)
  } catch (error) {
    if (!isFull(error) || !(await db.noteVersions.count())) throw error
    await db.noteVersions.clear()
    return applyDraft(draft, splitTitle)
  }
}

/** Applies one draft to the stored note in a single transaction. */
function applyDraft(draft: NoteDraft, splitTitle: (title: string) => string): Promise<SavedDraft> {
  const { id, base, change } = draft
  return db.transaction('rw', db.notes, db.noteVersions, db.noteTrash, async () => {
    const stored = await db.notes.get(id)
    const updatedAt = Date.now()

    if (!stored) {
      // New, or deleted in another tab. Words typed here since then still matter.
      if (!hasNewText(draft)) return { note: null, split: false }
      const { deletedAt: _deletedAt, ...old } = { ...(await db.noteTrash.get(id)) }
      const { title, body, tags = old.tags } = base
      const note: Note = { createdAt: updatedAt, pinned: false, ...old, id, title, body, tags, ...change, updatedAt }
      await db.notes.put(note)
      await db.noteTrash.delete(id)
      return { note, split: false }
    }

    const next: Note = { ...stored, ...change, updatedAt }
    if (change.tags) next.tags = mergeTags(stored.tags, base.tags, change.tags)
    let clash = false
    for (const key of TEXT) {
      const mine = change[key]
      if (mine === undefined || stored[key] === base[key] || mine.includes(stored[key])) continue
      if (stored[key].includes(mine)) next[key] = stored[key]
      else clash = true
    }
    if (!clash) {
      const same = next.title === stored.title && next.body === stored.body && next.pinned === stored.pinned
      if (same && sameTags(next.tags, stored.tags)) return { note: stored, split: false }
      await keepVersion(stored, next)
      await db.notes.put(next)
      return { note: next, split: false }
    }

    if (change.pinned !== undefined) await db.notes.put({ ...stored, pinned: change.pinned, updatedAt })
    const title = change.title ?? base.title
    const note: Note = {
      id: crypto.randomUUID(),
      title: splitTitle(title),
      body: change.body ?? base.body,
      pinned: false,
      updatedAt: updatedAt + 1,
      createdAt: updatedAt,
      tags: next.tags,
    }
    await db.notes.put(note)
    return { note, split: true }
  })
}

/* ---------- Drafts that a closing page could not save ---------- */

/**
 * IndexedDB writes started while a page is closing are usually thrown away, so
 * the last words typed before a reload were lost. localStorage writes finish
 * before the page goes, so drafts wait there until the next visit.
 */
export const PARKED_KEY = 'bitkit-notes-unsaved'

type ParkedDraft = NoteDraft & { tab: string }

function isDraft(value: unknown): value is ParkedDraft {
  const draft = value as Partial<ParkedDraft> | null
  return (
    typeof draft?.id === 'string' &&
    typeof draft.tab === 'string' &&
    typeof draft.base?.title === 'string' &&
    typeof draft.base.body === 'string' &&
    typeof draft.change === 'object' &&
    draft.change !== null
  )
}

function readParked(): ParkedDraft[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(PARKED_KEY) ?? '[]')
    return Array.isArray(list) ? list.filter(isDraft) : []
  } catch {
    return []
  }
}

function writeParked(list: ParkedDraft[]): void {
  try {
    if (list.length) localStorage.setItem(PARKED_KEY, JSON.stringify(list))
    else localStorage.removeItem(PARKED_KEY)
  } catch {
    /* private mode, or a note too large for localStorage */
  }
}

async function recover(splitTitle?: (title: string) => string): Promise<boolean> {
  let split = false
  for (const { id, base, change, tab } of readParked()) {
    const known: NoteChange = {}
    if (typeof change.title === 'string') known.title = change.title
    if (typeof change.body === 'string') known.body = change.body
    if (typeof change.pinned === 'boolean') known.pinned = change.pinned
    if (Array.isArray(change.tags)) known.tags = change.tags.filter((tag) => typeof tag === 'string')
    const saved = await saveDraft({ id, base, change: known }, splitTitle)
    split ||= saved.split
    // One at a time and only once stored, so a failed save leaves its draft waiting.
    writeParked(readParked().filter((draft) => draft.id !== id || draft.tab !== tab))
  }
  return split
}

let recovering: Promise<unknown> = Promise.resolve()

/**
 * Saves whatever the last visit could not. Call before showing the notes.
 * Resolves to true if a note had to be split. The lock stops two tabs that
 * reopen together from both adding the second version.
 */
export function recoverParked(splitTitle?: (title: string) => string): Promise<boolean> {
  const work = () => recover(splitTitle)
  const next = recovering.then(async (): Promise<boolean> =>
    navigator.locks ? navigator.locks.request('bitkit-notes-recover', work) : work(),
  )
  recovering = next.catch(() => undefined)
  return next
}

/* ---------- The drafts of one open tab ---------- */

export type DraftEvents = {
  /** A draft was stored. `from` is the id it was typed into, which differs from `note.id` after a split. */
  onSaved: (note: Note, from: string, split: boolean) => void
  /** The note with this id could not be stored. Its draft stays, and the next save tries again. */
  onError: (error: unknown, id: string) => void
  /** Nothing is waiting to be stored any more. */
  onIdle?: () => void
  splitTitle?: (title: string) => string
}

export class NoteDrafts {
  private drafts = new Map<string, NoteDraft>()
  private queue: Promise<void> = Promise.resolve()
  private timer: ReturnType<typeof setTimeout> | undefined
  private parked = false
  private readonly tab = crypto.randomUUID()

  constructor(
    private readonly events: DraftEvents,
    private readonly delay = 280,
  ) {}

  /** Records a change to a note as this tab shows it, and saves it shortly. */
  edit(shown: Note, change: NoteChange): void {
    const draft = this.drafts.get(shown.id)
    this.drafts.set(shown.id, {
      id: shown.id,
      base: draft?.base ?? { title: shown.title, body: shown.body, tags: shown.tags },
      change: { ...draft?.change, ...change },
    })
    this.schedule()
  }

  /** The stored notes with this tab's unsaved changes on top, so typing never jumps back. */
  overlay(stored: Note[]): Note[] {
    if (!this.drafts.size) return stored
    const shown = stored.map((note) => {
      const draft = this.drafts.get(note.id)
      if (!draft) return note
      // Text not being changed here is now on screen as stored, so a later change starts from it.
      const base = { ...draft.base }
      for (const key of TEXT) if (draft.change[key] === undefined) base[key] = note[key]
      if (draft.change.tags === undefined) base.tags = note.tags
      this.drafts.set(note.id, { ...draft, base })
      return { ...note, ...draft.change }
    })
    // Deleted in another tab while being typed in here: it stays open, and saving puts it back.
    for (const draft of this.drafts.values()) {
      if (hasNewText(draft) && !stored.some((note) => note.id === draft.id)) {
        const now = Date.now()
        shown.unshift({ id: draft.id, ...draft.base, pinned: false, ...draft.change, updatedAt: now, createdAt: now })
      }
    }
    return shown
  }

  /** Saves everything outstanding now. Resolves when it is stored. */
  flush(): Promise<void> {
    clearTimeout(this.timer)
    this.timer = undefined
    this.queue = this.queue.then(async () => {
      for (const draft of [...this.drafts.values()]) await this.save(draft)
      if (!this.drafts.size) this.events.onIdle?.()
    })
    return this.queue
  }

  /** Forgets the unsaved changes to a note that is being deleted, and returns them for an undo. */
  async drop(id: string): Promise<NoteDraft | undefined> {
    await this.queue
    const draft = this.drafts.get(id)
    this.drafts.delete(id)
    this.unpark()
    return draft
  }

  /** Leaves unsaved drafts where the next visit can find them. For a page that may be closing. */
  park(): void {
    if (!this.drafts.size && !this.parked) return
    const others = readParked().filter((draft) => draft.tab !== this.tab)
    writeParked([...others, ...[...this.drafts.values()].map((draft) => ({ ...draft, tab: this.tab }))])
    this.parked = this.drafts.size > 0
  }

  /** The page lived on, so whatever has been saved since must not wait there any more. */
  private unpark(): void {
    if (this.parked) this.park()
  }

  private schedule(): void {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), this.delay)
  }

  private async save(draft: NoteDraft): Promise<void> {
    let saved: SavedDraft
    try {
      saved = await saveDraft(draft, this.events.splitTitle)
    } catch (error) {
      this.events.onError(error, draft.id)
      return
    }
    const { note, split } = saved
    const newer = this.drafts.get(draft.id)
    this.drafts.delete(draft.id)
    // Typing may have gone on while this was being stored.
    const rest = newer ? unsaved(newer.change, draft.change) : {}
    if (newer && Object.keys(rest).length) {
      const base = { ...newer.base }
      for (const key of TEXT) {
        // Carry on from what was stored, unless another tab's text won and this tab has not shown it yet.
        if (note && (split || rest[key] === undefined || note[key] === draft.change[key])) base[key] = note[key]
      }
      if (draft.change.tags) base.tags = draft.change.tags
      else if (note && rest.tags === undefined) base.tags = note.tags
      const id = note?.id ?? draft.id
      this.drafts.set(id, { id, base, change: rest })
      this.schedule()
    }
    this.unpark()
    if (note) this.events.onSaved(note, draft.id, split)
  }
}

/** The parts of a change that differ from what was just sent. */
function unsaved(now: NoteChange, sent: NoteChange): NoteChange {
  const rest: NoteChange = {}
  if (now.title !== sent.title) rest.title = now.title
  if (now.body !== sent.body) rest.body = now.body
  if (now.pinned !== sent.pinned) rest.pinned = now.pinned
  if (now.tags !== sent.tags) rest.tags = now.tags
  return rest
}
