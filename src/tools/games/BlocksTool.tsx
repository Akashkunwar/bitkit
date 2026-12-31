import { useRef, useState, type RefObject } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import {
  aboveTop,
  BLOCK_COLS,
  BLOCK_ROWS,
  collides,
  emptyBoard,
  fullRows,
  ghost,
  gravity,
  levelFor,
  lineScore,
  lockPiece,
  clearLines,
  sevenBag,
  spawn,
  turn,
  type Grid,
  type Piece,
} from '../../lib/games/blocks'
import { mulberry32 } from '../../lib/games/random'
import {
  clear,
  fillRound,
  GameShell,
  PadActions,
  PadButton,
  PAL,
  Particles,
  Popups,
  sfx,
  Shake,
  StageFlash,
  text,
  TouchPad,
  useAfterglow,
  useCanvas,
  useInput,
  useLoop,
  useSetting,
  useSwipe,
  type Input,
  type Phase,
  usePrompt,
  useSafeColours,
} from './engine'
import { gamePrefs } from './engine/gamePrefs'
import { showNumber } from '../../lib/numberStyle'

const CELL = 26
const PAD = 12
const SIDE = 96
const WELL_X = PAD + SIDE + PAD
const WELL_Y = PAD
const WELL_W = BLOCK_COLS * CELL
const WELL_H = BLOCK_ROWS * CELL
const W = WELL_X + WELL_W + PAD + SIDE + PAD
const H = WELL_H + PAD * 2

/** Our own colours, one per piece in the order I, O, T, S, Z, J, L. */
const STANDARD = [PAL.pink, PAL.teal, PAL.yellow, PAL.purple, PAL.orange, PAL.lime, PAL.red]
/** For colour-blind friendly colours: seven that differ in lightness too, and a mark on every piece. */
const SAFE = ['#56b4e9', '#f0e442', '#cc79a7', '#1fc79a', '#d55e00', '#3d74d8', '#ffb52e']
const isSafe = () => gamePrefs().colours === 'safe'
const colourOf = (id: number): string => (isSafe() ? SAFE : STANDARD)[id]

/** Frames before a held shift starts repeating, then frames between repeats. */
const DAS = 10
const ARR = 2
const LOCK_DELAY = 30
const LOCK_RESETS = 15
const CLEAR_FRAMES = 20

const KEYS: Record<string, string> = {
  ArrowLeft: 'left',
  a: 'left',
  A: 'left',
  ArrowRight: 'right',
  d: 'right',
  D: 'right',
  ArrowDown: 'down',
  s: 'down',
  S: 'down',
  ArrowUp: 'cw',
  w: 'cw',
  W: 'cw',
  x: 'cw',
  X: 'cw',
  z: 'ccw',
  Z: 'ccw',
  ' ': 'hard',
  c: 'hold',
  C: 'hold',
  Shift: 'hold',
}

type Start = '1' | '5' | '10' | '15'

type Run = {
  board: Grid
  piece: Piece
  queue: number[]
  rand: () => number
  hold: number | null
  canHold: boolean
  score: number
  lines: number
  level: number
  start: number
  combo: number
  b2b: boolean
  fall: number
  lock: number
  resets: number
  lowest: number
  das: { dir: number; t: number }
  clearing: { rows: number[]; t: number } | null
  frame: number
  dead: boolean
  fade: number
  flash: StageFlash
}

function fresh(start: number): Run {
  const rand = mulberry32((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0 || 1)
  const queue = [...sevenBag(rand), ...sevenBag(rand)]
  const piece = spawn(queue.shift() ?? 0)
  return {
    board: emptyBoard(),
    piece,
    queue,
    rand,
    hold: null,
    canHold: true,
    score: 0,
    lines: 0,
    level: start,
    start,
    combo: -1,
    b2b: false,
    fall: 0,
    lock: 0,
    resets: 0,
    lowest: piece.y,
    das: { dir: 0, t: 0 },
    clearing: null,
    frame: 0,
    dead: false,
    fade: 0,
    flash: new StageFlash(),
  }
}

function shade(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, alpha = 1) {
  ctx.globalAlpha = alpha
  fillRound(ctx, x + 1, y + 1, size - 2, size - 2, Math.max(2, size * 0.16), color)
  ctx.fillStyle = 'rgba(255,255,255,0.32)'
  ctx.fillRect(x + 3, y + 3, size - 6, Math.max(2, size * 0.12))
  ctx.fillStyle = 'rgba(255,255,255,0.1)'
  ctx.fillRect(x + 3, y + 3, Math.max(2, size * 0.12), size - 6)
  ctx.fillStyle = 'rgba(0,0,0,0.22)'
  ctx.fillRect(x + 3, y + size - 3 - Math.max(2, size * 0.12), size - 6, Math.max(2, size * 0.12))
  ctx.globalAlpha = 1
}

/** The mark of a piece, inside a tile of a 10 x 10 box: ring, dot, plus, two slashes and two bars. */
const MARKS: ((ctx: CanvasRenderingContext2D) => void)[] = [
  (ctx) => ctx.arc(5, 5, 2.1, 0, Math.PI * 2),
  (ctx) => {
    ctx.arc(5, 5, 0.9, 0, Math.PI * 2)
  },
  (ctx) => {
    ctx.moveTo(5, 2.8)
    ctx.lineTo(5, 7.2)
    ctx.moveTo(2.8, 5)
    ctx.lineTo(7.2, 5)
  },
  (ctx) => {
    ctx.moveTo(3, 7)
    ctx.lineTo(7, 3)
  },
  (ctx) => {
    ctx.moveTo(3, 3)
    ctx.lineTo(7, 7)
  },
  (ctx) => {
    ctx.moveTo(5, 2.8)
    ctx.lineTo(5, 7.2)
  },
  (ctx) => {
    ctx.moveTo(2.8, 5)
    ctx.lineTo(7.2, 5)
  },
]

/** One square of a piece, with its mark when the player asked for colour-blind friendly colours. */
function tile(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, id: number, alpha = 1) {
  shade(ctx, x, y, size, colourOf(id), alpha)
  if (!isSafe()) return
  ctx.save()
  ctx.globalAlpha = alpha * 0.75
  ctx.translate(x, y)
  ctx.scale(size / 10, size / 10)
  ctx.strokeStyle = '#12140e'
  ctx.lineWidth = 1.3
  ctx.lineCap = 'round'
  ctx.beginPath()
  MARKS[id](ctx)
  ctx.stroke()
  ctx.restore()
}

function miniPiece(ctx: CanvasRenderingContext2D, id: number, cx: number, cy: number, size: number, alpha = 1) {
  const shape = spawn(id).shape
  const rows = shape.map((row, y) => ({ row, y })).filter(({ row }) => row.some(Boolean))
  const cols = shape[0].map((_, x) => x).filter((x) => shape.some((row) => row[x]))
  const left = cx - (cols.length * size) / 2
  const top = cy - (rows.length * size) / 2
  rows.forEach(({ row }, ry) =>
    cols.forEach((x, rx) => {
      if (row[x]) tile(ctx, left + rx * size, top + ry * size, size, id, alpha)
    }),
  )
}

export default function BlocksTool() {
  const say = usePrompt()
  // Drawn again at once when the colours are changed in Game settings.
  useSafeColours()
  const [phase, setPhase] = useState<Phase>('ready')
  const [startLevel, setStartLevel] = useSetting<Start>('blocks', 'start', '1')
  const [hud, setHud] = useState({ score: 0, level: 1, lines: 0 })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const run = useRef<Run>(fresh(1))
  const fx = useRef({ particles: new Particles(), popups: new Popups(), shake: new Shake() })
  const { ref, get } = useCanvas(W, H)
  const stageRef = useRef<HTMLCanvasElement>(null)
  const input = useInput(KEYS, phase === 'playing')

  const sync = () => {
    const state = run.current
    setHud((current) =>
      current.score === state.score && current.level === state.level && current.lines === state.lines
        ? current
        : { score: state.score, level: state.level, lines: state.lines },
    )
  }

  /** A successful move or turn while resting on the stack buys more time, up to a limit. */
  const touched = () => {
    const state = run.current
    if (state.lock > 0 && state.resets < LOCK_RESETS) {
      state.lock = 0
      state.resets += 1
    }
  }

  const shift = (dx: number) => {
    const state = run.current
    const next = { ...state.piece, x: state.piece.x + dx }
    if (collides(state.board, next)) return false
    state.piece = next
    touched()
    sfx('move')
    return true
  }

  const rotateBy = (dir: 1 | -1) => {
    const state = run.current
    const next = turn(state.board, state.piece, dir)
    if (!next) {
      sfx('error')
      return
    }
    state.piece = next
    touched()
    sfx('flip')
  }

  const bringNext = (id?: number) => {
    const state = run.current
    if (state.queue.length < 7) state.queue.push(...sevenBag(state.rand))
    const piece = spawn(id ?? state.queue.shift() ?? 0)
    state.piece = piece
    state.fall = 0
    state.lock = 0
    state.resets = 0
    state.lowest = piece.y
    if (collides(state.board, piece)) gameOver()
  }

  const gameOver = () => {
    const state = run.current
    if (state.dead) return
    state.dead = true
    state.fade = 0
    fx.current.shake.add(9)
    sfx('lose')
    setPhase('over')
  }

  const holdPiece = () => {
    const state = run.current
    if (!state.canHold) {
      sfx('error')
      return
    }
    const current = state.piece.id
    const swap = state.hold
    state.hold = current
    state.canHold = false
    sfx('whoosh')
    bringNext(swap ?? undefined)
  }

  const lock = () => {
    const state = run.current
    const { particles, popups, shake } = fx.current
    const piece = state.piece
    state.board = lockPiece(state.board, piece)
    state.canHold = true
    if (aboveTop(piece)) {
      gameOver()
      return
    }
    const rows = fullRows(state.board)
    const n = rows.length
    if (n === 0) {
      state.combo = -1
      sfx('place')
      bringNext()
      return
    }
    let gain = lineScore(n, state.level)
    const labels: string[] = []
    if (n === 4) {
      if (state.b2b) {
        gain = Math.round(gain * 1.5)
        labels.push('Back-to-back')
      }
      state.b2b = true
    } else state.b2b = false
    state.combo += 1
    if (state.combo > 0) {
      gain += 50 * state.combo * state.level
      labels.push(`Combo ${state.combo}`)
    }
    const after = clearLines(state.board).board
    if (after.every((row) => row.every((cell) => cell === 0))) {
      gain += 2000 * state.level
      labels.push('All clear')
    }
    state.score += gain
    const before = state.level
    state.lines += n
    state.level = levelFor(state.lines, state.start)
    state.clearing = { rows, t: CLEAR_FRAMES }
    const midY = WELL_Y + ((rows[0] + rows[rows.length - 1]) / 2 + 0.5) * CELL
    for (const row of rows) {
      for (let x = 0; x < BLOCK_COLS; x += 1) {
        const cell = state.board[row][x]
        particles.burst(WELL_X + x * CELL + CELL / 2, WELL_Y + row * CELL + CELL / 2, {
          color: [colourOf(cell - 1) ?? PAL.ink, PAL.white],
          count: n === 4 ? 6 : 3,
          speed: n === 4 ? 4 : 2.6,
          gravity: 0.12,
        })
      }
    }
    const name = ['', 'Single', 'Double', 'Triple', 'Four rows'][n]
    popups.add(WELL_X + WELL_W / 2, midY - 10, name, n === 4 ? PAL.lime : PAL.ink, n === 4 ? 22 : 16)
    popups.add(WELL_X + WELL_W / 2, midY + 12, `+${showNumber(gain)}`, PAL.yellow, 13)
    labels.forEach((label, index) => popups.add(WELL_X + WELL_W / 2, midY + 32 + index * 16, label, PAL.cyan, 12))
    shake.add(n === 4 ? 8 : 2 + n)
    if (n === 4) state.flash.add(14)
    sfx(n === 4 ? 'win' : 'clear', 1 + (n - 1) * 0.08)
    if (state.level > before) {
      window.setTimeout(() => sfx('level'), 260)
      popups.add(WELL_X + WELL_W / 2, WELL_Y + WELL_H / 3, `Level ${state.level}`, PAL.lime, 20)
    }
    sync()
  }

  const hardDrop = () => {
    const state = run.current
    const landed = ghost(state.board, state.piece)
    const distance = landed.y - state.piece.y
    state.score += distance * 2
    const { particles, shake } = fx.current
    landed.shape.forEach((row, y) =>
      row.forEach((bit, x) => {
        if (!bit) return
        if (y + 1 < landed.shape.length && landed.shape[y + 1][x]) return
        particles.burst(WELL_X + (landed.x + x) * CELL + CELL / 2, WELL_Y + (landed.y + y + 1) * CELL, {
          color: [colourOf(landed.id), PAL.ink],
          count: 4,
          speed: 1.8,
          gravity: 0.05,
          life: 18,
        })
      }),
    )
    state.piece = landed
    shake.add(Math.min(5, 1.5 + distance * 0.2))
    sfx('drop')
    lock()
    sync()
  }

  const update = () => {
    const state = run.current
    const { particles, popups, shake } = fx.current
    particles.step()
    popups.step()
    shake.step()
    state.flash.step()
    if (state.dead && state.fade < BLOCK_ROWS) state.fade += 0.5
    if (phaseRef.current !== 'playing' || state.dead) return
    state.frame += 1
    const keys = input.current
    if (state.clearing) {
      state.clearing.t -= 1
      if (state.clearing.t <= 0) {
        state.board = clearLines(state.board).board
        state.clearing = null
        bringNext()
      }
      return
    }

    if (keys.take('hold')) holdPiece()
    if (state.dead) return
    if (keys.take('cw')) rotateBy(1)
    if (keys.take('ccw')) rotateBy(-1)
    if (keys.take('hard')) {
      hardDrop()
      return
    }

    // Delayed auto shift: one step on press, then a pause, then fast repeats.
    const pressedLeft = keys.take('left')
    const pressedRight = keys.take('right')
    if (pressedLeft) shift(-1)
    if (pressedRight) shift(1)
    const held = keys.latest(['left', 'right'])
    const dir = held === 'left' ? -1 : held === 'right' ? 1 : 0
    if (pressedLeft || pressedRight || dir !== state.das.dir) state.das = { dir, t: 0 }
    else if (dir !== 0) {
      state.das.t += 1
      if (state.das.t >= DAS && (state.das.t - DAS) % ARR === 0) shift(dir)
    }

    const soft = keys.down('down')
    const g = soft ? Math.max(gravity(state.level), 0.5) : gravity(state.level)
    state.fall += g
    while (state.fall >= 1) {
      state.fall -= 1
      const next = { ...state.piece, y: state.piece.y + 1 }
      if (collides(state.board, next)) {
        state.fall = 0
        break
      }
      state.piece = next
      if (soft) state.score += 1
      if (next.y > state.lowest) {
        state.lowest = next.y
        state.resets = 0
        state.lock = 0
      }
    }

    const grounded = collides(state.board, { ...state.piece, y: state.piece.y + 1 })
    if (grounded) {
      state.lock += soft ? 2 : 1
      if (state.lock >= LOCK_DELAY) lock()
    } else state.lock = 0
    if (soft) sync()
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const state = run.current
    const { particles, popups, shake } = fx.current
    shake.apply(ctx)
    clear(ctx, W, H)

    // Well.
    fillRound(ctx, WELL_X - 4, WELL_Y - 4, WELL_W + 8, WELL_H + 8, 10, PAL.bg3)
    ctx.fillStyle = PAL.bg2
    ctx.fillRect(WELL_X, WELL_Y, WELL_W, WELL_H)
    ctx.strokeStyle = 'rgba(255,255,255,0.04)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let x = 1; x < BLOCK_COLS; x += 1) {
      ctx.moveTo(WELL_X + x * CELL + 0.5, WELL_Y)
      ctx.lineTo(WELL_X + x * CELL + 0.5, WELL_Y + WELL_H)
    }
    for (let y = 1; y < BLOCK_ROWS; y += 1) {
      ctx.moveTo(WELL_X, WELL_Y + y * CELL + 0.5)
      ctx.lineTo(WELL_X + WELL_W, WELL_Y + y * CELL + 0.5)
    }
    ctx.stroke()
    ctx.save()
    ctx.beginPath()
    ctx.rect(WELL_X, WELL_Y, WELL_W, WELL_H)
    ctx.clip()
    state.flash.draw(ctx, W, H, '201,241,80', 0.16)

    // Settled stack. Clearing rows flash and then shrink to the middle.
    const clearing = state.clearing
    state.board.forEach((row, y) =>
      row.forEach((cell, x) => {
        if (!cell) return
        const px = WELL_X + x * CELL
        const py = WELL_Y + y * CELL
        const greyed = state.dead && y >= BLOCK_ROWS - state.fade
        if (clearing && clearing.rows.includes(y)) {
          const t = 1 - clearing.t / CLEAR_FRAMES
          if (t < 0.35) {
            shade(ctx, px, py, CELL, PAL.white)
          } else {
            const k = 1 - (t - 0.35) / 0.65
            const s = CELL * k
            ctx.globalAlpha = k
            fillRound(ctx, px + (CELL - s) / 2, py + (CELL - s) / 2, s, s, 3, PAL.white)
            ctx.globalAlpha = 1
          }
          return
        }
        if (greyed) shade(ctx, px, py, CELL, '#4a4d40')
        else tile(ctx, px, py, CELL, cell - 1)
      }),
    )

    if (!state.dead && !clearing && phaseRef.current !== 'ready') {
      // Ghost.
      const landing = ghost(state.board, state.piece)
      const color = colourOf(state.piece.id)
      landing.shape.forEach((row, y) =>
        row.forEach((bit, x) => {
          if (!bit) return
          const px = WELL_X + (landing.x + x) * CELL
          const py = WELL_Y + (landing.y + y) * CELL
          ctx.globalAlpha = 0.16
          fillRound(ctx, px + 2, py + 2, CELL - 4, CELL - 4, 4, color)
          ctx.globalAlpha = 0.55
          ctx.strokeStyle = color
          ctx.lineWidth = 1.5
          ctx.strokeRect(px + 2.75, py + 2.75, CELL - 5.5, CELL - 5.5)
          ctx.globalAlpha = 1
        }),
      )
      // Active piece brightens as the lock delay runs out.
      const glowing = state.lock > 0 ? 0.3 * (state.lock / LOCK_DELAY) : 0
      state.piece.shape.forEach((row, y) =>
        row.forEach((bit, x) => {
          if (!bit) return
          const px = WELL_X + (state.piece.x + x) * CELL
          const py = WELL_Y + (state.piece.y + y) * CELL
          tile(ctx, px, py, CELL, state.piece.id)
          if (glowing) {
            ctx.fillStyle = `rgba(255,255,255,${glowing})`
            ctx.fillRect(px + 1, py + 1, CELL - 2, CELL - 2)
          }
        }),
      )
    }
    ctx.restore()

    // Side panels.
    const panel = (x: number, y: number, w: number, h: number, label: string) => {
      fillRound(ctx, x, y, w, h, 10, PAL.bg2)
      ctx.strokeStyle = PAL.line
      ctx.lineWidth = 1
      ctx.stroke()
      text(ctx, label, x + 12, y + 16, { size: 10, color: PAL.dim, align: 'left', weight: 700 })
    }
    panel(PAD, WELL_Y, SIDE, 86, 'HOLD')
    if (state.hold !== null) miniPiece(ctx, state.hold, PAD + SIDE / 2, WELL_Y + 50, 17, state.canHold ? 1 : 0.3)
    else
      text(ctx, say(['Press Hold', 'होल्ड दबाएँ'], ['C or Shift', 'C या Shift']), PAD + SIDE / 2, WELL_Y + 52, {
        size: 10,
        color: PAL.faint,
        weight: 600,
      })

    panel(PAD, WELL_Y + 98, SIDE, 126, 'LEVEL')
    text(ctx, String(state.level), PAD + SIDE / 2, WELL_Y + 142, { size: 30, color: PAL.lime, weight: 800 })
    const into = state.lines % 10
    fillRound(ctx, PAD + 12, WELL_Y + 172, SIDE - 24, 6, 3, PAL.bg3)
    fillRound(ctx, PAD + 12, WELL_Y + 172, ((SIDE - 24) * into) / 10, 6, 3, PAL.lime)
    text(ctx, `${10 - into} lines to go`, PAD + SIDE / 2, WELL_Y + 196, { size: 10, color: PAL.dim, weight: 600 })

    if (state.combo > 0 || state.b2b) {
      panel(PAD, WELL_Y + 236, SIDE, 64, 'STREAK')
      if (state.combo > 0)
        text(ctx, `Combo ${state.combo}`, PAD + SIDE / 2, WELL_Y + 262, { size: 12, color: PAL.cyan, weight: 700 })
      if (state.b2b)
        text(ctx, 'Back-to-back', PAD + SIDE / 2, WELL_Y + 282, { size: 10, color: PAL.yellow, weight: 700 })
    }

    const nx = WELL_X + WELL_W + PAD
    panel(nx, WELL_Y, SIDE, 316, 'NEXT')
    state.queue.slice(0, 5).forEach((id, index) => {
      if (index === 0) miniPiece(ctx, id, nx + SIDE / 2, WELL_Y + 56, 18)
      else miniPiece(ctx, id, nx + SIDE / 2, WELL_Y + 64 + index * 56, 13, 0.8)
    })

    particles.draw(ctx)
    popups.draw(ctx)
    shake.restore(ctx)
  }

  const glow = useAfterglow(phase, 2000)
  useLoop(update, render, phase === 'playing' || glow)

  const begin = () => {
    run.current = fresh(Number(startLevel))
    fx.current.particles.clear()
    fx.current.popups.clear()
    setHud({ score: 0, level: Number(startLevel), lines: 0 })
    setPhase('playing')
  }

  useSwipe(
    stageRef,
    (dir) => {
      if (phaseRef.current !== 'playing' || run.current.clearing) return
      if (dir === 'left') shift(-1)
      else if (dir === 'right') shift(1)
      else if (dir === 'up') holdPiece()
      else {
        const state = run.current
        for (let i = 0; i < 2; i += 1) {
          const next = { ...state.piece, y: state.piece.y + 1 }
          if (collides(state.board, next)) break
          state.piece = next
          state.score += 1
        }
        sync()
      }
    },
    () => {
      if (phaseRef.current === 'playing' && !run.current.clearing) rotateBy(1)
    },
  )

  return (
    <GameShell
      id="blocks"
      title="Falling Blocks"
      lede="Rotate and drop the falling pieces to clear lines. Hold a piece for later, watch the ghost, and keep up as the speed climbs."
      phase={phase}
      score={hud.score}
      formatScore={(value) => showNumber(value)}
      hud={[
        { label: 'Score', value: showNumber(hud.score), tone: 'accent' },
        { label: 'Level', value: hud.level },
        { label: 'Lines', value: hud.lines },
      ]}
      onStart={begin}
      onRestart={begin}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Fill a row to clear it. Four rows at once scores the most. Every ten lines the level goes up and the pieces
          fall faster.
        </p>
      }
      help={[
        ['← →', 'move (hold to slide)'],
        ['↑ or X', 'rotate'],
        ['Z', 'rotate the other way'],
        ['↓', 'soft drop'],
        ['Space', 'hard drop'],
        ['C or Shift', 'hold'],
      ]}
      message={`${hud.lines} lines on level ${hud.level}. The stack reached the top.`}
      toolbar={
        <Segmented
          label="Start level"
          value={startLevel}
          onChange={(value) => {
            setStartLevel(value)
            if (phaseRef.current === 'ready') setHud((current) => ({ ...current, level: Number(value) }))
          }}
          options={[
            { value: '1', label: '1' },
            { value: '5', label: '5' },
            { value: '10', label: '10' },
            { value: '15', label: '15' },
          ]}
        />
      }
      stageWidth={W}
      stageHeight={H}
      maxWidth={620}
      pad={<BlocksPad input={input} />}
    >
      <canvas
        ref={(el) => {
          ref.current = el
          stageRef.current = el
        }}
        role="img"
        aria-label={`Falling Blocks well. Score ${hud.score}, level ${hud.level}, ${hud.lines} lines.`}
      />
    </GameShell>
  )
}

function BlocksPad({ input }: { input: RefObject<Input> }) {
  return (
    <TouchPad>
      <div className="game-dpad is-row">
        <PadButton name="left" label="Move left" input={input}>
          <ArrowLeft size={22} aria-hidden="true" />
        </PadButton>
        <PadButton name="down" label="Soft drop" input={input}>
          <ArrowDown size={22} aria-hidden="true" />
        </PadButton>
        <PadButton name="right" label="Move right" input={input}>
          <ArrowRight size={22} aria-hidden="true" />
        </PadButton>
      </div>
      <PadActions>
        <PadButton name="hold" label="Hold" input={input} />
        <PadButton name="cw" label="Rotate" input={input} />
        <PadButton name="hard" label="Drop" input={input} />
      </PadActions>
    </TouchPad>
  )
}
