import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import {
  bestDraughtTurn,
  countDraughts,
  freshDraughts,
  legalDraughts,
  playDraughts,
  stepCode,
  type Draughts,
  type Move,
} from '../../lib/games/draughts'
import { DRAUGHTS_SPEC } from '../../lib/games/boardSpecs'
import { isDraughtsKeep } from '../../lib/games/keep/boards'
import { askFirst, buzz, GameShell, sfx, useGameWords, useKeys, useSetting } from './engine'
import { ModeBar, StatusRow } from './BoardBar'
import { BoardPanel } from './BoardPanel'
import {
  gridArrows,
  recordHud,
  useBoardGame,
  useCpuTurn,
  useOutcome,
  type First,
  type Mode,
  isCpu,
  levelOf,
} from './boardKit'
import { useBoardTable } from './boardTable'

const COLOR = { 1: '#ef5b47', [-1]: '#f4f1e4' } as const

/** The squares as drawn, from your own side of the board. */
const SQUARES = Array.from({ length: 64 }, (_, index) => index)
const TURNED = [...SQUARES].reverse()

const startOpts = (mode: Mode, first: First) => (isCpu(mode) && first === 'cpu' ? '2' : '1')

type Trail = { path: number[]; taken: { at: number; piece: number }[]; ply: number; dragged: boolean }

function Crown() {
  return (
    <svg viewBox="0 0 24 24" className="dr-crown" aria-hidden="true">
      <path d="M4 17 L3 7 L8.5 11 L12 5 L15.5 11 L21 7 L20 17 Z" />
      <rect x="4" y="18.5" width="16" height="2.2" rx="1" />
    </svg>
  )
}

export default function DraughtsTool() {
  const [mode, setMode] = useSetting<Mode>('draughts', 'mode', 'medium')
  const [first, setFirst] = useSetting<First>('draughts', 'first', 'you')
  const [game, setGame] = useState<Draughts>(() => freshDraughts(startOpts(mode, first) === '2' ? -1 : 1))
  const [history, setHistory] = useState<Draughts[]>([])
  const [selected, setSelected] = useState(-1)
  const [trail, setTrail] = useState<Trail | null>(null)
  const [drag, setDrag] = useState<{ from: number; dx: number; dy: number } | null>(null)
  const [nudge, setNudge] = useState<{ at: number; n: number } | null>(null)
  const plan = useRef<Move[]>([])
  const press = useRef<{ from: number; x: number; y: number; id: number; moving: boolean } | null>(null)
  const swallowUntil = useRef(0)
  const boardRef = useRef<HTMLDivElement>(null)
  const words = useGameWords()
  const { L } = words
  const names: [string, string] = [L('Red', 'लाल'), L('White', 'सफ़ेद')]
  const nameOf = (side: 1 | -1) => names[side === 1 ? 0 : 1]

  const load = (kept: Draughts, steps: Draughts[] = []) => {
    plan.current = []
    setGame(kept)
    setHistory(steps)
    setSelected(kept.chain)
    setTrail(null)
    setDrag(null)
  }
  const table = useBoardTable({
    spec: DRAUGHTS_SPEC,
    mode,
    setMode,
    first,
    opts: startOpts(mode, first),
    me: 0,
    game,
    load,
    names,
  })
  const shown = table.view ?? game
  // White by link sits on the other side, so that everyone moves up the board.
  const turned = table.linked && table.side === 1

  const vsCpu = isCpu(mode)
  const cpuTurn = vsCpu && !game.over && game.turn === -1
  const humanTurn = table.yours
  const moves = humanTurn ? legalDraughts(game) : []
  const movable = new Set(moves.map((move) => move.from))
  const mustJump = moves.some((move) => move.capture >= 0)
  const active = game.chain >= 0 ? game.chain : selected
  const targets = new Map(moves.filter((move) => move.from === active).map((move) => [move.to, move]))
  const counts = countDraughts(game.cells)

  const { outcome, title, phase } = table
  const record = useOutcome('draughts', mode, table.toFile)

  const apply = (move: Move, byCpu: boolean, dragged = false) => {
    const next = playDraughts(game, move)
    if (next === game) return
    table.note(stepCode(move))
    // Snapshot the start of each human turn for undo.
    if (!byCpu && game.chain < 0) setHistory((list) => [...list.slice(-60), game])
    const piece = game.cells[move.from]
    const crowned = Math.abs(next.cells[move.to]) === 2 && Math.abs(piece) === 1
    const continuing = game.chain >= 0 && trail
    setTrail({
      path: continuing ? [...trail.path, move.to] : [move.from, move.to],
      taken: [
        ...(continuing ? trail.taken : []),
        ...(move.capture >= 0 ? [{ at: move.capture, piece: game.cells[move.capture] }] : []),
      ],
      ply: (trail?.ply ?? 0) + 1,
      dragged,
    })
    if (crowned) sfx('power')
    else if (move.capture >= 0) {
      sfx('hit', 1 + (continuing ? trail.taken.length * 0.12 : 0))
      buzz(10)
    } else sfx('place', byCpu ? 0.85 : 1)
    setSelected(next.chain >= 0 && next.turn === game.turn ? next.chain : -1)
    setGame(next)
  }

  const { saved, shell } = useBoardGame({
    id: 'draughts',
    mode,
    first,
    setFirst,
    game,
    history,
    table,
    startOpts,
    valid: isDraughtsKeep,
    load,
    detail: (kept, words) => {
      const { side1, side2 } = countDraughts(kept.cells)
      return words.L(`${side1} red, ${side2} white`, `लाल ${side1}, सफ़ेद ${side2}`)
    },
    line: (words) =>
      words.L(`${counts.side1} red, ${counts.side2} white left`, `बचे: लाल ${counts.side1}, सफ़ेद ${counts.side2}`),
  })

  useCpuTurn(
    cpuTurn && !saved.offer,
    game,
    () => {
      const step = plan.current[0]
      const legal = step && legalDraughts(game).some((move) => move.from === step.from && move.to === step.to)
      if (!legal) plan.current = bestDraughtTurn(game, levelOf(mode))
      const move = plan.current.shift()
      if (move) apply(move, true)
    },
    game.chain >= 0 ? 360 : 560,
  )

  const restart = (nextMode = mode, nextFirst = first) => {
    plan.current = []
    setGame(freshDraughts(startOpts(nextMode, nextFirst) === '2' ? -1 : 1))
    table.begin(startOpts(nextMode, nextFirst), nextMode, nextFirst)
    setHistory([])
    setSelected(-1)
    setTrail(null)
    setDrag(null)
  }

  const undo = () => {
    const previous = history[history.length - 1]
    if (!previous || !table.canUndo || (vsCpu && game.over)) return
    plan.current = []
    table.cut(previous)
    setHistory(history.slice(0, -1))
    setGame(previous)
    setSelected(-1)
    setTrail(null)
    sfx('whoosh')
  }

  const refuse = (at: number) => {
    sfx('error')
    setNudge({ at, n: (nudge?.n ?? 0) + 1 })
  }

  const click = (index: number) => {
    // A drag ends with a click on the square it started from; ignore it.
    if (performance.now() < swallowUntil.current) return
    if (!humanTurn) return
    const move = targets.get(index)
    if (move) return apply(move, false)
    if (game.chain >= 0) return refuse(game.chain)
    if (movable.has(index)) {
      setSelected(index === selected ? -1 : index)
      sfx('select')
      return
    }
    if (game.cells[index] * game.turn > 0) return refuse(index)
    setSelected(-1)
  }

  const onPointerDown = (event: ReactPointerEvent, index: number) => {
    if (!humanTurn || !movable.has(index) || (game.chain >= 0 && index !== game.chain)) return
    if (event.button !== 0) return
    press.current = { from: index, x: event.clientX, y: event.clientY, id: event.pointerId, moving: false }
    ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  }

  const onPointerMove = (event: ReactPointerEvent) => {
    const start = press.current
    if (!start || event.pointerId !== start.id) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (!start.moving && Math.hypot(dx, dy) < 7) return
    if (!start.moving) {
      start.moving = true
      setSelected(start.from)
    }
    setDrag({ from: start.from, dx, dy })
  }

  const onPointerUp = (event: ReactPointerEvent) => {
    const start = press.current
    press.current = null
    if (!start || !start.moving) return
    setDrag(null)
    swallowUntil.current = performance.now() + 250
    const under = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-i]')
    const to = under && boardRef.current?.contains(under) ? Number(under.dataset.i) : -1
    const move = moves.find((item) => item.from === start.from && item.to === to)
    if (move) apply(move, false, true)
  }

  useKeys((key) => {
    if (key === 'u' || key === 'U') {
      undo()
      return true
    }
    if (key === 'h' || key === 'H') {
      table.hint.ask()
      return true
    }
    if (key === 'Escape' && selected >= 0 && game.chain < 0) {
      setSelected(-1)
      return true
    }
  })

  const message =
    outcome === 'draw'
      ? L('Forty moves each without a capture.', 'दोनों ने चालीस चालें बिना कोई गोटी मारे चलीं।')
      : L(
          `${nameOf(game.over === 1 ? -1 : 1)} has no moves left.`,
          `${nameOf(game.over === 1 ? -1 : 1)} के पास कोई चाल नहीं बची।`,
        )
  const mover = nameOf(game.turn)
  const status =
    table.status ??
    (game.over
      ? title
      : cpuTurn
        ? L('Computer is thinking…', 'कंप्यूटर सोच रहा है…')
        : game.chain >= 0
          ? L('Keep jumping. The same piece must capture again.', 'छलाँग जारी रखें। यही गोटी फिर मारेगी।')
          : table.side !== null
            ? mustJump
              ? L('Your move. You must capture.', 'आपकी चाल। गोटी मारना ज़रूरी है।')
              : L(`Your move. You are ${mover}.`, `आपकी चाल। आपका रंग ${mover} है।`)
            : mustJump
              ? L(`${mover} to move, and must capture`, `${mover} की चाल, मारना ज़रूरी है`)
              : L(`${mover} to move`, `${mover} की चाल`))

  const last = trail && !table.view ? trail.path[trail.path.length - 1] : -1
  const lastFrom = trail ? trail.path[trail.path.length - 2] : -1

  return (
    <GameShell
      id={`draughts.${mode}`}
      title="Checkers"
      lede="Red plays up the board. Captures are compulsory, jumps chain, and a man that reaches the far row is crowned."
      phase={phase}
      bestMode="none"
      {...shell}
      result="banner"
      overTitle={title}
      wonTitle={title}
      message={message}
      hud={
        mode !== 'friend'
          ? recordHud(record)
          : [
              { label: 'Red', value: counts.side1, tone: 'accent' },
              { label: 'White', value: counts.side2 },
            ]
      }
      onRestart={() => restart()}
      maxWidth={600}
      help={[
        [L('Click / drag', 'क्लिक / खींचें'), L('move a piece', 'गोटी चलाएँ')],
        [L('Arrows', 'तीर'), L('move between squares', 'खानों में घूमें')],
        ['U', words.L('undo', 'पिछली चाल वापस')],
        ['H', words.L('hint', 'संकेत')],
      ]}
      toolbar={
        <ModeBar
          byLink
          mode={mode}
          first={first}
          onMode={(value) =>
            askFirst(
              () => {
                setMode(value)
                restart(value, first)
              },
              // Each opponent keeps an unfinished game of its own.
              { lost: value === mode },
            )
          }
          onFirst={(value) =>
            askFirst(() => {
              setFirst(value)
              restart(mode, value)
            })
          }
        />
      }
    >
      <StatusRow
        table={table}
        color={game.over ? undefined : COLOR[game.turn]}
        thinking={cpuTurn}
        onUndo={undo}
        canUndo={history.length > 0 && !(vsCpu && game.over)}
        extra={
          <span
            className="board-tally"
            aria-label={L(
              `Red ${counts.side1} pieces, White ${counts.side2} pieces`,
              `लाल ${counts.side1} गोटियाँ, सफ़ेद ${counts.side2} गोटियाँ`,
            )}
          >
            <i style={{ background: COLOR[1] }} />
            {counts.side1}
            <i style={{ background: COLOR[-1] }} />
            {counts.side2}
          </span>
        }
      >
        {status}
      </StatusRow>
      <div
        ref={boardRef}
        className="dr-board"
        role="grid"
        aria-label={L('Checkers board', 'चेकर्स बोर्ड')}
        onKeyDown={(event) => gridArrows(event, 8, 8, turned)}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          press.current = null
          setDrag(null)
        }}
      >
        {(turned ? TURNED : SQUARES).map((index) => {
          const piece = shown.cells[index]
          const row = index >> 3
          const col = index & 7
          const dark = (row + col) % 2 === 1
          const target = targets.get(index)
          const ghost = table.view ? undefined : trail?.taken.find((item) => item.at === index)
          const isLast = index === last
          const fromCell = isLast && !trail?.dragged ? lastFrom : -1
          const style: CSSProperties = {}
          if (fromCell >= 0) {
            ;(style as Record<string, number>)['--dx'] = ((fromCell & 7) - col) * (turned ? -1 : 1)
            ;(style as Record<string, number>)['--dy'] = ((fromCell >> 3) - row) * (turned ? -1 : 1)
          }
          if (drag?.from === index) style.transform = `translate(${drag.dx}px, ${drag.dy}px) scale(1.1)`
          const side = piece > 0 ? 1 : -1
          const winner = shown.over === side && piece !== 0
          const label = `${'ABCDEFGH'[col]}${8 - row}: ${
            piece
              ? `${nameOf(side)} ${Math.abs(piece) === 2 ? L('king', 'बादशाह') : L('man', 'गोटी')}`
              : L('empty', 'खाली')
          }${target ? L(', legal move', ', यहाँ जा सकते हैं') : ''}`
          return (
            <button
              key={index}
              type="button"
              data-i={index}
              className="dr-sq"
              data-dark={dark || undefined}
              data-target={target ? (target.capture >= 0 ? 'jump' : 'step') : undefined}
              data-trail={(!table.view && trail?.path.includes(index)) || undefined}
              data-mark={table.marks.get(index)}
              data-selected={index === active && piece !== 0 && humanTurn ? true : undefined}
              data-must={mustJump && movable.has(index) && game.chain < 0 && index !== active ? true : undefined}
              data-movable={movable.has(index) || undefined}
              tabIndex={dark ? 0 : -1}
              aria-label={label}
              onClick={() => click(index)}
              onPointerDown={(event) => onPointerDown(event, index)}
            >
              {ghost && !piece ? (
                <span key={`g${trail?.ply}`} className="dr-piece is-ghost" data-side={ghost.piece > 0 ? 1 : -1} />
              ) : null}
              {piece ? (
                <span
                  key={isLast ? `p${trail?.ply}` : 'p'}
                  className="dr-piece"
                  data-side={side}
                  data-king={Math.abs(piece) === 2 || undefined}
                  data-slide={fromCell >= 0 || undefined}
                  data-drag={drag?.from === index || undefined}
                  data-win={winner || undefined}
                  data-nudge={nudge?.at === index ? nudge.n % 2 : undefined}
                  style={style}
                >
                  {Math.abs(piece) === 2 ? <Crown /> : null}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>
      <BoardPanel table={table} />
    </GameShell>
  )
}
