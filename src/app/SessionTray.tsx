import { useCallback, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { ChevronDown, Files, X } from 'lucide-react'
import { passScreen, setHandoff } from '../lib/handoff'
import { payloadFor, toolsForFiles } from '../lib/fileRoutes'
import { toolText } from '../lib/hiTools'
import { peekHomeInput, subscribeHomeInput } from '../lib/homeStage'
import { useI18n } from '../lib/i18n'
import { heldInMemory } from '../lib/unsaved'
import { useRemoval } from '../lib/useRemoval'
import type { ToolMeta } from '../registry'
import { SessionTrayContext, useSessionTray, type TrayItem } from './useSessionTray'
import './sessionTray.css'

type Item = TrayItem

const MAX_FILES = 24
const MAX_BYTES = 80 * 1024 * 1024

function sameFile(a: File, b: File): boolean {
  return a.name === b.name && a.size === b.size && a.lastModified === b.lastModified
}

export function SessionTrayProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([])
  const [full, setFull] = useState(false)
  const takeOut = useRemoval()
  const navigate = useNavigate()
  const location = useLocation()
  const replaced = useNavigationType() === 'REPLACE'

  useEffect(() => heldInMemory(() => items.length > 0), [items])

  // Before the new screen's own effects, which is where a tool takes what was sent to it.
  useLayoutEffect(() => passScreen(replaced), [location.key, replaced])

  const add = useCallback((files: File[]) => {
    setItems((current) => {
      const next = [...current]
      let skipped = false
      for (const file of files) {
        if (next.some((item) => sameFile(item.file, file))) continue
        const bytes = next.reduce((sum, item) => sum + item.file.size, 0) + file.size
        if (next.length >= MAX_FILES || bytes > MAX_BYTES) {
          skipped = true
          continue
        }
        next.push({ id: crypto.randomUUID(), file })
      }
      setFull(skipped)
      return next
    })
  }, [])

  const remove = useCallback(
    (id: string) => {
      const gone = items.find((item) => item.id === id)
      if (!gone) return
      takeOut(
        items,
        setItems,
        items.filter((item) => item !== gone),
        { name: gone.file.name },
      )
    },
    [items, takeOut],
  )

  const clear = useCallback(() => {
    takeOut(items, setItems, [], { restore: () => setFull(full) })
    setFull(false)
  }, [items, full, takeOut])

  const send = useCallback(
    async (tool: ToolMeta) => {
      const files = items.map((item) => item.file)
      if (!files.length) return
      setHandoff({ ...(await payloadFor(tool, files)), from: 'tray' })
      navigate(tool.path)
    },
    [items, navigate],
  )

  const value = useMemo(() => ({ items, full, add, remove, clear, send }), [items, full, add, remove, clear, send])

  return <SessionTrayContext.Provider value={value}>{children}</SessionTrayContext.Provider>
}

/**
 * Files kept for this tab, so the next tool does not ask for them again. One line
 * until it is opened, so that it does not push the page below the first screen.
 */
export function SessionTrayBar() {
  const { items, full, remove, clear, send } = useSessionTray()
  const { language, t } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { pathname } = useLocation()
  const staged = useSyncExternalStore(subscribeHomeInput, peekHomeInput, () => null)
  const [open, setOpen] = useState(false)
  const empty = !items.length
  useEffect(() => {
    if (empty) setOpen(false)
  }, [empty])
  if (empty) return null
  // These two pages are already asking what to do with the same files.
  const asked = !!staged && (pathname === '/' || pathname === '/share')
  const tools = asked ? [] : toolsForFiles(items.map((item) => item.file)).slice(0, 4)
  return (
    <section className="session-tray no-print" aria-label={t('tray.label')}>
      <div className="session-tray-head">
        <button
          type="button"
          className="session-tray-toggle"
          aria-expanded={open}
          aria-controls="session-tray-more"
          onClick={() => setOpen(!open)}
        >
          <Files size={16} aria-hidden="true" />
          <span>
            {items.length === 1
              ? items[0].file.name
              : L(`${items.length} files in this tab`, `इस टैब में ${items.length} फ़ाइलें`)}
          </span>
          <ChevronDown size={15} aria-hidden="true" data-flip={open} />
        </button>
        <button type="button" className="btn-ghost" onClick={clear} aria-label={t('tray.clear')}>
          {t('home.clear')}
        </button>
      </div>
      <div id="session-tray-more" className="session-tray-more" hidden={!open}>
        <ul className="session-tray-files">
          {items.map((item) => (
            <li key={item.id}>
              <span>{item.file.name}</span>
              <button
                type="button"
                className="icon-btn"
                aria-label={`${t('tray.remove')} ${item.file.name}`}
                onClick={() => remove(item.id)}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        {tools.length ? (
          <div className="row">
            {tools.map((tool) => (
              <button key={tool.id} type="button" className="btn btn-sm" onClick={() => void send(tool)}>
                {toolText(language, tool).title}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {full ? (
        <p className="hint" role="status">
          {L(
            'Not every file fits. There is room for 24 files or 80 MB, whichever comes first.',
            'सब फ़ाइलें नहीं आईं। यहाँ ज़्यादा से ज़्यादा 24 फ़ाइलें या 80 MB रह सकती हैं।',
          )}
        </p>
      ) : null}
    </section>
  )
}
