import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  ChevronRight,
  House,
  Languages,
  LayoutGrid,
  ListFilter,
  PanelLeftClose,
  Settings,
  ShieldCheck,
  Star,
  Waypoints,
  X,
} from 'lucide-react'
import { Logo } from './Brand'
import {
  CATEGORIES,
  CATEGORY_META,
  categoryTools,
  findTools,
  getTool,
  shownTools,
  type ToolCategory,
  type ToolMeta,
} from '../registry'
import { LanguageSelect } from '../components/LanguageSelect'
import { OfflineMark } from '../components/OfflineMark'
import { arrowThrough } from '../lib/gridKeys'
import { arrange, useFolders, useNumberKeys } from '../lib/myTools'
import { usePins } from '../lib/usePins'
import { useI18n } from '../lib/i18n'
import { useSingleKeys } from '../lib/singleKeys'
import { toolText } from '../lib/hiTools'
import { useHiddenCategories } from '../lib/hiddenCategories'
import { isNewTool } from '../lib/newTool'
import './pins.css'
import './sidebar.css'

const OPEN_SECTIONS_KEY = 'bitkit-open-sections'

function readOpenSections(): string[] | null {
  try {
    const raw = localStorage.getItem(OPEN_SECTIONS_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : null
  } catch {
    return null
  }
}

function writeOpenSections(value: string[]): void {
  try {
    localStorage.setItem(OPEN_SECTIONS_KEY, JSON.stringify(value))
  } catch {
    /* private mode */
  }
}

type Props = {
  open: boolean
  activeTool?: ToolMeta
  onHide: () => void
}

/** `number` is the key that opens a pinned tool. */
function ToolLink({ tool, number }: { tool: ToolMeta; number?: number }) {
  const Icon = tool.icon
  const { t, language } = useI18n()
  const copy = toolText(language, tool)
  return (
    <NavLink className="rail-link" to={tool.path} title={copy.blurb}>
      <Icon size={16} aria-hidden="true" />
      <span className="rail-label">{copy.title}</span>
      <OfflineMark toolId={tool.id} small />
      {!number && isNewTool(tool) ? <span className="rail-new">{t('nav.new')}</span> : null}
      {number ? <kbd className="rail-number">{number}</kbd> : tool.shortcut ? <kbd>{tool.shortcut}</kbd> : null}
    </NavLink>
  )
}

/** The colour and icon in front of a group's name. */
function CategoryMark({ category }: { category: ToolCategory }) {
  const { icon: Icon, color } = CATEGORY_META[category]
  return (
    <span className="rail-cat-icon" style={{ '--cat': color } as CSSProperties}>
      <Icon size={12} aria-hidden="true" />
    </span>
  )
}

/** The rows that match the filter, in their groups, with the best match on top. */
function Matches({ found }: { found: ToolMeta[] }) {
  const { t } = useI18n()
  return [...new Set(found.map((tool) => tool.category))].map((category) => (
    <section key={category} className="rail-section" aria-labelledby={`rail-found-${category.toLowerCase()}`}>
      <p className="rail-heading" id={`rail-found-${category.toLowerCase()}`}>
        <CategoryMark category={category} />
        {t(`category.${category}`)}
      </p>
      {found
        .filter((tool) => tool.category === category)
        .map((tool) => (
          <ToolLink key={tool.id} tool={tool} />
        ))}
    </section>
  ))
}

/**
 * The navigation rail. Only the section you are in starts open, so the list
 * stays short enough to scan; the open set is remembered per device.
 */
export function Sidebar({ open, activeTool, onHide }: Props) {
  const { t, language } = useI18n()
  const singleKeys = useSingleKeys()
  const { pins } = usePins()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const hidden = useHiddenCategories()
  const shelves = CATEGORIES.filter((category) => !hidden.has(category))
  const [filter, setFilter] = useState('')
  const filterRef = useRef<HTMLInputElement>(null)
  const asked = filter.trim()
  const found = useMemo(() => (asked ? findTools(asked, shownTools(hidden)).tools : null), [asked, hidden])
  /** The category being looked at, through one of its tools or its own page. */
  const here = activeTool?.category ?? CATEGORIES.find((category) => CATEGORY_META[category].path === pathname)
  const [expanded, setExpanded] = useState<string[]>(() => readOpenSections() ?? [here ?? shelves[0] ?? CATEGORIES[0]])

  // Arriving on a page opens its section, so the current page is visible.
  useEffect(() => {
    if (!here) return
    setExpanded((current) => (current.includes(here) ? current : [...current, here]))
  }, [here])

  // Games alone is 64 entries, so bring the current page into view in the rail
  // (only the rail scrolls; the page itself never jumps).
  const railRef = useRef<HTMLElement>(null)
  const revealedRef = useRef<string | null>(null)
  useEffect(() => {
    // The filter shows other rows. The page is looked up once they are gone.
    if (found) return
    const rail = railRef.current
    const link = rail?.querySelector<HTMLElement>('.rail-link[aria-current="page"]')
    // Once per page: opening or closing other sections must not yank the rail.
    if (!rail || !link || !here || revealedRef.current === pathname) return
    revealedRef.current = pathname
    const top = link.offsetTop - rail.offsetTop
    if (top < rail.scrollTop || top + link.offsetHeight > rail.scrollTop + rail.clientHeight) {
      rail.scrollTop = Math.max(0, top - rail.clientHeight / 3)
    }
  }, [here, pathname, expanded, found])

  const toggleSection = useCallback((category: ToolCategory) => {
    setExpanded((current) => {
      const next = current.includes(category) ? current.filter((c) => c !== category) : [...current, category]
      writeOpenSections(next)
      return next
    })
  }, [])

  const { loose, folders, order } = arrange(pins, useFolders())
  const numbered = useNumberKeys() && !activeTool
  const pinnedLink = (id: string) => {
    const tool = getTool(id)
    const number = order.indexOf(id) + 1
    return tool ? <ToolLink key={id} tool={tool} number={numbered && number <= 9 ? number : undefined} /> : null
  }

  const onFilterKey = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter also accepts a word in a Hindi or Japanese keyboard's own list.
    if (event.nativeEvent.isComposing || !asked) return
    if (event.key === 'Enter' && found?.[0]) {
      event.preventDefault()
      setFilter('')
      navigate(found[0].path)
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      railRef.current?.querySelector<HTMLElement>('.rail-link')?.focus()
    } else if (event.key === 'Escape') {
      // Only the filter, not the whole menu.
      event.preventDefault()
      event.stopPropagation()
      setFilter('')
    }
  }

  // The drawer takes focus when it opens and hands it back to the menu button
  // when it closes, so keyboard and screen-reader users are not left behind it.
  const asideRef = useRef<HTMLElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (open) {
      closeRef.current?.focus()
      return
    }
    if (asideRef.current?.contains(document.activeElement)) {
      document.querySelector<HTMLElement>('.nav-toggle-mobile')?.focus()
    }
  }, [open])

  return (
    <aside
      ref={asideRef}
      className="sidebar no-print"
      data-open={open}
      // As a drawer it covers the page, which AppShell makes inert meanwhile.
      role={open ? 'dialog' : undefined}
      aria-modal={open || undefined}
      aria-label={t('nav.tools')}
    >
      <div className="sidebar-head">
        <NavLink className="brand" to="/" aria-label={language === 'hi' ? 'BitKit होम' : 'BitKit home'}>
          <Logo size={30} />
          <span className="brand-name">
            Bit<span>Kit</span>
          </span>
        </NavLink>
        <button
          ref={closeRef}
          type="button"
          className="icon-btn icon-btn-sm btn-ghost sidebar-toggle-desktop"
          aria-label={open ? t('nav.closeMenu') : t('nav.hideSidebar')}
          title={open ? t('nav.closeMenu') : singleKeys ? `${t('nav.hideSidebar')} ([)` : t('nav.hideSidebar')}
          onClick={onHide}
        >
          {open ? <X size={18} aria-hidden="true" /> : <PanelLeftClose size={17} aria-hidden="true" />}
        </button>
      </div>

      <div className="rail-filter">
        <ListFilter size={15} aria-hidden="true" />
        <input
          ref={filterRef}
          type="search"
          value={filter}
          aria-label={L('Filter the tools in this menu', 'इस मेन्यू के उपकरण छाँटें')}
          placeholder={L('Filter tools', 'उपकरण छाँटें')}
          enterKeyHint="go"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(event) => setFilter(event.target.value)}
          onKeyDown={onFilterKey}
        />
        {filter ? (
          <button
            type="button"
            aria-label={L('Clear the filter', 'छँटाई हटाएँ')}
            onClick={() => {
              setFilter('')
              filterRef.current?.focus()
            }}
          >
            <X size={15} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <p className="visually-hidden" role="status">
        {found
          ? found.length
            ? L(
                `${found.length} ${found.length === 1 ? 'tool' : 'tools'} in the menu`,
                `मेन्यू में ${found.length} उपकरण`,
              )
            : L('No tool matches', 'कोई उपकरण नहीं मिला')
          : null}
      </p>

      <nav
        ref={railRef}
        className="rail"
        aria-label={t('nav.tools')}
        data-filtered={!!found || undefined}
        onKeyDown={(event) => found && arrowThrough(event, '.rail-link', () => filterRef.current)}
      >
        {found ? (
          found.length ? (
            <Matches found={found} />
          ) : (
            <p className="rail-none">
              {L(`Nothing matches “${asked}”.`, `“${asked}” से कुछ नहीं मिला।`)}
              {hidden.size ? (
                <>
                  {' '}
                  {L('Some categories are hidden. ', 'कुछ श्रेणियाँ छिपी हैं। ')}
                  <NavLink to="/settings#categories">{L('Choose what to show', 'चुनें कि क्या दिखे')}</NavLink>
                </>
              ) : null}
            </p>
          )
        ) : (
          <>
            <NavLink className="rail-link" to="/" end>
              <House size={16} aria-hidden="true" />
              <span className="rail-label">{t('nav.home')}</span>
              <kbd>G H</kbd>
            </NavLink>
            <NavLink className="rail-link" to="/pipelines">
              <Waypoints size={16} aria-hidden="true" />
              <span className="rail-label">{language === 'hi' ? 'पाइपलाइन' : 'Pipelines'}</span>
              <kbd>G 9 P</kbd>
            </NavLink>
            <NavLink className="rail-link" to="/settings">
              <Settings size={16} aria-hidden="true" />
              <span className="rail-label">{L('Data & settings', 'डेटा और सेटिंग')}</span>
              <kbd>G 9 D</kbd>
            </NavLink>

            {pins.length ? (
              <section className="rail-section" aria-labelledby="rail-pinned">
                <p className="rail-heading" id="rail-pinned">
                  <span className="rail-cat-icon" style={{ '--cat': 'var(--warn)' } as CSSProperties}>
                    <Star size={12} aria-hidden="true" />
                  </span>
                  {t('nav.pinned')}
                  <NavLink className="rail-arrange" to="/my-tools">
                    {language === 'hi' ? 'क्रम बदलें' : 'Arrange'}
                  </NavLink>
                </p>
                {loose.map(pinnedLink)}
                {folders.map((folder) =>
                  folder.tools.length ? (
                    <div key={folder.id} role="group" aria-label={folder.name}>
                      <p className="rail-folder">{folder.name}</p>
                      {folder.tools.map(pinnedLink)}
                    </div>
                  ) : null,
                )}
              </section>
            ) : null}

            {shelves.map((category) => {
              const list = categoryTools(category)
              if (!list.length) return null
              const isOpen = expanded.includes(category)
              const id = `rail-${category.toLowerCase()}`
              const meta = CATEGORY_META[category]
              return (
                <section key={category} className="rail-section">
                  <button
                    type="button"
                    className="rail-heading rail-toggle"
                    aria-expanded={isOpen}
                    // A closed list is not in the page, and an address to nothing helps nobody.
                    aria-controls={isOpen ? id : undefined}
                    onClick={() => toggleSection(category)}
                  >
                    <CategoryMark category={category} />
                    {t(`category.${category}`)}
                    <span className="rail-count">{list.length}</span>
                    <span className="rail-caret" aria-hidden="true" data-open={isOpen}>
                      <ChevronRight size={14} />
                    </span>
                  </button>
                  {isOpen ? (
                    <div id={id} className="rail-section">
                      <NavLink className="rail-link rail-all" to={meta.path}>
                        <LayoutGrid size={16} aria-hidden="true" />
                        <span className="rail-label">{language === 'hi' ? 'सभी एक पेज पर' : 'All on one page'}</span>
                        <span className="visually-hidden">: {t(`category.${category}`)}</span>
                      </NavLink>
                      {list.map((tool) => (
                        <ToolLink key={tool.id} tool={tool} />
                      ))}
                    </div>
                  ) : null}
                </section>
              )
            })}
          </>
        )}
      </nav>

      <label className="rail-lang">
        <Languages size={16} aria-hidden="true" />
        <span>{language === 'hi' ? 'भाषा (Language)' : 'Language'}</span>
        <LanguageSelect labelled />
      </label>

      <div className="rail-foot">
        <NavLink className="rail-foot-link" to="/privacy">
          {t('nav.privacy')}
        </NavLink>
        <span
          className="rail-badge"
          title={
            language === 'hi'
              ? 'आपकी फ़ाइलें इसी ब्राउज़र में खुलती हैं। कुछ टूल दूसरी साइटों से जुड़ते हैं; सूची निजता पेज पर है।'
              : 'Your files are opened in this browser. A few tools connect to other sites, listed under Privacy.'
          }
        >
          <ShieldCheck size={13} aria-hidden="true" />
          {t('nav.onDevice')}
        </span>
      </div>
    </aside>
  )
}
