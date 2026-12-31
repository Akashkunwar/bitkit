import { useState, type CSSProperties } from 'react'
import {
  bestConnectColumn,
  dropConnect,
  dropRow,
  freshConnect,
  winningCells,
  type Connect,
} from '../../lib/games/connect4'
import { CONNECT_SPEC } from '../../lib/games/boardSpecs'
import { isConnectKeep } from '../../lib/games/keep/boards'
import { askFirst, GameShell, sfx, useGameWords, useKeys, useSetting } from './engine'
import { ModeBar, StatusRow } from './BoardBar'
import { BoardPanel } from './BoardPanel'
import { recordHud, useBoardGame, useCpuTurn, useOutcome, type First, type Mode, isCpu, levelOf } from './boardKit'
import { useBoardTable } from './boardTable'

const COLOR = { 1: '#ef5b47', 2: '#ffd54a' } as const

const startOpts = (mode: Mode, first: First) => (isCpu(mode) && first === 'cpu' ? '2' : '1')

function fallMs(row: number) {
  return 140 + row * 55
}

export default function ConnectTool() {
  const [mode, setMode] = useSetting<Mode>('connect', 'mode', 'medium')
  const [first, setFirst] = useSetting<First>('connect', 'first', 'you')
  const [game, setGame] = useState<Connect>(() => freshConnect(startOpts(mode, first) === '2' ? 2 : 1))
  const [history, setHistory] = useState<Connect[]>([])
  const [last, setLast] = useState(-1)
  const [hover, setHover] = useState(-1)
  const [cursor, setCursor] = useState(3)
  const [round, setRound] = useState(0)
  const words = useGameWords()
  const { L } = words
  const names: [string, string] = [L('Red', 'लाल'), L('Yellow', 'पीला')]

  const load = (kept: Connect, steps: Connect[] = []) => {
    setGame(kept)
    setHistory(steps)
    setLast(-1)
    setRound((value) => value + 1)
  }
  const table = useBoardTable({
    spec: CONNECT_SPEC,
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

  const vsCpu = isCpu(mode)
  const cpuTurn = vsCpu && !game.winner && game.turn === 2
  const humanTurn = table.yours
  const win = shown.winner === 1 || shown.winner === 2 ? winningCells(shown.cells) : []
  const { outcome, title, phase } = table
  const record = useOutcome('connect', mode, table.toFile)

  const drop = (col: number, byCpu: boolean) => {
    const row = dropRow(game.cells, col)
    if (row < 0 || game.winner) {
      if (!byCpu) sfx('error')
      return
    }
    const next = dropConnect(game, col)
    table.note(col)
    if (!byCpu) setHistory((list) => [...list, game])
    setLast(row * 7 + col)
    setGame(next)
    const pitch = byCpu ? 0.85 : 1
    window.setTimeout(() => sfx('drop', pitch), fallMs(row) * 0.8)
  }

  const { saved, shell } = useBoardGame({
    id: 'connect',
    mode,
    first,
    setFirst,
    game,
    history,
    table,
    startOpts,
    valid: isConnectKeep,
    load,
    detail: (kept, words) => {
      const played = kept.cells.filter(Boolean).length
      return words.L(`${played} discs played`, `${played} चालें हुईं`)
    },
  })

  useCpuTurn(cpuTurn && !saved.offer, game, () => drop(bestConnectColumn(game, levelOf(mode)), true), 700)

  const restart = (nextMode = mode, nextFirst = first) => {
    setGame(freshConnect(startOpts(nextMode, nextFirst) === '2' ? 2 : 1))
    table.begin(startOpts(nextMode, nextFirst), nextMode, nextFirst)
    setHistory([])
    setLast(-1)
    setRound((value) => value + 1)
  }

  const undo = () => {
    const previous = history[history.length - 1]
    if (!previous || !table.canUndo || (vsCpu && game.winner)) return
    table.cut(previous)
    setHistory(history.slice(0, -1))
    setGame(previous)
    setLast(-1)
    sfx('whoosh')
  }

  const play = (col: number) => {
    if (!humanTurn) return
    setCursor(col)
    drop(col, false)
  }

  useKeys((key, event) => {
    if ((key === 'Enter' || key === ' ') && !(event.target as HTMLElement)?.closest?.('button, a, [role="radio"]')) {
      play(cursor)
      return true
    }
    if (key >= '1' && key <= '7') {
      play(Number(key) - 1)
      return true
    }
    if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
      setCursor((col) => Math.max(0, col - 1))
      setHover(-1)
      sfx('move')
      return true
    }
    if (key === 'ArrowRight' || key === 'd' || key === 'D') {
      setCursor((col) => Math.min(6, col + 1))
      setHover(-1)
      sfx('move')
      return true
    }
    if (key === 'ArrowDown' || key === 's' || key === 'S') {
      play(cursor)
      return true
    }
    if (key === 'u' || key === 'U') {
      undo()
      return true
    }
    if (key === 'h' || key === 'H') {
      table.hint.ask()
      return true
    }
  })

  const aim = hover >= 0 ? hover : cursor
  const mover = names[game.turn - 1]
  const status =
    table.status ??
    (game.winner
      ? title
      : cpuTurn
        ? L('Computer is thinking…', 'कंप्यूटर सोच रहा है…')
        : table.side !== null
          ? L(`Your move. You are ${mover}.`, `आपकी चाल। आपका रंग ${mover} है।`)
          : L(`${mover} to move`, `${mover} की चाल`))

  return (
    <GameShell
      id={`connect.${mode}`}
      title="Four in a Row"
      lede="Drop discs into the columns. Four in a row across, down, or diagonally wins."
      phase={phase}
      bestMode="none"
      {...shell}
      result="banner"
      overTitle={title}
      wonTitle={title}
      message={outcome === 'draw' ? L('The board is full.', 'बोर्ड भर गया।') : undefined}
      hud={mode === 'friend' ? [{ label: 'Turn', value: game.winner ? '–' : mover }] : recordHud(record)}
      onRestart={() => restart()}
      maxWidth={580}
      help={[
        ['1–7', L('drop in a column', 'कॉलम में गिराएँ')],
        ['← →', L('aim', 'कॉलम चुनें')],
        ['↓ / Enter', L('drop', 'गिराएँ')],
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
      >
        {status}
      </StatusRow>
      <div className="c4" data-over={shown.winner ? true : undefined} onMouseLeave={() => setHover(-1)}>
        <div className="c4-aim" aria-hidden="true">
          {Array.from({ length: 7 }, (_, col) => (
            <span key={col}>
              {humanTurn && col === aim && dropRow(game.cells, col) >= 0 ? (
                <i className="c4-disc" data-p={game.turn} />
              ) : null}
            </span>
          ))}
        </div>
        <div className="c4-board">
          {Array.from({ length: 7 }, (_, col) => {
            const full = dropRow(game.cells, col) < 0
            const landing = humanTurn && col === aim ? dropRow(game.cells, col) : -1
            return (
              <button
                key={col}
                type="button"
                className="c4-col"
                data-aim={humanTurn && col === aim ? true : undefined}
                disabled={!humanTurn || full}
                aria-label={L(`Column ${col + 1}${full ? ', full' : ''}`, `कॉलम ${col + 1}${full ? ', भरा' : ''}`)}
                onMouseEnter={() => setHover(col)}
                onFocus={() => setCursor(col)}
                onClick={() => play(col)}
              >
                {Array.from({ length: 6 }, (_, row) => {
                  const index = row * 7 + col
                  const cell = shown.cells[index]
                  const isLast = index === last && !table.view
                  const style = isLast
                    ? ({
                        '--fall': `${-(row + 1) * 112}%`,
                        '--fall-ms': `${fallMs(row)}ms`,
                      } as CSSProperties)
                    : undefined
                  return (
                    <span
                      key={row}
                      className="c4-slot"
                      data-landing={row === landing || undefined}
                      data-win={win.includes(index) || undefined}
                      data-last={isLast && !game.winner ? true : undefined}
                      data-mark={table.marks.get(index)}
                    >
                      {cell ? (
                        <i
                          key={isLast ? `${round}-${index}-drop` : `${round}-${index}`}
                          className="c4-disc"
                          data-p={cell}
                          data-drop={isLast || undefined}
                          style={style}
                        />
                      ) : null}
                    </span>
                  )
                })}
              </button>
            )
          })}
        </div>
        <div className="c4-labels" aria-hidden="true">
          {Array.from({ length: 7 }, (_, col) => (
            <span key={col}>{col + 1}</span>
          ))}
        </div>
      </div>
      <BoardPanel table={table} />
    </GameShell>
  )
}
