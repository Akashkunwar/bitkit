import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Check, Eraser, Lightbulb, Pencil, Undo2 } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { dailyLevel, dailySeed } from '../../lib/games/daily'
import {
  isSudokuKeep,
  packGrid,
  packNotes,
  SUDOKU_UNDO_KEPT,
  unpackGrid,
  unpackNotes,
} from '../../lib/games/keep/sudoku'
import { mulberry32 } from '../../lib/games/random'
import { boxOf, candidates, freshSudoku, PEERS, sudokuConflicts, type SudokuLevel } from '../../lib/games/sudoku'
import {
  askFirst,
  DailyButton,
  formatTime,
  GameShell,
  sfx,
  useDaily,
  useDailyLabel,
  useGameWords,
  useKeys,
  useSavedGame,
  useSetting,
  useStopwatch,
  type Phase,
} from './engine'
import { Confetti } from './puzzleArt'
import { focusCell, KEY_DIR, onControl, stepCursor } from './puzzleKit'

type Snapshot = { grid: number[]; notes: number[] }

type Game = {
  id: number
  /** The level, or the day of a daily puzzle. */
  slot: string
  /** Time already on the clock when a saved game carries on. */
  from: number
  level: SudokuLevel
  solution: number[]
  given: boolean[]
  grid: number[]
  /** Pencil marks per cell as a 9-bit mask. */
  notes: number[]
  history: Snapshot[]
  mistakes: number
  hints: number
  /** Cell of the last entry, the centre of the win ripple. */
  last: number
}

let nextId = 1

/** A daily slot always deals that day's puzzle, a level a new one. */
function deal(slot: string): Game {
  const day = /^daily-(\d+)$/.exec(slot)
  const level = day ? dailyLevel(Number(day[1])) : (slot as SudokuLevel)
  const seed = day ? dailySeed('sudoku', Number(day[1])) : (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0
  const made = freshSudoku(mulberry32(seed), level)
  return {
    id: nextId++,
    slot,
    from: 0,
    level,
    solution: made.solution,
    given: made.given,
    grid: made.puzzle.slice(),
    notes: Array(81).fill(0),
    history: [],
    mistakes: 0,
    hints: 0,
    last: 40,
  }
}

function digitFromEvent(event: KeyboardEvent): number {
  const match = /^(?:Digit|Numpad)([0-9])$/.exec(event.code)
  if (match) return Number(match[1])
  return /^[0-9]$/.test(event.key) ? Number(event.key) : -1
}

export default function SudokuTool() {
  const [level, setLevel] = useSetting<SudokuLevel>('sudoku', 'level', 'easy')
  const daily = useDaily('sudoku')
  const slot = daily.slot(level)
  const [game, setGame] = useState<Game>(() => deal(slot))
  const [sel, setSel] = useState(40)
  const [pencil, setPencil] = useState(false)
  const [paused, setPaused] = useState(false)
  const [burst, setBurst] = useState(0)
  const [flash, setFlash] = useState({ index: -1, n: 0 })
  const boardRef = useRef<HTMLDivElement>(null)
  const clock = useRef(0)

  const won = game.grid.every((value, index) => value === game.solution[index])
  const phase: Phase = won ? 'won' : paused ? 'paused' : 'playing'
  const conflicts = sudokuConflicts(game.grid)
  const words = useGameWords()
  const saved = useSavedGame({
    id: `sudoku.${slot}`,
    state:
      won || !game.history.length
        ? null
        : {
            solution: packGrid(game.solution),
            given: game.given.map((given) => (given ? '1' : '0')).join(''),
            grid: packGrid(game.grid),
            notes: packNotes(game.notes),
            history: game.history
              .slice(-SUDOKU_UNDO_KEPT)
              .map((step): [string, string] => [packGrid(step.grid), packNotes(step.notes)]),
            mistakes: game.mistakes,
            hints: game.hints,
            seconds: clock.current,
          },
    on: game,
    valid: isSudokuKeep,
    load: (kept) => {
      clock.current = kept.seconds
      setGame({
        ...game,
        id: nextId++,
        from: kept.seconds,
        solution: unpackGrid(kept.solution),
        given: [...kept.given].map((given) => given === '1'),
        grid: unpackGrid(kept.grid),
        notes: unpackNotes(kept.notes),
        history: kept.history.map(([grid, notes]) => ({ grid: unpackGrid(grid), notes: unpackNotes(notes) })),
        mistakes: kept.mistakes,
        hints: kept.hints,
      })
    },
    detail: (kept) => {
      const filled = [...kept.grid].filter((digit) => digit !== '0').length
      return words.join(
        words.level(`sudoku.${game.level}`),
        `${filled}/81 ${words.L('filled', 'भरे')}`,
        words.time(kept.seconds),
      )
    },
  })
  const seconds = useStopwatch(phase === 'playing' && !saved.offer, game.id, game.from)
  clock.current = seconds

  useEffect(() => {
    if (won && daily.on) daily.finish(clock.current)
    // Once, when the last number goes in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won])

  const restart = (next = slot) => {
    setGame(deal(next))
    setSel(40)
    setPaused(false)
    setBurst(0)
  }
  // Another level or day, from the buttons or the address.
  if (game.slot !== slot) restart()

  const commit = (grid: number[], notes: number[], extra: Partial<Game> = {}) => {
    setGame({ ...game, grid, notes, history: [...game.history, { grid: game.grid, notes: game.notes }], ...extra })
  }

  const place = (value: number, asNote = pencil) => {
    if (won || paused || game.given[sel]) {
      if (game.given[sel] && value) sfx('tick', 0.6)
      return
    }
    const current = game.grid[sel]
    if (value === 0) {
      if (!current && !game.notes[sel]) return
      const grid = game.grid.slice()
      const notes = game.notes.slice()
      grid[sel] = 0
      notes[sel] = 0
      commit(grid, notes)
      sfx('move')
      return
    }
    if (asNote) {
      if (current) return
      const notes = game.notes.slice()
      notes[sel] ^= 1 << (value - 1)
      commit(game.grid, notes)
      sfx('blip', notes[sel] & (1 << (value - 1)) ? 1.1 : 0.8)
      return
    }
    if (current === value) return
    const grid = game.grid.slice()
    const notes = game.notes.slice()
    grid[sel] = value
    notes[sel] = 0
    const right = value === game.solution[sel]
    // A correct entry clears that pencil mark from its row, column and box.
    if (right) for (const peer of PEERS[sel]) notes[peer] &= ~(1 << (value - 1))
    commit(grid, notes, { mistakes: game.mistakes + (right ? 0 : 1), last: sel })
    setFlash({ index: sel, n: flash.n + 1 })
    if (grid.every((cell, index) => cell === game.solution[index])) {
      sfx('win')
      setBurst((count) => count + 1)
    } else if (!right) {
      sfx('error')
    } else if (unitDone(grid, sel)) {
      sfx('level')
    } else {
      sfx('place')
    }
  }

  const unitDone = (grid: number[], index: number) => {
    const row = Math.floor(index / 9)
    const col = index % 9
    const box = boxOf(index)
    const full = (cells: number[]) => cells.every((cell) => grid[cell] === game.solution[cell])
    return (
      full(Array.from({ length: 9 }, (_, k) => row * 9 + k)) ||
      full(Array.from({ length: 9 }, (_, k) => k * 9 + col)) ||
      full(Array.from({ length: 81 }, (_, k) => k).filter((k) => boxOf(k) === box))
    )
  }

  const undo = () => {
    if (!game.history.length || won || paused) return
    const prev = game.history[game.history.length - 1]
    setGame({ ...game, grid: prev.grid, notes: prev.notes, history: game.history.slice(0, -1) })
    sfx('whoosh')
  }

  const hint = () => {
    if (won || paused) return
    // Fix the selected cell if it is empty or wrong, otherwise the easiest open cell.
    let target = sel
    if (game.given[target] || game.grid[target] === game.solution[target]) {
      target = -1
      let fewest = 10
      for (let i = 0; i < 81; i += 1) {
        if (game.grid[i] === game.solution[i]) continue
        const count = game.grid[i] ? 0 : candidates(game.grid, i).toString(2).replace(/0/g, '').length
        if (count < fewest) {
          fewest = count
          target = i
        }
      }
    }
    if (target < 0) return
    const value = game.solution[target]
    const grid = game.grid.slice()
    const notes = game.notes.slice()
    grid[target] = value
    notes[target] = 0
    for (const peer of PEERS[target]) notes[peer] &= ~(1 << (value - 1))
    commit(grid, notes, { hints: game.hints + 1, last: target })
    setSel(target)
    setFlash({ index: target, n: flash.n + 1 })
    if (grid.every((cell, index) => cell === game.solution[index])) {
      sfx('win')
      setBurst((count) => count + 1)
    } else sfx('power')
  }

  useKeys((key, event) => {
    if (onControl(event) || paused) return false
    const dir = KEY_DIR[key]
    if (dir) {
      const next = stepCursor(sel, dir, 9, 9)
      setSel(next)
      focusCell(boardRef.current, next)
      return true
    }
    const digit = digitFromEvent(event)
    if (digit >= 1) {
      place(digit, pencil !== event.shiftKey)
      return true
    }
    if (digit === 0 || key === 'Backspace' || key === 'Delete') {
      place(0)
      return true
    }
    if (key === 'n' || key === 'N') {
      setPencil(!pencil)
      sfx('select')
      return true
    }
    if (key === 'u' || key === 'U' || key === 'z' || key === 'Z') {
      undo()
      return true
    }
    if (key === 'h' || key === 'H') {
      hint()
      return true
    }
    return false
  })

  const dayLabel = useDailyLabel(daily.day)
  const selValue = game.grid[sel]
  const selRow = Math.floor(sel / 9)
  const selCol = sel % 9
  const selBox = boxOf(sel)
  // How many of each digit are placed, to retire finished digits on the pad.
  const placed = Array(10).fill(0)
  game.grid.forEach((value, index) => value && value === game.solution[index] && (placed[value] += 1))

  const cell = (index: number) => {
    const value = game.grid[index]
    const row = Math.floor(index / 9)
    const col = index % 9
    const given = game.given[index]
    const wrong = !!value && !given && value !== game.solution[index]
    const zone = index !== sel && (row === selRow || col === selCol || boxOf(index) === selBox)
    const same = !!selValue && value === selValue && index !== sel
    const notes = game.notes[index]
    const dist = Math.abs(row - Math.floor(game.last / 9)) + Math.abs(col - (game.last % 9))
    return (
      <button
        key={index}
        type="button"
        className="sd-cell"
        data-index={index}
        data-given={given || undefined}
        data-sel={index === sel || undefined}
        data-zone={zone || undefined}
        data-same={same || undefined}
        data-wrong={wrong || undefined}
        data-conflict={(conflicts[index] && !wrong) || undefined}
        data-flash={flash.index === index ? (flash.n % 2 ? 'a' : 'b') : undefined}
        style={won ? ({ '--d': `${dist * 45}ms` } as CSSProperties) : undefined}
        tabIndex={index === sel ? 0 : -1}
        aria-label={`Row ${row + 1}, column ${col + 1}, ${
          value ? `${value}${given ? ', given' : ''}${wrong ? ', wrong' : ''}` : 'empty'
        }${!value && notes ? `, notes ${[1, 2, 3, 4, 5, 6, 7, 8, 9].filter((v) => notes & (1 << (v - 1))).join(' ')}` : ''}`}
        onClick={() => {
          setSel(index)
          if (value) sfx('blip', 0.9)
        }}
      >
        {value ? (
          <span className="sd-value">{value}</span>
        ) : notes ? (
          <span className="sd-notes" aria-hidden="true">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((v) => (
              <i key={v} data-match={(notes & (1 << (v - 1)) && v === selValue) || undefined}>
                {notes & (1 << (v - 1)) ? v : ''}
              </i>
            ))}
          </span>
        ) : null}
      </button>
    )
  }

  return (
    <GameShell
      id={daily.on ? 'sudoku.daily' : `sudoku.${level}`}
      title="Sudoku"
      lede="Fill every row, column, and 3 × 3 box with 1 to 9. Every puzzle has exactly one answer."
      phase={phase}
      // A puzzle finished with hints does not set a best time.
      score={game.hints ? undefined : seconds}
      hints={game.hints}
      bestMode="low"
      bestLabel="Best time"
      formatScore={formatTime}
      saved={saved}
      share={() => ({
        mode: words.join(daily.on && `${words.L('Daily', 'रोज़ का')} ${dayLabel}`, words.level(`sudoku.${game.level}`)),
        lines: [
          words.time(seconds),
          game.mistakes
            ? words.L(`${game.mistakes} ${game.mistakes === 1 ? 'mistake' : 'mistakes'}`, `गलतियाँ ${game.mistakes}`)
            : words.L('No mistakes', 'कोई गलती नहीं'),
          game.hints ? words.hints(game.hints) : null,
          daily.on ? words.daysRunning(daily.streak) : null,
        ],
      })}
      result="banner"
      wonTitle={words.L('Solved', 'हल हो गया')}
      message={words.sentences(
        daily.on && `${words.L('Daily', 'रोज़ का')} ${dayLabel}`,
        daily.on && words.daysRunning(daily.streak),
        words.join(
          `${words.level(`sudoku.${game.level}`)}${words.L(' in', ', समय')} ${formatTime(seconds)}`,
          game.mistakes
            ? words.L(`${game.mistakes} ${game.mistakes === 1 ? 'mistake' : 'mistakes'}`, `गलतियाँ ${game.mistakes}`)
            : words.L('no mistakes', 'कोई गलती नहीं'),
          game.hints ? words.hints(game.hints) : null,
        ),
        !!game.hints && words.L('Hinted games don’t set a best time', 'संकेत लेने पर सबसे कम समय का रिकॉर्ड नहीं बनता'),
      )}
      onRestart={() => {
        // The day's puzzle is done, so another one means free play.
        if (daily.on && won) daily.leave()
        else restart()
      }}
      onPause={() => setPaused(true)}
      onResume={() => setPaused(false)}
      maxWidth={760}
      hud={[
        { label: 'Time', value: formatTime(seconds), tone: 'accent' },
        { label: 'Mistakes', value: game.mistakes, tone: game.mistakes ? 'danger' : undefined },
        { label: 'Hints', value: game.hints },
      ]}
      help={[
        ['1–9', 'enter a number'],
        ['Shift + 1–9', 'pencil a note'],
        ['N', 'notes mode'],
        ['← ↑ → ↓', 'move (or WASD)'],
        ['Backspace', 'erase'],
        ['U', 'undo'],
        ['H', 'hint'],
      ]}
      toolbar={
        <>
          <Segmented
            label="Difficulty"
            value={daily.on ? ('' as SudokuLevel) : level}
            onChange={(value) => {
              setLevel(value)
              if (daily.on) daily.leave()
              else if (value === level) askFirst(() => restart())
            }}
            options={[
              { value: 'easy', label: 'Easy' },
              { value: 'medium', label: 'Medium' },
              { value: 'hard', label: 'Hard' },
            ]}
          />
          <DailyButton
            daily={daily}
            onPlay={(day) => {
              daily.play(day)
              if (slot === `daily-${day}`) askFirst(() => restart())
            }}
            note={(day) => words.level(`sudoku.${dailyLevel(day)}`)}
          />
        </>
      }
    >
      <div className="sd-layout">
        <div className="pz-fit">
          <div ref={boardRef} className={won ? 'sd-board is-won' : 'sd-board'} role="grid" aria-label="Sudoku grid">
            {Array.from({ length: 9 }, (_, box) => (
              <div key={box} className="sd-box">
                {Array.from({ length: 9 }, (_, k) => {
                  const index = (Math.floor(box / 3) * 3 + Math.floor(k / 3)) * 9 + (box % 3) * 3 + (k % 3)
                  return cell(index)
                })}
              </div>
            ))}
          </div>
          <Confetti burst={burst} />
        </div>
        <div className="sd-controls">
          <div className="sd-actions">
            <button type="button" className="sd-action" onClick={undo} disabled={!game.history.length || won}>
              <Undo2 size={18} aria-hidden="true" />
              <span>Undo</span>
            </button>
            <button type="button" className="sd-action" onClick={() => place(0)} disabled={won || game.given[sel]}>
              <Eraser size={18} aria-hidden="true" />
              <span>Erase</span>
            </button>
            <button
              type="button"
              className="sd-action"
              aria-pressed={pencil}
              onClick={() => {
                setPencil(!pencil)
                sfx('select')
              }}
            >
              <Pencil size={18} aria-hidden="true" />
              <span>Notes {pencil ? 'on' : 'off'}</span>
            </button>
            <button type="button" className="sd-action" onClick={hint} disabled={won}>
              <Lightbulb size={18} aria-hidden="true" />
              <span>Hint</span>
            </button>
          </div>
          <div className="sd-pad" data-pencil={pencil || undefined}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((value) => (
              <button
                key={value}
                type="button"
                className="sd-key"
                disabled={won || placed[value] >= 9}
                aria-label={`${pencil ? 'Note' : 'Enter'} ${value}${placed[value] >= 9 ? ', all placed' : ''}`}
                onClick={() => place(value)}
              >
                <strong>{value}</strong>
                <small>
                  {placed[value] >= 9 ? <Check size={11} strokeWidth={3} aria-hidden="true" /> : 9 - placed[value]}
                </small>
              </button>
            ))}
          </div>
        </div>
      </div>
    </GameShell>
  )
}
