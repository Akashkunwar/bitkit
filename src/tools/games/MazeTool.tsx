import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Lightbulb } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { dailySeed } from '../../lib/games/daily'
import { isMazeKeep } from '../../lib/games/keep/maze'
import {
  canMove,
  freshMaze,
  glide,
  MAZE_E,
  MAZE_N,
  MAZE_S,
  MAZE_SIZES,
  MAZE_STEP,
  MAZE_W,
  mazePath,
  type Maze,
  type MazeSize,
} from '../../lib/games/maze'
import {
  askFirst,
  DailyButton,
  DPad,
  GameShell,
  PadActions,
  PadButton,
  PAL,
  Particles,
  Popups,
  roundRect,
  sfx,
  text,
  TouchPad,
  useAfterglow,
  useCanvas,
  useDaily,
  useDailyLabel,
  useGameWords,
  useKeys,
  useLoop,
  useSavedGame,
  useSetting,
  useSwipe,
  type Phase,
} from './engine'

const STAGE_W = 560
const PAD = 14
const HINT_PENALTY = 5
const SPEED = 0.2

type Dir = 'up' | 'down' | 'left' | 'right'
const BIT: Record<Dir, number> = { up: MAZE_N, right: MAZE_E, down: MAZE_S, left: MAZE_W }
const KEY_DIR: Record<string, Dir> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  W: 'up',
  s: 'down',
  S: 'down',
  a: 'left',
  A: 'left',
  d: 'right',
  D: 'right',
}

function geometry(size: MazeSize) {
  const { w, h } = MAZE_SIZES[size]
  const cell = Math.floor((STAGE_W - PAD * 2) / w)
  const width = cell * w + PAD * 2
  return { cell, width, height: cell * h + PAD * 2 }
}

function formatTenths(tenths: number) {
  const t = Math.max(0, Math.round(tenths))
  const m = Math.floor(t / 600)
  const s = Math.floor((t % 600) / 10)
  return `${m}:${String(s).padStart(2, '0')}.${t % 10}`
}

type Run = {
  /** The size, or the day of a daily maze. */
  slot: string
  seed: number
  maze: Maze
  /** Cells left to walk on the current glide. */
  route: Array<{ r: number; c: number; dir: number }>
  /** Position along the current step, 0..1. */
  t: number
  from: { r: number; c: number }
  want: number
  started: boolean
  frames: number
  /** Breadcrumbs from the start to where the player stands; doubling back pops them. */
  trail: Array<{ r: number; c: number }>
  visited: Set<number>
  hint: Array<{ r: number; c: number }>
  hintAt: number
  hints: number
  facing: number
  tick: number
}

/** A daily slot always carves that day's maze. */
function freshRun(slot: string, size: MazeSize): Run {
  const { w, h } = MAZE_SIZES[size]
  const day = /^daily-(\d+)$/.exec(slot)
  const seed = day ? dailySeed('maze', Number(day[1])) : newSeed()
  return {
    slot,
    seed,
    maze: freshMaze(seed, w, h),
    route: [],
    t: 0,
    from: { r: 0, c: 0 },
    want: 0,
    started: false,
    frames: 0,
    trail: [{ r: 0, c: 0 }],
    visited: new Set([0]),
    hint: [],
    hintAt: -999,
    hints: 0,
    facing: MAZE_E,
    tick: 0,
  }
}

const newSeed = () => (Date.now() % 1_000_000) + Math.floor(Math.random() * 1000)

export default function MazeTool() {
  const [size, setSize] = useSetting<MazeSize>('maze', 'size', 'medium')
  const daily = useDaily('maze')
  const slot = daily.slot(size)
  // One size for the daily, so times can be compared.
  const board: MazeSize = daily.on ? 'medium' : size
  const record = daily.on ? 'daily' : size
  const [bests, setBests] = useSetting<Partial<Record<MazeSize | 'daily', number>>>('maze', 'best', {})
  const [phase, setPhase] = useState<Phase>('playing')
  const [tenths, setTenths] = useState(0)
  const [hints, setHints] = useState(0)
  const [fresh, setFresh] = useState(false)
  const [final, setFinal] = useState(0)
  const [firstRun] = useState(() => freshRun(slot, board))
  const run = useRef<Run>(firstRun)
  const fx = useRef({ particles: new Particles(), popups: new Popups() })
  const geo = useMemo(() => geometry(board), [board])
  const { ref, get } = useCanvas(geo.width, geo.height)
  const stageRef = useRef<HTMLCanvasElement>(null)
  const phaseRef = useRef(phase)
  const tenthsRef = useRef(0)

  const restart = () => {
    run.current = freshRun(slot, board)
    fx.current.particles.clear()
    fx.current.popups.clear()
    setTenths(0)
    tenthsRef.current = 0
    setHints(0)
    setFresh(false)
    setPhase('playing')
  }
  // Another size or day, from the buttons or the address.
  if (run.current.slot !== slot) restart()

  const words = useGameWords()
  const dayLabel = useDailyLabel(daily.day)
  const { maze: here, seed, trail, visited } = run.current
  const cellOf = (spot: { r: number; c: number }) => spot.r * here.w + spot.c
  const saved = useSavedGame({
    id: `maze.${slot}`,
    state:
      phase === 'won' || !run.current.started
        ? null
        : {
            seed,
            at: here.pr * here.w + here.pc,
            frames: run.current.frames,
            hints: run.current.hints,
            trail: trail.map(cellOf),
            visited: [...visited],
          },
    on: `${seed}:${here.pr}:${here.pc}:${hints}:${phase}`,
    valid: isMazeKeep(MAZE_SIZES[board].w, MAZE_SIZES[board].h),
    load: (kept) => {
      const { w, h } = MAZE_SIZES[board]
      const spot = (cell: number) => ({ r: Math.floor(cell / w), c: cell % w })
      const at = spot(kept.at)
      run.current = {
        ...freshRun(slot, board),
        seed: kept.seed,
        maze: { ...freshMaze(kept.seed, w, h), pr: at.r, pc: at.c },
        from: at,
        started: true,
        frames: kept.frames,
        hints: kept.hints,
        trail: kept.trail.map(spot),
        visited: new Set(kept.visited),
      }
      tenthsRef.current = Math.round(kept.frames / 6)
      setTenths(tenthsRef.current)
      setHints(kept.hints)
      setPhase('playing')
    },
    detail: (kept) =>
      words.join(
        words.level(`maze.${board}`),
        `${words.L('Time', 'समय')} ${formatTenths(kept.frames / 6)}`,
        kept.hints ? words.hints(kept.hints) : null,
      ),
  })
  // Nothing moves while a saved maze waits for an answer.
  phaseRef.current = saved.offer ? 'paused' : phase

  /** Steer: reverse at once, otherwise turn at the next cell that allows it. */
  const steer = (dir: Dir) => {
    if (phaseRef.current !== 'playing') return
    const state = run.current
    const bit = BIT[dir]
    const moving = state.route.length > 0
    if (moving) {
      const heading = state.route[0].dir
      if (bit === MAZE_STEP.opposite[heading]) {
        // Turn round mid-step: walk back to the cell just left.
        const back = { r: state.from.r, c: state.from.c, dir: bit }
        state.from = { r: state.route[0].r, c: state.route[0].c }
        state.t = 1 - state.t
        state.route = [back]
        state.want = 0
        state.facing = bit
        return
      }
      state.want = bit
      return
    }
    begin(bit)
  }

  const begin = (bit: number) => {
    const state = run.current
    const { pr, pc } = state.maze
    state.facing = bit
    if (!canMove(state.maze, pr, pc, bit)) {
      sfx('tick', 0.7)
      return false
    }
    state.route = glide(state.maze, pr, pc, bit)
    state.from = { r: pr, c: pc }
    state.t = 0
    state.want = 0
    if (!state.started) state.started = true
    sfx('move')
    return true
  }

  const hint = () => {
    if (phaseRef.current !== 'playing') return
    const state = run.current
    const at = state.route.length ? state.route[0] : { r: state.maze.pr, c: state.maze.pc }
    state.hint = mazePath(state.maze, at.r, at.c).slice(0, 14)
    state.hintAt = state.tick
    state.hints += 1
    state.started = true
    state.frames += HINT_PENALTY * 60
    setHints(state.hints)
    const { cell } = geo
    fx.current.popups.add(PAD + (at.c + 0.5) * cell, PAD + at.r * cell, `+${HINT_PENALTY}s`, PAL.yellow, 13)
    sfx('power')
  }

  useKeys((key, event) => {
    // Arrow keys inside the settings radios belong to them.
    if ((event.target as HTMLElement | null)?.closest?.('[role="radiogroup"]')) return false
    const dir = KEY_DIR[key]
    if (dir) {
      steer(dir)
      return true
    }
    if (key === 'h' || key === 'H') {
      hint()
      return true
    }
    return false
  }, phase === 'playing')

  useSwipe(stageRef, (dir) => steer(dir))

  const arrive = () => {
    const state = run.current
    const step = state.route.shift()!
    state.maze = { ...state.maze, pr: step.r, pc: step.c, won: step.r === state.maze.er && step.c === state.maze.ec }
    state.from = { r: step.r, c: step.c }
    state.t = 0
    const index = step.r * state.maze.w + step.c
    state.visited.add(index)
    const last = state.trail[state.trail.length - 1]
    const prev = state.trail[state.trail.length - 2]
    if (prev && prev.r === step.r && prev.c === step.c) state.trail.pop()
    else if (!last || last.r !== step.r || last.c !== step.c) state.trail.push({ r: step.r, c: step.c })
    if (state.maze.won) {
      state.route = []
      const { cell } = geo
      const x = PAD + (step.c + 0.5) * cell
      const y = PAD + (step.r + 0.5) * cell
      fx.current.particles.burst(x, y, { color: [PAL.lime, PAL.yellow, PAL.pink, PAL.cyan], count: 60, speed: 5 })
      sfx('win')
      const total = Math.round(state.frames / 6)
      const prior = bests[record]
      const isBest = prior === undefined || total < prior
      if (isBest) setBests({ ...bests, [record]: total })
      if (daily.on) daily.finish(total / 10)
      setFresh(isBest)
      setFinal(total)
      setTenths(total)
      setPhase('won')
      return
    }
    // A buffered turn takes priority over the glide.
    if (state.want && canMove(state.maze, step.r, step.c, state.want)) {
      const bit = state.want
      state.want = 0
      state.route = glide(state.maze, step.r, step.c, bit)
      state.facing = bit
      return
    }
    if (state.route.length) state.facing = state.route[0].dir
    else if (state.want) {
      state.want = 0
      sfx('tick', 0.7)
    }
  }

  const update = () => {
    const state = run.current
    fx.current.particles.step()
    fx.current.popups.step()
    state.tick += 1
    if (phaseRef.current !== 'playing') return
    if (state.started) {
      state.frames += 1
      const now = Math.round(state.frames / 6)
      if (now !== tenthsRef.current) {
        tenthsRef.current = now
        setTenths(now)
      }
    }
    if (state.route.length) {
      state.t += SPEED
      if (state.t >= 1) arrive()
    }
  }
  const render = () => {
    const ctx = get()
    if (!ctx) return
    const state = run.current
    const { maze } = state
    const { cell, width, height } = geo
    const at = (r: number, c: number) => ({ x: PAD + (c + 0.5) * cell, y: PAD + (r + 0.5) * cell })
    ctx.fillStyle = PAL.bg
    ctx.fillRect(0, 0, width, height)

    const lane = cell * 0.74
    const half = lane / 2
    ctx.fillStyle = PAL.bg2
    ctx.fillRect(PAD, PAD, cell * maze.w, cell * maze.h)
    // Cells already explored get a faint tint.
    ctx.fillStyle = 'rgba(201,241,80,0.06)'
    state.visited.forEach((index) => {
      ctx.fillRect(PAD + (index % maze.w) * cell, PAD + Math.floor(index / maze.w) * cell, cell, cell)
    })
    // Walls as rounded strokes: each cell draws its closed north and west sides.
    const wallPath = () => {
      ctx.beginPath()
      for (let r = 0; r < maze.h; r += 1) {
        for (let c = 0; c < maze.w; c += 1) {
          const mask = maze.open[r * maze.w + c]
          const x = PAD + c * cell
          const y = PAD + r * cell
          if (!(mask & MAZE_N)) {
            ctx.moveTo(x, y)
            ctx.lineTo(x + cell, y)
          }
          if (!(mask & MAZE_W)) {
            ctx.moveTo(x, y)
            ctx.lineTo(x, y + cell)
          }
        }
      }
      ctx.moveTo(PAD, PAD + maze.h * cell)
      ctx.lineTo(PAD + maze.w * cell, PAD + maze.h * cell)
      ctx.lineTo(PAD + maze.w * cell, PAD)
    }
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    wallPath()
    ctx.strokeStyle = '#0b0d08'
    ctx.lineWidth = Math.max(3, cell * 0.2)
    ctx.stroke()
    ctx.strokeStyle = '#6b7652'
    ctx.lineWidth = Math.max(2, cell * 0.11)
    ctx.stroke()

    // Start pad and the exit portal.
    const start = at(0, 0)
    ctx.strokeStyle = 'rgba(244,241,228,0.25)'
    ctx.lineWidth = 2
    roundRect(ctx, start.x - half + 3, start.y - half + 3, lane - 6, lane - 6, 4)
    ctx.stroke()
    const exit = at(maze.er, maze.ec)
    const pulse = 0.5 + Math.sin(state.tick / 14) * 0.5
    const portal = ctx.createRadialGradient(exit.x, exit.y, 1, exit.x, exit.y, half * 1.4)
    portal.addColorStop(0, `rgba(255,107,91,${0.6 + pulse * 0.3})`)
    portal.addColorStop(1, 'rgba(255,107,91,0)')
    ctx.fillStyle = portal
    ctx.fillRect(exit.x - cell, exit.y - cell, cell * 2, cell * 2)
    ctx.strokeStyle = PAL.red
    ctx.lineWidth = Math.max(2, cell * 0.08)
    ctx.beginPath()
    ctx.arc(exit.x, exit.y, half * (0.55 + pulse * 0.1), state.tick / 20, state.tick / 20 + Math.PI * 1.5)
    ctx.stroke()

    // Hint: the next stretch of the right route, fading out.
    const hintAge = state.tick - state.hintAt
    if (state.hint.length && hintAge < 240) {
      const alpha = hintAge < 180 ? 1 : 1 - (hintAge - 180) / 60
      state.hint.forEach((step, i) => {
        const { x, y } = at(step.r, step.c)
        const fade = alpha * (1 - i / (state.hint.length + 2))
        ctx.fillStyle = `rgba(255,213,74,${0.75 * fade})`
        ctx.beginPath()
        ctx.arc(x, y, Math.max(2, cell * 0.12), 0, Math.PI * 2)
        ctx.fill()
      })
    }

    // Player position, interpolated along the current step.
    let px = at(maze.pr, maze.pc).x
    let py = at(maze.pr, maze.pc).y
    if (state.route.length) {
      const a = at(state.from.r, state.from.c)
      const b = at(state.route[0].r, state.route[0].c)
      px = a.x + (b.x - a.x) * state.t
      py = a.y + (b.y - a.y) * state.t
    }

    // Trail: the breadcrumb route from the start to the player.
    if (state.trail.length) {
      ctx.strokeStyle = 'rgba(201,241,80,0.45)'
      ctx.lineWidth = Math.max(2, cell * 0.14)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.beginPath()
      state.trail.forEach((step, i) => {
        const { x, y } = at(step.r, step.c)
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
      ctx.lineTo(px, py)
      ctx.stroke()
    }

    // The player: a glowing lime orb with eyes on the heading.
    const radius = Math.max(4, cell * 0.3)
    const aura = ctx.createRadialGradient(px, py, radius * 0.4, px, py, radius * 2.2)
    aura.addColorStop(0, 'rgba(201,241,80,0.35)')
    aura.addColorStop(1, 'rgba(201,241,80,0)')
    ctx.fillStyle = aura
    ctx.fillRect(px - radius * 2.2, py - radius * 2.2, radius * 4.4, radius * 4.4)
    const body = ctx.createRadialGradient(px - radius * 0.35, py - radius * 0.4, radius * 0.1, px, py, radius)
    body.addColorStop(0, '#eaffa0')
    body.addColorStop(1, PAL.limeDeep)
    ctx.fillStyle = body
    ctx.beginPath()
    ctx.arc(px, py, radius, 0, Math.PI * 2)
    ctx.fill()
    if (radius >= 6) {
      const dx = MAZE_STEP.dc[state.facing] ?? 1
      const dy = MAZE_STEP.dr[state.facing] ?? 0
      for (const side of [-1, 1]) {
        const ex = px + dx * radius * 0.35 + -dy * side * radius * 0.36
        const ey = py + dy * radius * 0.35 + dx * side * radius * 0.36 - radius * 0.1
        ctx.fillStyle = PAL.bg
        ctx.beginPath()
        ctx.arc(ex, ey, radius * 0.17, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    // The hint lives in the thin bottom margin; once the stage is scaled down
    // (phones) it would be unreadably small, and the 0.0 clock says the same.
    const shown = (stageRef.current?.clientWidth ?? width) / width
    if (!state.started && phaseRef.current === 'playing' && shown > 0.85) {
      const blink = 0.55 + Math.sin(state.tick / 12) * 0.25
      ctx.globalAlpha = blink
      text(ctx, 'Move to start the clock', width / 2, height - PAD / 2 - 1, { size: 11, color: PAL.dim, weight: 600 })
      ctx.globalAlpha = 1
    }
    fx.current.particles.draw(ctx)
    fx.current.popups.draw(ctx)
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)
  // Draw straight after each React update too, so the board shows before the first animation frame.
  useLayoutEffect(() => render())

  const best = bests[record]
  return (
    <GameShell
      id={`maze.${record}`}
      title="Maze"
      lede="Find the way from the top-left corner to the glowing exit. Every maze is new, and your best time is kept for each size."
      phase={phase}
      bestMode="none"
      topScore={phase === 'won' ? final : null}
      formatScore={formatTenths}
      hints={hints}
      clearOwnBest={
        best === undefined
          ? null
          : () => {
              const before = bests
              const { [record]: _gone, ...rest } = bests
              setBests(rest)
              return () => setBests(before)
            }
      }
      saved={saved}
      share={() => ({
        mode: words.join(daily.on && `${words.L('Daily', 'रोज़ का')} ${dayLabel}`, words.level(`maze.${board}`)),
        lines: [
          `${words.L('Out in', 'बाहर निकले, समय')} ${formatTenths(final)}`,
          hints ? words.hints(hints) : null,
          daily.on ? words.daysRunning(daily.streak) : null,
        ],
      })}
      result="banner"
      wonTitle={`${words.L('Out in', 'बाहर निकले, समय')} ${formatTenths(final)}`}
      message={words.sentences(
        daily.on && `${words.L('Daily', 'रोज़ का')} ${dayLabel}`,
        daily.on && words.daysRunning(daily.streak),
        words.join(
          `${words.level(`maze.${board}`)} ${words.L('maze', 'भूलभुलैया')}`,
          !!hints && `${words.hints(hints)} (+${hints * HINT_PENALTY}${words.L('s', ' सेकंड')})`,
        ),
        fresh
          ? words.L('New best time', 'नया सबसे कम समय')
          : best !== undefined && `${words.L('Best', 'सबसे कम समय')} ${formatTenths(best)}`,
      )}
      hud={[
        { label: 'Time', value: formatTenths(tenths), tone: 'accent' },
        { label: 'Hints', value: hints },
        { label: 'Best', value: best === undefined ? '—' : formatTenths(best), tone: 'muted' },
      ]}
      onRestart={() => {
        // The day's maze is done, so another one means free play.
        if (daily.on && phase === 'won') daily.leave()
        else restart()
      }}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      help={[
        ['← ↑ → ↓', 'run to the next junction (or WASD)'],
        ['Swipe', 'run on a phone'],
        ['H', `hint (+${HINT_PENALTY}s)`],
      ]}
      toolbar={
        <>
          <Segmented
            label="Size"
            value={daily.on ? ('' as MazeSize) : size}
            onChange={(value) => {
              setSize(value)
              if (daily.on) daily.leave()
              else if (value === size) askFirst(restart)
            }}
            options={[
              { value: 'small', label: 'Small' },
              { value: 'medium', label: 'Medium' },
              { value: 'large', label: 'Large' },
            ]}
          />
          <button
            type="button"
            className="btn btn-sm maze-hint"
            onClick={hint}
            disabled={phase !== 'playing' || saved.offer}
          >
            <Lightbulb size={14} aria-hidden="true" /> Hint
          </button>
          <DailyButton
            daily={daily}
            onPlay={(day) => {
              daily.play(day)
              if (slot === `daily-${day}`) askFirst(() => restart())
            }}
          />
        </>
      }
      stageWidth={geo.width}
      stageHeight={geo.height}
      maxWidth={Math.round(geo.width * 1.3)}
      pad={
        <TouchPad>
          <DPad onPress={(name) => steer(name as Dir)} />
          <PadActions>
            <PadButton name="hint" label="Hint" onPress={hint} />
          </PadActions>
        </TouchPad>
      }
    >
      <canvas
        ref={(el) => {
          ref.current = el
          stageRef.current = el
        }}
        role="img"
        aria-label={words.L(
          `${words.level(`maze.${board}`)} maze. You are at row ${run.current.maze.pr + 1}, column ${run.current.maze.pc + 1}. The exit is at the bottom right.`,
          `${words.level(`maze.${board}`)} भूलभुलैया। आप पंक्ति ${run.current.maze.pr + 1}, कॉलम ${run.current.maze.pc + 1} पर हैं। बाहर का रास्ता नीचे दाएँ है।`,
        )}
      />
    </GameShell>
  )
}
