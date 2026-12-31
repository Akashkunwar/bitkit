import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { judge, losingMove, type Judged, type Turn } from '../../lib/games/boardReview'
import {
  keepMatch,
  LINK_MARK,
  linkHash,
  newMatchId,
  readLink,
  readMatches,
  receive,
  type Incoming,
  type Match,
} from '../../lib/games/boardLink'
import { replay, type BoardSpec } from '../../lib/games/boardSpecs'
import { LIVE_MARK, unpackSession, type Session } from '../../lib/games/liveLink'
import { useI18n } from '../../lib/i18n'
import { splitLanguage } from '../../lib/localePath'
import { useUndo } from '../../lib/undo'
import { prefersReducedMotion, sfx, type Phase } from './engine'
import { read, write } from './engine/store'
import { isCpu, type First, type Mode, type Outcome } from './boardKit'

/**
 * What the board games share beyond the board itself: the list of moves, hints,
 * looking back over a finished game, and games with a friend by link. The game
 * keeps drawing its own board and tells this about each move, undo and new
 * game; `load` lets it put a position back.
 */

export type Side = 0 | 1
export type BoardMark = 'hint' | 'played' | 'better'

type Log = { opts: string; moves: number[] }

export type ReviewState<S> =
  { at: 'working'; share: number } | { at: 'ready'; positions: S[]; judged: Judged[]; worst: number; step: number }

export type Notice = { tone: 'info' | 'error'; text: string }

const REVIEW_SLICE_MS = 24

/** This page without its language, so that a friend sees it in theirs. */
export const gameAddress = () => window.location.origin + splitLanguage(window.location.pathname).path

/** On a phone the settings fill the first screen; someone who opened a move wants to see the board. */
function showBoard() {
  const status = document.querySelector('.game-frame .board-status')
  const stage = status?.closest('.game-stage')
  if (!status || !stage || window.matchMedia?.('(orientation: landscape) and (max-height: 560px)').matches) return
  if (stage.getBoundingClientRect().bottom <= window.innerHeight) return
  const bar = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0
  const top = status.getBoundingClientRect().top - Math.max(0, bar) - 8
  if (top > 0) window.scrollBy({ top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}

export function useBoardTable<S>({
  spec,
  mode,
  setMode,
  first,
  opts,
  me,
  game,
  load,
  names,
}: {
  spec: BoardSpec<S>
  mode: Mode
  setMode: (mode: Mode) => void
  first: First
  /** The options of the game on the board now, as `spec.start` takes them. */
  opts: string
  /** Your side against the computer. */
  me: Side
  game: S
  /** Puts a position on the board. `steps` are the ones Undo goes back to. */
  load: (game: S, steps?: S[]) => void
  /** The two sides, in the reader's language: Red and Yellow. */
  names: [string, string]
}) {
  const { language } = useI18n()
  const L = useCallback((en: string, hi: string) => (language === 'hi' ? hi : en), [language])
  const { push } = useUndo()
  const linked = mode === 'link'
  const key = `${spec.id}.matches`

  const [log, setLog] = useState<Log | null>({ opts, moves: [] })
  const [hint, setHint] = useState<{ game: S; move: number } | null>(null)
  const [hints, setHints] = useState(0)
  const [thinking, setThinking] = useState(false)
  const [review, setReview] = useState<ReviewState<S> | null>(null)
  const run = useRef(0)

  const [matches, setMatches] = useState<Match[]>(() => readMatches(spec, read<unknown>(key, [])))
  const [current, setCurrent] = useState<Match | null>(null)
  const [arrived, setArrived] = useState<Map<number, BoardMark>>(() => new Map())
  const [clash, setClash] = useState<Incoming | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [invite, setInvite] = useState<Session | null>(null)

  const stopReview = useCallback(() => {
    run.current += 1
    setReview(null)
  }, [])
  useEffect(
    () => () => {
      run.current += 1
    },
    [],
  )

  const keep = useCallback(
    (match: Match) => {
      setCurrent(match)
      if (!match.moves.length && !match.sent) return
      // Read again first: another tab may have added a game.
      const next = keepMatch(readMatches(spec, read<unknown>(key, [])), match)
      write(key, next)
      setMatches(next)
    },
    [key, spec],
  )

  /** Shows a match, with the squares of the moves after `known` marked. */
  const show = useCallback(
    (match: Match, known = match.moves.length) => {
      const positions = replay(spec, match.opts, match.moves)
      if (!positions) return
      const marks = new Map<number, BoardMark>()
      match.moves.slice(known).forEach((move, index) => {
        for (const square of spec.squares(move, positions[known + index])) marks.set(square, 'played')
      })
      stopReview()
      setHint(null)
      setHints(0)
      setClash(null)
      setArrived(marks)
      setLog({ opts: match.opts, moves: match.moves })
      keep(match)
      // Moves not sent yet can still be taken back, also after the page was closed.
      load(positions[positions.length - 1], positions.slice(match.base, -1))
    },
    [keep, load, spec, stopReview],
  )

  const startMatch = useCallback((nextOpts: string, nextFirst: First) => {
    setArrived(new Map())
    setClash(null)
    setCurrent({
      match: newMatchId(),
      opts: nextOpts,
      moves: [],
      seat: nextFirst === 'cpu' ? 1 : 0,
      base: 0,
      sent: false,
      at: Date.now(),
    })
  }, [])

  const take = useCallback(
    (text: string): boolean => {
      const found = readLink(spec, text)
      if (!found.ok) {
        setNotice({
          tone: 'error',
          text:
            found.why === 'other'
              ? L('That link is for another game.', 'यह लिंक किसी और खेल का है।')
              : found.why === 'broken'
                ? L(
                    'That link is damaged. Ask your friend to send it again.',
                    'यह लिंक खराब है। दोस्त से दोबारा भेजने को कहें।',
                  )
                : L('There is no game in that text.', 'इसमें कोई खेल नहीं मिला।'),
        })
        return false
      }
      const known = readMatches(spec, read<unknown>(key, [])).find((item) => item.match === found.game.match)
      const { kind, match } = receive(spec, known, found.game, Date.now())
      show(
        match,
        kind === 'moved' ? known!.moves.length : kind === 'new' ? Math.max(0, match.moves.length - 1) : undefined,
      )
      if (kind === 'clash') setClash(found.game)
      if (kind === 'moved' || kind === 'new') sfx('place')
      setNotice(
        kind === 'new'
          ? { tone: 'info', text: L('Your friend started this game.', 'यह खेल आपके दोस्त ने शुरू किया।') }
          : kind === 'moved'
            ? { tone: 'info', text: L('Your friend has moved.', 'दोस्त ने चाल चल दी।') }
            : kind === 'clash'
              ? {
                  tone: 'error',
                  text: L(
                    'This link does not match the game kept here. Nothing was changed.',
                    'यह लिंक यहाँ रखे खेल से मेल नहीं खाता। कुछ बदला नहीं गया।',
                  ),
                }
              : match.sent
                ? {
                    tone: 'info',
                    text: L(
                      'This is your own link. Your friend opens it and sends one back.',
                      'यह आपका अपना लिंक है। दोस्त इसे खोलकर जवाब भेजेगा।',
                    ),
                  }
                : {
                    tone: 'info',
                    text: L('You have opened this link before.', 'यह लिंक आप पहले खोल चुके हैं।'),
                  },
      )
      return true
    },
    [L, key, show, spec],
  )

  // A link opens in a fresh page, or in this one when it is pasted into the address bar.
  const latest = useRef({ take, setMode, load, current, show, startMatch, opts, first, spec, L })
  latest.current = { take, setMode, load, current, show, startMatch, opts, first, spec, L }
  useLayoutEffect(() => {
    const open = () => {
      const { hash, pathname, search } = window.location
      const live = hash.startsWith(`#${LIVE_MARK}=`)
      if (!live && !hash.startsWith(`#${LINK_MARK}=`)) return
      const now = latest.current
      // Off the address, so that a reload or a bookmark does not open an old move again.
      window.history.replaceState(window.history.state, '', pathname + search)
      now.setMode('link')
      if (!live) {
        now.take(hash)
        // After the new page has put itself at the top.
        window.setTimeout(showBoard, 160)
        return
      }
      const session = hash.startsWith(`#${LIVE_MARK}=${now.spec.id}.`) ? unpackSession(hash) : null
      if (session?.side === 'offer') setInvite(session)
      else {
        setNotice({
          tone: 'error',
          text: session
            ? now.L(
                'This is the answer to a live game. Go back to the page that is waiting for it and paste the link there.',
                'यह लाइव खेल का जवाब है। जो पेज इसका इंतज़ार कर रहा है, लिंक वहाँ चिपकाएँ।',
              )
            : now.L(
                'That link is damaged. Ask your friend to send it again.',
                'यह लिंक खराब है। दोस्त से दोबारा भेजने को कहें।',
              ),
        })
      }
    }
    open()
    window.addEventListener('hashchange', open)
    return () => window.removeEventListener('hashchange', open)
  }, [])

  // GameShell files a result when a game ends, not when a finished one is switched to. A link that opens on the
  // last move does both at once, so the end is held back until the page is in link play.
  const [entered, setEntered] = useState(false)
  useEffect(() => setEntered(linked), [linked])

  const wasLinked = useRef(false)
  // Entering link play carries on with the latest unfinished game, or begins one.
  useLayoutEffect(() => {
    if (!linked) {
      if (!wasLinked.current) return
      wasLinked.current = false
      setCurrent(null)
      setArrived(new Map())
      setNotice(null)
      setClash(null)
      setInvite(null)
      return
    }
    wasLinked.current = true
    const timer = window.setTimeout(() => {
      const now = latest.current
      if (now.current) return
      const waiting = readMatches(now.spec, read<unknown>(`${now.spec.id}.matches`, [])).find((match) => {
        const positions = replay(now.spec, match.opts, match.moves)
        return positions && now.spec.end(positions[positions.length - 1]) === null
      })
      const fresh = now.spec.start(now.opts)
      if (waiting) now.show(waiting)
      else if (fresh !== null) {
        now.load(fresh)
        setLog({ opts: now.opts, moves: [] })
        now.startMatch(now.opts, now.first)
      }
    }, 0)
    return () => window.clearTimeout(timer)
  }, [linked])

  const moves = log?.moves ?? []
  const end = spec.end(game)
  const turn = spec.turn(game)
  const seat = current?.seat ?? 0
  /** Moves the friend has not been given yet, once the turn has passed to them. */
  const mustSend =
    linked &&
    !!current &&
    (moves.length > current.base ? end !== null || turn !== seat : !moves.length && seat === 1 && !current.sent)
  const settled = !linked || (entered && !!current && moves.length <= current.base)
  const side: Side | null = linked ? seat : isCpu(mode) ? me : null
  const outcome: Outcome =
    end === null || !settled ? null : end === 2 ? 'draw' : side === null || end === side ? 'win' : 'loss'

  // Count a finished game once, however often its link is opened.
  const counted = linked && !!current?.filed
  useEffect(() => {
    if (linked && outcome && current && !current.filed) keep({ ...current, filed: true })
  }, [linked, outcome, current, keep])

  const note = (move: number) => {
    if (!log) return
    const next = [...log.moves, move]
    setLog({ ...log, moves: next })
    setHint(null)
    setArrived(new Map())
    setNotice(null)
    if (linked && current) keep({ ...current, moves: next, at: Date.now() })
  }

  const cut = (previous: S) => {
    setHint(null)
    stopReview()
    if (!log) return
    const positions = replay(spec, log.opts, log.moves)
    const target = JSON.stringify(previous)
    const at = positions ? positions.map((item) => JSON.stringify(item)).lastIndexOf(target) : -1
    const next = at < 0 ? null : { ...log, moves: log.moves.slice(0, at) }
    setLog(next)
    if (linked && current && next) keep({ ...current, moves: next.moves, at: Date.now() })
  }

  const begin = (nextOpts: string, nextMode: Mode, nextFirst: First) => {
    stopReview()
    setHint(null)
    setHints(0)
    setNotice(null)
    setLog({ opts: nextOpts, moves: [] })
    if (nextMode === 'link' && linked) startMatch(nextOpts, nextFirst)
  }

  /** After a saved game is put back. A save from before moves were kept has none, and cannot be reviewed. */
  const restored = (kept: S, keptOpts: string, keptMoves: number[] | undefined, keptHints = 0) => {
    const positions = keptMoves && replay(spec, keptOpts, keptMoves)
    const same = positions && JSON.stringify(positions[positions.length - 1]) === JSON.stringify(kept)
    setLog(same ? { opts: keptOpts, moves: keptMoves } : null)
    setHint(null)
    setHints(keptHints)
    stopReview()
  }

  const yours = end === null && (side === null || turn === side)
  const askHint = () => {
    if (!yours || linked || thinking || hint?.game === game) return
    setThinking(true)
    // Lets the button show that it is working before the search holds the page.
    window.setTimeout(() => {
      const move = spec.best(game)
      setThinking(false)
      if (move < 0) return
      setHint({ game, move })
      setHints((count) => count + 1)
      sfx('select')
    }, 30)
  }

  const canReview = !!spec.rate && end !== null && settled && moves.length > 1
  const startReview = () => {
    const positions = log && replay(spec, log.opts, log.moves)
    if (!positions || !spec.rate) return
    const mine = (run.current += 1)
    const turns: Turn[] = []
    setReview({ at: 'working', share: 0 })
    const step = () => {
      if (run.current !== mine) return
      const until = performance.now() + REVIEW_SLICE_MS
      do {
        const index = turns.length
        turns.push({
          by: spec.turn(positions[index]),
          move: log.moves[index],
          rated: spec.rate!(positions[index], log.moves[index]),
        })
      } while (turns.length < log.moves.length && performance.now() < until)
      if (turns.length < log.moves.length) {
        setReview({ at: 'working', share: turns.length / log.moves.length })
        window.setTimeout(step, 0)
        return
      }
      const result = spec.end(positions[positions.length - 1])
      const judged = judge(turns, result)
      const worst = losingMove(judged, result)
      setReview({ at: 'ready', positions, judged, worst, step: worst >= 0 ? worst : judged.length - 1 })
    }
    window.setTimeout(step, 30)
  }
  const goTo = (to: number) =>
    setReview((now) => (now?.at === 'ready' ? { ...now, step: Math.min(now.judged.length - 1, Math.max(0, to)) } : now))

  const reviewed = review?.at === 'ready' ? review : null
  const activeHint = hint?.game === game ? hint : null
  const marks = useMemo(() => {
    if (reviewed) {
      const item = reviewed.judged[reviewed.step]
      const before = reviewed.positions[reviewed.step]
      const out = new Map<number, BoardMark>()
      if (item.better !== null) for (const square of spec.squares(item.better, before)) out.set(square, 'better')
      for (const square of spec.squares(item.move, before)) out.set(square, 'played')
      return out
    }
    if (activeHint) return new Map(spec.squares(activeHint.move, activeHint.game).map((at) => [at, 'hint' as const]))
    return arrived
  }, [reviewed, activeHint, arrived, spec])

  const title =
    end === null
      ? ''
      : end === 2
        ? L('Draw', 'बराबरी')
        : side === null
          ? L(`${names[end]} wins`, `${names[end]} की जीत`)
          : end === side
            ? L('You win!', 'आप जीत गए!')
            : linked
              ? L('Your friend wins', 'दोस्त जीत गया')
              : L('The computer wins', 'कंप्यूटर जीता')

  // Time and plays are counted for a game by link only when it ends: it is spread over many short visits.
  const phase: Phase = outcome ? (outcome === 'win' ? 'won' : 'over') : linked ? 'ready' : 'playing'

  /** What to say above the board in a game by link, or null when it is simply your move. */
  const status = !linked
    ? null
    : end !== null
      ? mustSend
        ? `${title} ${L('Send the last move.', 'आखिरी चाल भेजें।')}`
        : title
      : mustSend
        ? moves.length
          ? L('Now send your move.', 'अब अपनी चाल भेजें।')
          : L('Your friend goes first. Send them the game.', 'पहली चाल दोस्त की है। उन्हें खेल भेजें।')
        : turn !== seat
          ? L('Waiting for your friend to move.', 'दोस्त की चाल का इंतज़ार है।')
          : null

  const url = () =>
    current ? `${gameAddress()}#${linkHash(spec, { match: current.match, opts: current.opts, moves })}` : ''

  const forget = (id: string) => {
    const before = readMatches(spec, read<unknown>(key, []))
    const gone = before.find((item) => item.match === id)
    if (!gone) return
    const put = (list: Match[]) => {
      write(key, list)
      setMatches(list)
    }
    put(before.filter((item) => item !== gone))
    push({
      label: L('Game removed', 'खेल हटाया गया'),
      undo: () => {
        const now = readMatches(spec, read<unknown>(key, []))
        put([...now, gone].sort((a, b) => b.at - a.at))
      },
    })
  }

  return {
    spec,
    names,
    linked,
    side,
    end,
    moves,
    known: log !== null,
    outcome,
    /** Null once this result has been counted, so opening the link again does not count it twice. */
    toFile: counted ? null : outcome,
    phase,
    title,
    status,
    /** It is a person's turn at this board. */
    yours,
    canUndo: !linked || (!!current && moves.length > current.base),
    /** The position being looked back at, or null to draw the game itself. */
    view: reviewed ? reviewed.positions[reviewed.step + 1] : null,
    marks,
    note,
    cut,
    begin,
    restored,
    hint: {
      offered: !linked && end === null,
      ready: yours && !activeHint && !thinking,
      thinking,
      used: hints,
      text: activeHint ? L(`Hint: ${spec.name(activeHint.move, L)}`, `संकेत: ${spec.name(activeHint.move, L)}`) : '',
      ask: askHint,
    },
    review: { offered: canReview, state: review, start: startReview, stop: stopReview, goTo },
    link: {
      current,
      matches,
      mustSend,
      waiting: linked && end === null && turn !== seat && !mustSend,
      url,
      hash: current ? linkHash(spec, { match: current.match, opts: current.opts, moves }) : '',
      sent: () => current && keep({ ...current, moves, base: moves.length, sent: true, at: Date.now() }),
      take,
      open: (match: Match) => {
        setNotice(null)
        show(match)
      },
      forget,
      clash: clash !== null,
      useTheirs: () => {
        if (!clash || !current) return
        show(receive(spec, current, clash, Date.now(), true).match)
        setNotice(null)
      },
      notice,
      setNotice,
      invite,
      dropInvite: () => setInvite(null),
      /** A position from a live game, with the friend's own side named so both agree on who plays what. */
      takeLive: (hash: string, theirs: Side): 'taken' | 'behind' | 'broken' => {
        const found = readLink(spec, hash)
        if (!found.ok) return 'broken'
        const known = readMatches(spec, read<unknown>(key, [])).find((item) => item.match === found.game.match)
        const { kind, match } = receive(spec, known ?? undefined, found.game, Date.now())
        if (kind === 'old') return 'behind'
        const next = kind === 'clash' ? receive(spec, known, found.game, Date.now(), true).match : match
        show(
          { ...next, seat: theirs === 0 ? 1 : 0, base: next.moves.length, sent: true },
          kind === 'moved' ? known!.moves.length : undefined,
        )
        if (kind === 'moved') sfx('place')
        return 'taken'
      },
    },
  }
}

/** What the panels need of it, whichever game it is. */
export type BoardTable = Omit<ReturnType<typeof useBoardTable<unknown>>, 'spec' | 'view' | 'cut' | 'restored'> & {
  spec: Pick<BoardSpec<never>, 'id' | 'name'>
}
