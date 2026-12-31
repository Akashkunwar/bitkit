import { useRef, useState } from 'react'
import { Segmented } from '../../components/Segmented'
import {
  CAM_BACK,
  CAM_H,
  curveAt,
  freshRally,
  heightAt,
  MAX_SPEED,
  RALLY_FINISH,
  RALLY_START,
  RALLY_TRACK,
  rallyScore,
  RIDERS,
  ROAD_W,
  SEG,
  segmentAt,
  stepRally,
  type Rally,
  type RallyLevel,
  type Sprite,
} from '../../lib/games/rally'
import {
  askFirst,
  DEFAULT_KEYS,
  DPad,
  fillRound,
  formatTime,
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
  buzz,
  type Phase,
} from './engine'
import { banner, ordinal, shade, useTouchDevice } from './ioArt'

const W = 640
const H = 360
const F = W / 2
const HORIZON = H * 0.4
const DEPTH = 0.84
const DRAW = 170
const BIKE_W = 300
const FINISH_INDEX = Math.floor(RALLY_FINISH / SEG)
const START_INDEX = Math.floor(RALLY_START / SEG)

const KEYS = {
  ...DEFAULT_KEYS,
  z: 'action',
  Z: 'action',
  x: 'action',
  X: 'action',
  j: 'action',
  J: 'action',
  Shift: 'action',
}

type Proj = {
  x1: number
  y1: number
  w1: number
  s1: number
  x2: number
  y2: number
  w2: number
  s2: number
  on: boolean
}
const proj: Proj[] = Array.from({ length: DRAW }, () => ({
  x1: 0,
  y1: 0,
  w1: 0,
  s1: 0,
  x2: 0,
  y2: 0,
  w2: 0,
  s2: 0,
  on: false,
}))

/** Rolling ridge lines for the parallax backdrop. */
function ridge(x: number, seed: number) {
  return (
    Math.sin(x * 0.011 + seed) * 18 +
    Math.sin(x * 0.027 + seed * 2) * 9 +
    Math.sin(x * 0.005 + seed * 3) * 22 +
    Math.abs(Math.sin(x * 0.019 + seed)) * 10
  )
}

function drawSky(ctx: CanvasRenderingContext2D, offset: number, lift: number) {
  const sky = ctx.createLinearGradient(0, 0, 0, HORIZON + 20)
  sky.addColorStop(0, '#1c2546')
  sky.addColorStop(0.55, '#8a4a64')
  sky.addColorStop(0.85, '#f08a4b')
  sky.addColorStop(1, '#ffc56e')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, W, HORIZON + 40)
  const sunX = W * 0.68 - ((offset * 0.05) % W)
  const glow = ctx.createRadialGradient(sunX, HORIZON - 24, 4, sunX, HORIZON - 24, 90)
  glow.addColorStop(0, 'rgba(255,236,170,0.95)')
  glow.addColorStop(0.25, 'rgba(255,200,120,0.5)')
  glow.addColorStop(1, 'rgba(255,170,90,0)')
  ctx.fillStyle = glow
  ctx.fillRect(sunX - 90, HORIZON - 114, 180, 180)
  ctx.fillStyle = '#fff1c4'
  ctx.beginPath()
  ctx.arc(sunX, HORIZON - 24, 17, 0, Math.PI * 2)
  ctx.fill()
  const layers: Array<[number, number, string, number]> = [
    [0.12, 58, '#5a3a5e', 1],
    [0.25, 36, '#3c2c4a', 2.3],
    [0.5, 16, '#26303a', 4.1],
  ]
  for (const [speed, height, color, seed] of layers) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, HORIZON + 30)
    for (let x = 0; x <= W; x += 8) {
      const y = HORIZON + lift * speed - height - ridge(x + offset * speed, seed) * (height / 40)
      ctx.lineTo(x, y)
    }
    ctx.lineTo(W, HORIZON + 30)
    ctx.closePath()
    ctx.fill()
  }
}

function quad(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  w1: number,
  x2: number,
  y2: number,
  w2: number,
  color: string,
) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x1 - w1, y1)
  ctx.lineTo(x1 + w1, y1)
  ctx.lineTo(x2 + w2, y2)
  ctx.lineTo(x2 - w2, y2)
  ctx.closePath()
  ctx.fill()
}

function drawSprite(ctx: CanvasRenderingContext2D, sprite: Sprite, x: number, y: number, k: number) {
  const flip = sprite.flip ? -1 : 1
  switch (sprite.kind) {
    case 'pine': {
      const w = 900 * k
      const h = 2100 * k
      ctx.fillStyle = '#4a3222'
      ctx.fillRect(x - w * 0.06, y - h * 0.18, w * 0.12, h * 0.18)
      for (let i = 0; i < 3; i += 1) {
        const top = y - h + i * h * 0.24
        const half = w * (0.28 + i * 0.12)
        ctx.fillStyle = i === 0 ? '#2f6b3d' : i === 1 ? '#2a5f37' : '#245331'
        ctx.beginPath()
        ctx.moveTo(x, top)
        ctx.lineTo(x + half, top + h * 0.42)
        ctx.lineTo(x - half, top + h * 0.42)
        ctx.closePath()
        ctx.fill()
      }
      break
    }
    case 'tree': {
      const w = 1200 * k
      const h = 1600 * k
      ctx.fillStyle = '#5a3a24'
      ctx.fillRect(x - w * 0.06, y - h * 0.45, w * 0.12, h * 0.45)
      const blobs: Array<[number, number, number, string]> = [
        [0, -0.68, 0.36, '#3f7a3a'],
        [-0.22, -0.55, 0.26, '#386f34'],
        [0.24 * flip, -0.56, 0.27, '#4b8a42'],
        [0.06 * flip, -0.84, 0.22, '#5a9a4c'],
      ]
      for (const [bx, by, br, color] of blobs) {
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(x + bx * w, y + by * h, br * w, 0, Math.PI * 2)
        ctx.fill()
      }
      break
    }
    case 'rock': {
      const w = 650 * k
      const h = 380 * k
      ctx.fillStyle = '#6b6560'
      ctx.beginPath()
      ctx.moveTo(x - w * 0.5, y)
      ctx.lineTo(x - w * 0.36, y - h * 0.7)
      ctx.lineTo(x - w * 0.05 * flip, y - h)
      ctx.lineTo(x + w * 0.38, y - h * 0.62)
      ctx.lineTo(x + w * 0.5, y)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = '#8a837b'
      ctx.beginPath()
      ctx.moveTo(x - w * 0.36, y - h * 0.7)
      ctx.lineTo(x - w * 0.05 * flip, y - h)
      ctx.lineTo(x + w * 0.05, y - h * 0.4)
      ctx.closePath()
      ctx.fill()
      break
    }
    case 'sign': {
      const w = 520 * k
      const h = 760 * k
      ctx.fillStyle = '#3a3a3a'
      ctx.fillRect(x - w * 0.04, y - h * 0.55, w * 0.08, h * 0.55)
      fillRound(ctx, x - w / 2, y - h, w, h * 0.5, w * 0.08, '#ffd54a')
      ctx.strokeStyle = '#1b1b1b'
      ctx.lineWidth = Math.max(1, w * 0.07)
      ctx.lineJoin = 'round'
      ctx.beginPath()
      const cy = y - h * 0.75
      const d = flip
      for (let i = -1; i <= 1; i += 2) {
        const cx = x + i * w * 0.2
        ctx.moveTo(cx - d * w * 0.1, cy - h * 0.14)
        ctx.lineTo(cx + d * w * 0.08, cy)
        ctx.lineTo(cx - d * w * 0.1, cy + h * 0.14)
      }
      ctx.stroke()
      break
    }
    case 'post': {
      const w = 90 * k
      const h = 460 * k
      ctx.fillStyle = '#e9e4d4'
      ctx.fillRect(x - w / 2, y - h, w, h)
      ctx.fillStyle = PAL.red
      ctx.fillRect(x - w / 2, y - h, w, h * 0.18)
      break
    }
    case 'barn': {
      const w = 2600 * k
      const h = 1700 * k
      ctx.fillStyle = '#8c3b2e'
      ctx.fillRect(x - w / 2, y - h * 0.62, w, h * 0.62)
      ctx.fillStyle = '#5c2a24'
      ctx.beginPath()
      ctx.moveTo(x - w * 0.56, y - h * 0.6)
      ctx.lineTo(x, y - h)
      ctx.lineTo(x + w * 0.56, y - h * 0.6)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = '#e9e4d4'
      ctx.fillRect(x - w * 0.14, y - h * 0.42, w * 0.28, h * 0.42)
      ctx.fillStyle = '#8c3b2e'
      ctx.fillRect(x - w * 0.11, y - h * 0.38, w * 0.22, h * 0.38)
      break
    }
    case 'flag': {
      const w = 320 * k
      const h = 1500 * k
      ctx.fillStyle = '#d8d4c6'
      ctx.fillRect(x - w * 0.05, y - h, w * 0.1, h)
      const cell = w * 0.25
      for (let r = 0; r < 3; r += 1)
        for (let c = 0; c < 4; c += 1) {
          ctx.fillStyle = (r + c) % 2 ? '#111' : '#f4f1e4'
          ctx.fillRect(x + flip * (c * cell) - (flip < 0 ? cell : 0), y - h + r * cell, cell, cell)
        }
      break
    }
  }
}

function drawGantry(ctx: CanvasRenderingContext2D, x: number, y: number, k: number, label: string) {
  const half = ROAD_W * 1.25 * k
  const h = 1700 * k
  const post = Math.max(1.5, 110 * k)
  ctx.fillStyle = '#d8d4c6'
  ctx.fillRect(x - half - post / 2, y - h, post, h)
  ctx.fillRect(x + half - post / 2, y - h, post, h)
  const bh = 330 * k
  fillRound(ctx, x - half, y - h, half * 2, bh, bh * 0.2, '#16181a')
  const cell = bh / 2
  for (let c = 0; c * cell < half * 2; c += 1) {
    ctx.fillStyle = c % 2 ? '#f4f1e4' : '#16181a'
    ctx.fillRect(x - half + c * cell, y - h + bh, Math.min(cell, half * 2 - c * cell), cell * 0.5)
  }
  if (bh > 9) text(ctx, label, x, y - h + bh / 2 + 1, { size: bh * 0.6, color: PAL.lime, weight: 900 })
}

function drawStrip(ctx: CanvasRenderingContext2D, p: Proj, seg: { index: number; band: number }, n: number) {
  const band = seg.band
  const fog = Math.min(0.85, (n / DRAW) ** 2 * 1.1)
  ctx.fillStyle = band ? '#3f7d35' : '#4a8a3d'
  ctx.fillRect(0, p.y2, W, p.y1 - p.y2)
  quad(ctx, p.x1, p.y1, p.w1 * 1.14, p.x2, p.y2, p.w2 * 1.14, band ? '#c8432f' : '#ece6d4')
  const finishLine = seg.index === FINISH_INDEX || seg.index === START_INDEX
  quad(ctx, p.x1, p.y1, p.w1, p.x2, p.y2, p.w2, finishLine ? '#ece6d4' : band ? '#545862' : '#4b4f58')
  if (finishLine) {
    const cells = 12
    for (let c = 0; c < cells; c += 2) {
      const a = -1 + (c / cells) * 2
      const b = -1 + ((c + 1) / cells) * 2
      ctx.fillStyle = '#16181a'
      ctx.beginPath()
      ctx.moveTo(p.x1 + p.w1 * a, p.y1)
      ctx.lineTo(p.x1 + p.w1 * b, p.y1)
      ctx.lineTo(p.x2 + p.w2 * b, p.y2)
      ctx.lineTo(p.x2 + p.w2 * a, p.y2)
      ctx.fill()
    }
  } else if (band) {
    for (const lane of [-1 / 3, 1 / 3]) {
      const l1 = p.x1 + p.w1 * lane
      const l2 = p.x2 + p.w2 * lane
      const t1 = p.w1 * 0.022
      const t2 = p.w2 * 0.022
      ctx.fillStyle = '#e8e2cf'
      ctx.beginPath()
      ctx.moveTo(l1 - t1, p.y1)
      ctx.lineTo(l1 + t1, p.y1)
      ctx.lineTo(l2 + t2, p.y2)
      ctx.lineTo(l2 - t2, p.y2)
      ctx.fill()
    }
  }
  if (fog > 0.02) {
    ctx.fillStyle = `rgba(214,140,110,${fog})`
    ctx.fillRect(0, p.y2, W, p.y1 - p.y2)
  }
}

type BikeLook = { body: string; jacket: string; helmet: string }

function drawBike(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  k: number,
  look: BikeLook,
  lean: number,
  swing: number,
  down: boolean,
  braking = false,
) {
  const u = BIKE_W * k
  if (u < 1.2) return
  ctx.fillStyle = 'rgba(0,0,0,0.32)'
  ctx.beginPath()
  ctx.ellipse(x, y, u * 0.62, u * 0.11, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.save()
  ctx.translate(x, y)
  if (down) {
    ctx.rotate(lean >= 0 ? 1.35 : -1.35)
    ctx.translate(0, u * 0.25)
  } else ctx.rotate(lean)
  // Rear tyre.
  fillRound(ctx, -u * 0.13, -u * 0.6, u * 0.26, u * 0.6, u * 0.11, '#121212')
  ctx.fillStyle = '#2a2a2a'
  ctx.fillRect(-u * 0.04, -u * 0.55, u * 0.08, u * 0.5)
  // Exhausts.
  for (const s of [-1, 1]) {
    fillRound(ctx, s * u * 0.2 - u * 0.08, -u * 0.62, u * 0.16, u * 0.16, u * 0.08, '#8d8f93')
    ctx.fillStyle = '#2b2b2b'
    ctx.beginPath()
    ctx.arc(s * u * 0.2, -u * 0.54, u * 0.045, 0, Math.PI * 2)
    ctx.fill()
  }
  // Tail and fairing.
  fillRound(ctx, -u * 0.36, -u * 1.0, u * 0.72, u * 0.4, u * 0.14, look.body)
  fillRound(ctx, -u * 0.36, -u * 0.72, u * 0.72, u * 0.12, u * 0.06, shade(look.body, -0.35))
  fillRound(ctx, -u * 0.14, -u * 0.86, u * 0.28, u * 0.08, u * 0.04, braking ? '#ff4040' : '#b3261e')
  if (braking) {
    ctx.fillStyle = 'rgba(255,64,64,0.35)'
    ctx.beginPath()
    ctx.arc(0, -u * 0.82, u * 0.22, 0, Math.PI * 2)
    ctx.fill()
  }
  // Rider: legs, torso, arms, helmet.
  ctx.fillStyle = '#262b38'
  for (const s of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(s * u * 0.12, -u * 1.08)
    ctx.lineTo(s * u * 0.33, -u * 1.02)
    ctx.lineTo(s * u * 0.4, -u * 0.7)
    ctx.lineTo(s * u * 0.26, -u * 0.7)
    ctx.closePath()
    ctx.fill()
  }
  fillRound(ctx, -u * 0.3, -u * 1.55, u * 0.6, u * 0.6, u * 0.18, look.jacket)
  ctx.fillStyle = shade(look.jacket, -0.3)
  ctx.fillRect(-u * 0.04, -u * 1.5, u * 0.08, u * 0.5)
  ctx.strokeStyle = look.jacket
  ctx.lineCap = 'round'
  ctx.lineWidth = u * 0.12
  for (const s of [-1, 1]) {
    const punching = swing && Math.sign(swing) === s
    ctx.beginPath()
    ctx.moveTo(s * u * 0.26, -u * 1.42)
    if (punching) {
      const reach = Math.sin((Math.abs(swing) / 16) * Math.PI)
      ctx.lineTo(s * u * (0.5 + reach * 0.7), -u * (1.38 + reach * 0.1))
    } else ctx.lineTo(s * u * 0.44, -u * 1.08)
    ctx.stroke()
    if (punching) {
      const reach = Math.sin((Math.abs(swing) / 16) * Math.PI)
      ctx.fillStyle = '#1b1b1b'
      ctx.beginPath()
      ctx.arc(s * u * (0.5 + reach * 0.7), -u * (1.38 + reach * 0.1), u * 0.1, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.fillStyle = look.helmet
  ctx.beginPath()
  ctx.arc(0, -u * 1.7, u * 0.21, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  ctx.beginPath()
  ctx.arc(-u * 0.07, -u * 1.78, u * 0.07, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = shade(look.helmet, -0.4)
  ctx.fillRect(-u * 0.21, -u * 1.66, u * 0.42, u * 0.05)
  ctx.restore()
}

const PLAYER_LOOK: BikeLook = { body: PAL.lime, jacket: '#2d3320', helmet: '#f4f1e4' }

export default function RallyTool() {
  const [level, setLevel] = useSetting<RallyLevel>('rally', 'level', 'normal')
  // Holding a gas button with a thumb is tiring, so touch screens default to automatic throttle.
  const touch = useTouchDevice()
  const [gas, setGas] = useSetting<'hold' | 'auto'>('rally', 'gas', touch ? 'auto' : 'hold')
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ place: RIDERS, time: 0, kos: 0, hp: 100 })
  const [result, setResult] = useState({ score: 0, place: RIDERS, kos: 0, time: 0 })
  const run = useRef<Rally>(freshRally(level))
  const fx = useRef({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    bg: 0,
    flash: new StageFlash(),
    ended: 0,
  })
  const screen = useRef(new Map<number, { x: number; y: number; k: number }>())
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const { ref, get } = useCanvas(W, H)
  const input = useInput(KEYS, phase === 'playing')

  const update = () => {
    const s = run.current
    const { particles, popups, shake } = fx.current
    particles.step()
    popups.step()
    shake.step()
    fx.current.flash.step()
    if (phaseRef.current !== 'playing') return
    const keys = input.current
    stepRally(s, {
      left: keys.down('left'),
      right: keys.down('right'),
      accel: gas === 'auto' ? !keys.down('down') : keys.down('up'),
      brake: keys.down('down'),
      attack: keys.take('action'),
    })
    fx.current.bg += curveAt(s.z) * (s.speed / MAX_SPEED) * 1.6
    const me = screen.current.get(0)
    for (const event of s.events) {
      const at = event.type === 'hit' || event.type === 'hurt' ? screen.current.get(event.id) : me
      switch (event.type) {
        case 'count':
          sfx('tick')
          break
        case 'go':
          sfx('level')
          break
        case 'hit':
          sfx(event.ko ? 'boom' : 'hit')
          shake.add(event.ko ? 7 : 3)
          if (at) {
            particles.burst(at.x, at.y - BIKE_W * at.k, {
              color: event.ko ? [PAL.orange, PAL.yellow, PAL.ink] : [PAL.yellow, PAL.ink],
              count: event.ko ? 30 : 12,
              speed: event.ko ? 4 : 2.6,
            })
            popups.add(
              at.x,
              at.y - BIKE_W * at.k * 2,
              event.ko ? '+300 KO' : 'Hit',
              event.ko ? PAL.lime : PAL.ink,
              event.ko ? 18 : 13,
            )
          }
          if (event.ko) buzz(30)
          break
        case 'miss':
          sfx('whoosh')
          break
        case 'hurt':
          sfx('hurt')
          shake.add(5)
          fx.current.flash.add(10)
          buzz(20)
          if (me) particles.burst(me.x, me.y - 70, { color: [PAL.red, PAL.ink], count: 10, speed: 2.4 })
          break
        case 'bump':
          sfx('bounce', 0.7)
          shake.add(2)
          break
        case 'crash':
          sfx('boom')
          shake.add(12)
          buzz(60)
          if (me) particles.burst(me.x, me.y - 30, { color: [PAL.orange, PAL.yellow, '#8d8f93'], count: 40, speed: 5 })
          popups.add(W / 2, H * 0.45, 'Crash', PAL.red, 20)
          break
        case 'pass':
          sfx('blip', 1.2)
          break
        case 'finish':
          sfx(event.place <= 3 ? 'win' : 'lose')
          break
      }
    }
    if (s.time % 6 === 0 || s.events.length) {
      setHud((prev) =>
        prev.place === s.place &&
        prev.kos === s.kos &&
        prev.hp === s.hp &&
        Math.floor(prev.time / 60) === Math.floor(s.time / 60)
          ? prev
          : { place: s.place, time: s.time, kos: s.kos, hp: s.hp },
      )
    }
    if (s.finished) {
      fx.current.ended += 1
      if (fx.current.ended === 70) {
        setResult({ score: rallyScore(s), place: s.place, kos: s.kos, time: s.time })
        setPhase(s.place <= 3 ? 'won' : 'over')
      }
    }
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const s = run.current
    const { particles, popups, shake } = fx.current
    shake.apply(ctx)
    const camZ = s.z - CAM_BACK
    const base = segmentAt(camZ)
    const basePct = (camZ - base.index * SEG) / SEG
    const camY = heightAt(s.z) + CAM_H
    const camX = s.x * ROAD_W
    drawSky(ctx, fx.current.bg, Math.max(-30, Math.min(30, (heightAt(s.z) - heightAt(s.z + SEG * 40)) * 0.004)))
    ctx.fillStyle = '#3d7a34'
    ctx.fillRect(0, HORIZON - 2, W, H - HORIZON + 2)

    let maxy = H
    let x = 0
    let dx = -base.curve * basePct
    for (let n = 0; n < DRAW; n += 1) {
      const p = proj[n]
      p.on = false
      const seg = RALLY_TRACK[base.index + n]
      if (!seg) break
      const z1 = seg.index * SEG - camZ
      const z2 = z1 + SEG
      const s1 = DEPTH / Math.max(1, z1)
      const s2 = DEPTH / Math.max(1, z2)
      p.s1 = s1 * F
      p.s2 = s2 * F
      p.x1 = W / 2 + s1 * (x - camX) * F
      p.x2 = W / 2 + s2 * (x + dx - camX) * F
      p.y1 = Math.round(HORIZON - s1 * (seg.y1 - camY) * F)
      p.y2 = Math.round(HORIZON - s2 * (seg.y2 - camY) * F)
      p.w1 = s1 * ROAD_W * F
      p.w2 = s2 * ROAD_W * F
      x += dx
      dx += seg.curve
      if (z1 <= DEPTH * 100 || p.y2 >= p.y1 || p.y2 >= maxy) continue
      p.on = true
      maxy = p.y2
    }

    // Riders by segment, so they sort with the scenery.
    const riders = new Map<number, Array<{ id: number; z: number }>>()
    const add = (id: number, z: number) => {
      const index = Math.floor(z / SEG) - base.index
      if (index < 1 || index >= DRAW) return
      const list = riders.get(index) ?? []
      list.push({ id, z })
      riders.set(index, list)
    }
    add(0, s.z)
    for (const rider of s.rivals) add(rider.id, rider.z)
    screen.current.clear()
    const tags: Array<{ x: number; y: number; gap: number; name: string; hp: number }> = []

    for (let n = DRAW - 1; n >= 0; n -= 1) {
      const p = proj[n]
      const seg = RALLY_TRACK[base.index + n]
      if (!seg) continue
      if (p.on) drawStrip(ctx, p, seg, n)
      if (seg.sprites.length && p.s1 > 0) {
        ctx.globalAlpha = 1 - Math.min(0.75, (n / DRAW) ** 2)
        for (const sprite of seg.sprites) {
          const sx = p.x1 + p.s1 * sprite.x * ROAD_W
          if (sx < -300 || sx > W + 300) continue
          drawSprite(ctx, sprite, sx, p.y1, p.s1)
        }
        ctx.globalAlpha = 1
      }
      if (seg.index === FINISH_INDEX) drawGantry(ctx, p.x1, p.y1, p.s1, 'FINISH')
      const list = riders.get(n)
      if (list) {
        list.sort((a, b) => b.z - a.z)
        for (const item of list) {
          const t = (item.z - seg.index * SEG) / SEG
          const k = p.s1 + (p.s2 - p.s1) * t
          const cx = p.x1 + (p.x2 - p.x1) * t
          const cy = p.y1 + (p.y2 - p.y1) * t
          if (item.id === 0) {
            const bx = cx + k * s.x * ROAD_W
            screen.current.set(0, { x: bx, y: cy, k })
            const lean = s.steer * 0.22 + (s.down ? 0 : Math.sin(s.time / 5) * 0.01 * (s.speed / MAX_SPEED))
            drawBike(ctx, bx, cy, k, PLAYER_LOOK, lean, s.swing, s.down > 0, input.current.down('down'))
            continue
          }
          const rider = s.rivals[item.id - 1]
          const bx = cx + k * rider.x * ROAD_W
          screen.current.set(rider.id, { x: bx, y: cy, k })
          const look = { body: rider.color, jacket: '#24262b', helmet: rider.color }
          drawBike(ctx, bx, cy, k, look, (rider.lane - rider.x) * 2, rider.swing, rider.down > 0)
          const gap = rider.z - s.z
          if (!rider.down && gap > -200 && gap < 2400 && k * BIKE_W > 12) {
            tags.push({ x: bx, y: cy - k * BIKE_W * 2.05, gap: Math.abs(gap), name: rider.name, hp: rider.hp })
          }
        }
      }
    }

    // Name tags, nearest first, skipping any that would overlap.
    tags.sort((a, b) => a.gap - b.gap)
    const placed: Array<{ x: number; y: number }> = []
    for (const tag of tags) {
      if (placed.some((spot) => Math.abs(spot.x - tag.x) < 48 && Math.abs(spot.y - tag.y) < 20)) continue
      placed.push(tag)
      text(ctx, tag.name, tag.x, tag.y - 7, { size: 10, color: PAL.ink, weight: 700 })
      fillRound(ctx, tag.x - 16, tag.y - 1, 32, 4, 2, 'rgba(0,0,0,0.5)')
      fillRound(ctx, tag.x - 16, tag.y - 1, 32 * (tag.hp / 100), 4, 2, tag.hp > 40 ? PAL.lime : PAL.red)
    }

    // Speed streaks at the edges.
    const pct = s.speed / MAX_SPEED
    if (pct > 0.7 && phaseRef.current === 'playing') {
      ctx.strokeStyle = `rgba(255,255,255,${(pct - 0.7) * 0.5})`
      ctx.lineWidth = 1.5
      for (let i = 0; i < 6; i += 1) {
        const yy = ((s.z * 0.37 + i * 97) % H) + 0
        const side = i % 2 ? W - 12 - (i % 3) * 8 : 12 + (i % 3) * 8
        ctx.beginPath()
        ctx.moveTo(side, yy)
        ctx.lineTo(side, yy + 26)
        ctx.stroke()
      }
    }

    particles.draw(ctx)
    popups.draw(ctx)
    shake.restore(ctx)

    fx.current.flash.draw(ctx, W, H, '255,80,60', 0.25)
    drawHudOverlay(ctx, s)
  }

  const drawHudOverlay = (ctx: CanvasRenderingContext2D, s: Rally) => {
    // Race progress with every rider.
    const left = 70
    const right = W - 70
    const span = RALLY_FINISH - RALLY_START
    const pos = (z: number) => left + Math.max(0, Math.min(1, (z - RALLY_START) / span)) * (right - left)
    fillRound(ctx, left - 6, 12, right - left + 12, 8, 4, 'rgba(10,12,8,0.55)')
    for (const rider of s.rivals) {
      ctx.fillStyle = rider.color
      ctx.beginPath()
      ctx.arc(pos(rider.z), 16, 3.5, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = PAL.lime
    ctx.beginPath()
    ctx.arc(pos(s.z), 16, 5, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = PAL.bg
    ctx.lineWidth = 1.5
    ctx.stroke()
    for (let r = 0; r < 2; r += 1)
      for (let c = 0; c < 2; c += 1) {
        ctx.fillStyle = (r + c) % 2 ? '#111' : PAL.ink
        ctx.fillRect(right + 8 + c * 4, 12 + r * 4, 4, 4)
      }
    text(ctx, ordinal(s.place), 14, 18, { size: 20, color: PAL.ink, align: 'left', weight: 900 })
    text(ctx, `of ${RIDERS}`, 14, 36, { size: 10, color: PAL.dim, align: 'left', weight: 700 })

    // Speed and health.
    fillRound(ctx, 12, H - 46, 108, 34, 8, 'rgba(10,12,8,0.6)')
    text(ctx, String(Math.round((s.speed / MAX_SPEED) * 240)), 62, H - 28, {
      size: 22,
      color: PAL.ink,
      align: 'right',
      weight: 900,
      mono: true,
    })
    text(ctx, 'km/h', 68, H - 25, { size: 10, color: PAL.dim, align: 'left', weight: 700 })
    fillRound(ctx, W - 132, H - 46, 120, 34, 8, 'rgba(10,12,8,0.6)')
    text(ctx, 'Health', W - 122, H - 36, { size: 9, color: PAL.dim, align: 'left', weight: 700 })
    fillRound(ctx, W - 122, H - 28, 100, 8, 4, 'rgba(255,255,255,0.12)')
    fillRound(ctx, W - 122, H - 28, s.hp, 8, 4, s.hp > 40 ? PAL.lime : PAL.red)

    if (s.count > 0 && phaseRef.current === 'playing') {
      const n = Math.ceil(s.count / 60)
      banner(ctx, String(n), W / 2, H * 0.3, 1, 34)
    } else if (s.time > 0 && s.time < 50) banner(ctx, 'Go', W / 2, H * 0.3, 1 - s.time / 50, 34)
    if (s.down > 0) banner(ctx, 'Back on the bike…', W / 2, H * 0.3, 1, 16)
    if (s.finished) banner(ctx, `Finished ${ordinal(s.place)}`, W / 2, H * 0.3, 1, 24)
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const restart = (next: RallyLevel = level) => {
    run.current = freshRally(next, (Date.now() % 997) + 1)
    fx.current.particles.clear()
    fx.current.popups.clear()
    fx.current.ended = 0
    fx.current.bg = 0
    setHud({ place: RIDERS, time: 0, kos: 0, hp: 100 })
    setPhase('playing')
  }

  const message = (
    <p>
      {ordinal(result.place)} of {RIDERS} in {formatTime(result.time / 60)} with {result.kos}{' '}
      {result.kos === 1 ? 'knockout' : 'knockouts'}.
    </p>
  )

  return (
    <GameShell
      id="rally"
      title="Bike Rally"
      lede="A motorbike race on a winding country road. Hold the throttle, lean through the bends, and punch the riders who get in your way."
      phase={phase}
      score={phase === 'over' || phase === 'won' ? result.score : rallyScore(run.current)}
      hud={[
        { label: 'Place', value: `${ordinal(hud.place)}/${RIDERS}`, tone: 'accent' },
        { label: 'Time', value: formatTime(hud.time / 60) },
        { label: 'KOs', value: hud.kos },
      ]}
      onStart={() => restart()}
      onRestart={() => restart()}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Seven riders, one road. Finish on the podium to win. Hard bends throw you wide at full speed, the grass slows
          you down, and trees stop you cold.
        </p>
      }
      help={[
        ['↑ / W', gas === 'auto' ? 'throttle is automatic' : 'throttle'],
        ['↓ / S', 'brake'],
        ['← → / A D', 'steer'],
        ['Space / Z', 'punch the rider beside you'],
      ]}
      wonTitle={`${ordinal(result.place)} place`}
      overTitle={`Finished ${ordinal(result.place)}`}
      message={message}
      toolbar={
        <>
          <Segmented
            label="Rivals"
            value={level}
            onChange={(next) =>
              askFirst(
                () => {
                  setLevel(next)
                  if (phase !== 'playing') {
                    run.current = freshRally(next)
                    setPhase('ready')
                  }
                },
                // While riding, the choice waits for the next race. Paused, it lines up a new one.
                { lost: phase === 'paused' },
              )
            }
            options={[
              { value: 'easy', label: 'Easy' },
              { value: 'normal', label: 'Normal' },
              { value: 'hard', label: 'Hard' },
            ]}
          />
          <Segmented
            label="Throttle"
            value={gas}
            onChange={setGas}
            options={[
              { value: 'hold', label: 'Hold' },
              { value: 'auto', label: 'Automatic' },
            ]}
          />
        </>
      }
      stageWidth={W}
      stageHeight={H}
      maxWidth={880}
      pad={
        <TouchPad>
          <DPad input={input} dirs={['left', 'right']} />
          <PadActions>
            <PadButton name="down" label="Brake" input={input} />
            {gas === 'hold' ? <PadButton name="up" label="Gas" input={input} /> : null}
            <PadButton name="action" label="Punch" input={input} />
          </PadActions>
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        className="io-canvas"
        role="img"
        aria-label={`Road race. ${ordinal(hud.place)} of ${RIDERS}, ${hud.kos} knockouts.`}
      />
    </GameShell>
  )
}
