import { useEffect, useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { ErrorText } from '../../components/ErrorText'
import type { Note, NoteVersion, TrashedNote } from '../../lib/db'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { renderMarkdown } from '../../lib/markdown'
import {
  daysLeft,
  deleteForGood,
  forgetVersions,
  listVersions,
  restoreNotes,
  TRASH_DAYS,
  watchTrash,
} from '../../lib/noteHistory'
import type { ImportMode } from '../../lib/noteImport'
import { noteName, notePreview, noteToText, ownTitle, type NoteFormat } from '../../lib/noteText'
import { markdownHtmlToPdf } from '../../lib/pdf'
import { useCopied } from '../../lib/useCopied'
import { longWhen, shortWhen } from './when'

const useWords = () => {
  const { language } = useI18n()
  return { language, L: (en: string, hi: string) => (language === 'hi' ? hi : en) }
}

const message = (error: unknown, otherwise: string) => (error instanceof Error && error.message) || otherwise

/** Earlier versions of the open note, newest first, each one to read before bringing it back. */
export function VersionsDialog({
  note,
  onPick,
  onClose,
}: {
  note: Note
  onPick: (version: NoteVersion) => void
  onClose: () => void
}) {
  const { language, L } = useWords()
  const [versions, setVersions] = useState<NoteVersion[] | null>(null)
  const [chosen, setChosen] = useState<NoteVersion | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    listVersions(note.id).then(setVersions, (err: unknown) => {
      setVersions([])
      setError(message(err, 'unknown'))
    })
  }, [note.id])

  const shown = chosen ?? versions?.[0] ?? null
  return (
    <Dialog title={L('Earlier versions', 'पुराने रूप')} className="note-dialog" onClose={onClose}>
      <ErrorText>{error}</ErrorText>
      {versions && !shown && !error ? (
        <p className="hint">
          {L(
            'There are none yet. A version is kept when you come back to a note after a while, and before a large part of it is deleted.',
            'अभी कोई नहीं है। जब आप थोड़ी देर बाद नोट पर लौटते हैं, या उसका बड़ा हिस्सा मिटाते हैं, तब पुराना रूप रख लिया जाता है।',
          )}
        </p>
      ) : null}
      {shown ? (
        <>
          <label className="field">
            <span>{L('Version from', 'कब का रूप')}</span>
            <select
              className="text-input"
              value={shown.id}
              onChange={(event) => setChosen(versions!.find((item) => item.id === event.target.value) ?? null)}
            >
              {versions!.map((version) => (
                <option key={version.id} value={version.id}>
                  {longWhen(version.at, language)}
                </option>
              ))}
            </select>
          </label>
          <div
            className="note-version"
            tabIndex={0}
            role="region"
            aria-label={L('Text of this version', 'इस रूप का टेक्स्ट')}
          >
            {ownTitle(shown) ? <strong dir="auto">{shown.title}</strong> : null}
            <pre dir="auto">{shown.body}</pre>
          </div>
          <div className="dialog-actions">
            <button type="button" className="btn btn-primary" onClick={() => onPick(shown)}>
              {L('Bring this version back', 'यह रूप वापस लाएँ')}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const sure = window.confirm(
                  L('Delete every earlier version of this note?', 'इस नोट के सारे पुराने रूप मिटाएँ?'),
                )
                if (!sure) return
                forgetVersions(note.id).then(
                  () => {
                    setChosen(null)
                    setVersions([])
                  },
                  (err: unknown) => setError(message(err, 'unknown')),
                )
              }}
            >
              {L('Delete them all', 'सब मिटाएँ')}
            </button>
          </div>
        </>
      ) : null}
    </Dialog>
  )
}

/** Deleted notes. They stay for thirty days. */
export function TrashDialog({ onRestored, onClose }: { onRestored: (id: string) => void; onClose: () => void }) {
  const { language, L } = useWords()
  const [notes, setNotes] = useState<TrashedNote[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fail = (err: unknown) => setError(message(err, 'unknown'))

  useEffect(() => watchTrash(setNotes, fail), [])

  const blank = L('Untitled', 'बिना शीर्षक')
  const erase = (list: TrashedNote[]) => {
    const what =
      list.length === 1
        ? L(`Delete “${noteName(list[0], blank)}” for good?`, `“${noteName(list[0], blank)}” हमेशा के लिए मिटाएँ?`)
        : L(`Delete ${list.length} notes for good?`, `${list.length} नोट हमेशा के लिए मिटाएँ?`)
    if (window.confirm(what)) deleteForGood(list.map((note) => note.id)).catch(fail)
  }

  return (
    <Dialog title={L('Deleted notes', 'मिटाए गए नोट')} className="note-dialog" onClose={onClose}>
      <p className="hint">
        {L(
          `Notes stay here for ${TRASH_DAYS} days after you delete them. A backup file does not hold them.`,
          `मिटाने के बाद नोट ${TRASH_DAYS} दिन यहाँ रहते हैं। बैकअप फ़ाइल में ये नहीं होते।`,
        )}
      </p>
      <ErrorText>{error}</ErrorText>
      {notes && !notes.length ? <p role="status">{L('Nothing here.', 'यहाँ कुछ नहीं है।')}</p> : null}
      {notes?.length ? (
        <>
          <ul className="note-trash">
            {notes.map((note) => {
              const left = daysLeft(note)
              const name = noteName(note, blank)
              return (
                <li key={note.id}>
                  <div>
                    <strong dir="auto">{name}</strong>
                    <p className="hint" dir="auto">
                      {notePreview(note)}
                    </p>
                    <p className="hint">
                      {L(
                        `Deleted ${shortWhen(note.deletedAt, language)}, ${left} ${left === 1 ? 'day' : 'days'} left`,
                        `${shortWhen(note.deletedAt, language)} को मिटाया, ${left} दिन बाकी`,
                      )}
                    </p>
                  </div>
                  <div className="row">
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label={L(`Restore ${name}`, `${name} वापस लाएँ`)}
                      onClick={() => restoreNotes([note.id]).then(([id]) => onRestored(id ?? note.id), fail)}
                    >
                      {L('Restore', 'वापस लाएँ')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label={L(`Delete ${name} for good`, `${name} हमेशा के लिए मिटाएँ`)}
                      onClick={() => erase([note])}
                    >
                      {L('Delete for good', 'हमेशा के लिए मिटाएँ')}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
          {notes.length > 1 ? (
            <div className="dialog-actions">
              <button type="button" className="btn" onClick={() => erase(notes)}>
                {L('Delete all of them for good', 'सबको हमेशा के लिए मिटाएँ')}
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </Dialog>
  )
}

/** One note as a file, in the format the visitor needs. */
export function SaveNoteDialog({ note, onClose }: { note: Note; onClose: () => void }) {
  const { L } = useWords()
  const { copied, copy } = useCopied(1600)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const name = noteName(note, L('note', 'नोट'))

  // The question for a name opens in a window of its own, so this one makes room first.
  const text = (format: NoteFormat) => {
    const type = format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8'
    onClose()
    void downloadNamed(new Blob([noteToText(note, format)], { type }), `${name}.${format}`)
  }
  const pdf = async () => {
    setBusy(true)
    setError(null)
    try {
      const blob = await markdownHtmlToPdf(renderMarkdown(note.body), note.body, {
        pageSize: 'a4',
        marginMm: 16,
        header: ownTitle(note),
        footer: 'BitKit',
      })
      onClose()
      await downloadNamed(blob, `${name}.pdf`)
    } catch (err) {
      setError(message(err, L('Could not make that PDF.', 'PDF नहीं बन सकी।')))
      setBusy(false)
    }
  }

  return (
    <Dialog title={L('Save this note', 'यह नोट सेव करें')} className="note-dialog" onClose={onClose}>
      <ErrorText>{error}</ErrorText>
      <div className="note-formats">
        <button type="button" className="btn" data-autofocus onClick={() => text('md')}>
          <strong>Markdown (.md)</strong>
          <span className="hint">
            {L('Keeps headings, lists and checkboxes', 'शीर्षक, सूचियाँ और चेकबॉक्स बने रहते हैं')}
          </span>
        </button>
        <button type="button" className="btn" onClick={() => text('txt')}>
          <strong>{L('Plain text (.txt)', 'सादा टेक्स्ट (.txt)')}</strong>
          <span className="hint">{L('Opens anywhere', 'हर जगह खुलता है')}</span>
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => void pdf()}>
          <strong>PDF (.pdf)</strong>
          <span className="hint">
            {busy ? L('Making the PDF…', 'PDF बन रही है…') : L('To print or to send', 'छापने या भेजने के लिए')}
          </span>
        </button>
        <button type="button" className="btn" onClick={() => void copy(noteToText(note, 'txt'))}>
          <strong>{copied ? L('Copied', 'कॉपी हो गया') : L('Copy the text', 'टेक्स्ट कॉपी करें')}</strong>
          <span className="hint">{L('To paste somewhere else', 'कहीं और पेस्ट करने के लिए')}</span>
        </button>
      </div>
    </Dialog>
  )
}

/** Asked when a backup is opened and there are notes here already. */
export function ImportDialog({
  count,
  here,
  onChoose,
  onClose,
}: {
  count: number
  here: number
  onChoose: (mode: ImportMode) => void
  onClose: () => void
}) {
  const { L } = useWords()
  return (
    <Dialog title={L('Import notes', 'नोट लाएँ')} className="note-dialog" onClose={onClose}>
      <p>
        {L(
          `The file has ${count} ${count === 1 ? 'note' : 'notes'}. You have ${here} here.`,
          `फ़ाइल में ${count} नोट हैं। यहाँ आपके ${here} नोट हैं।`,
        )}
      </p>
      <div className="note-formats">
        <button type="button" className="btn btn-primary" data-autofocus onClick={() => onChoose('merge')}>
          <strong>{L('Add them to my notes', 'मेरे नोट में जोड़ें')}</strong>
          <span>{L('If a note is in both, the newer one stays', 'जो नोट दोनों में है, उसका नया रूप रहेगा')}</span>
        </button>
        <button type="button" className="btn" onClick={() => onChoose('replace')}>
          <strong>{L('Replace all my notes', 'मेरे सारे नोट बदल दें')}</strong>
          <span className="hint">
            {L(
              `The ones here go to Deleted notes for ${TRASH_DAYS} days`,
              `यहाँ वाले ${TRASH_DAYS} दिन “मिटाए गए नोट” में रहेंगे`,
            )}
          </span>
        </button>
      </div>
    </Dialog>
  )
}
