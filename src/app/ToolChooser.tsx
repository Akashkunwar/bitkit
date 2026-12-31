import { useDeferredValue, useId, useMemo, useState, type ReactNode } from 'react'
import { ToolIcon } from '../components/ToolIcon'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import { findTools, type ToolMeta } from '../registry'

const MOST = 6

type Props = {
  label: string
  /** The icon and words on the button beside each tool that was found. */
  action: (tool: ToolMeta) => ReactNode
  onChoose: (tool: ToolMeta) => void
  /** Leaves out tools that cannot be chosen, such as those pinned already. */
  skip?: (tool: ToolMeta) => boolean
}

/** Finds one tool by typing. Nothing is listed until something is typed. */
export function ToolChooser({ label, action, onChoose, skip }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [text, setText] = useState('')
  const query = useDeferredValue(text).trim()
  const listId = useId()
  const found = useMemo(() => {
    if (!query) return []
    const list = findTools(query).tools
    return (skip ? list.filter((tool) => !skip(tool)) : list).slice(0, MOST)
  }, [query, skip])

  const choose = (tool: ToolMeta) => {
    setText('')
    onChoose(tool)
  }

  return (
    <div className="tool-chooser">
      <label className="field">
        <span>{label}</span>
        <input
          type="search"
          value={text}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-controls={listId}
          placeholder={L('Type a name, such as QR', 'नाम लिखें, जैसे QR')}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
            event.preventDefault()
            if (found[0]) choose(found[0])
          }}
        />
      </label>
      <ul id={listId} className="tool-chooser-list">
        {found.map((tool) => (
          <li key={tool.id}>
            <button type="button" onClick={() => choose(tool)}>
              <ToolIcon icon={tool.icon} category={tool.category} size="sm" />
              <span>{toolText(language, tool).title}</span>
              {action(tool)}
            </button>
          </li>
        ))}
      </ul>
      <p className={query && !found.length ? 'hint' : 'visually-hidden'} role="status">
        {!query
          ? ''
          : found.length
            ? L(`${found.length} tools found`, `${found.length} उपकरण मिले`)
            : L('No other tool matches that.', 'इससे कोई और उपकरण नहीं मिला।')}
      </p>
    </div>
  )
}
