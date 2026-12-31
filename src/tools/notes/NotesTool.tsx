import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Download, Eye, History, ListChecks, Pencil, Pin, PinOff, Plus, Trash2 } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { HtmlFrame } from '../../components/HtmlFrame'
import { KeepNotice } from '../../components/KeepNotice'
import { MiniWindow } from '../../components/MiniWindow'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { ToolLayout } from '../../components/ToolLayout'
import { backupFilename } from '../../lib/backup'
import { db, exportNotes, listNotes, newNote, upsertNote, watchNotes, type Note, type NoteVersion } from '../../lib/db'
import { downloadNamed } from '../../lib/download'
import type { HandoffPayload } from '../../lib/handoff'
import { useI18n } from '../../lib/i18n'
import { renderMarkdown } from '../../lib/markdown'
import { NoteDrafts, recoverParked, saveDraft, type NoteChange } from '../../lib/noteDrafts'
import { bringBackVersion, emptyOldTrash, moveToTrash, restoreNotes, watchTrash } from '../../lib/noteHistory'
import { bringIn, NOTE_FILES, readNoteFiles, type FileProblem, type ImportMode } from '../../lib/noteImport'
import {
  findTasks,
  isBlankNote,
  NOTE_SORTS,
  noteMatches,
  noteName,
  noteToText,
  ownTitle,
  removeDone,
  sameTag,
  sortNotes,
  tagCounts,
  toggleChecklist,
  toggleTask,
  untickAll,
  type NoteSort,
} from '../../lib/noteText'
import { useToolSettings } from '../../lib/prefs'
import { useUndo } from '../../lib/undo'
import { useUnsavedWork } from '../../lib/unsaved'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { useMedia } from '../../lib/useMedia'
import { NoteBody } from './NoteBody'
import { ImportDialog, SaveNoteDialog, TrashDialog, VersionsDialog } from './NoteDialogs'
import { NoteList } from './NoteList'
import { NoteTags } from './NoteTags'
import { typeInto } from './typeInto'
import { shortWhen } from './when'
import './notes.css'

/** Text sent from another tool can be handed over again when this page reopens. It is one note, not two. */
const added = new WeakSet<HandoffPayload>()

/** The list and the note take turns on a screen this narrow. The same width as in notes.css. */
const NARROW = '(max-width: 960px)'

type Window = 'versions' | 'trash' | 'save' | null

export default function NotesTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const words = useRef(L)
  words.current = L
  const undo = useUndo()
  const narrow = useMedia(NARROW)
  const { copied, copy } = useCopied(1600)
  const { settings, update } = useToolSettings<{ sort: NoteSort }>('notes', { sort: 'edited' }, { sort: NOTE_SORTS })
  const { sort } = settings

  const [notes, setNotes] = useState<Note[]>([])
  const [loaded, setLoaded] = useState(false)
  /** A new note is only stored once there is something in it. */
  const [fresh, setFresh] = useState<Note>(newNote)
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)
  const [open, setOpen] = useState<Window>(null)
  const [waiting, setWaiting] = useState<Note[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [kept, setKept] = useState(false)
  const [saving, setSaving] = useState(false)
  /** Notes whose last change is only on the screen, because storing it did not work. */
  const [failing, setFailing] = useState<string[]>([])
  const [wrote, setWrote] = useState(false)
  const [binned, setBinned] = useState(0)
  const area = useRef<HTMLTextAreaElement>(null)
  const files = useRef<HTMLInputElement>(null)
  /** The next note to appear gets the keyboard, because the visitor asked for a new one. */
  const focusNext = useRef(false)

  /* ---------- Which note is open: in the address, so Back closes it on a phone ---------- */

  const [params] = useSearchParams()
  const { state: arrival } = useLocation()
  const navigate = useNavigate()
  const address = params.get('note')
  // The address follows a moment later. The keyboard has to be in a new note at once.
  const [asked, setAsked] = useState(address)
  useEffect(() => setAsked(address), [address])
  const place = useRef({ asked, narrow })
  place.current = { asked, narrow }
  const go = (id: string | null, replace: boolean) => {
    setAsked(id)
    void navigate({ search: id ? `?note=${encodeURIComponent(id)}` : '' }, { replace, state: { inside: !replace } })
  }
  const goRef = useRef(go)
  goRef.current = go

  const splitTitle = (title: string) =>
    `${title || words.current('Untitled', 'बिना शीर्षक')} ${words.current('(second version)', '(दूसरा रूप)')}`

  const [drafts] = useState(
    () =>
      new NoteDrafts({
        splitTitle,
        onSaved: (note, from, split) => {
          setFailing((ids) => ids.filter((id) => id !== from))
          if (!isBlankNote(note)) setWrote(true)
          setNotes((list) => {
            const known = list.some((item) => item.id === note.id)
            return drafts.overlay(known ? list.map((item) => (item.id === note.id ? note : item)) : [note, ...list])
          })
          if (!split) return
          if (place.current.asked === from) goRef.current(note.id, true)
          setKept(true)
        },
        onIdle: () => {
          setSaving(false)
          setFailing([])
        },
        onError: (_error, id) => {
          setSaving(false)
          setFailing((ids) => (ids.includes(id) ? ids : [...ids, id]))
          // A new note that was never stored has to stay in the list too, or its words could not be reached again.
          setNotes((list) => drafts.overlay(list))
        },
      }),
  )

  useEffect(() => {
    let live = true
    let stops: (() => void)[] = []
    const fail = () => {
      if (!live) return
      setLoaded(true)
      setProblem(
        words.current(
          'Your notes could not be opened. The storage of this browser may be switched off, as in some private windows. Reload the page to try again.',
          'आपके नोट नहीं खुल सके। शायद इस ब्राउज़र का स्टोरेज बंद है, जैसे कुछ प्राइवेट विंडो में होता है। फिर कोशिश करने के लिए पेज दोबारा लोड करें।',
        ),
      )
    }
    void (async () => {
      try {
        if (await recoverParked(splitTitle)) setKept(true)
        await emptyOldTrash()
      } catch {
        fail()
      }
      if (!live) return
      // Follows this tab and every other one, so an open tab never works from an old copy.
      stops = [
        watchNotes((all) => {
          setNotes(drafts.overlay(all))
          setLoaded(true)
        }, fail),
        watchTrash(
          (all) => setBinned(all.length),
          () => undefined,
        ),
      ]
    })()
    return () => {
      live = false
      for (const stop of stops) stop()
    }
  }, [drafts])

  useEffect(() => {
    const save = () => void drafts.flush()
    const leave = () => {
      drafts.park()
      save()
    }
    const onVisibility = () => {
      if (document.hidden) leave()
    }
    window.addEventListener('blur', save)
    window.addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      save()
      window.removeEventListener('blur', save)
      window.removeEventListener('pagehide', leave)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [drafts])

  useHandoff((payload) => {
    const body = payload.text
    if (!body || added.has(payload)) return
    added.add(payload)
    void (async () => {
      const note = { ...newNote(), body }
      await upsertNote(note)
      setNotes(drafts.overlay(await listNotes()))
      go(note.id, true)
    })().catch(() => setProblem(L('That text could not be saved as a note.', 'वह टेक्स्ट नोट की तरह सेव नहीं हो सका।')))
  })

  /* ---------- The list ---------- */

  const tags = useMemo(() => tagCounts(notes), [notes])
  const chosenTag = tags.find((entry) => tag && sameTag(entry.tag, tag))?.tag ?? null
  const listed = useMemo(
    () =>
      sortNotes(
        notes.filter(
          (note) =>
            (!chosenTag || note.tags?.some((own) => sameTag(own, chosenTag))) &&
            (!query.trim() || noteMatches(note, query)),
        ),
        sort,
      ),
    [notes, query, chosenTag, sort],
  )

  const first = loaded && !notes.length ? fresh.id : narrow ? null : (listed[0]?.id ?? null)
  const activeId = asked ?? first
  const active = notes.find((note) => note.id === activeId) ?? (fresh.id === activeId ? fresh : null)
  const name = (note: Note) => noteName(note, L('Untitled', 'बिना शीर्षक'))
  /** On a phone either the list or the note is on the page. With no notes yet, there is room for Import below the note. */
  const screen = !narrow || (!asked && !notes.length) ? 'both' : activeId ? 'note' : 'list'

  useEffect(() => {
    if (!focusNext.current || active?.id !== fresh.id) return
    focusNext.current = false
    area.current?.focus()
  }, [active?.id, fresh.id])

  const show = (id: string) => {
    void drafts.flush()
    setProblem(null)
    setDone(null)
    if (id !== activeId) setPreview(false)
    if (id !== asked) go(id, !narrow)
  }

  const start = () => {
    const note = { ...newNote(), ...(chosenTag ? { tags: [chosenTag] } : {}) }
    focusNext.current = true
    setPreview(false)
    setFresh(note)
    show(note.id)
  }

  const back = () => {
    void drafts.flush()
    if ((arrival as { inside?: boolean } | null)?.inside) void navigate(-1)
    else go(null, true)
  }

  /* ---------- The open note ---------- */

  const save = (change: NoteChange) => {
    if (!active) return
    const isNew = !notes.some((note) => note.id === active.id)
    if (isNew) setFresh({ ...active, ...change })
    else setNotes((list) => list.map((note) => (note.id === active.id ? { ...note, ...change } : note)))
    setSaving(true)
    // A new note is not stored yet, so a pin or a tag set before the first word has to come along.
    drafts.edit(active, isNew ? { pinned: active.pinned, tags: active.tags, ...change } : change)
    // Stays open while its place in the list changes.
    if (asked !== active.id) go(active.id, true)
  }

  const put = (text: string) => {
    if (active) void copy(text, active.id)
  }

  const remove = async (note: Note) => {
    const at = listed.findIndex((item) => item.id === note.id)
    const next = listed[at + 1] ?? listed[at - 1] ?? null
    // Taken from storage, not from this screen, so undo brings back the newest text.
    const draft = await drafts.drop(note.id)
    setFailing((ids) => ids.filter((id) => id !== note.id))
    let stored: Note | undefined
    try {
      stored = await moveToTrash(note.id)
    } catch (err) {
      setProblem(err instanceof Error ? err.message : L('Could not delete this note.', 'यह नोट मिट नहीं सका।'))
      return
    }
    setNotes(drafts.overlay(await listNotes()))
    if (fresh.id === note.id) setFresh(newNote())
    go(narrow ? null : (next?.id ?? null), true)
    if (!stored && !draft) return
    undo.push({
      label: L(`Deleted “${name(note)}”`, `“${name(note)}” हटाया गया`),
      undo: async () => {
        if (stored) {
          await restoreNotes([note.id])
          // An empty note leaves no trace in the trash.
          if (isBlankNote(stored)) await db.notes.put(stored)
        }
        if (draft) await saveDraft(draft, splitTitle)
        setNotes(drafts.overlay(await listNotes()))
        go(note.id, true)
      },
    })
  }

  const pickVersion = async (version: NoteVersion) => {
    setOpen(null)
    try {
      await drafts.flush()
      const before = await db.notes.get(version.noteId)
      await bringBackVersion(version)
      if (!before) return
      undo.push({
        label: L('Brought an earlier version back', 'पुराना रूप वापस लाया गया'),
        undo: () => bringBackVersion({ ...version, title: before.title, body: before.body }),
      })
    } catch (err) {
      setProblem(err instanceof Error ? err.message : L('Could not bring it back.', 'वह वापस नहीं आ सका।'))
    }
  }

  const tasks = useMemo(() => (active ? findTasks(active.body) : []), [active])
  const ticked = tasks.filter((task) => task.done).length
  const html = useMemo(() => (preview && active ? renderMarkdown(active.body) : ''), [preview, active])
  /** Only when the boxes in the preview and the lines in the text are the same ones. */
  const drawnTasks = tasks.flatMap((task, index) => (task.text ? [index] : []))
  const canTick = drawnTasks.length > 0 && drawnTasks.length === (html.match(/class="task-box/g)?.length ?? 0)

  const checklist = () => {
    if (!active) return
    const box = area.current
    if (!box) {
      save({ body: toggleChecklist(active.body, active.body.length, active.body.length).body })
      return
    }
    typeInto(box, toggleChecklist(box.value, box.selectionStart, box.selectionEnd), (body) => save({ body }))
  }

  const clearTicked = () => {
    if (!active) return
    const { id, body } = active
    save({ body: removeDone(body) })
    undo.push({
      label: L(`Removed ${ticked} ticked`, `${ticked} पूरी की हुई लाइनें हटाईं`),
      undo: async () => {
        await drafts.flush()
        const stored = await db.notes.get(id)
        if (stored) await saveDraft({ id, base: stored, change: { body } }, splitTitle)
      },
    })
  }

  const deleteButton = active ? (
    <button type="button" className="btn note-delete" onClick={() => void remove(active)}>
      <Trash2 size={16} aria-hidden="true" />
      {L('Delete', 'मिटाएँ')}
    </button>
  ) : null

  /* ---------- Files ---------- */

  const why = ({ name: file, why: reason }: FileProblem) =>
    ({
      backup: L(`${file} is not a notes backup.`, `${file} नोट का बैकअप नहीं है।`),
      large: L(`${file} is too large for one note.`, `${file} एक नोट के लिए बहुत बड़ी है।`),
      unreadable: L(`${file} is not a text file.`, `${file} टेक्स्ट फ़ाइल नहीं है।`),
      locked: L(
        `${file} has a password. Open it under Data & settings.`,
        `${file} पर पासवर्ड है। इसे डेटा और सेटिंग में खोलें।`,
      ),
    })[reason]

  const finishImport = async (list: Note[], mode: ImportMode) => {
    setWaiting(null)
    try {
      await drafts.flush()
      const result = await bringIn(list, mode)
      setWrote(true)
      const parts = [
        result.added ? L(`${result.added} added`, `${result.added} जोड़े`) : '',
        result.updated ? L(`${result.updated} updated`, `${result.updated} बदले`) : '',
        result.same + result.kept
          ? L(`${result.same + result.kept} already here`, `${result.same + result.kept} पहले से थे`)
          : '',
      ].filter(Boolean)
      setDone(`${L('Notes', 'नोट')}: ${parts.join(', ')}${L('.', '।')}`)
      if (!narrow) go(null, true)
      if (!result.added && !result.updated) return
      undo.push({
        label: L('Imported notes', 'नोट लाए गए'),
        undo: async () => {
          await drafts.flush()
          await result.undo()
          setDone(null)
        },
      })
    } catch (err) {
      setProblem(err instanceof Error ? err.message : L('Could not import those notes.', 'वे नोट नहीं आ सके।'))
    }
  }

  const importFiles = async (list: File[]) => {
    setProblem(null)
    setDone(null)
    const read = await readNoteFiles(list)
    if (read.problems.length) setProblem(read.problems.map(why).join(' '))
    if (!read.notes.length) {
      if (!read.problems.length) setProblem(L('That file has no notes in it.', 'उस फ़ाइल में कोई नोट नहीं है।'))
      return
    }
    const backup = list.some((file) => /\.json$/i.test(file.name))
    if (backup && notes.length) setWaiting(read.notes)
    else await finishImport(read.notes, 'merge')
  }

  const failed = !!active && failing.includes(active.id)
  /** Another note than the one on the page. Its words must not be forgotten behind this one. */
  const failedElsewhere = notes.find((note) => note.id !== active?.id && failing.includes(note.id)) ?? null
  const retry = () => {
    setSaving(true)
    void drafts.flush()
  }
  useUnsavedWork(
    notes
      .filter((note) => failing.includes(note.id))
      .map((note) => noteToText(note, 'txt'))
      .join('\n'),
  )

  return (
    <ToolLayout
      title="Local notes"
      lede="Notes and checklists that save as you type. They stay in this browser, so clearing site data deletes them. Make a backup if they matter."
    >
      {problem ? <ErrorText>{problem}</ErrorText> : null}
      {kept ? (
        <div className="row note-kept" role="status">
          <p>
            {L(
              'This note was also changed in another tab. Both versions are kept: yours is now a separate note marked “second version”.',
              'यह नोट दूसरे टैब में भी बदला गया था। दोनों रूप रखे गए हैं: आपका लिखा अब “दूसरा रूप” नाम के अलग नोट में है।',
            )}
          </p>
          <button type="button" className="btn btn-sm" onClick={() => setKept(false)}>
            {L('OK', 'ठीक है')}
          </button>
        </div>
      ) : null}
      {failedElsewhere ? (
        <div className="note-failed" role="alert">
          <p>
            {L(
              `“${name(failedElsewhere)}” could not be saved. Open it and copy the text before you close the page.`,
              `“${name(failedElsewhere)}” सेव नहीं हो सका। पेज बंद करने से पहले उसे खोलकर टेक्स्ट कॉपी कर लें।`,
            )}
          </p>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => show(failedElsewhere.id)}>
              {L('Open that note', 'वह नोट खोलें')}
            </button>
            <button type="button" className="btn" onClick={retry}>
              {L('Try again', 'फिर कोशिश करें')}
            </button>
          </div>
        </div>
      ) : null}
      <StatusText className="note-told">{done}</StatusText>
      <div className="notes-split" data-screen={screen}>
        {screen === 'note' ? null : (
          <section className="panel note-side" aria-label={L('All notes', 'सारे नोट')}>
            {narrow && !notes.length ? null : (
              <button type="button" className="btn btn-primary btn-block" onClick={start}>
                <Plus size={17} aria-hidden="true" />
                {L('New note', 'नया नोट')}
              </button>
            )}
            {notes.length ? (
              <input
                className="text-input"
                type="search"
                dir="auto"
                placeholder={L('Search notes', 'नोट खोजें')}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label={L('Search notes', 'नोट खोजें')}
              />
            ) : null}
            {tags.length ? (
              <div className="chip-row note-filter" role="group" aria-label={L('Show one tag', 'एक टैग दिखाएँ')}>
                <button type="button" className="chip" aria-pressed={!chosenTag} onClick={() => setTag(null)}>
                  {L('All', 'सब')} {notes.length}
                </button>
                {tags.map((entry) => (
                  <button
                    key={entry.tag}
                    type="button"
                    className="chip"
                    dir="auto"
                    aria-pressed={entry.tag === chosenTag}
                    onClick={() => setTag(entry.tag === chosenTag ? null : entry.tag)}
                  >
                    #{entry.tag} {entry.count}
                  </button>
                ))}
              </div>
            ) : null}
            {notes.length > 1 ? (
              <label className="note-sort">
                <span>{L('Order', 'क्रम')}</span>
                <select
                  className="text-input"
                  value={sort}
                  onChange={(event) => update({ sort: event.target.value as NoteSort })}
                >
                  <option value="edited">{L('Last edited', 'आखिरी बदलाव')}</option>
                  <option value="created">{L('Newest', 'सबसे नया')}</option>
                  <option value="name">{L('Name, A to Z', 'नाम, अ से ज्ञ')}</option>
                </select>
              </label>
            ) : null}
            <NoteList notes={listed} activeId={activeId} byCreated={sort === 'created'} onOpen={show} />
            <p className="hint note-none" role="status">
              {!loaded || listed.length
                ? null
                : notes.length
                  ? L('No note matches.', 'कोई नोट मेल नहीं खाता।')
                  : L('Notes you write are listed here.', 'आपके लिखे नोट यहाँ दिखेंगे।')}
            </p>
            <div className="notes-actions">
              <button type="button" className="btn" onClick={() => files.current?.click()}>
                {L('Import', 'नोट लाएँ')}
              </button>
              <button
                type="button"
                className="btn"
                disabled={!notes.length}
                onClick={() => {
                  const blob = new Blob([exportNotes(notes)], { type: 'application/json' })
                  void downloadNamed(blob, backupFilename().replace('backup', 'notes'))
                }}
              >
                {L('Export all', 'सब सेव करें')}
              </button>
              <button type="button" className="btn" onClick={() => setOpen('trash')}>
                {L('Deleted', 'मिटाए गए')}
                {binned ? ` (${binned})` : ''}
              </button>
              <input
                ref={files}
                type="file"
                multiple
                accept={NOTE_FILES}
                hidden
                aria-label={L('Import notes', 'नोट लाएँ')}
                onChange={(event) => {
                  const list = [...(event.target.files ?? [])]
                  event.target.value = ''
                  if (list.length) void importFiles(list)
                }}
              />
            </div>
          </section>
        )}
        {screen === 'list' ? null : (
          <section className="panel note-editor" aria-label={active ? name(active) : L('Note', 'नोट')}>
            <div className="note-head">
              {narrow && screen === 'note' ? (
                <button type="button" className="btn-ghost" onClick={back}>
                  <ArrowLeft size={17} aria-hidden="true" />
                  {L('All notes', 'सारे नोट')}
                </button>
              ) : null}
              {/* Not read out: a screen reader would say it after every pause in typing. */}
              {active && !failed && !isBlankNote(active) ? (
                <span className="hint note-saved">
                  {saving
                    ? L('Saving…', 'सेव हो रहा है…')
                    : L(
                        `Saved ${shortWhen(active.updatedAt, language)}`,
                        `सेव हुआ, ${shortWhen(active.updatedAt, language)}`,
                      )}
                </span>
              ) : null}
              {narrow && (active !== fresh || !isBlankNote(fresh)) ? deleteButton : null}
            </div>
            {failed && active ? (
              <div className="note-failed" role="alert">
                <p>
                  {L(
                    'This note could not be saved. The storage of this browser may be full or switched off. Copy the text before you close the page.',
                    'यह नोट सेव नहीं हो सका। शायद इस ब्राउज़र का स्टोरेज भरा है या बंद है। पेज बंद करने से पहले टेक्स्ट कॉपी कर लें।',
                  )}
                </p>
                <div className="row">
                  <button type="button" className="btn btn-primary" onClick={() => put(noteToText(active, 'txt'))}>
                    {copied === active.id ? L('Copied', 'कॉपी हो गया') : L('Copy the note', 'नोट कॉपी करें')}
                  </button>
                  <button type="button" className="btn" onClick={retry}>
                    {L('Try again', 'फिर कोशिश करें')}
                  </button>
                </div>
              </div>
            ) : null}
            {active ? (
              <>
                <div className="row note-toolbar" role="group" aria-label={L('This note', 'यह नोट')}>
                  <button type="button" className="btn" disabled={preview} onClick={checklist}>
                    <ListChecks size={16} aria-hidden="true" />
                    {L('Checklist', 'चेकलिस्ट')}
                  </button>
                  <button type="button" className="btn" onClick={() => setPreview((on) => !on)}>
                    {preview ? <Pencil size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                    {preview ? L('Edit', 'लिखें') : L('Preview', 'प्रीव्यू')}
                  </button>
                  <button type="button" className="btn" onClick={() => save({ pinned: !active.pinned })}>
                    {active.pinned ? <PinOff size={16} aria-hidden="true" /> : <Pin size={16} aria-hidden="true" />}
                    {active.pinned ? L('Unpin', 'पिन हटाएँ') : L('Pin', 'पिन करें')}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      void drafts.flush()
                      setOpen('versions')
                    }}
                  >
                    <History size={16} aria-hidden="true" />
                    {L('Versions', 'पुराने रूप')}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={isBlankNote(active)}
                    onClick={() => {
                      void drafts.flush()
                      setOpen('save')
                    }}
                  >
                    <Download size={16} aria-hidden="true" />
                    {L('Save as', 'फ़ाइल बनाएँ')}
                  </button>
                  {narrow ? null : deleteButton}
                </div>
                <MiniWindow title={L('Note', 'नोट')} width={380} height={460}>
                  <input
                    className="text-input note-title"
                    dir="auto"
                    value={ownTitle(active) ? active.title : ''}
                    placeholder={isBlankNote(active) ? L('Title', 'शीर्षक') : name(active)}
                    onChange={(event) => save({ title: event.target.value })}
                    aria-label={L('Note title', 'नोट का शीर्षक')}
                  />
                  {preview ? (
                    <div className="md-preview note-body">
                      <HtmlFrame
                        title={L('Note preview', 'नोट का प्रीव्यू')}
                        html={html}
                        onTick={
                          canTick ? (index) => save({ body: toggleTask(active.body, drawnTasks[index]) }) : undefined
                        }
                      />
                    </div>
                  ) : (
                    <NoteBody key={active.id} area={area} value={active.body} onChange={(body) => save({ body })} />
                  )}
                </MiniWindow>
                {tasks.length ? (
                  <div className="row note-progress">
                    <span role="status">
                      {L(`${ticked} of ${tasks.length} done`, `${tasks.length} में से ${ticked} पूरे`)}
                    </span>
                    {ticked ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => save({ body: untickAll(active.body) })}
                        >
                          {L('Untick all', 'सारे निशान हटाएँ')}
                        </button>
                        <button type="button" className="btn btn-sm" onClick={clearTicked}>
                          {L('Remove ticked', 'पूरे हुए हटाएँ')}
                        </button>
                      </>
                    ) : null}
                  </div>
                ) : null}
                <NoteTags
                  key={`tags ${active.id}`}
                  tags={active.tags ?? []}
                  known={tags.map((entry) => entry.tag)}
                  onChange={(next) => save({ tags: next })}
                />
                {active.body.trim() ? <SendTo from="notes" text={active.body} /> : null}
              </>
            ) : loaded && asked ? (
              <div role="status">
                <p className="muted">
                  {L(
                    'This note is not here any more. It may be under Deleted notes.',
                    'यह नोट अब यहाँ नहीं है। शायद “मिटाए गए नोट” में हो।',
                  )}
                </p>
                <button type="button" className="btn" onClick={() => go(null, true)}>
                  {L('Show my notes', 'मेरे नोट दिखाएँ')}
                </button>
              </div>
            ) : null}
          </section>
        )}
      </div>
      {/* Down here, where its arrival does not push the words away from somebody who is typing. */}
      <KeepNotice saved={wrote} />
      {open === 'versions' && active ? (
        <VersionsDialog note={active} onPick={(version) => void pickVersion(version)} onClose={() => setOpen(null)} />
      ) : null}
      {open === 'save' && active ? <SaveNoteDialog note={active} onClose={() => setOpen(null)} /> : null}
      {open === 'trash' ? (
        <TrashDialog
          onRestored={(id) => {
            setOpen(null)
            show(id)
          }}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {waiting ? (
        <ImportDialog
          count={waiting.length}
          here={notes.length}
          onChoose={(mode) => void finishImport(waiting, mode)}
          onClose={() => setWaiting(null)}
        />
      ) : null}
    </ToolLayout>
  )
}
