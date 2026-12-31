import '../../../gameStyles'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  Award,
  ChartNoAxesCombined,
  CircleHelp,
  Gamepad2,
  History,
  Maximize2,
  Medal,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  TrendingUp,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { ToolLayout } from '../../../components/ToolLayout'
import type { HowTo } from '../../../lib/games/howto/types'
import { BADGES, type Badge, type OverallBadge } from '../../../lib/games/badges'
import { padHelp } from '../../../lib/games/gamepad'
import { hudWord } from '../../../lib/games/hudWords'
import { gameKind, gameRoot, levelName } from '../../../lib/games/roster'
import { shareText, type ShareText } from '../../../lib/games/share'
import { countsWins } from '../../../lib/games/topTen'
import { scoredRuns } from '../../../lib/games/history'
import { stageShape } from '../../../lib/games/frame'
import type { GameResult, GameStats } from '../../../lib/games/stats'
import { toolText } from '../../../lib/hiTools'
import { useI18n } from '../../../lib/i18n'
import { toolForPath } from '../../../registry'
import { answerAsk } from './askFirst'
import { award } from './awards'
import { useKeepAwake } from './awake'
import { BadgesDialog } from './Badges'
import { prefersReducedMotion } from './canvas'
import { canLockSideways, useFullscreen } from './fullscreen'
import { useGamePrefs } from './gamePrefs'
import { GameDialog } from './GameDialog'
import { GameSettingsDialog } from './GameSettings'
import { HowToPlay } from './HowToPlay'
import { isTypingTarget, useKeyHold } from './input'
import { SHORT_LANDSCAPE, useFrameMetrics } from './metrics'
import { ClearBest, HistoryDialog, ResultHistory, type ClearScores } from './ResultHistory'
import type { SavedGame } from './saved'
import { ShareResult } from './ShareResult'
import { sfx, unlockAudio, useMuted } from './sound'
import { loadStats, useGameStats } from './stats'
import { beats, readBest, useBest, write, type BestMode } from './store'
import { TopTenButton, TopTenDialog } from './TopTen'
import { TurnHint } from './TurnHint'
import { useGamepad } from './useGamepad'
import { topTicket, useTopTen } from './useTopTen'
import './awards.css'

export type Phase = 'ready' | 'playing' | 'paused' | 'over' | 'won'

export type HudItem = { label: string; value: ReactNode; tone?: 'accent' | 'danger' | 'muted' }

/** Stage heights in pixels: under the first the result card drops its extras, under the second the score too. */
const LOW_STAGE = 430
const LOWEST_STAGE = 300

type Panel = 'help' | 'settings' | 'history' | 'top' | 'badges'

type Props = {
  /** Storage key for the best score and settings. Use the registry id. */
  id: string
  title: string
  lede: string
  phase: Phase
  /** Current score, recorded as a best when the run ends. */
  score?: number
  /** 'high' keeps the largest score, 'low' the smallest winning one (times, moves). */
  bestMode?: BestMode
  formatScore?: (value: number) => string
  bestLabel?: string
  hud?: HudItem[]
  /** Leaves the ready screen. Omit for games that start immediately. */
  onStart?: () => void
  /** A fresh game. Called from the HUD, the result screen, and R. */
  onRestart: () => void
  /** Supply both to allow pausing with P, Escape, or the pause button. */
  onPause?: () => void
  onResume?: () => void
  intro?: ReactNode
  /** Keyboard help as [keys, what it does]. */
  help?: Array<[string, string]>
  overTitle?: string
  wonTitle?: string
  /** Extra line on the result screen, such as why the run ended. */
  message?: ReactNode
  /** Board games show the result as a banner so the final position stays visible. */
  result?: 'overlay' | 'banner'
  /** Settings row (difficulty, mode) above the stage. */
  toolbar?: ReactNode
  /** Side panel such as the next piece. */
  aside?: ReactNode
  /** Touch controls; shown on touch screens. */
  pad?: ReactNode
  /** Always show the touch controls, for games played by tapping buttons. */
  padAlways?: boolean
  footer?: ReactNode
  /** Logical size of a canvas stage, used to keep its aspect ratio. */
  stageWidth?: number
  stageHeight?: number
  /** Widest the stage may grow, in CSS pixels. */
  maxWidth?: number
  /** An unfinished game from `useSavedGame`. The shell offers to carry it on. */
  saved?: SavedGame
  /** What "Copy result" says beyond the title and score: the level, a line or two, an emoji grid. */
  share?: () => Partial<Omit<ShareText, 'title' | 'url'>>
  /**
   * How a finished game is filed for the statistics page. Worked out from the
   * phase when left out. Use 'none' for two players on one device, and null to
   * file nothing, such as when a won game is being played on.
   */
  outcome?: GameResult | null
  /** False when the running score is not a result yet, so leaving early must not record it as a best. */
  scoreCounts?: boolean
  /** A run that must not set a best, such as one started from a later stage. The words say why. */
  practice?: string
  /** For a game that keeps its bests itself: clears the one on show and returns how to put it back. */
  clearOwnBest?: (() => () => void) | null
  /** Hints taken in this game, for the badges that need none. Leave out for a game without hints. */
  hints?: number
  /** The result for the top ten, for a game that keeps its bests itself and passes no `score`. */
  topScore?: number | null
  /** New game leaves the one on the board where it was, so there is nothing to ask about. */
  restartKeeps?: boolean
  /** Something would be lost already, for a run that shows no score until its end. Left out, the score tells. */
  begun?: boolean
  /** Said on the paused screen, such as that this try will be dealt again. */
  pauseNote?: ReactNode
  /** Rules for a game that is not in src/lib/games/howto. */
  howTo?: HowTo
  children: ReactNode
}

/**
 * The frame every game renders inside: a HUD with score and best, how to
 * play, sound, pause, fullscreen and restart; a stage with ready, paused,
 * carry-on and result screens; keyboard help; and touch controls on phones.
 *
 * Games own their rules and their phase. The shell reacts to the phase:
 * it records the best score when a run ends or is left early, files the run
 * for the statistics page, pauses when the tab is hidden, and maps
 * Space/Enter (start, play again), P/Escape (pause), R (restart from a paused
 * or finished game), and M (sound).
 */
export function GameShell(props: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { pathname, search } = useLocation()
  const {
    id,
    lede,
    score,
    bestMode = 'high',
    formatScore = (value) => String(value),
    bestLabel: bestWord = 'Best',
    hud = [],
    onStart,
    onRestart,
    onPause,
    onResume,
    intro,
    help = [],
    overTitle = L('Game over', 'खेल खत्म'),
    wonTitle = L('You win!', 'आप जीत गए!'),
    message,
    result = 'overlay',
    toolbar,
    aside,
    pad,
    padAlways,
    footer,
    stageWidth,
    stageHeight,
    maxWidth,
    saved,
    share,
    outcome,
    scoreCounts = true,
    practice,
    clearOwnBest,
    hints,
    topScore,
    restartKeeps,
    begun,
    pauseNote,
    howTo,
    children,
  } = props
  const bestLabel = hudWord(bestWord, language === 'hi')
  const tool = toolForPath(pathname)
  const title = tool ? toolText(language, tool).title : props.title
  // A waiting game from last time holds everything, like a pause.
  const offer = saved?.offer ?? false
  const phase: Phase = offer ? 'paused' : props.phase
  const kind = gameKind(id, bestMode)
  const frameRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const hudRef = useRef<HTMLDivElement>(null)
  const padRef = useRef<HTMLDivElement>(null)
  const [muted, setMuted] = useMuted()
  const { best, submit, set: putBest } = useBest(id, bestMode)
  const prefs = useGamePrefs()
  const [newBest, setNewBest] = useState(false)
  const [, setFiled] = useState(0)
  const [dialog, setDialog] = useState<Panel | null>(null)
  /** What to do once the player agrees to give this game up. */
  const [asking, setAsking] = useState<{ run: () => void } | null>(null)
  const top = useTopTen()
  const offerTop = top.offer
  const [earned, setEarned] = useState<(Badge | OverallBadge)[]>([])
  /** What was cleared, until the next result: Undo puts exactly this back. */
  const [wiped, setWiped] = useState<{ id: string; best: number | null; stats: GameStats; own?: () => void } | null>(
    null,
  )
  const stats = useGameStats(id, phase === 'playing')
  const shape = stageShape(stageWidth, stageHeight)
  const full = useFullscreen(frameRef, shape === 'wide')
  useKeepAwake(phase === 'playing')
  useKeyHold(offer)
  const [touch] = useState(
    () =>
      typeof window !== 'undefined' &&
      ((window.matchMedia?.('(any-pointer: coarse)').matches ?? false) || navigator.maxTouchPoints > 0),
  )
  const padShown = !!pad && (!!padAlways || touch)
  useFrameMetrics(frameRef, hudRef, padRef, padShown)
  const canPause = !!onPause && !!onResume
  const ended = phase === 'over' || phase === 'won'

  const live = {
    phase,
    score,
    onStart,
    onRestart,
    onPause,
    onResume,
    canPause,
    full,
    saved,
    submit,
    stats,
    kind,
    outcome,
    practice: !!practice,
    restartKeeps,
    begun,
    /** A canvas moves by itself, so it must not start again before the player looks. */
    fast: kind === 'score' || (kind === 'versus' && !!stageWidth),
    bestMode,
    running: bestMode === 'high' && scoreCounts && !practice,
  }
  const latest = useRef(live)
  latest.current = live

  /**
   * The last render in full. A settings change can end a run and change the
   * level, the player count or the kind of best with it, so the run is filed
   * by what the game was while it was played.
   */
  const lastLive = useRef(live)

  /** This run already set a new best, kept when the app was put away half way. */
  const early = useRef(false)

  /** The score of a run being left keeps its place as a best, the same as one played to the end. */
  const keepBest = useCallback((run = latest.current) => {
    if (!run.running || (run.phase !== 'playing' && run.phase !== 'paused')) return false
    // Nothing scored yet is not a best worth showing.
    if (typeof run.score !== 'number' || run.score <= 0 || run.saved?.offer) return false
    if (run.submit(run.score)) early.current = true
    return true
  }, [])

  /** Files a run the player walked away from: a score run as it stands, a puzzle as given up. */
  const fileLeft = useCallback(
    (run = latest.current) => {
      const scored = keepBest(run)
      early.current = false
      if (run.phase !== 'playing' && run.phase !== 'paused') return
      // Filed now, so the ready screen that may follow does not file it again.
      lastLive.current = { ...run, phase: 'ready' }
      if (run.kind === 'score' && scored) run.stats.finish('done', run.score ?? null)
      else run.stats.begin()
    },
    [keepBest],
  )

  // Record the run once, on the transition into a finished phase.
  const prevPhase = useRef(phase)
  const prevId = useRef(id)
  // Keys still held from play (hard drop, fire) must not skip the result screen.
  const endedAt = useRef(0)
  useEffect(() => {
    const before = prevPhase.current
    const moved = prevId.current !== id
    prevPhase.current = phase
    prevId.current = id
    const done = phase === 'over' || phase === 'won'
    if (moved) {
      setNewBest(false)
      setEarned([])
      offerTop(null)
    }
    // Another level that was finished on an earlier visit, such as today's word, was filed then.
    if (moved && done) early.current = false
    else if (before !== phase) {
      if (done) {
        endedAt.current = performance.now()
        const counts = typeof score === 'number' && (bestMode === 'high' || phase === 'won')
        const ranks = counts && !practice
        const beaten = ranks && submit(score)
        setNewBest(beaten || (ranks && early.current))
        setWiped(null)
        early.current = false
        const result = outcome === undefined ? (kind === 'score' ? 'done' : phase === 'won' ? 'win' : 'loss') : outcome
        if (result) {
          latest.current.stats.finish(result, ranks ? score : null)
          const cleared = phase === 'won' && !practice
          const place = topScore ?? (ranks && beats(score, null, bestMode) ? score : null)
          // A list of wins takes a win only, or whoever won between two players.
          const goes = countsWins(id) ? result === 'win' || (result === 'none' && cleared) : place !== null && !practice
          offerTop(goes ? topTicket(id, place) : null)
          // After the game's own effects: the daily calendar is written there.
          window.setTimeout(() => {
            if (shown.current) setEarned(award(id, { id, result, cleared, hints: hints ?? null }))
          }, 0)
        }
        // The result screen was drawn before this run was filed; its trend must end on this run.
        setFiled((count) => count + 1)
      } else {
        setNewBest(false)
        setEarned([])
        offerTop(null)
        if (phase === 'ready') fileLeft(lastLive.current)
      }
    }
    lastLive.current = latest.current
  }, [id, phase, score, bestMode, submit, outcome, kind, fileLeft, practice, hints, topScore, offerTop])

  const shown = useRef(false)
  useEffect(() => {
    shown.current = true
    return () => {
      shown.current = false
    }
  }, [])

  // Leaving the page, or the app being put away, ends a run as far as the best score goes.
  useEffect(() => {
    const away = () => {
      if (document.hidden) keepBest()
    }
    const leave = () => void keepBest()
    document.addEventListener('visibilitychange', away)
    window.addEventListener('pagehide', leave)
    return () => {
      document.removeEventListener('visibilitychange', away)
      window.removeEventListener('pagehide', leave)
      // An autosaved game is still going; it is filed when it ends.
      if (latest.current.saved?.active) keepBest()
      else fileLeft()
    }
  }, [keepBest, fileLeft])

  const start = () => {
    unlockAudio()
    const { onStart: begin, onRestart: again, phase: now } = latest.current
    if (now === 'ready' && begin) {
      sfx('start')
      begin()
    } else {
      sfx('start')
      again()
    }
    window.requestAnimationFrame(() => bringIntoView())
  }

  /**
   * Scrolls the HUD, stage and touch pad into view together, below the
   * sticky top bar. When they cannot all fit, the stage and pad win. On a
   * phone held sideways the game always goes to the top, since the settings
   * beside a low board need the height too.
   */
  const bringIntoView = (jump = false) => {
    const stage = stageRef.current
    const hudBox = hudRef.current
    if (!stage || !hudBox || latest.current.full.active) return
    const bar = document.querySelector('.topbar')
    const top = bar && getComputedStyle(bar).position === 'sticky' ? bar.getBoundingClientRect().bottom : 0
    const padBox = padRef.current
    const last = (padBox && padBox.offsetHeight ? padBox : stage).getBoundingClientRect().bottom
    const first = Math.min(hudBox.getBoundingClientRect().top, stage.getBoundingClientRect().top)
    const view = window.innerHeight
    const gap = 8
    let delta = 0
    if (last - first <= view - top - gap * 2) {
      const short = !!window.matchMedia?.(SHORT_LANDSCAPE).matches
      if (short || first < top + gap || last > view - gap) delta = first - top - gap
    } else {
      delta = Math.min(stage.getBoundingClientRect().top - top - gap, last - view + gap)
    }
    if (Math.abs(delta) > 2) {
      const smooth = !jump && !prefersReducedMotion()
      window.scrollBy({ top: delta, behavior: smooth ? 'smooth' : 'auto' })
    }
  }
  const pause = () => {
    if (latest.current.phase === 'playing' && latest.current.canPause) latest.current.onPause?.()
  }
  const resume = () => {
    unlockAudio()
    if (latest.current.saved?.offer) {
      latest.current.saved.resume()
      frameRef.current?.focus({ preventScroll: true })
    } else if (latest.current.phase === 'paused') latest.current.onResume?.()
  }
  const restart = () => {
    unlockAudio()
    const {
      saved: kept,
      kind: sort,
      stats: tally,
      phase: run,
      outcome: counted,
      running,
      score: points,
    } = latest.current
    // The board behind an offer is already a fresh one.
    if (kept?.offer) {
      if (sort === 'solve' && counted !== null && !kept.settled) tally.finish('loss', null)
      kept.discard()
    } else {
      const live = run === 'playing' || run === 'paused'
      if (sort === 'solve' && live && kept?.active && counted !== null && counted !== 'none') {
        // A puzzle given up after the first move.
        keepBest()
        early.current = false
        tally.finish('loss', running && typeof points === 'number' ? points : null)
      } else fileLeft()
      latest.current.onRestart()
    }
    frameRef.current?.focus({ preventScroll: true })
    if (window.matchMedia?.(SHORT_LANDSCAPE).matches) window.requestAnimationFrame(() => bringIntoView())
  }

  /**
   * Would a new game throw one away? A game with a save counts from its first
   * move, a score run from its first point, and one against someone from the
   * start.
   */
  const inPlay = () => {
    const now = latest.current
    if (now.phase !== 'playing' && now.phase !== 'paused') return false
    if (now.saved) return now.saved.active && !now.saved.offer
    if (now.outcome === null) return false
    if (now.begun !== undefined) return now.begun
    return now.bestMode === 'none' || (typeof now.score === 'number' && now.score > 0)
  }
  const ask = (run: () => void) => {
    pause()
    setDialog(null)
    setAsking({ run })
  }
  const askRestart = () => {
    if (inPlay() && !latest.current.restartKeeps) ask(restart)
    else restart()
  }
  const keepPlaying = () => {
    setAsking(null)
    // A puzzle goes straight on. A fast game waits on its paused screen until the player is ready.
    if (!latest.current.fast && latest.current.phase === 'paused' && !latest.current.saved?.offer) resume()
  }
  const answer = useRef(ask)
  answer.current = ask
  const underWay = useRef(inPlay)
  underWay.current = inPlay
  useEffect(
    () =>
      answerAsk((run, { waiting }) => {
        if (underWay.current() || (waiting && latest.current.saved?.offer)) answer.current(run)
        else run()
      }),
    [],
  )

  const open = (which: Panel) => {
    pause()
    setDialog(which)
  }

  const scores: ClearScores = {
    has:
      (bestMode !== 'none' && best !== null) || !!clearOwnBest || (ended && scoredRuns(loadStats(id).runs).length > 0),
    cleared: wiped?.id === id,
    clear: () => {
      const before = loadStats(id)
      setWiped({ id, best, stats: before, own: clearOwnBest?.() })
      write(`${id}.stats`, { ...before, runs: before.runs.filter((run) => run.score === null) })
      if (bestMode !== 'none') putBest(null)
      setNewBest(false)
    },
    undo: () => {
      if (!wiped) return
      // Only what was taken: games counted since then stay counted.
      const now = loadStats(id)
      const back = [
        ...wiped.stats.runs,
        ...now.runs.filter((run) => !wiped.stats.runs.some((was) => was.at === run.at)),
      ]
      write(`${id}.stats`, { ...now, runs: back.sort((a, b) => a.at - b.at) })
      if (bestMode !== 'none') {
        // A run left half way may have set a better one meanwhile.
        const since = readBest(id)
        if (since === null || (wiped.best !== null && beats(wiped.best, since, bestMode))) putBest(wiped.best)
      }
      wiped.own?.()
      setWiped(null)
    },
  }

  // The board behind an offer is only a backdrop, for the keyboard and screen readers too.
  // After every render: another level can bring its own offer and a new board with it.
  useEffect(() => {
    if (!offer) return
    const behind = [...Array.from(stageRef.current?.children ?? []), padRef.current].filter(
      (el): el is HTMLElement => el instanceof HTMLElement && !el.classList.contains('game-overlay'),
    )
    behind.forEach((el) => (el.inert = true))
    return () => behind.forEach((el) => (el.inert = false))
  })

  // The result sits above the board. When the last move was made further down, bring it into sight.
  const bannerRef = useRef<HTMLDivElement>(null)
  const wasEnded = useRef(ended)
  useEffect(() => {
    const fresh = ended && !wasEnded.current
    wasEnded.current = ended
    if (!fresh) return
    // Once the "New best" badge has given it its full height.
    const timer = window.setTimeout(() => {
      const smooth = !prefersReducedMotion()
      bannerRef.current?.scrollIntoView?.({ block: 'nearest', behavior: smooth ? 'smooth' : 'auto' })
    }, 80)
    return () => window.clearTimeout(timer)
  }, [ended])

  // A phone held sideways has room for the game alone, so it comes into view
  // by itself: on opening the page, and when the phone is turned.
  useEffect(() => {
    const query = window.matchMedia?.(SHORT_LANDSCAPE)
    if (!query) return
    let timer = 0
    const show = (delay: number) => {
      window.clearTimeout(timer)
      if (query.matches) timer = window.setTimeout(() => bringIntoView(true), delay)
    }
    // After the page has put itself at the top (usePageScroll); a page scrolled elsewhere is left alone.
    if (window.scrollY < 8) show(120)
    const turned = () => show(250)
    query.addEventListener('change', turned)
    return () => {
      window.clearTimeout(timer)
      query.removeEventListener('change', turned)
    }
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) return
      const { phase: now, canPause: pausable } = latest.current
      const onButton = (event.target as HTMLElement | null)?.closest?.('button, a, [role="button"], [role="radio"]')
      const key = event.key
      if ((key === ' ' || key === 'Enter') && !onButton) {
        if (now === 'ready' && latest.current.onStart) {
          event.preventDefault()
          start()
          return
        }
        if (now === 'paused') {
          event.preventDefault()
          resume()
          return
        }
        if ((now === 'over' || now === 'won') && result === 'overlay') {
          event.preventDefault()
          if (event.repeat || performance.now() - endedAt.current < 900) return
          start()
          return
        }
        if (key === ' ' && now !== 'playing') event.preventDefault()
        return
      }
      if (key === 'Escape' && latest.current.full.pseudo) {
        latest.current.full.exitPseudo()
        pause()
        return
      }
      if ((key === 'p' || key === 'P' || key === 'Escape') && pausable) {
        if (now === 'playing') pause()
        else if (now === 'paused') resume()
        return
      }
      if ((key === 'r' || key === 'R') && (now === 'paused' || now === 'over' || now === 'won')) {
        event.preventDefault()
        // Restart on the paused screen of a run is a choice made with the game stopped; a kept puzzle still asks.
        if (now === 'paused' && latest.current.saved) askRestart()
        else restart()
        return
      }
      // Some games use M themselves, such as the right flipper in pinball.
      if ((key === 'm' || key === 'M') && !event.defaultPrevented) setMuted(!muted)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [muted, result])

  const padOn = useGamepad(stageRef, {
    id,
    playing: phase === 'playing',
    go: () => {
      const { phase: now } = latest.current
      if (now === 'paused') resume()
      else if (now === 'ready') {
        if (latest.current.onStart) start()
      } else if (performance.now() - endedAt.current > 900) {
        if (result === 'overlay') start()
        else restart()
      }
    },
    pause,
  })
  const padRows = padHelp(id, language === 'hi')

  // A hidden tab or a lost window pauses a running game.
  useEffect(() => {
    const away = () => {
      if (document.hidden || !document.hasFocus()) pause()
    }
    document.addEventListener('visibilitychange', away)
    window.addEventListener('blur', away)
    return () => {
      document.removeEventListener('visibilitychange', away)
      window.removeEventListener('blur', away)
    }
  }, [])

  const stageStyle: CSSProperties = {}
  if (stageWidth && stageHeight) {
    ;(stageStyle as Record<string, string | number>)['--game-ratio'] = stageWidth / stageHeight
    stageStyle.aspectRatio = `${stageWidth} / ${stageHeight}`
  }
  if (maxWidth) (stageStyle as Record<string, string>)['--game-max'] = `${maxWidth}px`
  const frameStyle: CSSProperties = {}
  if (maxWidth) (frameStyle as Record<string, string>)['--game-max'] = `${maxWidth}px`
  if (stageWidth && stageHeight) (frameStyle as Record<string, number>)['--game-ratio'] = stageWidth / stageHeight

  const showBest = bestMode !== 'none'
  /** Something to list: wins, or a number. Breathing sessions have neither. */
  const topTenOn = countsWins(id) || showBest || topScore !== undefined
  const bestText = best === null ? '—' : formatScore(best)
  const scoreText =
    typeof score === 'number' && bestMode !== 'none' ? ` ${L('Score', 'स्कोर')} ${formatScore(score)}.` : ''
  const announce =
    phase === 'over'
      ? `${overTitle}.${scoreText}`
      : phase === 'won'
        ? `${wonTitle}${scoreText}`
        : offer
          ? L(
              'You have an unfinished game. Resume or start a new one.',
              'आपका एक खेल अधूरा है। जारी रखें या नया शुरू करें।',
            )
          : phase === 'paused'
            ? L('Paused', 'रुका हुआ')
            : ''
  const hi = language === 'hi'
  const badgeNews = earned.length
    ? `${earned.length > 1 ? L('New badges', 'नए बैज') : L('New badge', 'नया बैज')}: ${earned
        .slice(0, 2)
        .map((badge) => badge.name[hi ? 1 : 0])
        .join(', ')}${earned.length > 2 ? L(` and ${earned.length - 2} more`, ` और ${earned.length - 2}`) : ''}`
    : ''

  const resultText = () => {
    const extra = share?.() ?? {}
    const lines = extra.lines ?? [
      phase === 'won' ? wonTitle : overTitle,
      typeof score === 'number' && showBest ? `${L('Score', 'स्कोर')}: ${formatScore(score)}` : null,
      newBest ? L('New best', 'नया रिकॉर्ड') : null,
    ]
    // Only the screen part of the address: anything else in it is about this visit.
    const mode = new URLSearchParams(search).get('mode')
    const url = `${window.location.origin}${pathname}${mode ? `?mode=${encodeURIComponent(mode)}` : ''}`
    return shareText({ title, mode: extra.mode, lines, grid: extra.grid, url })
  }

  const newBestBadge = newBest ? (
    <span className="game-newbest">
      <Trophy size={15} aria-hidden="true" /> {L('New best', 'नया रिकॉर्ड')}
    </span>
  ) : null

  // A trend needs two results; before that there is nothing to look back on.
  const runs = ended ? loadStats(id).runs : []
  const history = runs.length > 1 ? <ResultHistory id={id} format={formatScore} onOpen={() => open('history')} /> : null

  const awards =
    earned.length || top.ticket ? (
      <div className="game-awards">
        {earned.length ? (
          <button type="button" className="game-award" data-new="" onClick={() => open('badges')}>
            <Award size={15} aria-hidden="true" /> {badgeNews}
          </button>
        ) : null}
        <TopTenButton top={top} onOpen={() => open('top')} />
      </div>
    ) : null

  // A low stage has room for the pause buttons or the result alone, so badges and the top ten go under it or beside it.
  const [low, setLow] = useState<'low' | 'lowest' | null>(null)
  const covered = ended || phase === 'paused'
  useLayoutEffect(() => {
    if (!covered) return
    const measure = () => {
      const height = stageRef.current?.clientHeight ?? Infinity
      setLow(height <= LOWEST_STAGE ? 'lowest' : height <= LOW_STAGE ? 'low' : null)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [covered])

  const resultCard = (
    <>
      <p className="game-overlay-kicker">{phase === 'won' ? L('Finished', 'पूरा हुआ') : L('Run over', 'पारी खत्म')}</p>
      <h2 className="game-overlay-title">{phase === 'won' ? wonTitle : overTitle}</h2>
      {message ? <div className="game-overlay-text">{message}</div> : null}
      {typeof score === 'number' && showBest ? (
        <div className="game-result">
          <div>
            <span>{L('Score', 'स्कोर')}</span>
            <strong>{formatScore(score)}</strong>
          </div>
          <div>
            <span>{bestLabel}</span>
            <strong>{bestText}</strong>
          </div>
        </div>
      ) : null}
      {newBestBadge}
      {practice ? <p className="game-overlay-text">{practice}</p> : null}
      {low ? null : awards}
      {history}
      <ClearBest scores={scores} />
    </>
  )

  const settingsButton = (
    <button type="button" className="btn game-set" onClick={() => open('settings')}>
      <SlidersHorizontal size={16} aria-hidden="true" /> {L('Settings', 'सेटिंग')}
    </button>
  )
  const helpButton = (
    <button type="button" className="btn game-how" onClick={() => open('help')}>
      <CircleHelp size={16} aria-hidden="true" /> {L('How to play', 'कैसे खेलें')}
    </button>
  )

  return (
    <ToolLayout title={props.title} lede={lede}>
      <div
        ref={frameRef}
        className="game-frame"
        data-game={gameRoot(id)}
        data-stage={stageWidth ? 'canvas' : 'board'}
        data-phase={phase}
        data-fullscreen={full.pseudo ? 'pseudo' : full.active || undefined}
        tabIndex={-1}
        data-shape={shape}
        data-low={(covered && low) || undefined}
        data-hand={prefs.padSwap ? 'left' : undefined}
        data-pad-size={prefs.padSize === 'normal' ? undefined : prefs.padSize}
        data-colours={prefs.colours === 'safe' ? 'safe' : undefined}
        style={frameStyle}
      >
        <div ref={hudRef} className="game-hud">
          <div className="game-hud-stats" aria-live="off">
            {hud.map((item) => (
              <div key={item.label} className="game-stat" data-tone={item.tone}>
                <span>{hudWord(item.label, language === 'hi')}</span>
                <strong>{item.value}</strong>
              </div>
            ))}
            {showBest ? (
              <div className="game-stat" data-tone="muted" data-best>
                <span>{bestLabel}</span>
                <strong>{bestText}</strong>
              </div>
            ) : null}
          </div>
          <div className="game-hud-actions">
            <button
              type="button"
              className="icon-btn icon-btn-sm game-help-btn"
              data-spare={(canPause && !!onStart) || undefined}
              onClick={() => open('help')}
              aria-label={L('How to play', 'कैसे खेलें')}
              title={L('How to play', 'कैसे खेलें')}
            >
              <CircleHelp size={16} aria-hidden="true" />
              <span className="game-help-label">{L('How to play', 'कैसे खेलें')}</span>
            </button>
            <button
              type="button"
              className="icon-btn icon-btn-sm game-settings-btn"
              onClick={() => open('settings')}
              aria-label={L('Game settings', 'खेल की सेटिंग')}
              title={L('Game settings', 'खेल की सेटिंग')}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
            </button>
            {canPause ? (
              <button
                type="button"
                className="icon-btn icon-btn-sm"
                disabled={phase !== 'playing' && phase !== 'paused'}
                onClick={() => (phase === 'paused' ? resume() : pause())}
                aria-label={phase === 'paused' ? L('Resume', 'जारी रखें') : L('Pause', 'रोकें')}
                title={phase === 'paused' ? L('Resume (P)', 'जारी रखें (P)') : L('Pause (P)', 'रोकें (P)')}
              >
                {phase === 'paused' ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
              </button>
            ) : null}
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              aria-pressed={!muted}
              aria-label={muted ? L('Sound off', 'आवाज़ बंद है') : L('Sound on', 'आवाज़ चालू है')}
              title={muted ? L('Turn sound on (M)', 'आवाज़ चालू करें (M)') : L('Mute (M)', 'आवाज़ बंद करें (M)')}
              onClick={() => {
                setMuted(!muted)
                if (muted) {
                  unlockAudio()
                  window.setTimeout(() => sfx('select'), 30)
                }
              }}
            >
              {muted ? <VolumeX size={15} aria-hidden="true" /> : <Volume2 size={15} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              onClick={full.toggle}
              aria-label={
                full.active ? L('Exit full screen', 'पूरी स्क्रीन बंद करें') : L('Full screen', 'पूरी स्क्रीन')
              }
              title={full.active ? L('Exit full screen', 'पूरी स्क्रीन बंद करें') : L('Full screen', 'पूरी स्क्रीन')}
            >
              {full.active ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="btn btn-sm game-restart"
              onClick={askRestart}
              title={L('New game', 'नया खेल')}
              aria-label={L('New game', 'नया खेल')}
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span className="game-restart-label">{L('New game', 'नया खेल')}</span>
            </button>
          </div>
        </div>

        {toolbar ? <div className="game-toolbar">{toolbar}</div> : null}

        {result === 'banner' && ended ? (
          <div ref={bannerRef} className="game-banner" data-phase={phase}>
            <div role="status">
              <strong>{phase === 'won' ? wonTitle : overTitle}</strong>
              {message ? <span>{message}</span> : null}
              {newBestBadge}
              {practice ? <span>{practice}</span> : null}
            </div>
            {awards}
            <div className="game-banner-past">
              {history}
              <ClearBest scores={scores} />
            </div>
            <div className="game-banner-actions">
              <ShareResult text={resultText} />
              <button type="button" className="btn btn-primary btn-sm" onClick={restart}>
                {L('Play again', 'फिर खेलें')}
              </button>
            </div>
          </div>
        ) : null}

        <TurnHint wide={shape === 'wide'} onFullscreen={!full.active && canLockSideways() ? full.toggle : null} />

        <div className="game-play" data-pad={padShown || undefined}>
          <div className={aside ? 'game-body has-aside' : 'game-body'}>
            <div
              ref={stageRef}
              className={stageWidth ? 'game-stage is-canvas' : 'game-stage'}
              data-fit={stageWidth && stageHeight ? '' : undefined}
              style={stageStyle}
            >
              {children}
              {phase === 'ready' && onStart ? (
                <div className="game-overlay" onClick={start}>
                  <div className="game-overlay-card" onClick={(event) => event.stopPropagation()}>
                    <h2 className="game-overlay-title">{title}</h2>
                    {intro ? <div className="game-overlay-text">{intro}</div> : null}
                    {help.length ? (
                      <ul className="game-keys" aria-label={L('Controls', 'नियंत्रण')}>
                        {help.map(([keys, action]) => (
                          <li key={keys + action}>
                            <kbd>{keys}</kbd>
                            <span>{action}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <div className="game-overlay-row">
                      <button type="button" className="btn btn-primary btn-lg game-cta" onClick={start}>
                        <Play size={17} aria-hidden="true" /> {L('Play', 'खेलें')}
                      </button>
                      {helpButton}
                    </div>
                    <p className="game-overlay-hint">
                      {L('or press', 'या दबाएँ')} <kbd>Space</kbd>
                    </p>
                  </div>
                </div>
              ) : null}
              {offer ? (
                <div className="game-overlay is-resume">
                  <div className="game-overlay-card">
                    <h2 className="game-overlay-title">{L('Carry on?', 'आगे खेलें?')}</h2>
                    <p className="game-overlay-text">
                      {L('Your last game is not finished.', 'आपका पिछला खेल अधूरा है।')}
                      {saved?.detail ? (
                        <>
                          <br />
                          {saved.detail}
                        </>
                      ) : null}
                    </p>
                    <div className="game-overlay-row">
                      <button type="button" className="btn btn-primary btn-lg game-cta" onClick={resume}>
                        <History size={17} aria-hidden="true" /> {L('Resume', 'जारी रखें')}
                      </button>
                      <button type="button" className="btn btn-lg" onClick={restart}>
                        <RotateCcw size={16} aria-hidden="true" /> {L('New game', 'नया खेल')}
                      </button>
                    </div>
                  </div>
                </div>
              ) : phase === 'paused' ? (
                <div className="game-overlay" onClick={resume}>
                  <div className="game-overlay-card" onClick={(event) => event.stopPropagation()}>
                    <h2 className="game-overlay-title">{L('Paused', 'रुका हुआ')}</h2>
                    {pauseNote ? <p className="game-overlay-text">{pauseNote}</p> : null}
                    <div className="game-overlay-row">
                      <button type="button" className="btn btn-primary btn-lg game-cta" onClick={resume}>
                        <Play size={17} aria-hidden="true" /> {L('Resume', 'जारी रखें')}
                      </button>
                      <button type="button" className="btn" onClick={saved ? askRestart : restart}>
                        <RotateCcw size={16} aria-hidden="true" /> {L('Restart', 'फिर से')}
                      </button>
                      {helpButton}
                      {settingsButton}
                    </div>
                    <p className="game-overlay-hint">
                      <kbd>P</kbd> {L('resumes', 'जारी')} · <kbd>R</kbd> {L('restarts', 'फिर से')}
                    </p>
                  </div>
                </div>
              ) : null}
              {ended && result === 'overlay' ? (
                <div
                  className="game-overlay is-result"
                  data-phase={phase}
                  onClickCapture={(event) => {
                    // The last taps of a fast game land where the buttons have just appeared. Keys and
                    // screen readers click with no count, and are let through.
                    if (event.detail > 0 && performance.now() - endedAt.current < 600) {
                      event.stopPropagation()
                      event.preventDefault()
                    }
                  }}
                >
                  <div className="game-overlay-card">
                    {resultCard}
                    <div className="game-overlay-row">
                      <button type="button" className="btn btn-primary btn-lg game-cta" onClick={start}>
                        <RotateCcw size={16} aria-hidden="true" /> {L('Play again', 'फिर खेलें')}
                      </button>
                      <ShareResult text={resultText} />
                    </div>
                    <p className="game-overlay-hint">
                      {L('or press', 'या दबाएँ')} <kbd>Space</kbd>
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
            {aside ? <aside className="game-aside">{aside}</aside> : null}
          </div>

          {pad ? (
            <div ref={padRef} className={padShown ? 'game-pad-wrap is-always' : 'game-pad-wrap'}>
              {pad}
            </div>
          ) : null}
        </div>

        {result === 'overlay' && ended && low && awards ? <div className="game-below">{awards}</div> : null}

        {help.length ? (
          <ul className="game-help" aria-label={L('Keyboard controls', 'कीबोर्ड नियंत्रण')}>
            {help.map(([keys, action]) => (
              <li key={keys + action}>
                <kbd>{keys}</kbd> {action}
              </li>
            ))}
            {canPause ? (
              <li>
                <kbd>P</kbd> {L('pause', 'रोकें')}
              </li>
            ) : null}
            <li>
              <kbd>M</kbd> {L('sound', 'आवाज़')}
            </li>
          </ul>
        ) : null}
        {padOn ? (
          <p className="game-pad-note" role="status">
            <Gamepad2 size={15} aria-hidden="true" />
            <span>
              {L('Controller connected', 'कंट्रोलर जुड़ा है')}
              {padRows.length ? `. ${padRows.map(([button, does]) => `${button}: ${does}`).join('; ')}.` : '.'}
            </span>
          </p>
        ) : null}
        {footer ? <div className="game-footer">{footer}</div> : null}
        <div className="game-links">
          <button type="button" className="game-stats-link" onClick={() => open('settings')}>
            <SlidersHorizontal size={15} aria-hidden="true" /> {L('Game settings', 'खेल की सेटिंग')}
          </button>
          <button type="button" className="game-stats-link" onClick={() => open('history')}>
            <TrendingUp size={15} aria-hidden="true" /> {L('Past results', 'पिछले नतीजे')}
          </button>
          {topTenOn ? (
            <button type="button" className="game-stats-link" onClick={() => open('top')}>
              <Medal size={15} aria-hidden="true" /> {L('Top ten', 'टॉप टेन')}
            </button>
          ) : null}
          {BADGES[gameRoot(id)] ? (
            <button type="button" className="game-stats-link" onClick={() => open('badges')}>
              <Award size={15} aria-hidden="true" /> {L('Badges', 'बैज')}
            </button>
          ) : null}
          <Link className="game-stats-link" to="/game-stats">
            <ChartNoAxesCombined size={15} aria-hidden="true" /> {L('Your game statistics', 'आपके खेल के आँकड़े')}
          </Link>
        </div>
        <p className="visually-hidden" aria-live="polite">
          {announce}
          {badgeNews ? ` ${badgeNews}.` : ''}
        </p>
      </div>
      {dialog === 'help' ? (
        <HowToPlay id={id} title={title} help={help} howTo={howTo} onClose={() => setDialog(null)} />
      ) : dialog === 'settings' ? (
        <GameSettingsDialog scores={scores} onClose={() => setDialog(null)} />
      ) : dialog === 'history' ? (
        <HistoryDialog
          id={id}
          title={title}
          level={levelName(id)?.[language === 'hi' ? 1 : 0] ?? ''}
          format={formatScore}
          scores={scores}
          onClose={() => setDialog(null)}
        />
      ) : dialog === 'top' ? (
        <TopTenDialog
          id={id}
          title={title}
          level={levelName(id)?.[hi ? 1 : 0] ?? ''}
          format={formatScore}
          top={top}
          onClose={() => setDialog(null)}
        />
      ) : dialog === 'badges' ? (
        <BadgesDialog id={id} title={title} onClose={() => setDialog(null)} />
      ) : null}
      {asking ? (
        <GameDialog title={L('Start a new game?', 'नया खेल शुरू करें?')} onClose={keepPlaying}>
          <p>
            {kind === 'score'
              ? L('The run you are playing ends here.', 'जो पारी आप खेल रहे हैं वह यहीं खत्म हो जाएगी।')
              : L('The game you are playing will be lost.', 'जो खेल आप खेल रहे हैं वह मिट जाएगा।')}
          </p>
          <div className="game-ask">
            <button type="button" className="btn btn-primary" onClick={keepPlaying}>
              {L('Keep playing', 'खेलते रहें')}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setAsking(null)
                asking.run()
                // The closing window hands focus back to the button; the keys belong to the game now.
                window.requestAnimationFrame(() => frameRef.current?.focus({ preventScroll: true }))
              }}
            >
              <RotateCcw size={15} aria-hidden="true" /> {L('New game', 'नया खेल')}
            </button>
          </div>
        </GameDialog>
      ) : null}
    </ToolLayout>
  )
}
