import { useId, useState, type KeyboardEvent } from 'react'
import { X } from 'lucide-react'
import { useI18n } from '../../lib/i18n'
import { addTag, sameTag } from '../../lib/noteText'

type Props = { tags: string[]; known: string[]; onChange: (tags: string[]) => void }

/** The tags of one note. Enter or a comma adds what was typed. */
export function NoteTags({ tags, known, onChange }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const listId = useId()
  const [typed, setTyped] = useState('')

  const put = (text: string) => {
    setTyped('')
    const next = addTag(tags, text)
    if (next.length !== tags.length) onChange(next)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter') {
      event.preventDefault()
      put(typed)
    } else if (event.key === 'Backspace' && !typed && tags.length) {
      onChange(tags.slice(0, -1))
    }
  }

  return (
    <div className="note-tags">
      {tags.map((tag) => (
        <span key={tag} className="note-tag">
          <span dir="auto">#{tag}</span>
          <button
            type="button"
            aria-label={L(`Take off the tag ${tag}`, `टैग ${tag} हटाएँ`)}
            onClick={() => onChange(tags.filter((other) => other !== tag))}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </span>
      ))}
      <input
        className="text-input"
        dir="auto"
        list={listId}
        value={typed}
        enterKeyHint="done"
        autoCapitalize="none"
        placeholder={L('Add a tag', 'टैग जोड़ें')}
        aria-label={L('Add a tag', 'टैग जोड़ें')}
        onChange={(event) => {
          const { value } = event.target
          // A choice from the list arrives whole, and nobody types that fast.
          const chosen = known.includes(value) && !(event.nativeEvent as InputEvent).data
          if (value.includes(',') || chosen) put(value)
          else setTyped(value)
        }}
        onKeyDown={onKeyDown}
        onBlur={() => put(typed)}
      />
      <datalist id={listId}>
        {known
          .filter((tag) => !tags.some((own) => sameTag(own, tag)))
          .map((tag) => (
            <option key={tag} value={tag} />
          ))}
      </datalist>
    </div>
  )
}
