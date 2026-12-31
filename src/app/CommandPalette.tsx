import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowDown, ArrowRight, ArrowUp, Copy, CornerDownLeft, Equal, Search, X, Zap } from 'lucide-react'
import { getTool, popularTools, type ToolMeta } from '../registry'
import { actionText, setPreset } from '../lib/actions'
import { askedPreset } from '../lib/askedSize'
import { getPref } from '../lib/db'
import { OfflineMark } from '../components/OfflineMark'
import { ToolIcon } from '../components/ToolIcon'
import { useViewportFit } from '../components/useViewportFit'
import { answerForm, answerLine } from './answerText'
import { asTyped, countRows, searchEverything, searchNote, type Everything, type Row } from './searchEverything'
import { useRunAction } from './useRunAction'
import { useSearchHelp } from './useSearchHelp'
import './palette.css'
import { useI18n } from '../lib/i18n'
import { useHiddenCategories } from '../lib/hiddenCategories'
import { toolText } from '../lib/hiTools'
import { arrange, useFolders, useNicknames } from '../lib/myTools'
import { usePins } from '../lib/usePins'

type Props = {
  open: boolean
  onClose: () => void
}

/** More than this is quicker to look through on Home, where the last row leads. */
const MOST = 10
/** Of the pinned tools, before anything is typed. */
const MOST_PINS = 9
/** Of the recent and popular tools under them. */
const MOST_OTHERS = 6
/** Long enough that a screen reader is not interrupted on every letter. */
const SETTLED_MS = 700

const rowId = (row: Row) =>
  row.kind === 'tool' ? `t-${row.tool.id}` : row.kind === 'action' ? `a-${row.action.id}` : 'answer'

const known = (ids: string[]) => ids.map(getTool).filter((tool): tool is ToolMeta => !!tool)

/**
 * ⌘K / Ctrl K palette: find a tool, or run an action ("compress an image to
 * 300 KB"). A modal dialog with a combobox inside, so screen readers announce
 * the active option while focus stays in the input.
 */
export function CommandPalette({ open, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const { run: runAction, copyAnswer, message, hush } = useRunAction()
  const [recents, setRecents] = useState<string[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const restoreRef = useRef<Element | null>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  useViewportFit(backdropRef, open)
  const navigate = useNavigate()
  const { t, language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)

  useEffect(() => {
    if (!open) return
    restoreRef.current = document.activeElement
    setQuery('')
    hush()
    setActive(0)
    void getPref<string[]>('recents', []).then(setRecents)
    // Focus after paint so the dialog exists.
    const id = window.requestAnimationFrame(() => inputRef.current?.focus())
    return () => {
      window.cancelAnimationFrame(id)
      const previous = restoreRef.current
      if (previous instanceof HTMLElement) previous.focus()
    }
  }, [open, hush])

  const { pins } = usePins()
  const folders = useFolders()
  const nicknames = useNicknames()
  const hidden = useHiddenCategories()
  const help = useSearchHelp(open && !!query.trim())

  /** `heads` names the group that begins at a row. */
  const { rows, found, heads } = useMemo<{ rows: Row[]; found?: Everything; heads: Map<number, string> }>(() => {
    const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
    const heads = new Map<number, string>()
    if (!query.trim()) {
      const pinned = known(arrange(pins, folders).order).slice(0, MOST_PINS)
      const recent = known(recents)
        .filter((tool) => !pinned.includes(tool) && !hidden.has(tool.category))
        .slice(0, MOST_OTHERS)
      const seen = [...pinned, ...recent]
      // Fills the list up for somebody who has only opened a tool or two.
      const popular = popularTools()
        .filter((tool) => !seen.includes(tool) && !hidden.has(tool.category))
        .slice(0, MOST_OTHERS - recent.length)
      const list = [...seen, ...popular]
      if (pinned.length) heads.set(0, t('nav.pinned'))
      if (recent.length) heads.set(pinned.length, t('palette.recent'))
      if (popular.length) heads.set(seen.length, L('Popular', 'लोकप्रिय'))
      return { rows: list.map((tool): Row => ({ kind: 'tool', tool })), heads }
    }
    const everything = searchEverything(query, { help, nicknames, hidden })
    const rows = everything.rows.slice(0, MOST)
    const title = {
      answer: L('Answer', 'जवाब'),
      action: t('palette.actions'),
      tool: everything.close || everything.cannot ? L('Closest tools', 'मिलते-जुलते उपकरण') : t('palette.tools'),
    }
    rows.forEach((row, index) => {
      if (row.kind !== rows[index - 1]?.kind) heads.set(index, title[row.kind])
    })
    return { rows, found: everything, heads }
  }, [query, recents, pins, folders, nicknames, hidden, help, language, t])

  useEffect(() => {
    setActive((n) => Math.min(n, Math.max(0, rows.length)))
  }, [rows.length])

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const asked = query.trim()
  const total = found?.rows.length ?? 0
  const note = found ? searchNote(found, asked, language) : null
  const heard =
    !open || !found
      ? ''
      : found.answer
        ? `${answerLine(found.answer)}. ${L('Press Enter to copy it.', 'कॉपी करने के लिए Enter दबाएँ।')}`
        : found.cannot
          ? `${found.cannot.title[language]}. ${found.cannot.why[language]}`
          : total
            ? [
                L(
                  `${countRows(found.tools.length, found.actions.length, language)} found.`,
                  `${countRows(found.tools.length, found.actions.length, language)} मिले।`,
                ),
                note,
              ]
                .filter(Boolean)
                .join(' ')
            : t('palette.empty', { query: asTyped(asked) })
  // Kept inside the dialog: a screen reader may ignore everything outside an open one.
  const [said, setSaid] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => setSaid(heard), SETTLED_MS)
    return () => window.clearTimeout(timer)
  }, [heard])

  if (!open) return null

  const run = (row: Row) => {
    if (row.kind === 'answer') {
      // Stays open, so "Copied" can be read and the next sum typed.
      void copyAnswer(row.answer)
      return
    }
    if (row.kind === 'tool') {
      const preset = askedPreset(row.tool.id, query)
      if (preset) setPreset(row.tool.id, preset)
      onClose()
      navigate(row.tool.path)
      return
    }
    // An action that only has something to say keeps the box open, so it can be read.
    void runAction(row.action).then((stay) => {
      if (!stay) onClose()
    })
  }

  /**
   * The row after the last one leads to the full list on Home. When nothing was
   * found it leads to the games, which people look for under names they do not have here.
   */
  const lead =
    total > rows.length
      ? { to: `/?q=${encodeURIComponent(asked)}`, label: L(`See all ${total} results`, `सभी ${total} नतीजे देखें`) }
      : found?.outOfSight && !total
        ? {
            to: '/settings#categories',
            label: L(
              `${found.outOfSight} in categories you have hidden. Choose what to show`,
              `${found.outOfSight} उन श्रेणियों में हैं जो आपने छिपाई हैं। चुनें कि क्या दिखे`,
            ),
          }
        : found && !total && !hidden.has('Games')
          ? { to: '/games', label: L('Looking for a game? See all games', 'कोई गेम खोज रहे हैं? सभी गेम देखें') }
          : null
  const more = !!lead
  const follow = () => {
    if (!lead) return
    onClose()
    navigate(lead.to)
  }
  const stops = rows.length + (more ? 1 : 0)

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((n) => (stops ? (n + 1) % stops : 0))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((n) => (stops ? (n - 1 + stops) % stops : 0))
    } else if (event.key === 'Enter' && active < stops) {
      // Enter also accepts a word in a Hindi or Japanese keyboard's own list.
      if (event.nativeEvent.isComposing) return
      event.preventDefault()
      if (rows[active]) run(rows[active])
      else follow()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    } else if (event.key === 'Tab') {
      // The input is the only stop; options are reached with the arrows.
      event.preventDefault()
    }
  }

  return (
    <div
      ref={backdropRef}
      className="palette-backdrop no-print"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label={L('Command palette', 'खोज और काम')}
        onKeyDown={onKeyDown}
      >
        <div className="palette-input-row">
          <Search size={19} aria-hidden="true" />
          <input
            ref={inputRef}
            className="palette-input"
            placeholder={t('palette.placeholder')}
            value={query}
            role="combobox"
            aria-label={t('nav.search')}
            aria-expanded={stops > 0}
            aria-controls="palette-results"
            aria-autocomplete="list"
            aria-activedescendant={
              rows[active] ? `palette-opt-${rowId(rows[active])}` : more ? 'palette-opt-all' : undefined
            }
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setQuery(event.target.value)
              hush()
              setActive(0)
            }}
          />
          <button type="button" className="palette-esc" tabIndex={-1} aria-label={t('palette.close')} onClick={onClose}>
            <kbd>Esc</kbd>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {message ? (
          <p className="palette-message" role="status">
            {message}
          </p>
        ) : null}

        <p className="visually-hidden" role="status">
          {said}
        </p>
        {note ? <p className="palette-note">{note}</p> : null}
        {found?.cannot ? (
          <div className="palette-cannot">
            <strong>{found.cannot.title[language]}</strong>
            <p>{found.cannot.why[language]}</p>
          </div>
        ) : null}
        {found && !total ? <p className="palette-empty">{t('palette.empty', { query: asTyped(asked) })}</p> : null}

        <div
          className="palette-list"
          hidden={!stops}
          id="palette-results"
          role="listbox"
          ref={listRef}
          aria-label={L('Results', 'नतीजे')}
        >
          {rows.map((row, index) => (
            <div key={rowId(row)} role="presentation">
              {heads.has(index) ? (
                <p className="palette-group" role="presentation">
                  {heads.get(index)}
                </p>
              ) : null}
              <button
                id={`palette-opt-${rowId(row)}`}
                type="button"
                tabIndex={-1}
                className="palette-item"
                role="option"
                data-index={index}
                aria-selected={index === active}
                data-active={index === active}
                onMouseMove={() => setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => run(row)}
              >
                {row.kind === 'tool' ? (
                  <ToolIcon icon={row.tool.icon} category={row.tool.category} size="sm" />
                ) : row.kind === 'answer' && row.answer.hex ? (
                  <span
                    className="tool-icon palette-swatch"
                    style={{ '--swatch': row.answer.hex } as CSSProperties}
                    aria-hidden="true"
                  />
                ) : (
                  <span className="tool-icon" aria-hidden="true">
                    {row.kind === 'answer' ? <Equal size={16} /> : <Zap size={16} />}
                  </span>
                )}
                {row.kind === 'answer' ? (
                  <span className="palette-item-text">
                    <strong>{answerLine(row.answer)}</strong>
                    <span>
                      {[row.answer.note?.[language], ...row.answer.also.map((line) => answerForm(line, language))]
                        .filter(Boolean)
                        .join(', ') || L('Press Enter to copy it', 'कॉपी करने के लिए Enter दबाएँ')}
                    </span>
                  </span>
                ) : (
                  <span className="palette-item-text">
                    <strong>
                      {row.kind === 'tool'
                        ? toolText(language, row.tool).title
                        : actionText(language, row.action).label}
                    </strong>
                    <span>
                      {row.kind === 'tool' ? toolText(language, row.tool).blurb : actionText(language, row.action).hint}
                    </span>
                  </span>
                )}
                {row.kind === 'answer' ? (
                  <span className="palette-copy">
                    <Copy size={15} aria-hidden="true" />
                    {L('Copy', 'कॉपी करें')}
                  </span>
                ) : (
                  <span className="palette-item-meta">
                    {row.kind === 'tool' ? <OfflineMark toolId={row.tool.id} small /> : null}
                    {row.kind === 'tool' ? t(`category.${row.tool.category}`) : null}
                  </span>
                )}
                <CornerDownLeft size={15} className="palette-enter" aria-hidden="true" />
              </button>
            </div>
          ))}
          {more ? (
            <button
              id="palette-opt-all"
              type="button"
              tabIndex={-1}
              className="palette-item palette-all"
              role="option"
              data-index={rows.length}
              aria-selected={active === rows.length}
              data-active={active === rows.length}
              onMouseMove={() => setActive(rows.length)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={follow}
            >
              {lead?.label}
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className="palette-foot" aria-hidden="true">
          <span>
            <kbd>
              <ArrowUp size={11} />
            </kbd>
            <kbd>
              <ArrowDown size={11} />
            </kbd>
            {t('palette.navigate')}
          </span>
          <span>
            <kbd>
              <CornerDownLeft size={11} />
            </kbd>
            {t('palette.open')}
          </span>
          <span>
            <kbd>Esc</kbd>
            {t('palette.close')}
          </span>
        </div>
      </div>
    </div>
  )
}
