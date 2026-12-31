import { Pin } from 'lucide-react'
import type { Note } from '../../lib/db'
import { useI18n } from '../../lib/i18n'
import { noteName, notePreview } from '../../lib/noteText'
import { longWhen, shortWhen } from './when'

type Props = {
  notes: Note[]
  activeId: string | null
  /** The date on show goes with the order: when it was made, or last changed. */
  byCreated: boolean
  onOpen: (id: string) => void
}

export function NoteList({ notes, activeId, byCreated, onOpen }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <ul className="note-list" aria-label={L('Notes', 'नोट')}>
      {notes.map((note) => {
        const at = byCreated ? (note.createdAt ?? note.updatedAt) : note.updatedAt
        const preview = notePreview(note)
        return (
          <li key={note.id}>
            <button
              type="button"
              className="note-item"
              data-active={note.id === activeId}
              aria-current={note.id === activeId || undefined}
              onClick={() => onOpen(note.id)}
            >
              <span className="note-item-title" dir="auto">
                {note.pinned ? <Pin size={13} role="img" aria-label={L('Pinned', 'पिन किया')} /> : null}
                {noteName(note, L('Untitled', 'बिना शीर्षक'))}
              </span>
              <span className="note-item-more">
                <time title={longWhen(at, language)}>{shortWhen(at, language)}</time>
                {preview ? (
                  <span className="note-item-preview" dir="auto">
                    {preview}
                  </span>
                ) : null}
              </span>
              {note.tags?.length ? (
                <span className="note-item-tags" dir="auto">
                  {note.tags.map((tag) => `#${tag}`).join('  ')}
                </span>
              ) : null}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
