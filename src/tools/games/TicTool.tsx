import { useEffect, useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { bestMove, winner, type Mark } from '../../lib/games/tictactoe'
import { isTicKeep } from '../../lib/games/keep/boards'
import { shareGrid } from '../../lib/games/share'
import { TIC_SPEC } from '../../lib/games/boardSpecs'
import { StatusRow } from './BoardBar'
import { BoardPanel } from './BoardPanel'
import { isCpu, recordHud, useOutcome } from './boardKit'
import { useBoardTable } from './boardTable'
import { askFirst, GameShell, sfx, useGameWords, useKeys, useSavedGame, useSetting } from './engine'

const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
]

type Mode = 'easy' | 'hard' | 'friend' | 'link'

function winningLine(board: Mark[]): number[] {
  return LINES.find(([a, b, c]) => board[a] && board[a] === board[b] && board[a] === board[c]) ?? []
}

function empty(): Mark[] {
  return Array(9).fill(null)
}

/** Easy plays a random square most of the time but still takes a win it sees. */
function easyMove(board: Mark[], me: 'X' | 'O'): number {
  const open = board.flatMap((cell, index) => (cell ? [] : [index]))
  if (Math.random() < 0.35) return bestMove(board, me)
  return open[Math.floor(Math.random() * open.length)]
}

function Glyph({ mark }: { mark: Mark }) {
  if (mark === 'X')
    return (
      <svg viewBox="0 0 40 40" className="ttt-x" aria-hidden="true">
        <path d="M10 10 L30 30 M30 10 L10 30" />
      </svg>
    )
  if (mark === 'O')
    return (
      <svg viewBox="0 0 40 40" className="ttt-o" aria-hidden="true">
        <circle cx="20" cy="20" r="11" />
      </svg>
    )
  return null
}

export default function TicTool() {
  const [mode, setMode] = useSetting<Mode>('tictactoe', 'mode', 'hard')
  const [youFirst, setYouFirst] = useSetting<'you' | 'cpu'>('tictactoe', 'first', 'you')
  const [board, setBoard] = useState<Mark[]>(empty)
  const [round, setRound] = useState(0)
  const [last, setLast] = useState(-1)

  const words = useGameWords()
  const vsCpu = isCpu(mode)
  // X always moves first; in solo games you are X unless the computer starts.
  const human: 'X' | 'O' = vsCpu && youFirst === 'cpu' ? 'O' : 'X'
  const cpu: 'X' | 'O' = human === 'X' ? 'O' : 'X'
  const result = winner(board)
  const turn: 'X' | 'O' = board.filter(Boolean).length % 2 === 0 ? 'X' : 'O'
  const line = winningLine(board)
  const load = (kept: Mark[]) => {
    setBoard(kept)
    setLast(-1)
    setRound((value) => value + 1)
  }
  const table = useBoardTable({
    spec: TIC_SPEC,
    mode,
    setMode: (value) => setMode(value as Mode),
    first: youFirst,
    opts: '1',
    me: human === 'X' ? 0 : 1,
    game: board,
    load,
    names: ['X', 'O'],
  })
  const { title, phase } = table
  const record = useOutcome('tictactoe', mode, table.toFile)
  const saved = useSavedGame({
    id: `tictactoe.${mode}`,
    // Nothing is lost until you have made a mark yourself.
    state: mode === 'link' || result || !board.includes(human) ? null : { board, first: youFirst },
    on: board,
    valid: isTicKeep,
    load: (kept) => {
      if (kept.first !== youFirst) setYouFirst(kept.first)
      load(kept.board)
      table.restored(kept.board, '1', undefined)
    },
    detail: () => words.level(`tictactoe.${mode}`),
  })
  const cpuTurn = vsCpu && !result && turn === cpu && !saved.offer

  // The computer answers after a short beat so the move is visible.
  useEffect(() => {
    if (!cpuTurn) return
    const id = window.setTimeout(() => {
      setBoard((current) => {
        if (winner(current)) return current
        const index = mode === 'easy' ? easyMove(current, cpu) : bestMove(current, cpu)
        if (index < 0 || current[index]) return current
        const next = current.slice()
        next[index] = cpu
        setLast(index)
        sfx('place', 0.8)
        return next
      })
    }, 420)
    return () => window.clearTimeout(id)
  }, [cpuTurn, cpu, mode, round])

  const play = (index: number) => {
    if (board[index] || !table.yours || saved.offer) return
    table.note(index)
    const next = board.slice()
    next[index] = turn
    setBoard(next)
    setLast(index)
    sfx('place')
  }

  const restart = (nextMode = mode, nextFirst = youFirst) => {
    table.begin('1', nextMode, nextFirst)
    load(empty())
  }

  // By link a move can be taken back until it is sent; here the game is too short to need it.
  const undo = () => {
    const at = table.moves.at(-1)
    if (!table.linked || !table.canUndo || at === undefined) return
    const previous = board.slice()
    previous[at] = null
    table.cut(previous)
    setBoard(previous)
    setLast(-1)
    sfx('whoosh')
  }

  useKeys((key) => {
    if ((key === 'u' || key === 'U') && table.linked) {
      undo()
      return true
    }
    if (key === 'h' || key === 'H') {
      table.hint.ask()
      return true
    }
  })

  const status =
    table.status ??
    (result
      ? title
      : cpuTurn
        ? words.L('Computer is thinking…', 'कंप्यूटर सोच रहा है…')
        : table.side !== null
          ? words.L(`Your move. You are ${turn}`, `आपकी चाल, आप ${turn} हैं`)
          : words.L(`${turn} to move`, `${turn} की चाल`))

  return (
    <GameShell
      id={`tictactoe.${mode}`}
      title="Tic-tac-toe"
      lede="Three in a row wins. Play the computer on easy or unbeatable, or pass the device to a friend."
      phase={phase}
      bestMode="none"
      saved={saved}
      outcome={!table.outcome ? undefined : mode === 'friend' ? 'none' : table.toFile}
      share={() => ({
        mode: words.level(`tictactoe.${mode}`),
        lines: [
          result === 'draw'
            ? words.L('A draw', 'बराबरी')
            : mode === 'friend'
              ? title
              : table.outcome === 'win'
                ? words.L('I won', 'मैं जीता')
                : mode === 'link'
                  ? words.L('My friend won', 'मेरा दोस्त जीता')
                  : words.L('The computer won', 'कंप्यूटर जीता'),
        ],
        grid: shareGrid(
          [0, 3, 6].map((at) => board.slice(at, at + 3).map((mark) => mark ?? '')),
          { X: '\u274C', O: '\u2B55', '': '\u2B1C' },
        ),
      })}
      result="banner"
      overTitle={title}
      wonTitle={title}
      hud={mode === 'friend' ? [{ label: 'Turn', value: result ? '–' : turn }] : recordHud(record)}
      onRestart={() => restart()}
      maxWidth={480}
      toolbar={
        <>
          <Segmented
            label={words.L('Opponent', 'सामने')}
            value={mode}
            onChange={(value) =>
              askFirst(
                () => {
                  setMode(value)
                  restart(value, youFirst)
                },
                { lost: value === mode },
              )
            }
            options={[
              { value: 'easy', label: words.L('Easy', 'आसान') },
              { value: 'hard', label: words.L('Unbeatable', 'अजेय') },
              { value: 'friend', label: words.L('2 players', '2 खिलाड़ी') },
              { value: 'link', label: words.L('By link', 'लिंक से') },
            ]}
          />
          {mode !== 'friend' ? (
            <Segmented
              label={words.L('First move', 'पहली चाल')}
              value={youFirst}
              onChange={(value) =>
                askFirst(() => {
                  setYouFirst(value)
                  restart(mode, value)
                })
              }
              options={[
                { value: 'you', label: words.L('You', 'आप') },
                { value: 'cpu', label: mode === 'link' ? words.L('Friend', 'दोस्त') : words.L('Computer', 'कंप्यूटर') },
              ]}
            />
          ) : null}
        </>
      }
    >
      <StatusRow
        table={table}
        onUndo={table.linked ? undo : undefined}
        canUndo
        color={turn === 'X' && !result ? '#c9f150' : '#f4f1e4'}
        thinking={cpuTurn}
      >
        {status}
      </StatusRow>
      <div className="game-board ttt-board" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        {board.map((mark, index) => (
          <button
            key={`${round}-${index}`}
            type="button"
            className="game-cell"
            data-win={line.includes(index) || undefined}
            data-last={index === last && !result ? true : undefined}
            data-mark={table.marks.get(index)}
            disabled={!!mark || !table.yours || saved.offer}
            onClick={() => play(index)}
            aria-label={words.L(
              `Row ${Math.floor(index / 3) + 1}, column ${(index % 3) + 1}: ${mark ?? 'empty'}`,
              `पंक्ति ${Math.floor(index / 3) + 1}, कॉलम ${(index % 3) + 1}: ${mark ?? 'खाली'}`,
            )}
          >
            <Glyph mark={mark} />
          </button>
        ))}
      </div>
      <BoardPanel table={table} />
    </GameShell>
  )
}
