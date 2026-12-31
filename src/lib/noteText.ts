import type { Note } from './db'

/**
 * What can be read from the words of a note: its name, a line to show in the
 * list, its checklist and its file. No storage and no React here.
 */

/* ---------- Names and tags ---------- */

const NAME_LENGTH = 80

/** One line without the signs that Markdown puts in front of or around words. */
function plainLine(line: string): string {
  return line
    .replace(/^(?:[ \t]*>)*[ \t]*(?:#{1,6}[ \t]+|(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\](?:[ \t]+|$))?)/, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|`)(.+?)\1/g, '$2')
    .trim()
}

/** The first lines with words in them. Stops early, because a note can be megabytes long. */
function firstLines(body: string, count: number): string[] {
  const found: string[] = []
  let from = 0
  for (let looked = 0; from <= body.length && looked < 200 && found.length < count; looked += 1) {
    const end = body.indexOf('\n', from)
    const line = body.slice(from, Math.min(end < 0 ? body.length : end, from + 400))
    const words = plainLine(line)
    if (/[\p{L}\p{N}\p{S}]/u.test(words)) found.push(words)
    if (end < 0) break
    from = end + 1
  }
  return found
}

function cut(text: string, length: number): string {
  const letters = [...text]
  return letters.length > length ? `${letters.slice(0, length).join('').trimEnd()}…` : text
}

/** The title somebody typed. Notes used to be saved as "Untitled" until they got one. */
export function ownTitle(note: Pick<Note, 'title'>): string {
  const title = note.title.trim()
  return title === 'Untitled' ? '' : title
}

/** The title, or else the first line, or else `blank`. */
export function noteName(note: Pick<Note, 'title' | 'body'>, blank = 'Untitled'): string {
  return ownTitle(note) || cut(firstLines(note.body, 1)[0] ?? '', NAME_LENGTH) || blank
}

/** The line under the name in the list: the first words that are not the name itself. */
export function notePreview(note: Pick<Note, 'title' | 'body'>): string {
  const lines = firstLines(note.body, 2)
  const own = ownTitle(note)
  return cut((own && lines[0] !== own ? lines[0] : lines[1]) ?? '', 120)
}

export const isBlankNote = (note: Pick<Note, 'title' | 'body'>): boolean => !ownTitle(note) && !note.body.trim()

/** A tag as it is kept: without the #, on one line, and not too long. */
export function cleanTag(typed: string): string {
  return cut(typed.replace(/[\s,]+/g, ' ').replace(/^[#\s]+/, ''), 40).trim()
}

export const sameTag = (a: string, b: string): boolean => a.toLocaleLowerCase() === b.toLocaleLowerCase()

export function addTag(tags: readonly string[], typed: string): string[] {
  const added = typed.split(',').map(cleanTag).filter(Boolean)
  return added.reduce<string[]>(
    (list, tag) => (list.some((own) => sameTag(own, tag)) ? list : [...list, tag]),
    [...tags],
  )
}

/** Every tag in use with the number of its notes, in the order of the alphabet. */
export function tagCounts(notes: readonly Note[]): { tag: string; count: number }[] {
  const found = new Map<string, { tag: string; count: number }>()
  for (const tag of notes.flatMap((note) => note.tags ?? [])) {
    const entry = found.get(tag.toLocaleLowerCase())
    if (entry) entry.count += 1
    else found.set(tag.toLocaleLowerCase(), { tag, count: 1 })
  }
  return [...found.values()].sort((a, b) => a.tag.localeCompare(b.tag))
}

/** Searching for "#work" finds only the tag, "work" the words as well. */
export function noteMatches(note: Note, query: string): boolean {
  const wanted = query.trim().toLocaleLowerCase()
  const tags = (note.tags ?? []).map((tag) => tag.toLocaleLowerCase())
  if (/^#\S/.test(wanted) && tags.some((tag) => tag.startsWith(wanted.slice(1)))) return true
  return `${note.title}\n${note.body}\n${tags.join('\n')}`.toLocaleLowerCase().includes(wanted)
}

export const NOTE_SORTS = ['edited', 'created', 'name'] as const
export type NoteSort = (typeof NOTE_SORTS)[number]

/** Pinned notes come first in every order. */
export function sortNotes(notes: readonly Note[], sort: NoteSort): Note[] {
  const age = (note: Note) => note.createdAt ?? note.updatedAt
  const by: Record<NoteSort, (a: Note, b: Note) => number> = {
    edited: (a, b) => b.updatedAt - a.updatedAt,
    created: (a, b) => age(b) - age(a),
    name: (a, b) => noteName(a).localeCompare(noteName(b), undefined, { numeric: true, sensitivity: 'base' }),
  }
  return [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || by[sort](a, b))
}

/* ---------- Checklists ---------- */

/** One "- [ ] milk" line. The numbers are places in the whole text. */
export type Task = {
  /** Where the line starts. */
  from: number
  /** The part a checkbox is drawn over: "- [ ]", or only "[ ]" after a number. */
  box: number
  /** Just after the closing bracket. */
  after: number
  end: number
  done: boolean
  text: string
}

const TASK = /^((?:[ \t]*>)*[ \t]*)([-*+]|\d{1,9}[.)])([ \t]+)\[([ xX])\](?=[ \t]|$)/
const FENCE = /^ {0,3}(`{3,}|~{3,})/

/** The checklist lines of a text. Lines inside a block of code are code. */
export function findTasks(body: string): Task[] {
  if (!/\[[ xX]\]/.test(body)) return []
  const tasks: Task[] = []
  let fence = ''
  let from = 0
  for (const line of body.split('\n')) {
    const mark = FENCE.exec(line)?.[1]
    if (mark && (!fence || (mark[0] === fence[0] && mark.length >= fence.length))) fence = fence ? '' : mark
    const found = fence ? null : TASK.exec(line)
    if (found) {
      const [whole, indent, bullet, gap, tick] = found
      const numbered = /\d/.test(bullet)
      tasks.push({
        from,
        box: from + indent.length + (numbered ? bullet.length + gap.length : 0),
        after: from + whole.length,
        end: from + line.length,
        done: tick !== ' ',
        text: line.slice(whole.length).trim(),
      })
    }
    from += line.length + 1
  }
  return tasks
}

const setTick = (body: string, task: Task, done: boolean) =>
  `${body.slice(0, task.after - 2)}${done ? 'x' : ' '}${body.slice(task.after - 1)}`

export function toggleTask(body: string, index: number): string {
  const task = findTasks(body)[index]
  return task ? setTick(body, task, !task.done) : body
}

export function untickAll(body: string): string {
  return findTasks(body).reduce((text, task) => setTick(text, task, false), body)
}

/** Takes the ticked lines out. */
export function removeDone(body: string): string {
  let kept = ''
  let from = 0
  for (const task of findTasks(body)) {
    if (!task.done) continue
    kept += body.slice(from, task.from)
    from = Math.min(task.end + 1, body.length)
  }
  // The last line is gone, and so is the break before it.
  if (from === body.length && from > 0 && !body.endsWith('\n')) return kept.replace(/\n$/, '')
  return kept + body.slice(from)
}

export type Edit = { body: string; start: number; end: number }

/** Makes checklist lines of the chosen lines, or plain lines again if they all are. */
export function toggleChecklist(body: string, start: number, end: number): Edit {
  const from = body.lastIndexOf('\n', start - 1) + 1
  const next = body.indexOf('\n', Math.max(end - (end > start && body[end - 1] === '\n' ? 1 : 0), from))
  const to = next < 0 ? body.length : next
  const lines = body.slice(from, to).split('\n')
  const filled = lines.filter((line) => line.trim())
  const undo = filled.length > 0 && filled.every((line) => TASK.test(line))
  const changed = lines.map((line) => {
    if (undo) return line.replace(TASK, (_all, indent: string) => indent).replace(/^([ \t]*) /, '$1')
    if (!line.trim() && lines.length > 1) return line
    if (TASK.test(line)) return line
    const [, indent, words] = /^([ \t]*)(?:[-*+][ \t]+)?(.*)$/.exec(line)!
    return `${indent}- [ ] ${words}`
  })
  const text = changed.join('\n')
  const one = lines.length === 1
  const caret = from + text.length
  return { body: body.slice(0, from) + text + body.slice(to), start: one ? caret : from, end: caret }
}

/**
 * What Enter does inside a checklist: a new box under this one, or, on a line
 * with nothing written yet, the end of the list. Null leaves the key alone.
 */
export function enterInTask(body: string, start: number, end: number): Edit | null {
  const task = findTasks(body).find((one) => start >= one.after && start <= one.end)
  if (!task || end > task.end) return null
  if (!task.text) {
    const next = body.slice(0, task.from) + body.slice(task.end)
    return { body: next, start: task.from, end: task.from }
  }
  const [, indent, bullet, gap] = TASK.exec(body.slice(task.from, task.end))!
  const number = /^(\d+)(.)$/.exec(bullet)
  const line = `\n${indent}${number ? Number(number[1]) + 1 + number[2] : bullet}${gap}[ ] `
  const at = start + line.length
  return { body: body.slice(0, start) + line + body.slice(end).replace(/^[ \t]+/, ''), start: at, end: at }
}

/* ---------- Files ---------- */

export type NoteFormat = 'md' | 'txt'

/** One note as a text file. A title that is only the first line is not written twice. */
export function noteToText(note: Pick<Note, 'title' | 'body'>, format: NoteFormat): string {
  const title = ownTitle(note)
  const heading = format === 'md' ? `# ${title}` : title
  if (!title || note.body.trimStart().split('\n', 1)[0].trim() === heading) return note.body
  return `${heading}\n\n${note.body}`
}

/** The other way round: the heading or the first line that is a title, and the text under it. */
export function noteFromText(fileName: string, content: string): Pick<Note, 'title' | 'body'> {
  const text = content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const base = fileName.replace(/\.[^.]+$/, '').trim()
  const [, heading] = /^\s*#[ \t]+(.+?)[ \t#]*(?:\n|$)/.exec(text) ?? []
  if (/\.(?:md|markdown|mdown)$/i.test(fileName) && heading) {
    return { title: heading, body: text.replace(/^\s*#[^\n]*\n*/, '') }
  }
  // What this app wrote: the name of the file, an empty line, and the note.
  const [first, second] = text.split('\n', 2)
  if (first.trim() === base && second === '') return { title: base, body: text.slice(first.length).replace(/^\n+/, '') }
  return { title: base, body: text }
}
