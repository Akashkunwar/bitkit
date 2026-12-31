import { useRef, useState } from 'react'
import {
  freshHopper,
  frogPos,
  HOP_BAYS,
  HOP_CELL,
  HOP_LIVES,
  HOP_ROWS,
  HOP_SECONDS,
  HOP_W,
  itemX,
  stepHopper,
  turtleDepth,
  type Hopper,
  type HopDir,
  type Lane,
} from '../../lib/games/hopper'
import { eye, vgrad } from './actionArt'
import {
  circle,
  DPad,
  fillRound,
  GameShell,
  PAL,
  Particles,
  Popups,
  Shake,
  sfx,
  text,
  TouchPad,
  useAfterglow,
  useCanvas,
  useKeys,
  useLoop,
  useSwipe,
  type Phase,
} from './engine'

const C = HOP_CELL
const W = HOP_W
const H = (HOP_ROWS + 1) * C

const KEY_DIR: Record<string, HopDir> = {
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
const MOVE: Record<HopDir, { dc: number; dr: number }> = {
  up: { dc: 0, dr: -1 },
  down: { dc: 0, dr: 1 },
  left: { dc: -1, dr: 0 },
  right: { dc: 1, dr: 0 },
}
const CAR_COLOURS = [PAL.blue, PAL.pink, PAL.yellow, PAL.teal, PAL.purple]

function drawFrog(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  face: HopDir,
  lift: number,
  size = 1,
  color: string = PAL.lime,
) {
  const angle = { up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 }[face]
  ctx.fillStyle = 'rgba(0,0,0,0.3)'
  ctx.beginPath()
  ctx.ellipse(x, y + 4, 11 * size, 8 * size, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.save()
  ctx.translate(x, y - lift * 6)
  ctx.rotate(angle)
  const k = size * (1 + lift * 0.18)
  ctx.scale(k, k)
  ctx.strokeStyle = PAL.limeDeep
  ctx.lineWidth = 3.4
  ctx.lineCap = 'round'
  const stretch = lift * 5
  for (const s of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(s * 6, -4)
    ctx.lineTo(s * 12, -9 - stretch)
    ctx.moveTo(s * 6, 5)
    ctx.lineTo(s * 13, 10 + stretch)
    ctx.stroke()
  }
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(0, 1, 10, 12, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(0,0,0,0.12)'
  ctx.beginPath()
  ctx.ellipse(0, 5, 6, 6, 0, 0, Math.PI * 2)
  ctx.fill()
  circle(ctx, -5.5, -8, 4.6, color)
  circle(ctx, 5.5, -8, 4.6, color)
  eye(ctx, -5.5, -8.5, 3, 0, -0.5)
  eye(ctx, 5.5, -8.5, 3, 0, -0.5)
  ctx.restore()
}

function drawVehicle(ctx: CanvasRenderingContext2D, lane: Lane, x: number, y: number, i: number) {
  const right = lane.speed > 0
  const len = lane.len * C
  const top = y + 6
  const h = C - 12
  const front = right ? x + len : x
  const dir = right ? 1 : -1
  if (lane.kind === 'truck') {
    fillRound(ctx, x + 2, top, len - 4, h, 4, '#d8d3c2')
    const cab = right ? x + len - 18 : x + 2
    fillRound(ctx, cab, top - 1, 16, h + 2, 4, PAL.orange)
    ctx.fillStyle = '#1b2430'
    ctx.fillRect(right ? cab + 10 : cab + 2, top + 3, 4, h - 6)
    ctx.fillStyle = 'rgba(0,0,0,0.15)'
    for (let k = 1; k < 4; k += 1) ctx.fillRect(x + 4 + k * ((len - 28) / 4) + (right ? 0 : 16), top + 2, 2, h - 4)
  } else if (lane.kind === 'dozer') {
    fillRound(ctx, x + 4, top + 2, len - 8, h - 4, 3, PAL.yellow)
    ctx.fillStyle = '#2a2d33'
    ctx.fillRect(x + 5, top - 2, len - 10, 4)
    ctx.fillRect(x + 5, top + h - 2, len - 10, 4)
    ctx.fillStyle = '#8b877a'
    ctx.fillRect(right ? x + len - 4 : x, top - 1, 4, h + 2)
    fillRound(ctx, x + len / 2 - 5, top + 6, 10, h - 12, 2, '#1b2430')
  } else {
    const color = lane.kind === 'racer' ? PAL.red : CAR_COLOURS[(lane.row + i) % CAR_COLOURS.length]
    ctx.fillStyle = '#121212'
    for (const wx of [x + 7, x + len - 13]) {
      ctx.fillRect(wx, top - 2, 6, 3)
      ctx.fillRect(wx, top + h - 1, 6, 3)
    }
    fillRound(ctx, x + 2, top, len - 4, h, 7, color)
    ctx.fillStyle = 'rgba(20,28,38,0.85)'
    ctx.fillRect(x + len / 2 + dir * 2 - 4, top + 4, 7, h - 8)
    ctx.fillStyle = 'rgba(255,255,255,0.25)'
    ctx.fillRect(x + 6, top + 2, len - 12, 2)
    if (lane.kind === 'racer') {
      ctx.fillStyle = PAL.white
      ctx.fillRect(x + 4, top + h / 2 - 1, len - 8, 2)
    }
  }
  // Headlights.
  ctx.fillStyle = 'rgba(255,240,180,0.9)'
  ctx.fillRect(front - (right ? 3 : 0), top + 2, 3, 3)
  ctx.fillRect(front - (right ? 3 : 0), top + h - 5, 3, 3)
}

function drawLog(ctx: CanvasRenderingContext2D, x: number, y: number, len: number) {
  const top = y + 5
  const h = C - 10
  fillRound(ctx, x + 1, top, len - 2, h, h / 2, '#7a4f2c')
  ctx.fillStyle = '#946139'
  ctx.fillRect(x + h / 2, top + 3, len - h, 3)
  ctx.fillStyle = 'rgba(0,0,0,0.2)'
  ctx.fillRect(x + h / 2, top + h - 7, len - h, 3)
  for (let k = 1; k < len / C; k += 1) ctx.fillRect(x + k * C, top + 6, 2, h - 12)
  ctx.fillStyle = '#c4935e'
  ctx.beginPath()
  ctx.ellipse(x + len - h / 2 + 2, top + h / 2, 5, h / 2 - 2, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#7a4f2c'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.ellipse(x + len - h / 2 + 2, top + h / 2, 2.5, h / 4, 0, 0, Math.PI * 2)
  ctx.stroke()
}

function drawTurtles(ctx: CanvasRenderingContext2D, lane: Lane, x: number, y: number, depth: 0 | 1 | 2, tick: number) {
  const cy = y + C / 2
  for (let k = 0; k < lane.len; k += 1) {
    const cx = x + k * C + C / 2
    if (depth === 2) {
      ctx.strokeStyle = 'rgba(160,210,240,0.35)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.ellipse(cx, cy, 12 + Math.sin(tick / 8 + k) * 2, 6, 0, 0, Math.PI * 2)
      ctx.stroke()
      continue
    }
    ctx.globalAlpha = depth === 1 ? 0.55 : 1
    const paddle = Math.sin(tick / 6 + k) * 2
    const dir = lane.speed > 0 ? 1 : -1
    circle(ctx, cx + dir * 14, cy, 4.5, '#3f8f4f')
    for (const s of [-1, 1]) {
      circle(ctx, cx + 8 + paddle, cy + s * 10, 3.5, '#3f8f4f')
      circle(ctx, cx - 8 - paddle, cy + s * 10, 3.5, '#3f8f4f')
    }
    circle(ctx, cx, cy, 13, depth === 1 ? '#a34a3c' : '#2f6b3d')
    circle(ctx, cx, cy, 9, depth === 1 ? '#c4604f' : '#4a9a58')
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(cx - 9, cy)
    ctx.lineTo(cx + 9, cy)
    ctx.moveTo(cx, cy - 9)
    ctx.lineTo(cx, cy + 9)
    ctx.stroke()
    ctx.globalAlpha = 1
  }
}

export default function HopperTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ score: 0, lives: HOP_LIVES, level: 1, homes: 0 })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const game = useRef<Hopper>(freshHopper())
  const pending = useRef<{ dc: number; dr: number } | null>(null)
  const fx = useRef({ particles: new Particles(), popups: new Popups(), shake: new Shake(), banner: 0, frame: 0 })
  const { ref, get } = useCanvas(W, H)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const hop = (dir: HopDir) => {
    if (phaseRef.current !== 'playing') return
    pending.current = MOVE[dir]
  }

  useKeys((key) => {
    const dir = KEY_DIR[key]
    if (!dir) return false
    hop(dir)
    return true
  }, phase === 'playing')

  useSwipe(
    canvasRef,
    (dir) => hop(dir),
    () => hop('up'),
    phase === 'playing',
  )

  const update = () => {
    const f = fx.current
    f.frame += 1
    f.particles.step()
    f.popups.step()
    f.shake.step()
    if (f.banner > 0) f.banner -= 1
    if (phaseRef.current !== 'playing') return
    const before = game.current
    const s = stepHopper(before, pending.current)
    pending.current = null
    game.current = s
    for (const e of s.events) {
      if (e.type === 'hop') sfx('jump', 1.4)
      else if (e.type === 'squash') {
        sfx('hurt')
        f.shake.add(8)
        f.particles.burst(e.x, e.row * C + C / 2, { color: [PAL.lime, PAL.limeDeep, PAL.red], count: 22, speed: 3 })
      } else if (e.type === 'splash') {
        sfx('drop')
        f.particles.burst(e.x, e.row * C + C / 2, {
          color: ['#9fd4f0', PAL.white, '#4d8fbf'],
          count: 20,
          speed: 2.4,
          gravity: 0.12,
        })
      } else if (e.type === 'timeout') {
        sfx('error')
      } else if (e.type === 'home') {
        sfx(e.fly ? 'score' : 'coin')
        const bx = HOP_BAYS[e.bay]
        f.particles.burst(bx, C / 2, { color: [PAL.lime, PAL.yellow, PAL.white], count: 20, speed: 3 })
        f.popups.add(bx, C + 4, `+${e.points}`, e.fly ? PAL.yellow : PAL.lime, 15)
        if (e.fly) f.popups.add(bx, C + 22, 'Fly bonus', PAL.yellow, 12)
      } else if (e.type === 'level') {
        sfx('level')
        f.banner = 120
        f.popups.add(W / 2, H / 2 + 30, '+1000', PAL.yellow, 18)
      }
    }
    if (before.dying === 0 && s.dying > 0 && s.lives === 0) sfx('lose')
    if (s.dead) setPhase('over')
    const homes = s.homes.filter(Boolean).length
    setHud((h) =>
      h.score === s.score && h.lives === s.lives && h.level === s.level && h.homes === homes
        ? h
        : { score: s.score, lives: s.lives, level: s.level, homes },
    )
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const s = game.current
    const f = fx.current
    f.shake.apply(ctx)
    // Home bank with five bays.
    vgrad(ctx, 0, 0, W, C, '#1c3b22', '#234a2a')
    for (let i = 0; i < 5; i += 1) {
      const bx = HOP_BAYS[i]
      fillRound(ctx, bx - 21, 6, 42, C - 4, 8, '#173a55')
      ctx.fillStyle = 'rgba(255,255,255,0.05)'
      ctx.fillRect(bx - 15, 14, 30, 2)
      if (s.homes[i]) drawFrog(ctx, bx, C / 2 + 3, 'down', 0, 0.9)
      else if (s.fly === i) {
        const bob = Math.sin(f.frame / 5) * 2
        circle(ctx, bx, C / 2 + 2 + bob, 4, '#2a2d33')
        ctx.fillStyle = 'rgba(244,241,228,0.6)'
        ctx.beginPath()
        ctx.ellipse(bx - 4, C / 2 - 2 + bob, 4, 2.5, -0.5, 0, Math.PI * 2)
        ctx.ellipse(bx + 4, C / 2 - 2 + bob, 4, 2.5, 0.5, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    // River.
    vgrad(ctx, 0, C, W, 5 * C, '#123a57', '#1a4a6b')
    ctx.strokeStyle = 'rgba(160,210,240,0.12)'
    ctx.lineWidth = 1.5
    for (let row = 1; row <= 5; row += 1) {
      for (let k = 0; k < 6; k += 1) {
        const x = ((((k * 97 + f.frame * (row % 2 ? 0.4 : -0.4)) % (W + 40)) + W + 40) % (W + 40)) - 20
        ctx.beginPath()
        ctx.moveTo(x, row * C + 10 + (k % 3) * 8)
        ctx.quadraticCurveTo(x + 7, row * C + 6 + (k % 3) * 8, x + 14, row * C + 10 + (k % 3) * 8)
        ctx.stroke()
      }
    }
    // Median and start: grass verges.
    for (const row of [6, 12]) {
      vgrad(ctx, 0, row * C, W, C, '#2d4a25', '#263f20')
      ctx.fillStyle = 'rgba(120,170,80,0.25)'
      for (let x = 4; x < W; x += 11) ctx.fillRect(x, row * C + 6 + ((x * 7) % 20), 2, 5)
    }
    // Road.
    ctx.fillStyle = '#1b1c1e'
    ctx.fillRect(0, 7 * C, W, 5 * C)
    ctx.fillStyle = 'rgba(244,241,228,0.35)'
    for (let row = 8; row <= 11; row += 1) for (let x = 6; x < W; x += 36) ctx.fillRect(x, row * C - 1, 18, 2)
    ctx.fillStyle = 'rgba(255,213,74,0.5)'
    ctx.fillRect(0, 7 * C, W, 2)
    ctx.fillRect(0, 12 * C - 2, W, 2)

    for (const lane of s.lanes) {
      const y = lane.row * C
      for (let i = 0; i < lane.count; i += 1) {
        const x = itemX(lane, i)
        if (x > W || x + lane.len * C < 0) continue
        if (lane.kind === 'log') drawLog(ctx, x, y, lane.len * C)
        else if (lane.kind === 'turtle') drawTurtles(ctx, lane, x, y, turtleDepth(lane, i, s.tick), s.tick)
        else drawVehicle(ctx, lane, x, y, i)
      }
    }

    const pos = frogPos(s.frog)
    if (s.dying > 0) {
      const row = s.frog.row
      const water = row >= 1 && row <= 5
      const t = 1 - s.dying / 50
      if (water || s.cause === 'Missed the bay' || s.cause === 'That bay is taken') {
        ctx.strokeStyle = `rgba(190,225,245,${1 - t})`
        ctx.lineWidth = 2
        for (const r of [8, 16]) {
          ctx.beginPath()
          ctx.ellipse(pos.x, pos.y, r + t * 14, (r + t * 14) * 0.5, 0, 0, Math.PI * 2)
          ctx.stroke()
        }
      } else {
        ctx.globalAlpha = Math.max(0, 1 - t * 0.6)
        ctx.save()
        ctx.translate(pos.x, pos.y)
        ctx.scale(1.4, 0.55)
        circle(ctx, 0, 0, 12, PAL.limeDeep)
        ctx.restore()
        ctx.globalAlpha = 1
      }
      text(ctx, s.cause, W / 2, 6.5 * C, { size: 16, weight: 800, color: PAL.ink })
    } else if (!s.dead) {
      drawFrog(ctx, pos.x, pos.y, s.frog.face, pos.lift)
    }
    f.particles.draw(ctx)
    f.popups.draw(ctx)
    f.shake.restore(ctx)

    // Status strip: lives and the clock.
    const y = HOP_ROWS * C
    ctx.fillStyle = '#0e100b'
    ctx.fillRect(0, y, W, C)
    for (let i = 0; i < Math.max(0, s.lives - (s.dying > 0 ? 0 : 1)); i += 1)
      drawFrog(ctx, 18 + i * 22, y + C / 2, 'up', 0, 0.55)
    const left = s.time / (HOP_SECONDS * 60)
    const barX = W - 196
    text(ctx, 'Time', barX - 10, y + C / 2, { size: 11, align: 'right', color: PAL.dim, weight: 700 })
    fillRound(ctx, barX, y + 12, 180, 12, 6, 'rgba(244,241,228,0.1)')
    if (left > 0) fillRound(ctx, barX + 180 * (1 - left), y + 12, 180 * left, 12, 6, left < 0.25 ? PAL.red : PAL.lime)
    if (f.banner > 0) {
      ctx.fillStyle = 'rgba(11,13,10,0.7)'
      ctx.fillRect(0, 6 * C - 8, W, C + 16)
      text(ctx, `Level ${s.level}`, W / 2, 6.5 * C, { size: 22, weight: 800, color: PAL.lime })
    }
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const begin = () => {
    game.current = freshHopper(1, (Date.now() % 100000) + 1)
    pending.current = null
    fx.current.particles.clear()
    fx.current.popups.clear()
    fx.current.banner = 0
    setHud({ score: 0, lives: HOP_LIVES, level: 1, homes: 0 })
    setPhase('playing')
  }

  return (
    <GameShell
      id="hopper"
      title="Road Hopper"
      lede="Hop across five lanes of traffic and a river of logs and diving turtles, then into one of the five bays. Fill them all to reach the next level."
      phase={phase}
      score={hud.score}
      hud={[
        { label: 'Score', value: hud.score, tone: 'accent' },
        { label: 'Level', value: hud.level },
        { label: 'Lives', value: hud.lives, tone: hud.lives <= 1 ? 'danger' : undefined },
      ]}
      onStart={begin}
      onRestart={begin}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Ride logs and turtles across the river; the water is deadly. Red turtles are about to dive. Each frog has{' '}
          {HOP_SECONDS} seconds, and a fly in a bay is worth 200.
        </p>
      }
      help={[
        ['← ↑ → ↓', 'hop (or WASD)'],
        ['Swipe / tap', 'hop on a phone'],
      ]}
      overTitle="Game over"
      message={`You reached level ${hud.level}.`}
      stageWidth={W}
      stageHeight={H}
      maxWidth={520}
      pad={
        <TouchPad>
          <DPad onPress={(name) => hop(name as HopDir)} />
        </TouchPad>
      }
    >
      <canvas
        ref={(el) => {
          ref.current = el
          canvasRef.current = el
        }}
        role="img"
        aria-label={`Road Hopper, level ${hud.level}. Score ${hud.score}, ${hud.lives} lives, ${hud.homes} of 5 bays filled.`}
      />
    </GameShell>
  )
}
