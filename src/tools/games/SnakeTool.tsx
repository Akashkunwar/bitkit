import { useCallback, useRef, useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { opposite, placeFood, SNAKE_COLS, SNAKE_ROWS, stepSnake, type Cell, type SnakeDir } from '../../lib/games/snake'
import {
  clear,
  DPad,
  GameShell,
  PAL,
  Particles,
  Popups,
  roundRect,
  sfx,
  Shake,
  TouchPad,
  useCanvas,
  useKeys,
  useLoop,
  useAfterglow,
  useSetting,
  useSwipe,
  type Phase,
} from './engine'

const SIZE = 22
const W = SNAKE_COLS * SIZE
const H = SNAKE_ROWS * SIZE

type Speed = 'chill' | 'normal' | 'fast'
const SPEEDS: Record<Speed, { start: number; min: number }> = {
  chill: { start: 12, min: 6 },
  normal: { start: 9, min: 4 },
  fast: { start: 6, min: 3 },
}

const START: Cell[] = [
  { x: 6, y: 10 },
  { x: 5, y: 10 },
  { x: 4, y: 10 },
]

type Run = {
  body: Cell[]
  prev: Cell[]
  dir: SnakeDir
  queue: SnakeDir[]
  food: Cell
  score: number
  seed: number
  frame: number
  ate: number
}

function fresh(): Run {
  const body = START.map((cell) => ({ ...cell }))
  const seed = (Date.now() % 100000) + 1
  return { body, prev: body, dir: 'right', queue: [], food: placeFood(body, seed), score: 0, seed, frame: 0, ate: -99 }
}

const STEP: Record<SnakeDir, Cell> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
}

/** The shared rules end the run at a wall; with wrap on, edges are portals. */
function advance(body: Cell[], dir: SnakeDir, food: Cell, wrap: boolean) {
  if (!wrap) return stepSnake(body, dir, food)
  const d = STEP[dir]
  const head = { x: (body[0].x + d.x + SNAKE_COLS) % SNAKE_COLS, y: (body[0].y + d.y + SNAKE_ROWS) % SNAKE_ROWS }
  const ate = head.x === food.x && head.y === food.y
  const next = [head, ...body]
  if (!ate) next.pop()
  if (next.slice(1).some((cell) => cell.x === head.x && cell.y === head.y)) return { body, ate: false, dead: true }
  return { body: next, ate, dead: false }
}

const KEY_DIR: Record<string, SnakeDir> = {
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

export default function SnakeTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const [score, setScore] = useState(0)
  const [speed, setSpeed] = useSetting<Speed>('snake', 'speed', 'normal')
  const [wrap, setWrap] = useSetting<'walls' | 'wrap'>('snake', 'edges', 'walls')
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const run = useRef<Run>(fresh())
  const fx = useRef({ particles: new Particles(), popups: new Popups(), shake: new Shake() })
  const { ref, get } = useCanvas(W, H)
  const stageRef = useRef<HTMLCanvasElement>(null)

  const turn = useCallback((dir: SnakeDir) => {
    const state = run.current
    const last = state.queue[state.queue.length - 1] ?? state.dir
    if (dir === last || opposite(last, dir) || state.queue.length >= 3) return
    state.queue.push(dir)
  }, [])

  useKeys((key) => {
    const dir = KEY_DIR[key]
    if (!dir) return false
    turn(dir)
    return true
  }, phase === 'playing')

  useSwipe(stageRef, (dir) => phase === 'playing' && turn(dir))

  const interval = () => {
    const base = SPEEDS[speed]
    return Math.max(base.min, base.start - Math.floor(run.current.score / 5))
  }

  const update = () => {
    const state = run.current
    const { particles, popups, shake } = fx.current
    particles.step()
    popups.step()
    shake.step()
    if (phaseRef.current !== 'playing') return
    state.frame += 1
    if (state.frame % interval() !== 0) return
    const dir = state.queue.shift() ?? state.dir
    finishStep(advance(state.body, dir, state.food, wrap === 'wrap'), dir)
  }

  const finishStep = (stepped: { body: Cell[]; ate: boolean; dead: boolean }, dir: SnakeDir) => {
    const state = run.current
    const { particles, popups, shake } = fx.current
    if (stepped.dead) {
      state.dir = dir
      shake.add(10)
      const head = state.body[0]
      particles.burst(head.x * SIZE + SIZE / 2, head.y * SIZE + SIZE / 2, {
        color: [PAL.red, PAL.orange, PAL.ink],
        count: 30,
        speed: 4,
      })
      sfx('lose')
      setPhase('over')
      return
    }
    state.prev = state.body
    state.body = stepped.body
    state.dir = dir
    if (stepped.ate) {
      state.score += 1
      state.seed += 1
      state.ate = state.frame
      const cx = state.food.x * SIZE + SIZE / 2
      const cy = state.food.y * SIZE + SIZE / 2
      particles.burst(cx, cy, { color: [PAL.lime, PAL.yellow], count: 16, speed: 2.6 })
      popups.add(cx, cy - 6, '+1', PAL.lime)
      sfx(state.score % 5 === 0 ? 'level' : 'coin')
      setScore(state.score)
      if (state.body.length >= SNAKE_COLS * SNAKE_ROWS) {
        sfx('win')
        setPhase('won')
        return
      }
      state.food = placeFood(state.body, state.seed)
    }
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const state = run.current
    const { particles, popups, shake } = fx.current
    shake.apply(ctx)
    clear(ctx, W, H)
    // Checkerboard floor.
    ctx.fillStyle = 'rgba(255,255,255,0.018)'
    for (let y = 0; y < SNAKE_ROWS; y += 1)
      for (let x = y % 2; x < SNAKE_COLS; x += 2) ctx.fillRect(x * SIZE, y * SIZE, SIZE, SIZE)
    if (wrap === 'walls') {
      ctx.strokeStyle = 'rgba(255,107,91,0.35)'
      ctx.lineWidth = 2
      ctx.strokeRect(1, 1, W - 2, H - 2)
    }
    // Food pulses gently.
    const pulse = 1 + Math.sin(state.frame / 8) * 0.08
    const fx0 = state.food.x * SIZE + SIZE / 2
    const fy0 = state.food.y * SIZE + SIZE / 2
    ctx.fillStyle = 'rgba(255,107,91,0.18)'
    ctx.beginPath()
    ctx.arc(fx0, fy0, SIZE * 0.62 * pulse, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = PAL.red
    ctx.beginPath()
    ctx.arc(fx0, fy0, SIZE * 0.36 * pulse, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = PAL.green
    ctx.fillRect(fx0 - 1, fy0 - SIZE * 0.5, 3, 5)

    // Body: a tapering lime ribbon, darker towards the tail.
    const n = state.body.length
    state.body.forEach((cell, index) => {
      const t = index / Math.max(1, n - 1)
      const inset = 2 + t * 3
      const grow = state.frame - state.ate < 10 && index === 0 ? 1 : 0
      ctx.fillStyle = index === 0 ? PAL.lime : `hsl(${78 - t * 10}, ${70 - t * 25}%, ${58 - t * 22}%)`
      roundRect(
        ctx,
        cell.x * SIZE + inset - grow,
        cell.y * SIZE + inset - grow,
        SIZE - inset * 2 + grow * 2,
        SIZE - inset * 2 + grow * 2,
        6,
      )
      ctx.fill()
      // Bridge to the next segment so the body reads as one piece.
      const next = state.body[index + 1]
      if (next && Math.abs(next.x - cell.x) + Math.abs(next.y - cell.y) === 1) {
        const x = Math.min(cell.x, next.x) * SIZE
        const y = Math.min(cell.y, next.y) * SIZE
        const i2 = inset + 1
        if (next.x !== cell.x) ctx.fillRect(x + SIZE / 2, y + i2, SIZE, SIZE - i2 * 2)
        else ctx.fillRect(x + i2, y + SIZE / 2, SIZE - i2 * 2, SIZE)
      }
    })
    // Eyes look where the snake is going.
    const head = state.body[0]
    const step = STEP[state.queue[0] ?? state.dir]
    const look = [step.x, step.y]
    const hx = head.x * SIZE + SIZE / 2
    const hy = head.y * SIZE + SIZE / 2
    const side = [look[1], -look[0]]
    for (const s of [1, -1]) {
      const ex = hx + look[0] * 3 + side[0] * 4.5 * s
      const ey = hy + look[1] * 3 + side[1] * 4.5 * s
      ctx.fillStyle = PAL.bg
      ctx.beginPath()
      ctx.arc(ex, ey, 2.6, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = PAL.white
      ctx.fillRect(ex + look[0] - 0.5, ey + look[1] - 0.5, 1.4, 1.4)
    }
    particles.draw(ctx)
    popups.draw(ctx)
    shake.restore(ctx)
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const restart = () => {
    run.current = fresh()
    fx.current.particles.clear()
    fx.current.popups.clear()
    setScore(0)
    setPhase('playing')
  }

  return (
    <GameShell
      id="snake"
      title="Snake"
      lede="Steer the snake, eat the apples, and don’t bite yourself. It speeds up every five apples."
      phase={phase}
      score={score}
      hud={[
        { label: 'Score', value: score, tone: 'accent' },
        { label: 'Length', value: run.current.body.length },
      ]}
      onStart={() => setPhase('playing')}
      onRestart={restart}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={<p>Eat apples to grow. Every five apples the snake gets faster.</p>}
      help={[
        ['← ↑ → ↓', 'steer (or WASD)'],
        ['Swipe', 'steer on a phone'],
      ]}
      message={phase === 'won' ? 'You filled the whole board.' : 'The snake crashed.'}
      toolbar={
        <>
          <Segmented
            label="Speed"
            value={speed}
            onChange={setSpeed}
            options={[
              { value: 'chill', label: 'Chill' },
              { value: 'normal', label: 'Normal' },
              { value: 'fast', label: 'Fast' },
            ]}
          />
          <Segmented
            label="Edges"
            value={wrap}
            onChange={setWrap}
            options={[
              { value: 'walls', label: 'Walls' },
              { value: 'wrap', label: 'Wrap around' },
            ]}
          />
        </>
      }
      stageWidth={W}
      stageHeight={H}
      maxWidth={600}
      pad={
        <TouchPad>
          <DPad onPress={(name) => turn(name as SnakeDir)} />
        </TouchPad>
      }
    >
      <canvas
        ref={(el) => {
          ref.current = el
          stageRef.current = el
        }}
        role="img"
        aria-label={`Snake board. Score ${score}.`}
      />
    </GameShell>
  )
}
