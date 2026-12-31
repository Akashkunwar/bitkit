import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  ChevronDown,
  History,
  LayoutGrid,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  WifiOff,
  Zap,
} from 'lucide-react'
import { MOVED_CATEGORIES } from '../catalog/moved'
import { ToolIcon } from '../components/ToolIcon'
import { getPref } from '../lib/db'
import { useHiddenCategories } from '../lib/hiddenCategories'
import { toolText } from '../lib/hiTools'
import { clearHomeInput, peekHomeInput, stageHomeInput, subscribeHomeInput } from '../lib/homeStage'
import { useI18n } from '../lib/i18n'
import { isNewTool } from '../lib/newTool'
import { registerDropTarget } from '../lib/pageDrop'
import { readUsage, sortByUsage, type Usage } from '../lib/prefs'
import { keepsResults } from '../lib/resultKeeper'
import { arrange, useFolders, useNicknames, useNumberKeys } from '../lib/myTools'
import { usePins } from '../lib/usePins'
import {
  CATEGORIES,
  CATEGORY_META,
  categoryTools,
  getTool,
  popularTools,
  GAME_COUNT,
  shownTools,
  TOOL_COUNT,
  type ToolCategory,
  type ToolMeta,
} from '../registry'
import { CategoryNav } from './CategoryNav'
import { Finder } from './Finder'
import { searchEverything } from './searchEverything'
import { SearchResults } from './SearchResults'
import { BackupReminder } from './BackupReminder'
import { SmartDrop } from './SmartDrop'
import { StarterSets } from './StarterSets'
import { ToolGrid } from './ToolCard'
import './pins.css'
import { useRunAction } from './useRunAction'
import { askedPreset } from '../lib/askedSize'
import { setPreset } from '../lib/actions'
import { useSearchHelp } from './useSearchHelp'
import { useSearchText } from './useSearchText'
import { useSessionTray } from './useSessionTray'

/** Each category shows its best known tools here; its own page lists them all. */
const PREVIEW = 6

const COUNTS = { tools: TOOL_COUNT - GAME_COUNT, games: GAME_COUNT }

/** Kept while the tab is open, so Back from a new tool finds the list as it was left. */
let newIsOpen = false

const isCategory = (value: string | null): value is ToolCategory => (CATEGORIES as (string | null)[]).includes(value)

type SectionProps = {
  id: string
  title: string
  icon?: ReactNode
  blurb?: string
  count?: number
  /** Turns the title into a link to the full list. */
  to?: string
  children: ReactNode
}

function Section({ id, title, icon, blurb, count, to, children }: SectionProps) {
  return (
    <section className="home-section" id={id} aria-labelledby={`${id}-title`}>
      <div className="home-section-head">
        {icon}
        <div>
          <h2 id={`${id}-title`}>{to ? <Link to={to}>{title}</Link> : title}</h2>
          {blurb ? <p>{blurb}</p> : null}
        </div>
        {count ? <span className="home-section-count">{count}</span> : null}
      </div>
      {children}
    </section>
  )
}

function NewTools({ list }: { list: ToolMeta[] }) {
  const { t, language } = useI18n()
  const [open, setOpen] = useState(newIsOpen)
  return (
    <Section
      id="home-new"
      title={t('home.new')}
      count={list.length}
      icon={
        <span className="tool-icon" aria-hidden="true">
          <Sparkles size={17} />
        </span>
      }
    >
      <ToolGrid id="home-new-grid" tools={open ? list : list.slice(0, PREVIEW)} showTag />
      <div className="home-more">
        {list.length > PREVIEW ? (
          <button
            type="button"
            className="btn btn-sm"
            aria-expanded={open}
            aria-controls="home-new-grid"
            onClick={() => {
              newIsOpen = !open
              setOpen(!open)
            }}
          >
            {open ? t('home.showFewer') : t('home.showAll', { count: list.length })}
            <ChevronDown size={15} aria-hidden="true" data-flip={open} />
          </button>
        ) : null}
        <Link className="btn btn-sm" to="/whats-new">
          {language === 'hi' ? 'सभी बदलाव, तारीख़ के साथ' : 'All changes, by date'}
        </Link>
      </div>
    </Section>
  )
}

function CategoryPreview({ category }: { category: ToolCategory }) {
  const { t, language } = useI18n()
  const list = categoryTools(category)
  const { icon, path } = CATEGORY_META[category]
  const name = t(`category.${category}`)
  return (
    <Section
      id={`cat-${category.toLowerCase()}`}
      title={name}
      blurb={t(`categoryBlurb.${category}`)}
      count={list.length}
      to={path}
      icon={<ToolIcon icon={icon} category={category} />}
    >
      <ToolGrid tools={list.slice(0, PREVIEW)} />
      {list.length > PREVIEW ? (
        <Link className="see-all" to={path}>
          {language === 'hi'
            ? `सभी ${list.length} ${t(`categoryMany.${category}`)} देखें`
            : `See all ${list.length} ${t(`categoryMany.${category}`)}`}
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      ) : null}
    </Section>
  )
}

const known = (ids: string[]) => ids.map(getTool).filter((tool): tool is ToolMeta => !!tool)

function Browse() {
  const { t, language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { pins } = usePins()
  const pinned = arrange(pins, useFolders())
  const numbered = useNumberKeys()
  const numberMark = (tool: ToolMeta) => {
    const number = pinned.order.indexOf(tool.id) + 1
    return numbered && number <= 9 ? <kbd className="pin-number">{number}</kbd> : null
  }
  const [recents, setRecents] = useState<string[]>([])
  const [usage, setUsage] = useState<Usage>({})

  useEffect(() => {
    void (async () => {
      const [ids, counts] = await Promise.all([getPref<string[]>('recents', []), readUsage()])
      setRecents(ids)
      setUsage(counts)
    })()
  }, [])

  const hidden = useHiddenCategories()
  const all = shownTools(hidden)
  const mostUsed = useMemo(
    () =>
      sortByUsage(all, usage)
        .filter((tool) => usage[tool.id]?.count)
        .slice(0, 6),
    [all, usage],
  )
  const recentTools = known(recents)
    .filter((tool) => !pins.includes(tool.id) && !hidden.has(tool.category))
    .slice(0, 6)
  const newTools = all.filter((tool) => isNewTool(tool))
  const popular = popularTools().filter((tool) => !hidden.has(tool.category))

  return (
    <>
      {pins.length ? (
        <Section id="home-pinned" title={t('home.pinned')}>
          {pinned.loose.length ? <ToolGrid tools={known(pinned.loose)} showTag marks={numberMark} /> : null}
          {pinned.folders.map((folder) =>
            folder.tools.length ? (
              <div key={folder.id} className="home-folder" role="group" aria-label={folder.name}>
                <h3 className="pin-folder-name">{folder.name}</h3>
                <ToolGrid tools={known(folder.tools)} showTag marks={numberMark} />
              </div>
            ) : null,
          )}
          <div className="home-more">
            <Link className="btn btn-sm" to="/my-tools">
              {L('Arrange and share', 'क्रम बदलें और शेयर करें')}
            </Link>
          </div>
        </Section>
      ) : null}

      {recentTools.length || keepsResults() ? (
        <Section id="home-recent" title={t('home.recent')}>
          <div className="chip-row">
            {recentTools.map((tool) => {
              const Icon = tool.icon
              return (
                <Link key={tool.id} className="chip" to={tool.path}>
                  <Icon size={14} aria-hidden="true" />
                  {toolText(language, tool).title}
                </Link>
              )
            })}
            {keepsResults() ? (
              <Link className="chip" to="/recent-results">
                <History size={14} aria-hidden="true" />
                {L('Recent results', 'हाल के नतीजे')}
              </Link>
            ) : null}
          </div>
        </Section>
      ) : null}

      {mostUsed.length >= 3 ? (
        <Section id="home-most-used" title={t('home.mostUsed')}>
          <ToolGrid tools={mostUsed} showTag />
        </Section>
      ) : null}

      <StarterSets />

      {popular.length ? (
        <Section
          id="home-popular"
          title={L('Popular', 'लोकप्रिय')}
          icon={
            <span className="tool-icon" aria-hidden="true">
              <TrendingUp size={17} />
            </span>
          }
        >
          <ToolGrid tools={popular} showTag />
        </Section>
      ) : null}

      {newTools.length ? <NewTools list={newTools} /> : null}

      {CATEGORIES.filter((category) => !hidden.has(category)).map((category) => (
        <CategoryPreview key={category} category={category} />
      ))}
      {hidden.size ? (
        <p className="search-note">
          {L(
            `${hidden.size} ${hidden.size === 1 ? 'category is' : 'categories are'} hidden. `,
            `${hidden.size} श्रेणियाँ छिपी हैं। `,
          )}
          <Link to="/settings#categories">{L('Choose what to show', 'चुनें कि क्या दिखे')}</Link>
        </p>
      ) : null}
    </>
  )
}

export function Home() {
  const [params] = useSearchParams()
  const { t } = useI18n()
  const tray = useSessionTray()
  const { text, setText, keep } = useSearchText()
  const { run, copyAnswer, message, hush } = useRunAction()
  useEffect(hush, [hush, text])
  const help = useSearchHelp(!!text.trim())
  const nicknames = useNicknames()
  const hidden = useHiddenCategories()
  const noGames = hidden.has('Games')
  const navigate = useNavigate()
  const { key } = useLocation()
  const arrival = useNavigationType()
  const root = useRef<HTMLDivElement>(null)

  // Coming Home by a link starts afresh. Back returns to the file or paste that was being looked at.
  useLayoutEffect(() => {
    if (arrival === 'PUSH') clearHomeInput()
  }, [arrival, key])

  // A paste or a drop takes over from a search.
  useEffect(
    () =>
      subscribeHomeInput(() => {
        if (peekHomeInput()) setText('')
      }),
    [setText],
  )

  // A file can be dropped anywhere here, also over the search results.
  const take = useRef((files: File[]) => tray.add(files))
  take.current = (files) => tray.add(stageHomeInput(files))
  useEffect(
    () => registerDropTarget({ element: () => root.current, accept: '*/*', take: (files) => take.current(files) }),
    [],
  )

  // The address categories had before they were pages.
  const asked = params.get('category')
  const category = asked && (MOVED_CATEGORIES[asked] ?? asked)
  if (isCategory(category)) return <Navigate to={CATEGORY_META[category].path} replace />

  return (
    <div className="home" ref={root}>
      <section className="hero">
        <span className="hero-badge">
          <ShieldCheck size={15} aria-hidden="true" />
          {t('home.badge')}
        </span>
        <h1>
          {t('home.title').replace(t('home.titleAccent'), '')}
          <br />
          <span>{t('home.titleAccent')}</span>
        </h1>
        <p>{t(noGames ? 'home.ledeNoGames' : 'home.lede', COUNTS)}</p>

        <Finder
          text={text}
          setText={setText}
          keep={keep}
          label={t(noGames ? 'home.searchNoGames' : 'home.searchPlaceholder')}
          placeholder={t(noGames ? 'home.searchNoGames' : 'home.searchPlaceholder')}
          onEnter={() => {
            const [first] = searchEverything(text, { help, nicknames, hidden }).rows
            if (first?.kind === 'answer') void copyAnswer(first.answer)
            else if (first?.kind === 'action') void run(first.action)
            else if (first) {
              const preset = askedPreset(first.tool.id, text)
              if (preset) setPreset(first.tool.id, preset)
              navigate(first.tool.path)
            }
          }}
          readsPastes
        />

        {/* On a small phone these would push the results off the first screen. */}
        {text.trim() ? null : (
          <ul className="hero-stats">
            <li>
              <LayoutGrid size={15} aria-hidden="true" />
              {t(noGames ? 'home.statNoGames' : 'home.statTools', COUNTS)}
            </li>
            <li>
              <WifiOff size={15} aria-hidden="true" />
              {t('home.statOffline')}
            </li>
            <li>
              <Zap size={15} aria-hidden="true" />
              {t('home.statFree')}
            </li>
          </ul>
        )}
      </section>

      {text.trim() ? null : (
        <>
          <BackupReminder />
          <SmartDrop />
        </>
      )}

      <CategoryNav text={text} />

      {text.trim() ? (
        <SearchResults text={text} onSearch={setText} onRun={(action) => void run(action)} message={message} />
      ) : (
        <Browse />
      )}

      <footer className="home-foot">
        <ShieldCheck size={18} aria-hidden="true" />
        <p>
          {t('home.footer')} <Link to="/privacy">{t('home.howItWorks')}</Link>.
        </p>
      </footer>
    </div>
  )
}
