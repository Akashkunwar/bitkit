import { useState, type CSSProperties } from 'react'
import {
  bestReversiMove,
  flips,
  freshReversi,
  playReversi,
  reversiMoves,
  reversiScore,
  type Reversi,
} from '../../lib/games/reversi'
import { REVERSI_SPEC } from '../../lib/games/boardSpecs'
import { isReversiKeep } from '../../lib/games/keep/boards'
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

const COLOR = { 1: '#1b1d17', [-1]: '#f4f1e4' } as const

const startOpts = () => '1'

type LastMove = { at: number; flipped: number[]; ply: number }

export default function ReversiTool() {
  const [mode, setMode] = useSetting<Mode>('reversi', 'mode', 'medium')
  const [first, setFirst] = useSetting<First>('reversi', 'first', 'you')
  const [game, setGame] = useState<Reversi>(freshReversi)
  const [history, setHistory] = useState<Reversi[]>([])
  const [last, setLast] = useState<LastMove | null>(null)
  const [hover, setHover] = useState(-1)
  const words = useGameWords()
  const { L } = words
  const names: [string, string] = [L('Black', 'काला'), L('White', 'सफ़ेद')]
  const nameOf = (side: 1 | -1) => names[side === 1 ? 0 : 1]

  const load = (kept: Reversi, steps: Reversi[] = []) => {
    setGame(kept)
    setHistory(steps)
    setLast(null)
    setHover(-1)
  }
  // Black always moves first; you are Black unless the computer starts.
  const table = useBoardTable({
    spec: REVERSI_SPEC,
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
  const human: 1 | -1 | 0 = table.side === null ? 0 : table.side === 0 ? 1 : -1
  const humanTurn = table.yours
  const cpuTurn = vsCpu && !game.over && !humanTurn
  const legal = humanTurn ? new Set(reversiMoves(game.cells, game.turn)) : new Set<number>()
  const preview = humanTurn && legal.has(hover) ? new Set(flips(game.cells, hover, game.turn)) : new Set<number>()
  const { you: black, them: white } = reversiScore(game.cells)
  // The count above the board follows a look back; the result does not.
  const tally = reversiScore(shown.cells)
  const leader = black === white ? 0 : black > white ? 1 : -1

  const { title, phase } = table
  const record = useOutcome('reversi', mode, table.toFile)

  const play = (index: number, byCpu: boolean) => {
    const flipped = flips(game.cells, index, game.turn)
    if (!flipped.length) {
      if (!byCpu) sfx('error')
      return
    }
    const next = playReversi(game, index)
    table.note(index)
    if (!byCpu) setHistory((list) => [...list, game])
    setLast({ at: index, flipped, ply: (last?.ply ?? 0) + 1 })
    setGame(next)
    setHover(-1)
    sfx('place', byCpu ? 0.85 : 1)
    flipped.slice(0, 6).forEach((_, n) => window.setTimeout(() => sfx('flip', 1 + n * 0.08), 90 + n * 55))
    if (next.passed && !next.over) window.setTimeout(() => sfx('error'), 420)
  }

  const { saved, shell } = useBoardGame({
    id: 'reversi',
    mode,
    first,
    setFirst,
    game,
    history,
    table,
    startOpts,
    valid: isReversiKeep,
    load,
    detail: (kept, words) => {
      const { you, them } = reversiScore(kept.cells)
      return words.L(`Black ${you}, White ${them}`, `काला ${you}, सफ़ेद ${them}`)
    },
    line: (words) => words.L(`Black ${black}, White ${white}`, `काला ${black}, सफ़ेद ${white}`),
  })

  useCpuTurn(cpuTurn && !saved.offer, game, () => play(bestReversiMove(game, levelOf(mode)), true), 650)

  const restart = (nextMode = mode, nextFirst = first) => {
    table.begin(startOpts(), nextMode, nextFirst)
    load(freshReversi())
  }

  const undo = () => {
    const previous = history[history.length - 1]
    if (!previous || !table.canUndo || (vsCpu && game.over)) return
    table.cut(previous)
    setHistory(history.slice(0, -1))
    setGame(previous)
    setLast(null)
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

  const passNote =
    !game.passed || game.over
      ? ''
      : game.passed === human
        ? L('You have no move, so your turn passes. ', 'आपके पास चाल नहीं है, बारी आगे गई। ')
        : vsCpu
          ? L('The computer has no move and passes. ', 'कंप्यूटर के पास चाल नहीं है, बारी आगे गई। ')
          : L(
              `${nameOf(game.passed)} has no move and passes. `,
              `${nameOf(game.passed)} के पास चाल नहीं है, बारी आगे गई। `,
            )
  const mover = nameOf(game.turn)
  const status =
    table.status ??
    (game.over
      ? `${title} ${black}–${white}`
      : passNote +
        (cpuTurn
          ? L('Computer is thinking…', 'कंप्यूटर सोच रहा है…')
          : human
            ? L(`Your move. You are ${mover}.`, `आपकी चाल। आपका रंग ${mover} है।`)
            : L(`${mover} to move`, `${mover} की चाल`)))

  return (
    <GameShell
      id={`reversi.${mode}`}
      title="Reversi"
      lede="Place a disc so it flanks a line of the other colour, and flip them all. Most discs when the board locks wins."
      phase={phase}
      bestMode="none"
      {...shell}
      result="banner"
      overTitle={title}
      wonTitle={title}
      message={L(`${black}–${white} in discs.`, `गोटियाँ ${black}–${white}.`)}
      hud={
        mode !== 'friend'
          ? recordHud(record)
          : [
              { label: 'Black', value: black, tone: 'accent' },
              { label: 'White', value: white },
            ]
      }
      onRestart={() => restart()}
      maxWidth={600}
      help={[
        [L('Click', 'क्लिक'), L('place a disc on a dot', 'बिंदी पर गोटी रखें')],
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
              `Black ${tally.you} discs, White ${tally.them} discs`,
              `काला ${tally.you}, सफ़ेद ${tally.them}`,
            )}
          >
            <i style={{ background: COLOR[1] }} />
            {tally.you}
            <i style={{ background: COLOR[-1] }} />
            {tally.them}
          </span>
        }
      >
        {status}
      </StatusRow>
      <div
        className="rv-board"
        data-over={shown.over || undefined}
        role="grid"
        aria-label={L('Reversi board', 'रिवर्सी बोर्ड')}
        onKeyDown={(event) => gridArrows(event, 8, 8)}
        onMouseLeave={() => setHover(-1)}
      >
        {shown.cells.map((cell, index) => {
          const row = index >> 3
          const col = index & 7
          const flipAt = table.view ? -1 : (last?.flipped.indexOf(index) ?? -1)
          const lastRow = last ? last.at >> 3 : 0
          const lastCol = last ? last.at & 7 : 0
          const distance = Math.max(Math.abs(row - lastRow), Math.abs(col - lastCol))
          const style = flipAt >= 0 ? ({ '--delay': `${distance * 70}ms` } as CSSProperties) : undefined
          const isLegal = legal.has(index)
          return (
            <button
              key={index}
              type="button"
              data-i={index}
              className="rv-sq"
              data-legal={isLegal || undefined}
              data-mark={table.marks.get(index)}
              data-star={[18, 21, 42, 45].includes(index) || undefined}
              tabIndex={isLegal ? 0 : -1}
              aria-disabled={!isLegal || !humanTurn}
              aria-label={`${'ABCDEFGH'[col]}${row + 1}: ${
                cell ? nameOf(cell as 1 | -1) : isLegal ? L('legal move', 'यहाँ रख सकते हैं') : L('empty', 'खाली')
              }`}
              onMouseEnter={() => setHover(index)}
              onFocus={() => setHover(index)}
              onClick={() => humanTurn && isLegal && play(index, false)}
            >
              {cell ? (
                <span
                  key={flipAt >= 0 || last?.at === index ? `d${last?.ply}` : 'd'}
                  className="rv-disc"
                  data-side={cell}
                  data-flip={flipAt >= 0 || undefined}
                  data-placed={(!table.view && last?.at === index) || undefined}
                  data-would={preview.has(index) || undefined}
                  data-win={shown.over && cell === leader ? true : undefined}
                  style={style}
                />
              ) : isLegal ? (
                <span className="rv-hint" data-side={game.turn} data-hover={index === hover || undefined} />
              ) : null}
              {last?.at === index && !game.over ? <i className="rv-last" aria-hidden="true" /> : null}
            </button>
          )
        })}
      </div>
      <BoardPanel table={table} />
    </GameShell>
  )
}
