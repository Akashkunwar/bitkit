import { useRef, useState } from 'react'
import { bestFiveMove, findFive, FIVE_N, freshFive, playFive, type Five } from '../../lib/games/five'
import { FIVE_SPEC } from '../../lib/games/boardSpecs'
import { isFiveKeep } from '../../lib/games/keep/boards'
import { askFirst, GameShell, sfx, useGameWords, useKeys, useSetting } from './engine'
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

const COLOR = { 1: '#1b1d17', 2: '#f4f1e4' } as const
const STARS = [3 * FIVE_N + 3, 3 * FIVE_N + 11, 7 * FIVE_N + 7, 11 * FIVE_N + 3, 11 * FIVE_N + 11]
const CENTER = Math.floor((FIVE_N * FIVE_N) / 2)

const startOpts = () => '1'

function Lines({ win }: { win: number[] }) {
  const ends = win.length ? [win[0], win[win.length - 1]] : null
  const at = (index: number) => [(index % FIVE_N) + 0.5, Math.floor(index / FIVE_N) + 0.5]
  return (
    <svg className="gm-lines" viewBox={`0 0 ${FIVE_N} ${FIVE_N}`} aria-hidden="true">
      {Array.from({ length: FIVE_N }, (_, k) => (
        <g key={k}>
          <line x1={0.5} x2={FIVE_N - 0.5} y1={k + 0.5} y2={k + 0.5} />
          <line y1={0.5} y2={FIVE_N - 0.5} x1={k + 0.5} x2={k + 0.5} />
        </g>
      ))}
      {STARS.map((index) => {
        const [x, y] = at(index)
        return <circle key={index} cx={x} cy={y} r={0.1} />
      })}
      {ends ? (
        <line
          className="gm-winline"
          x1={at(ends[0])[0]}
          y1={at(ends[0])[1]}
          x2={at(ends[1])[0]}
          y2={at(ends[1])[1]}
          pathLength={1}
        />
      ) : null}
    </svg>
  )
}

export default function FiveTool() {
  const [mode, setMode] = useSetting<Mode>('five', 'mode', 'medium')
  const [first, setFirst] = useSetting<First>('five', 'first', 'you')
  const [game, setGame] = useState<Five>(freshFive)
  const [history, setHistory] = useState<Five[]>([])
  const [last, setLast] = useState(-1)
  const [focusCell, setFocusCell] = useState(CENTER)
  const [pending, setPending] = useState(-1)
  const words = useGameWords()
  const { L } = words
  const names: [string, string] = [L('Black', 'काला'), L('White', 'सफ़ेद')]

  const load = (kept: Five, steps: Five[] = []) => {
    setPending(-1)
    setGame(kept)
    setHistory(steps)
    setLast(-1)
  }
  // Black always moves first; you are Black unless the computer starts.
  const table = useBoardTable({
    spec: FIVE_SPEC,
    mode,
    setMode,
    first,
    opts: startOpts(),
    me: first === 'cpu' ? 1 : 0,
    game,
    load,
    names,
  })
  const shown = table.view ?? game

  const vsCpu = isCpu(mode)
  const humanTurn = table.yours
  const cpuTurn = vsCpu && !game.winner && !humanTurn
  const win = shown.winner === 1 || shown.winner === 2 ? findFive(shown.cells) : []
  const moves = game.cells.filter(Boolean).length

  const { outcome, title, phase } = table
  const record = useOutcome('five', mode, table.toFile)

  // On a phone a crossing is ~22px, so a touch first shows the stone and a
  // second tap on it confirms; a mouse click places at once.
  const pointer = useRef('mouse')
  const gridRef = useRef<HTMLDivElement>(null)

  const place = (index: number, byCpu: boolean) => {
    const next = playFive(game, index)
    if (next === game) return
    setPending(-1)
    table.note(index)
    if (!byCpu) setHistory((list) => [...list, game])
    setLast(index)
    setGame(next)
    sfx('place', game.turn === 1 ? 0.9 : 1.15)
  }

  const { saved, shell } = useBoardGame({
    id: 'five',
    mode,
    first,
    setFirst,
    game,
    history,
    table,
    startOpts,
    valid: isFiveKeep,
    load,
    detail: (kept, words) => {
      const stones = kept.cells.filter(Boolean).length
      return words.L(`${stones} stones played`, `${stones} पत्थर रखे गए`)
    },
    line: (words) => words.L(`${moves} stones`, `${moves} पत्थर`),
  })

  useCpuTurn(
    cpuTurn && !saved.offer,
    game,
    () => place(bestFiveMove(game.cells, game.turn, levelOf(mode)), true),
    moves === 0 ? 400 : 560,
  )

  const restart = (nextMode = mode, nextFirst = first) => {
    table.begin(startOpts(), nextMode, nextFirst)
    load(freshFive())
  }

  const undo = () => {
    const previous = history[history.length - 1]
    if (!previous || !table.canUndo || (vsCpu && game.winner)) return
    table.cut(previous)
    setHistory(history.slice(0, -1))
    setPending(-1)
    setGame(previous)
    setLast(-1)
    sfx('whoosh')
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
  })

  const mover = names[game.turn - 1]
  const status =
    table.status ??
    (game.winner
      ? title
      : cpuTurn
        ? L('Computer is thinking…', 'कंप्यूटर सोच रहा है…')
        : pending >= 0
          ? L('Tap the stone again to place it', 'रखने के लिए पत्थर फिर छुएँ')
          : table.side !== null
            ? L(`Your move. You are ${mover}.`, `आपकी चाल। आपका रंग ${mover} है।`)
            : L(`${mover} to move`, `${mover} की चाल`))

  return (
    <GameShell
      id={`five.${mode}`}
      title="Gomoku"
      lede="Place stones on the crossings. The first to make an unbroken line of five, in any direction, wins."
      phase={phase}
      bestMode="none"
      {...shell}
      result="banner"
      overTitle={title}
      wonTitle={title}
      message={
        outcome === 'draw'
          ? L('The board is full.', 'बोर्ड भर गया।')
          : L(`Five in a row after ${moves} stones.`, `${moves} पत्थरों के बाद लगातार पाँच।`)
      }
      hud={mode === 'friend' ? [{ label: 'Turn', value: game.winner ? '–' : mover }] : recordHud(record)}
      onRestart={() => restart()}
      maxWidth={680}
      help={[
        [L('Click', 'क्लिक'), L('place a stone', 'पत्थर रखें')],
        [L('Arrows', 'तीर'), L('move between points', 'जगहों में घूमें')],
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
        color={game.winner ? undefined : COLOR[game.turn]}
        thinking={cpuTurn}
        onUndo={undo}
        canUndo={history.length > 0 && !(vsCpu && game.winner)}
        extra={
          <span className="board-tally">
            {L('Move', 'चाल')} {moves + (game.winner ? 0 : 1)}
          </span>
        }
      >
        {status}
      </StatusRow>
      <div className="gm-board" data-over={shown.winner ? true : undefined}>
        <Lines win={win} />
        <div
          ref={gridRef}
          className="gm-grid"
          role="grid"
          aria-label={L('Gomoku board', 'गोमोकू बोर्ड')}
          style={{ gridTemplateColumns: `repeat(${FIVE_N}, 1fr)` }}
          onKeyDown={(event) => gridArrows(event, FIVE_N, FIVE_N)}
          onPointerDown={(event) => {
            pointer.current = event.pointerType
          }}
        >
          {shown.cells.map((cell, index) => (
            <button
              key={index}
              type="button"
              data-i={index}
              data-mark={table.marks.get(index)}
              className="gm-pt"
              data-turn={humanTurn && !cell ? game.turn : undefined}
              tabIndex={index === focusCell ? 0 : -1}
              aria-disabled={!!cell || !humanTurn}
              aria-label={`${String.fromCharCode(65 + (index % FIVE_N))}${FIVE_N - Math.floor(index / FIVE_N)}: ${
                cell ? names[cell - 1] : L('empty', 'खाली')
              }`}
              onFocus={() => setFocusCell(index)}
              onClick={() => {
                if (!humanTurn || cell) return
                const tiny = (gridRef.current?.clientWidth ?? 999) / FIVE_N < 34
                if (pointer.current === 'touch' && tiny && pending !== index) {
                  setPending(index)
                  sfx('select')
                  return
                }
                place(index, false)
              }}
            >
              {!cell && index === pending && humanTurn ? (
                <span className="gm-stone" data-p={game.turn} data-pending />
              ) : null}
              {cell ? (
                <span
                  className="gm-stone"
                  data-p={cell}
                  data-win={win.includes(index) || undefined}
                  data-last={(index === last && !table.view) || undefined}
                />
              ) : null}
            </button>
          ))}
        </div>
      </div>
      <BoardPanel table={table} />
    </GameShell>
  )
}
