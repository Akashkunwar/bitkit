import { useEffect, useMemo, useRef, useState } from 'react'
import { useViewportFit } from '../components/useViewportFit'
import { X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { CATEGORIES, tools } from '../registry'
import { chordsByTool, LEADER } from '../lib/chords'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import { findShortcuts } from '../lib/shortcutSearch'
import { useSingleKeys } from '../lib/singleKeys'

type Props = { open: boolean; onClose: () => void }

/** Written as tools are, so the same search can find them. */
const GLOBAL = [
  { keys: '?', en: 'Open this cheatsheet', hi: 'यह सूची खोलें' },
  { keys: '⌘K  /  Ctrl K', en: 'Search tools and run actions', hi: 'उपकरण खोजें और काम चलाएँ' },
  { keys: '/', en: 'Open the command palette', hi: 'खोज और काम का बॉक्स खोलें' },
  { keys: '[', en: 'Show or hide the sidebar', hi: 'साइडबार दिखाएँ या छिपाएँ' },
  { keys: 'Esc', en: 'Close search, menu, or this panel', hi: 'खोज, मेन्यू या यह सूची बंद करें' },
  { keys: `${LEADER.toUpperCase()} H`, en: 'Home', hi: 'होम' },
  {
    keys: '1–9',
    en: 'Open a pinned tool, from any page that is not a tool',
    hi: 'पिन किया उपकरण खोलें, किसी भी ऐसे पेज से जो उपकरण नहीं है',
  },
  {
    keys: `${LEADER.toUpperCase()} 1 Enter`,
    en: 'Open the first pinned tool, from anywhere',
    hi: 'पहला पिन किया उपकरण कहीं से भी खोलें',
  },
  { keys: 'Ctrl Z', en: 'Undo the last destructive action', hi: 'पिछला बदलाव वापस लें' },
  { keys: 'Ctrl V', en: 'Paste on Home to see which tools fit', hi: 'होम पर पेस्ट करें और सही उपकरण देखें' },
].map(({ keys, en, hi }) => ({
  tool: { id: keys, title: en, blurb: '', category: '', keywords: [], hi: { title: hi, blurb: '' } },
  chords: [keys],
}))

export function Cheatsheet({ open, onClose }: Props) {
  const { t, language } = useI18n()
  const hi = language === 'hi'
  const L = (english: string, hindi: string) => (hi ? hindi : english)
  const [query, setQuery] = useState('')
  const singleKeys = useSingleKeys()
  const dialogRef = useRef<HTMLDivElement>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  useViewportFit(backdropRef, open)
  const closeRef = useRef<HTMLButtonElement>(null)
  const restoreRef = useRef<Element | null>(null)

  const rows = useMemo(() => chordsByTool(tools), [])
  const filtered = useMemo(() => findShortcuts(rows, query, (tool) => t(`category.${tool.category}`)), [rows, query, t])
  const anywhere = useMemo(() => findShortcuts(GLOBAL, query), [query])

  useEffect(() => {
    if (!open) return
    restoreRef.current = document.activeElement
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      // Keep focus inside the dialog while it is open.
      if (event.key !== 'Tab') return
      const focusables = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button, input, [href], [tabindex]:not([tabindex="-1"])',
      )
      if (!focusables?.length) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      ;(restoreRef.current as HTMLElement | null)?.focus?.()
    }
  }, [open, onClose])

  if (!open) return null

  // "⌘K  /  Ctrl K" lists alternatives: each side is its own chord, joined by "or".
  const keycaps = (chord: string) =>
    chord.split(/\s+\/\s+/).map((part, alt) => (
      <span key={`${part}-${alt}`} className="sheet-chord">
        {alt > 0 ? <span className="sheet-or">{L('or', 'या')}</span> : null}
        {part
          .split(/\s+/)
          .filter(Boolean)
          .map((key, i) => (
            <kbd key={`${key}-${i}`}>{key}</kbd>
          ))}
      </span>
    ))

  return (
    <div ref={backdropRef} className="sheet-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cheatsheet-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="sheet-head">
          <h2 id="cheatsheet-title">{L('Keyboard shortcuts', 'कीबोर्ड शॉर्टकट')}</h2>
          <button
            ref={closeRef}
            type="button"
            className="icon-btn"
            aria-label={L('Close', 'बंद करें')}
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <input
          className="text-input"
          type="search"
          placeholder={L('Filter shortcuts…', 'शॉर्टकट खोजें…')}
          value={query}
          aria-label={L('Filter shortcuts', 'शॉर्टकट खोजें')}
          onChange={(e) => setQuery(e.target.value)}
        />

        <p className="hint sheet-keys-note">
          {singleKeys
            ? L('Do these go off by accident? ', 'क्या ये गलती से दब जाते हैं? ')
            : L(
                'Shortcuts of one key are switched off. Only those with Ctrl, ⌘ or Esc work. ',
                'एक कुंजी वाले शॉर्टकट बंद हैं। सिर्फ़ Ctrl, ⌘ या Esc वाले काम करते हैं। ',
              )}
          <Link to="/settings#keys" onClick={onClose}>
            {singleKeys ? L('Switch them off', 'इन्हें बंद करें') : L('Switch them on', 'इन्हें चालू करें')}
          </Link>
        </p>

        <div className="sheet-body">
          {anywhere.length ? (
            <section className="sheet-group">
              <h3>{L('Anywhere', 'हर जगह')}</h3>
              <ul>
                {anywhere.map((row) => (
                  <li key={row.tool.id}>
                    <span className="sheet-keys">{keycaps(row.chords[0])}</span>
                    <span>{toolText(language, row.tool).title}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {(query.trim() ? [null] : [...CATEGORIES, 'Site' as const]).map((category) => {
            const list = category ? filtered.filter((row) => row.tool.category === category) : filtered
            if (!list.length) return null
            return (
              <section key={category ?? 'found'} className="sheet-group">
                <h3>{category ? t(`category.${category}`) : t('palette.tools')}</h3>
                <ul>
                  {list.map((row) => (
                    <li key={row.tool.id}>
                      <span className="sheet-keys">
                        {keycaps(row.chords[0])}
                        {row.chords[1] ? (
                          <span className="sheet-alias" title={L('Also works', 'यह भी चलता है')}>
                            <span className="sheet-or">{L('or', 'या')}</span>
                            {keycaps(row.chords[1])}
                          </span>
                        ) : null}
                      </span>
                      <span>{toolText(language, row.tool).title}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}

          {filtered.length || anywhere.length ? null : (
            <p className="muted" role="status">
              {L(`Nothing matched “${query}”.`, `“${query}” से कुछ नहीं मिला।`)}
            </p>
          )}
        </div>

        <footer className="sheet-foot">
          {hi ? 'शॉर्टकट' : 'Chords start with'} <kbd>G</kbd>
          {hi ? ' से शुरू होते हैं। कुंजियाँ एक के बाद एक दबाएँ, जैसे ' : '. Press the keys one after another, so '}
          <span className="sheet-chord">
            <kbd>G</kbd>
            <kbd>4</kbd>
            <kbd>D</kbd>
          </span>
          {hi ? ' से डेटा टेबल खुलती है।' : ' opens the data table.'}
        </footer>
      </div>
    </div>
  )
}
