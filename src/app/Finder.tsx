import { useId, useRef, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { CornerDownLeft, Search } from 'lucide-react'
import { stageHomeInput } from '../lib/homeStage'
import { useI18n } from '../lib/i18n'
import { recognise } from '../lib/pasteKind'
import { findTools, tools, type ToolMeta } from '../registry'
import { useSessionTray } from './useSessionTray'
import './finder.css'

/** The first thing the arrow keys reach below the search box. */
export const RESULTS_ID = 'search-results'

type Props = {
  text: string
  setText: (next: string) => void
  /** Puts what is typed into the address, so Back from a tool returns to these results. */
  keep: () => void
  /** Only these are searched. */
  among?: ToolMeta[]
  label: string
  placeholder: string
  /** What Enter does, when it is more than opening the best tool. */
  onEnter?: () => void
  /** On Home a pasted token, link or table is offered to the tools that read it instead of searched for. */
  readsPastes?: boolean
}

/** Kinds that are as likely to be the name of a tool as something for a tool to open. */
const SEARCHABLE = new Set(['text', 'number', 'list', 'markdown', 'date'])

export function Finder({ text, setText, keep, among = tools, label, placeholder, onEnter, readsPastes }: Props) {
  const { t, language } = useI18n()
  const navigate = useNavigate()
  const tray = useSessionTray()
  const input = useRef<HTMLInputElement>(null)
  const hintId = useId()

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter also accepts a word in a Hindi or Japanese keyboard's own list.
    if (event.nativeEvent.isComposing || !text.trim()) return
    if (event.key === 'Enter') {
      event.preventDefault()
      keep()
      if (onEnter) {
        onEnter()
        return
      }
      const [best] = findTools(text, among).tools
      if (best) navigate(best.path)
    }
    if (event.key === 'ArrowDown') {
      const first = document.querySelector<HTMLElement>(
        `#${RESULTS_ID} :is(a.tool-card-link, .search-action, button, a)`,
      )
      if (!first) return
      event.preventDefault()
      first.focus()
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      setText('')
    }
  }

  return (
    <div className="finder">
      <div className="finder-input">
        <Search size={19} aria-hidden="true" />
        <input
          ref={input}
          type="search"
          value={text}
          aria-label={label}
          aria-describedby={hintId}
          placeholder={placeholder}
          enterKeyHint="go"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(event) => setText(event.target.value)}
          onBlur={keep}
          onKeyDown={onKeyDown}
          onPaste={(event) => {
            if (!readsPastes) return
            const pasted = event.clipboardData.getData('text/plain')
            const files = [...event.clipboardData.files]
            const kind = recognise(pasted)?.kind
            const long = pasted.trim().length > 120 || /\n/.test(pasted.trim())
            if (!files.length && (!kind || (SEARCHABLE.has(kind) && !long))) return
            event.preventDefault()
            tray.add(stageHomeInput(files, pasted))
          }}
        />
        {text ? (
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              setText('')
              input.current?.focus()
            }}
          >
            {t('home.clear')}
          </button>
        ) : null}
        <span className="visually-hidden" id={hintId}>
          {language === 'hi'
            ? 'सबसे ऊपर वाला नतीजा खोलने के लिए Enter दबाएँ, नतीजों में जाने के लिए नीचे वाला तीर।'
            : 'Press Enter to open the top result, or the down arrow to move through the results.'}
        </span>
      </div>
    </div>
  )
}

/** "Enter opens Sudoku", for people with a keyboard. Touch keyboards have their own Go key. */
export function EnterHint({ title }: { title: string }) {
  const { language } = useI18n()
  return (
    <p className="finder-enter" aria-hidden="true">
      <kbd>
        <CornerDownLeft size={11} /> Enter
      </kbd>
      {language === 'hi' ? `से ${title} खुलेगा` : `opens ${title}`}
    </p>
  )
}
