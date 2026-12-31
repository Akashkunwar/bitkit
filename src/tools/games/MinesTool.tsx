import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Flag } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import {
  chord,
  countAll,
  emptyMask,
  flagsAround,
  MINES_LEVELS,
  minesCleared,
  placeMines,
  reveal,
  type MinesLevel,
} from '../../lib/games/mines'
import { isMinesKeep, packMask, unpackMask } from '../../lib/games/keep/mines'
import { dailyMines, dailyMinesLevel } from '../../lib/games/minesLogic'
import { shareBar } from '../../lib/games/share'
import {
  askFirst,
  buzz,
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
import { focusCell, KEY_DIR, onControl, stepCursor, useMedia } from './puzzleKit'

type Game = {
  id: number
  /** The level, or the day of a daily field. */
  slot: string
  level: MinesLevel
  /** Time already on the clock when a saved game carries on. */
  from: number
  /** The player has opened or flagged something, which starts the clock. */
  touched: boolean
  cols: number
  rows: number
  count: number
  mines: boolean[][] | null
  counts: number[][] | null
  opened: boolean[][]
  flags: boolean[][]
  boom: { x: number; y: number } | null
  over: boolean
  won: boolean
  /** Reveal delay per cell index for the last opening, so an area ripples open from the click. */
  wave: Record<number, number>
}

let nextId = 1

const flip = (grid: boolean[][]) => grid[0].map((_, x) => grid.map((row) => row[x]))

/** A daily slot always lays that day's field, with its first area open. */
function fresh(slot: string, narrow: boolean): Game {
  const day = /^daily-(\d+)$/.exec(slot)
  const set = day ? dailyMines(Number(day[1])) : null
  const level = set?.level ?? (slot as MinesLevel)
  const size = MINES_LEVELS[level]
  // Expert is wider than tall; on a phone it is turned on its side.
  const turn = narrow && size.cols > size.rows
  const cols = turn ? size.rows : size.cols
  const rows = turn ? size.cols : size.rows
  const mines = set && (turn ? flip(set.mines) : set.mines)
  const closed = emptyMask(cols, rows, false)
  return {
    id: nextId++,
    slot,
    level,
    from: 0,
    touched: false,
    cols,
    rows,
    count: size.mines,
    mines,
    counts: mines && countAll(mines),
    opened: set && mines ? reveal(mines, closed, turn ? set.y : set.x, turn ? set.x : set.y).opened : closed,
    flags: emptyMask(cols, rows, false),
    boom: null,
    over: false,
    won: false,
    wave: {},
  }
}

function rippled(before: boolean[][], after: boolean[][], x: number, y: number): Record<number, number> {
  const wave: Record<number, number> = {}
  const cols = after[0].length
  after.forEach((row, yy) =>
    row.forEach((open, xx) => {
      if (open && !before[yy][xx])
        wave[yy * cols + xx] = Math.min(420, Math.max(Math.abs(xx - x), Math.abs(yy - y)) * 26)
    }),
  )
  return wave
}

function opens(before: boolean[][], after: boolean[][]): number {
  let n = 0
  after.forEach((row, y) => row.forEach((open, x) => open && !before[y][x] && (n += 1)))
  return n
}

function MineIcon() {
  return (
    <svg viewBox="0 0 24 24" className="mn-mine" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <path d="M12 2.5v19M2.5 12h19M5.3 5.3l13.4 13.4M18.7 5.3 5.3 18.7" />
      </g>
      <circle cx="12" cy="12" r="6.4" fill="currentColor" />
      <circle cx="9.8" cy="9.8" r="1.7" fill="#fff" opacity="0.85" />
    </svg>
  )
}

function FlagIcon() {
  return (
    <svg viewBox="0 0 24 24" className="mn-flag" aria-hidden="true">
      <path d="M7 3v18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M8 3.5 19 8l-11 4.5z" fill="#ff6b5b" />
      <path d="M4.5 20.5h7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

export default function MinesTool() {
  const narrow = useMedia('(max-width: 640px)')
  const [level, setLevel] = useSetting<MinesLevel>('mines', 'level', 'beginner')
  const daily = useDaily('mines')
  const slot = daily.slot(level)
  const [game, setGame] = useState<Game>(() => fresh(slot, narrow))
  const [flagMode, setFlagMode] = useState(false)
  const [cursor, setCursor] = useState(-1)
  const [burst, setBurst] = useState(0)
  const boardRef = useRef<HTMLDivElement>(null)
  const press = useRef<{ timer: number; fired: boolean; touch: boolean; both: boolean; x: number; y: number }>({
    timer: 0,
    fired: false,
    both: false,
    touch: false,
    x: 0,
    y: 0,
  })

  const { cols, rows } = game
  const ended = game.over || game.won
  const started = game.mines !== null && game.touched
  const seconds = useStopwatch(started && !ended, game.id, game.from)
  const flagCount = game.flags.flat().filter(Boolean).length
  const phase: Phase = game.won ? 'won' : game.over ? 'over' : 'playing'
  const words = useGameWords()
  const dayLabel = useDailyLabel(daily.day)
  const safe = cols * rows - game.count
  const openCount = game.opened.flat().filter(Boolean).length - (game.over ? game.count : 0)
  const saved = useSavedGame({
    id: `mines.${slot}`,
    state:
      ended || !started || !game.mines
        ? null
        : {
            cols,
            rows,
            mines: packMask(game.mines),
            opened: packMask(game.opened),
            flags: packMask(game.flags),
            seconds,
          },
    on: game,
    valid: isMinesKeep(MINES_LEVELS[game.level]),
    load: (kept) => {
      const mines = unpackMask(kept.mines, kept.cols)
      setGame({
        ...game,
        id: nextId++,
        from: kept.seconds,
        touched: true,
        cols: kept.cols,
        rows: kept.rows,
        mines,
        counts: countAll(mines),
        opened: unpackMask(kept.opened, kept.cols),
        flags: unpackMask(kept.flags, kept.cols),
        wave: {},
      })
    },
    detail: (kept) =>
      words.join(
        words.level(`mines.${game.level}`),
        `${[...kept.opened].filter((cell) => cell === '1').length}/${safe} ${words.L('open', 'खुले')}`,
        words.time(kept.seconds),
      ),
  })

  useEffect(() => {
    if (game.won && daily.on) daily.finish(seconds)
    // Once, when the last safe square opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.won])

  const restart = (next = slot) => {
    setGame(fresh(next, narrow))
    setCursor(-1)
    setBurst(0)
  }
  // Another level or day, from the buttons or the address.
  if (game.slot !== slot) restart()

  const finish = (next: Game): Game => {
    if (next.over) {
      sfx('boom')
      buzz(140)
      return next
    }
    if (next.mines && minesCleared(next.mines, next.opened)) {
      sfx('win')
      setBurst((value) => value + 1)
      // A cleared board shows every mine flagged.
      return { ...next, won: true, flags: next.mines.map((row) => row.slice()) }
    }
    return next
  }

  const open = (x: number, y: number) => {
    if (ended || game.flags[y][x]) return
    if (game.opened[y][x]) {
      chordAt(x, y)
      return
    }
    const mines = game.mines ?? placeMines(cols, rows, game.count, x, y, (game.id * 7919 + Date.now()) >>> 0)
    const counts = game.counts ?? countAll(mines)
    const result = reveal(mines, game.opened, x, y, game.flags)
    if (result.hit) {
      setGame(
        finish({ ...game, touched: true, mines, counts, opened: result.opened, over: true, boom: { x, y }, wave: {} }),
      )
      return
    }
    const n = opens(game.opened, result.opened)
    sfx(n > 6 ? 'clear' : 'flip', n > 6 ? 1 : 1 + Math.random() * 0.2)
    setGame(
      finish({
        ...game,
        touched: true,
        mines,
        counts,
        opened: result.opened,
        wave: rippled(game.opened, result.opened, x, y),
      }),
    )
  }

  const chordAt = (x: number, y: number) => {
    if (!game.mines || ended) return
    const result = chord(game.mines, game.opened, game.flags, x, y)
    if (!result.changed) {
      // Not enough flags yet: nudge the player rather than doing nothing silently.
      if (game.counts?.[y][x] && flagsAround(game.flags, x, y) !== game.counts[y][x]) sfx('tick')
      return
    }
    if (result.hit) {
      setGame(finish({ ...game, touched: true, opened: result.opened, over: true, boom: result.boom, wave: {} }))
      return
    }
    sfx('clear')
    setGame(finish({ ...game, touched: true, opened: result.opened, wave: rippled(game.opened, result.opened, x, y) }))
  }

  const flag = (x: number, y: number) => {
    if (ended || game.opened[y][x]) return
    const flags = game.flags.map((row) => row.slice())
    flags[y][x] = !flags[y][x]
    sfx(flags[y][x] ? 'place' : 'move')
    setGame({ ...game, touched: true, flags, wave: {} })
  }

  const act = (x: number, y: number, asFlag: boolean) => {
    setCursor(y * cols + x)
    if (asFlag && !game.opened[y][x]) flag(x, y)
    else open(x, y)
  }

  useKeys((key, event) => {
    if (onControl(event)) return false
    const dir = KEY_DIR[key]
    if (dir) {
      const from = cursor < 0 ? Math.floor(rows / 2) * cols + Math.floor(cols / 2) : cursor
      const next = cursor < 0 ? from : stepCursor(from, dir, cols, rows)
      setCursor(next)
      focusCell(boardRef.current, next)
      return true
    }
    if (cursor < 0) return false
    const x = cursor % cols
    const y = Math.floor(cursor / cols)
    if (key === 'f' || key === 'F') {
      flag(x, y)
      return true
    }
    if (key === ' ' || key === 'Enter') {
      // A focused cell gets its own click; only handle the key when focus is elsewhere.
      if ((event.target as HTMLElement | null)?.closest?.('.mn-board')) return false
      act(x, y, flagMode)
      return true
    }
    return false
  })

  const cancelPress = () => window.clearTimeout(press.current.timer)

  const label = (x: number, y: number) => {
    const place = `Row ${y + 1}, column ${x + 1}`
    if (game.opened[y][x]) {
      if (game.mines?.[y][x]) return `${place}, mine`
      const n = game.counts?.[y][x] ?? 0
      return `${place}, ${n ? `${n} mine${n > 1 ? 's' : ''} around` : 'empty'}`
    }
    return `${place}, ${game.flags[y][x] ? 'flagged' : 'covered'}`
  }

  const message = game.won
    ? words.sentences(
        daily.on && `${words.L('Daily', 'रोज़ का')} ${dayLabel}`,
        daily.on && words.daysRunning(daily.streak),
        words.L(
          `Cleared in ${formatTime(seconds)} on ${words.level(`mines.${game.level}`)}`,
          `${words.level(`mines.${game.level}`)} बोर्ड साफ़, समय ${formatTime(seconds)}`,
        ),
      )
    : game.over
      ? words.L(
          `You hit a mine with ${Math.max(0, safe - openCount)} safe square${safe - openCount === 1 ? '' : 's'} left.`,
          `माइन पर पैर पड़ गया। सुरक्षित खाने बचे थे: ${Math.max(0, safe - openCount)}।`,
        )
      : undefined

  const cellSize = narrow ? 34 : cols > 20 ? 30 : cols > 9 ? 38 : 52

  return (
    <GameShell
      id={daily.on ? 'mines.daily' : `mines.${level}`}
      title="Minesweeper"
      lede="Open every safe square. Numbers count the mines around them. The first click is always safe."
      phase={phase}
      score={seconds}
      bestMode="low"
      bestLabel="Best time"
      formatScore={formatTime}
      saved={saved}
      share={() => ({
        mode: words.join(daily.on && `${words.L('Daily', 'रोज़ का')} ${dayLabel}`, words.level(`mines.${game.level}`)),
        lines: [
          game.won
            ? words.L('Cleared', 'पूरा साफ़')
            : words.L(`${openCount} of ${safe} safe squares`, `${safe} में से ${openCount} सुरक्षित खाने`),
          words.time(seconds),
          daily.on && game.won ? words.daysRunning(daily.streak) : null,
        ],
        // How far, not where: the squares would give a daily field away.
        grid: [shareBar(openCount, safe)],
      })}
      result="banner"
      wonTitle={words.L('Board cleared', 'बोर्ड साफ़')}
      overTitle={words.L('Boom', 'धमाका')}
      message={message}
      onRestart={() => {
        // The day's field is cleared, so another one means free play.
        if (daily.on && game.won) daily.leave()
        else restart()
      }}
      maxWidth={cols * cellSize + 20}
      hud={[
        { label: 'Mines', value: game.count - flagCount, tone: game.count - flagCount < 0 ? 'danger' : 'accent' },
        { label: 'Time', value: formatTime(seconds) },
      ]}
      help={[
        ['Click', 'open'],
        ['Right-click', 'flag (or Shift-click)'],
        ['Click a number', 'open around it when flagged (or both buttons)'],
        ['← ↑ → ↓', 'move (or WASD)'],
        ['Space', 'open'],
        ['F', 'flag'],
      ]}
      toolbar={
        <>
          <Segmented
            label="Level"
            value={daily.on ? ('' as MinesLevel) : level}
            onChange={(value) => {
              setLevel(value)
              if (daily.on) daily.leave()
              else if (value === level) askFirst(() => restart())
            }}
            options={[
              { value: 'beginner', label: 'Beginner', title: '9 × 9, 10 mines' },
              { value: 'intermediate', label: 'Intermediate', title: '16 × 16, 40 mines' },
              { value: 'expert', label: 'Expert', title: '30 × 16, 99 mines' },
            ]}
          />
          <button
            type="button"
            className={flagMode ? 'btn btn-sm mn-mode is-on' : 'btn btn-sm mn-mode'}
            aria-pressed={flagMode}
            onClick={() => {
              setFlagMode(!flagMode)
              sfx('select')
            }}
            title="Taps place flags instead of opening squares"
          >
            <Flag size={14} aria-hidden="true" /> {flagMode ? 'Flag mode on' : 'Flag mode'}
          </button>
          <DailyButton
            daily={daily}
            onPlay={(day) => {
              daily.play(day)
              if (slot === `daily-${day}`) askFirst(() => restart())
            }}
            note={(day) => words.level(`mines.${dailyMinesLevel(day)}`)}
          />
        </>
      }
    >
      <div className="pz-fit" style={{ '--pz-ratio': cols / rows } as CSSProperties}>
        <div
          ref={boardRef}
          className={
            game.over ? 'game-board mn-board is-boom' : game.won ? 'game-board mn-board is-won' : 'game-board mn-board'
          }
          style={{ '--cols': cols } as CSSProperties}
          data-flagging={flagMode || undefined}
          role="grid"
          aria-label={`Minefield, ${cols} by ${rows}`}
          onContextMenu={(event) => event.preventDefault()}
        >
          {game.opened.flatMap((row, y) =>
            row.map((isOpen, x) => {
              const index = y * cols + x
              const mine = !!game.mines?.[y][x]
              const flagged = game.flags[y][x]
              const n = game.counts?.[y][x] ?? 0
              let state = 'covered'
              if (isOpen && mine) state = game.boom?.x === x && game.boom?.y === y ? 'boom' : 'mine'
              else if (isOpen) state = 'open'
              else if (flagged && game.over && !mine) state = 'wrong'
              else if (flagged) state = 'flag'
              const delay = game.wave[index]
              return (
                <button
                  key={`${game.id}-${index}`}
                  type="button"
                  className="mn-cell"
                  data-index={index}
                  data-state={state}
                  data-n={isOpen && !mine && n ? n : undefined}
                  tabIndex={index === (cursor < 0 ? 0 : cursor) ? 0 : -1}
                  style={delay ? ({ '--delay': `${delay}ms` } as CSSProperties) : undefined}
                  aria-label={label(x, y)}
                  onClick={(event) => {
                    if (press.current.both) return
                    if (press.current.fired) {
                      press.current.fired = false
                      return
                    }
                    act(x, y, event.shiftKey || flagMode)
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    if (!press.current.touch && !press.current.both) flag(x, y)
                  }}
                  onPointerDown={(event) => {
                    press.current.touch = event.pointerType !== 'mouse'
                    press.current.fired = false
                    press.current.both = false
                    if (event.pointerType === 'mouse') {
                      // Middle click chords, like the original.
                      if (event.button === 1) {
                        event.preventDefault()
                        chordAt(x, y)
                      }
                      return
                    }
                    press.current.x = event.clientX
                    press.current.y = event.clientY
                    cancelPress()
                    press.current.timer = window.setTimeout(() => {
                      press.current.fired = true
                      buzz(18)
                      // A long press does the opposite of a tap.
                      if (flagMode) open(x, y)
                      else if (game.opened[y][x]) chordAt(x, y)
                      else flag(x, y)
                    }, 380)
                  }}
                  onPointerMove={(event) => {
                    if (Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > 10) cancelPress()
                  }}
                  onMouseDown={(event) => {
                    // Both buttons together chord, as in the classic game.
                    if (event.buttons !== 3) return
                    event.preventDefault()
                    press.current.both = true
                    chordAt(x, y)
                  }}
                  onMouseUp={(event) => {
                    if (event.buttons !== 0 || !press.current.both) return
                    // The click or context menu from this release must not open or flag.
                    window.setTimeout(() => (press.current.both = false), 60)
                  }}
                  onPointerUp={cancelPress}
                  onPointerCancel={cancelPress}
                  onPointerLeave={cancelPress}
                >
                  {state === 'open' && n ? n : null}
                  {state === 'mine' || state === 'boom' ? <MineIcon /> : null}
                  {state === 'flag' || state === 'wrong' ? <FlagIcon /> : null}
                </button>
              )
            }),
          )}
        </div>
        <Confetti burst={burst} />
      </div>
    </GameShell>
  )
}
