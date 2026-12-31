import { lazy, Suspense, useCallback, useEffect, useState, useSyncExternalStore, type ComponentType } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Keyboard, Menu, PanelLeftOpen, Search, Settings, X } from 'lucide-react'
import { Announcer } from './Announcer'
import { BackToTop } from './BackToTop'
import { BottomBar } from './BottomBar'
import { CommandPalette } from './CommandPalette'
import { Cheatsheet } from './Cheatsheet'
import { DownloadNameDialog } from '../components/DownloadNameDialog'
import { LanguageSelect } from '../components/LanguageSelect'
import { FeedbackLinks } from './FeedbackLinks'
import { PageDrop } from './PageDrop'
import { PageHead } from './PageHead'
import { StatusBar } from './StatusBar'
import { UpdatedNotice } from './UpdatedNotice'
import { ToolBoundary } from './ToolBoundary'
import { ToolLoading } from './ToolLoading'
import { Logo } from './Brand'
import { Sidebar } from './Sidebar'
import { SiteFooter } from './SiteFooter'
import { ThemeMenu } from './ThemeMenu'
import { useShellKeys } from './useShellKeys'
import { bindCheatsheet } from './useRunAction'
import { toolForPath } from '../registry'
import { jobForPath } from '../lib/jobPages'
import { setHandoff, suggestPath } from '../lib/handoff'
import { stageHomeInput } from '../lib/homeStage'
import { SessionTrayBar } from './SessionTray'
import { useSessionTray } from './useSessionTray'
import { recordVisit } from '../lib/prefs'
import { toolVisit, watchRun } from '../lib/pipelineRun'
import { watchForOldResults } from '../lib/resultKeeper'
import { watchToolLinks } from '../lib/toolPrefetch'
import { useMedia } from '../lib/useMedia'
import { useSingleKeys } from '../lib/singleKeys'
import { writesCode } from '../lib/writesCode'
import { useKeepForOffline } from './useKeepForOffline'
import { usePageFocus } from '../lib/usePageFocus'
import { usePageScroll } from '../lib/usePageScroll'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'

const SIDEBAR_KEY = 'bitkit-sidebar'

/** Only for someone who has used Timers, so nobody else downloads it. Without it the page still works. */
const TimerDock = lazy<ComponentType<{ onTimers: boolean }>>(() =>
  import('./TimerDock').then(
    ({ TimerDock }) => ({ default: TimerDock }),
    () => ({ default: () => null }),
  ),
)

function timersSaved(): boolean {
  try {
    return localStorage.getItem('bitkit-timers') !== null
  } catch {
    return false
  }
}

function readSidebarHidden(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === 'hidden'
  } catch {
    return false
  }
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

export function AppShell() {
  const { t, language } = useI18n()
  const location = useLocation()
  const navigate = useNavigate()
  const [sheetOpen, setSheetOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [navOpen, setNavOpen] = useState(false)
  const [sidebarHidden, setSidebarHidden] = useState(readSidebarHidden)
  const visit = useSyncExternalStore(watchRun, toolVisit)
  const singleKeys = useSingleKeys()

  usePageScroll()
  usePageFocus()

  const activeTool = toolForPath(location.pathname)
  const tray = useSessionTray()
  const onTimers = activeTool?.id === 'timers'
  const [usesTimers, setUsesTimers] = useState(timersSaved)
  useEffect(() => {
    if (onTimers) setUsesTimers(true)
  }, [onTimers])
  // The first timer may be set in another tab, which may then be closed.
  useEffect(() => {
    const look = () => setUsesTimers((known) => known || timersSaved())
    window.addEventListener('storage', look)
    return () => window.removeEventListener('storage', look)
  }, [])

  const toggleSidebar = useCallback(() => {
    // On a narrow screen the sidebar is a drawer, so the same key opens that.
    if (window.matchMedia('(max-width: 960px)').matches) {
      setNavOpen((v) => !v)
      return
    }
    setSidebarHidden((hidden) => {
      const next = !hidden
      try {
        localStorage.setItem(SIDEBAR_KEY, next ? 'hidden' : 'shown')
      } catch {
        /* private mode */
      }
      return next
    })
  }, [])

  const chordHint = useShellKeys({
    openPalette: () => setPaletteOpen(true),
    openCheatsheet: () => setSheetOpen(true),
    toggleSidebar,
    closeOverlays: () => setNavOpen(false),
  })

  // Chosen from a search box. The palette closes first, so focus goes back to the page and not to it.
  useEffect(
    () =>
      bindCheatsheet(() => {
        setPaletteOpen(false)
        setSheetOpen(true)
      }),
    [],
  )

  // Track recents and usage for the home page and the palette.
  useEffect(() => {
    if (activeTool) void recordVisit(activeTool.id).catch(() => undefined)
  }, [activeTool])

  useKeepForOffline(activeTool?.id)
  useEffect(watchForOldResults, [])
  useEffect(() => watchToolLinks(), [])

  // The menu is a drawer over the page only on a narrow screen. Widening the
  // window puts it back beside the page, so it must stop blocking it.
  const narrow = useMedia('(max-width: 960px)')
  const drawerOpen = navOpen && narrow
  useEffect(() => {
    if (!narrow) setNavOpen(false)
  }, [narrow])

  // Close the mobile drawer whenever navigation happens, including a tap on the
  // page you are already on.
  useEffect(() => {
    setNavOpen(false)
  }, [location])

  // Files opened with the installed PWA ("Open with BitKit").
  useEffect(() => {
    const queue = window.launchQueue
    if (!queue) return
    queue.setConsumer(async (params) => {
      const files: File[] = []
      for (const handle of params.files ?? []) files.push(await handle.getFile())
      if (!files.length) return
      setHandoff({ files, from: 'os' })
      navigate(suggestPath(files))
    })
  }, [navigate])

  // Pasting anything on Home offers the tools that can use it.
  useEffect(() => {
    if (location.pathname !== '/') return
    const onPaste = (event: ClipboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      const files: File[] = []
      for (const item of event.clipboardData?.items ?? []) {
        if (item.kind === 'file') {
          const file = item.getAsFile()
          if (file) files.push(file)
        }
      }
      const text = event.clipboardData?.getData('text/plain') ?? ''
      if (!files.length && !text.trim()) return
      event.preventDefault()
      tray.add(stageHomeInput(files, text))
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [location.pathname, tray])

  return (
    <div
      className="shell"
      data-sidebar={sidebarHidden ? 'hidden' : 'shown'}
      data-immersive={activeTool?.id === 'live' ? 'true' : 'false'}
      data-single-keys={singleKeys ? 'on' : 'off'}
      data-writes={writesCode(activeTool) ? 'code' : undefined}
    >
      <PageHead pathname={location.pathname} />

      <a className="skip-link" href="#main" inert={drawerOpen}>
        {t('nav.skip')}
      </a>

      {drawerOpen ? (
        // The menu has its own Close button, so this one is for taps only.
        // Pressing it must not take focus, or the menu could not hand it back.
        <button
          type="button"
          className="scrim"
          tabIndex={-1}
          aria-hidden="true"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setNavOpen(false)}
        />
      ) : null}

      <Sidebar open={drawerOpen} activeTool={activeTool} onHide={toggleSidebar} />

      <div className="main-col" inert={drawerOpen}>
        <header className="topbar no-print">
          <button
            type="button"
            className="icon-btn nav-toggle-mobile"
            aria-label={navOpen ? t('nav.closeMenu') : t('nav.openMenu')}
            aria-expanded={navOpen}
            onClick={() => setNavOpen((v) => !v)}
          >
            {navOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
          {sidebarHidden ? (
            <button
              type="button"
              className="icon-btn sidebar-toggle-desktop"
              aria-label={t('nav.showSidebar')}
              title={singleKeys ? `${t('nav.showSidebar')} — [` : t('nav.showSidebar')}
              onClick={toggleSidebar}
            >
              <PanelLeftOpen size={18} aria-hidden="true" />
            </button>
          ) : null}

          <Link className="brand" to="/" aria-label={language === 'hi' ? 'BitKit होम' : 'BitKit home'}>
            <Logo size={28} />
            <span className="brand-name">
              Bit<span>Kit</span>
            </span>
          </Link>

          <button type="button" className="search-trigger" aria-haspopup="dialog" onClick={() => setPaletteOpen(true)}>
            <Search size={16} aria-hidden="true" />
            <span className="search-trigger-long">{t('nav.search')}</span>
            <span className="search-trigger-short">{language === 'hi' ? 'खोजें' : 'Search'}</span>
            <kbd aria-hidden="true">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
          </button>

          <div className="topbar-spacer" />

          {usesTimers ? (
            <Suspense fallback={null}>
              <TimerDock onTimers={onTimers} />
            </Suspense>
          ) : null}

          <button
            type="button"
            className="icon-btn shortcuts-btn"
            onClick={() => setSheetOpen(true)}
            aria-label={t('action.shortcuts')}
            title={singleKeys ? `${t('action.shortcuts')} — ?` : t('action.shortcuts')}
          >
            <Keyboard size={18} aria-hidden="true" />
          </button>

          <LanguageSelect />

          <ThemeMenu />

          <Link
            className="icon-btn"
            to="/settings"
            aria-label={language === 'hi' ? 'डेटा और सेटिंग' : 'Data & settings'}
            title={language === 'hi' ? 'डेटा और सेटिंग' : 'Data & settings'}
            aria-current={activeTool?.id === 'settings' ? 'page' : undefined}
          >
            <Settings size={18} aria-hidden="true" />
          </Link>
        </header>

        <main id="main" className="main">
          <SessionTrayBar />
          <StatusBar />
          <UpdatedNotice />
          <ToolBoundary
            resetKey={location.pathname}
            toolTitle={activeTool?.title ?? 'This page'}
            shownTitle={activeTool ? toolText(language, activeTool).title : language === 'hi' ? 'यह पेज' : undefined}
          >
            <Suspense fallback={<ToolLoading tool={activeTool} job={jobForPath(location.pathname)} />}>
              <Outlet key={visit} />
            </Suspense>
          </ToolBoundary>
          <FeedbackLinks tool={activeTool} />
        </main>
        <SiteFooter />
        {activeTool?.id === 'live' ? null : <BackToTop />}
        {activeTool?.category === 'Games' || activeTool?.id === 'live' ? null : (
          <BottomBar onSearch={() => setPaletteOpen(true)} />
        )}
      </div>

      {chordHint ? (
        <div className="chord-hint no-print" role="status" aria-live="polite">
          <kbd>{chordHint}</kbd>
          <span>{language === 'hi' ? 'अगली कुंजी का इंतज़ार…' : 'waiting for the next key…'}</span>
        </div>
      ) : null}

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <Cheatsheet open={sheetOpen} onClose={() => setSheetOpen(false)} />
      <DownloadNameDialog />
      <PageDrop tool={activeTool} />
      <Announcer />
    </div>
  )
}
