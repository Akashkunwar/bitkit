import { useRef, useState } from 'react'
import {
  BURROW,
  DX,
  DY,
  freshMuncher,
  BONUS_SPOT,
  MUNCHER_COLS,
  MUNCHER_MAP,
  MUNCHER_ROWS,
  stepMuncher,
  TUNNEL_ROWS,
  type Dir,
  type BonusKind,
  type Beetle,
  type BeetleName,
  type Muncher,
} from '../../lib/games/muncher'
import {
  buzz,
  DPad,
  fillRound,
  GameShell,
  PAL,
  Particles,
  Popups,
  prefersReducedMotion,
  sfx,
  Shake,
  text,
  TouchPad,
  useAfterglow,
  useCanvas,
  useKeys,
  useLoop,
  useSwipe,
  type Phase,
} from './engine'

const T = 20
const W = MUNCHER_COLS * T
const H = MUNCHER_ROWS * T

const DIR_OF: Record<string, Dir> = { up: 0, left: 1, down: 2, right: 3 }
const KEY_DIR: Record<string, Dir> = {
  ArrowUp: 0,
  ArrowLeft: 1,
  ArrowDown: 2,
  ArrowRight: 3,
  w: 0,
  W: 0,
  a: 1,
  A: 1,
  s: 2,
  S: 2,
  d: 3,
  D: 3,
}

const BEETLE_COLOR: Record<BeetleName, string> = {
  stag: PAL.red,
  rhino: PAL.purple,
  dor: PAL.teal,
  scarab: PAL.orange,
}

const HEDGE = { rim: '#17402a', fill: '#2c7443', leaf: '#3f9457', shade: '#1f5834' }
const HEDGE_BLOOM = { rim: '#2d6b3f', fill: '#5cb56c', leaf: '#f3b6d3', shade: '#ffe9a8' }
const SHELL = '#241d14'

const px = (x: number) => (x + 0.5) * T
const inBurrow = (c: number, r: number) => c >= BURROW.x0 && c <= BURROW.x1 && r >= BURROW.y0 && r <= BURROW.y1
const isHedge = (c: number, r: number) => MUNCHER_MAP[r]?.[c] === '#' && !inBurrow(c, r)

/** The hedges never change, so they are drawn once to an offscreen canvas per colour set. */
function paintHedges(look: typeof HEDGE, dpr: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(W * dpr)
  canvas.height = Math.round(H * dpr)
  const ctx = canvas.getContext('2d')!
  ctx.scale(dpr, dpr)
  const layer = (pad: number, shift: number, paint: string) => {
    // Whole pixels, so the tiles of one hedge meet without seams.
    const dy = Math.round(shift * dpr) / dpr
    ctx.fillStyle = paint
    for (let r = 0; r < MUNCHER_ROWS; r += 1) {
      for (let c = 0; c < MUNCHER_COLS; c += 1) {
        if (!isHedge(c, r)) continue
        const up = isHedge(c, r - 1)
        const down = isHedge(c, r + 1)
        const left = isHedge(c - 1, r)
        const right = isHedge(c + 1, r)
        const x0 = c * T + (left ? 0 : pad)
        const y0 = r * T + (up ? 0 : pad) + dy
        const x1 = (c + 1) * T - (right ? 0 : pad)
        const y1 = (r + 1) * T - (down ? 0 : pad) + dy
        const round = T * 0.36
        const radii = [
          !up && !left ? round : 0,
          !up && !right ? round : 0,
          !down && !right ? round : 0,
          !down && !left ? round : 0,
        ]
        ctx.beginPath()
        if (ctx.roundRect) ctx.roundRect(x0, y0, x1 - x0, y1 - y0, radii)
        else ctx.rect(x0, y0, x1 - x0, y1 - y0)
        ctx.fill()
      }
    }
  }
  // A dark skirt below, then the clipped top.
  layer(T * 0.1, 1.5, look.rim)
  layer(T * 0.17, -1, look.fill)
  // Leaves, scattered the same way every time.
  let seed = 41
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let r = 0; r < MUNCHER_ROWS; r += 1) {
    for (let c = 0; c < MUNCHER_COLS; c += 1) {
      if (!isHedge(c, r)) continue
      for (let i = 0; i < 5; i += 1) {
        ctx.fillStyle = i % 2 ? look.leaf : look.shade
        ctx.beginPath()
        ctx.ellipse(
          c * T + T * (0.28 + rand() * 0.44),
          r * T + T * (0.24 + rand() * 0.42),
          T * 0.11,
          T * 0.055,
          rand() * Math.PI,
          0,
          Math.PI * 2,
        )
        ctx.fill()
      }
    }
  }
  // The burrow: a ring of packed earth with a twig gate at the bottom.
  const bx = BURROW.x0 * T
  const by = BURROW.y0 * T
  const bw = (BURROW.x1 - BURROW.x0 + 1) * T
  const bh = (BURROW.y1 - BURROW.y0 + 1) * T
  fillRound(ctx, bx + 3, by + 3, bw - 6, bh - 6, 16, '#6d4a2c')
  fillRound(ctx, bx + 6, by + 5, bw - 12, bh - 13, 14, '#86603b')
  fillRound(ctx, bx + T * 0.72, by + T * 0.72, bw - T * 1.44, bh - T * 1.44, 12, '#19130c')
  ctx.fillStyle = 'rgba(0,0,0,0.22)'
  for (let i = 0; i < 26; i += 1) {
    const along = rand()
    const top = i % 2 === 0
    ctx.fillRect(bx + 10 + along * (bw - 24), top ? by + 7 + rand() * 4 : by + bh - 12 + rand() * 4, 3, 2)
  }
  const gate = (BURROW.x0 + BURROW.x1) / 2
  ctx.fillStyle = '#19130c'
  ctx.fillRect(gate * T, (BURROW.y1 - 0.05) * T, T, T * 1.05)
  ctx.fillStyle = '#c99b5f'
  for (let i = 0; i < 4; i += 1) ctx.fillRect(gate * T + 2 + i * 4.6, BURROW.y1 * T + T * 0.3, 2, T * 0.5)
  return canvas
}

/** The bee from above, nose along `angle`. `size` shrinks it when it is caught. */
function drawBee(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, flutter: number, size = 1) {
  const r = T * 0.7 * size
  if (r < 0.5) return
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  const oval = (cx: number, cy: number, rx: number, ry: number, turn = 0) => {
    ctx.beginPath()
    ctx.ellipse(cx * r, cy * r, rx * r, ry * r, turn, 0, Math.PI * 2)
    ctx.fill()
  }
  // Abdomen with two bands.
  ctx.fillStyle = PAL.yellow
  oval(-0.38, 0, 0.66, 0.46)
  ctx.save()
  ctx.beginPath()
  ctx.ellipse(-0.38 * r, 0, 0.66 * r, 0.46 * r, 0, 0, Math.PI * 2)
  ctx.clip()
  ctx.fillStyle = SHELL
  ctx.fillRect(-0.9 * r, -r, 0.2 * r, 2 * r)
  ctx.fillRect(-0.5 * r, -r, 0.2 * r, 2 * r)
  ctx.restore()
  // Fuzzy middle, head, and feelers.
  ctx.fillStyle = '#c98a2b'
  oval(0.16, 0, 0.36, 0.4)
  ctx.fillStyle = SHELL
  oval(0.6, 0, 0.27, 0.33)
  ctx.strokeStyle = PAL.ink
  ctx.lineWidth = Math.max(0.8, r * 0.09)
  ctx.beginPath()
  for (const side of [-1, 1]) {
    ctx.moveTo(0.74 * r, side * 0.14 * r)
    ctx.quadraticCurveTo(1.02 * r, side * 0.16 * r, 1.08 * r, side * 0.42 * r)
  }
  ctx.stroke()
  ctx.fillStyle = PAL.white
  oval(0.68, -0.2, 0.09, 0.1)
  oval(0.68, 0.2, 0.09, 0.1)
  // Wings beat too fast to see clearly.
  ctx.fillStyle = 'rgba(222,240,255,0.72)'
  const beat = 0.5 + flutter * 0.45
  for (const side of [-1, 1]) {
    oval(-0.02, side * 0.62, 0.3, 0.52, side * -beat)
    oval(-0.34, side * 0.5, 0.2, 0.36, side * -(beat + 0.4))
  }
  ctx.restore()
}

/** A beetle from above. Each kind has its own horns and shell. */
function drawBeetle(ctx: CanvasRenderingContext2D, beetle: Beetle, frame: number, dizzyFor: number) {
  const r = T * 0.7
  const flying = beetle.mode === 'home' || beetle.mode === 'entering'
  const waking = beetle.dizzy && dizzyFor < 120 && Math.floor(frame / 12) % 2 === 0
  const color = beetle.dizzy ? (waking ? PAL.ink : '#6f86b8') : BEETLE_COLOR[beetle.name]
  ctx.save()
  ctx.translate(px(beetle.x), px(beetle.y))
  ctx.rotate(Math.atan2(DY[beetle.dir], DX[beetle.dir]) + (beetle.dizzy ? Math.sin(frame / 7) * 0.5 : 0))
  const oval = (cx: number, cy: number, rx: number, ry: number, turn = 0) => {
    ctx.beginPath()
    ctx.ellipse(cx * r, cy * r, rx * r, ry * r, turn, 0, Math.PI * 2)
    ctx.fill()
  }
  if (flying) {
    // Beaten: just a small body on whirring wings, hurrying home.
    ctx.fillStyle = 'rgba(222,240,255,0.55)'
    const beat = 0.7 + (Math.floor(frame / 2) % 2) * 0.4
    for (const side of [-1, 1]) oval(-0.1, side * 0.6, 0.26, 0.6, side * -beat)
    ctx.fillStyle = BEETLE_COLOR[beetle.name]
    oval(-0.05, 0, 0.42, 0.24)
    ctx.fillStyle = PAL.white
    oval(0.34, -0.12, 0.1, 0.1)
    oval(0.34, 0.12, 0.1, 0.1)
    ctx.restore()
    return
  }
  // Six legs, stepping in turn.
  const step = Math.sin((frame / 5) * (beetle.dizzy ? 0.6 : 1)) * 0.14
  ctx.strokeStyle = '#b9ad93'
  ctx.lineWidth = 1.6
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i += 1) {
      const at = 0.3 - i * 0.42
      const swing = (i % 2 ? step : -step) * side
      ctx.moveTo(at * r, side * 0.4 * r)
      ctx.lineTo((at + swing) * r, side * 0.78 * r)
      ctx.lineTo((at + swing * 1.6 - 0.14) * r, side * 0.98 * r)
    }
  }
  ctx.stroke()
  // Horns, in front of the head.
  ctx.strokeStyle = color
  ctx.lineWidth = 2.2
  ctx.beginPath()
  if (beetle.name === 'stag') {
    for (const side of [-1, 1]) {
      ctx.moveTo(0.68 * r, side * 0.16 * r)
      ctx.quadraticCurveTo(1.02 * r, side * 0.52 * r, 1.2 * r, side * 0.1 * r)
    }
  } else if (beetle.name === 'rhino') {
    ctx.moveTo(0.7 * r, 0)
    ctx.lineTo(1.22 * r, 0)
  } else {
    const spread = beetle.name === 'dor' ? 0.3 : 0.5
    for (const side of [-1, 1]) {
      ctx.moveTo(0.7 * r, side * 0.14 * r)
      ctx.lineTo(1.02 * r, side * spread * r)
    }
  }
  ctx.stroke()
  // Head and collar, then the wing cases.
  ctx.fillStyle = SHELL
  oval(0.62, 0, 0.24, 0.3)
  ctx.fillStyle = color
  oval(0.32, 0, 0.28, 0.46)
  ctx.fillStyle = 'rgba(0,0,0,0.3)'
  oval(0.32, 0, 0.28, 0.46)
  ctx.fillStyle = color
  oval(-0.28, 0, 0.62, 0.56)
  ctx.strokeStyle = 'rgba(18,20,14,0.65)'
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(0.32 * r, 0)
  ctx.lineTo(-0.88 * r, 0)
  ctx.stroke()
  ctx.fillStyle = 'rgba(18,20,14,0.42)'
  if (beetle.name === 'scarab')
    for (const side of [-1, 1]) for (const at of [-0.02, -0.5]) oval(at, side * 0.28, 0.12, 0.12)
  if (beetle.name === 'dor') for (const at of [-0.06, -0.36, -0.64]) ctx.fillRect(at * r, -0.42 * r, 0.09 * r, 0.84 * r)
  ctx.fillStyle = 'rgba(255,255,255,0.28)'
  oval(-0.12, -0.3, 0.26, 0.09)
  // Eyes; a dizzy beetle squints.
  ctx.fillStyle = PAL.white
  for (const side of [-1, 1]) oval(0.68, side * 0.2, beetle.dizzy ? 0.05 : 0.11, 0.11)
  ctx.restore()
  if (beetle.dizzy) {
    // Stars circle its head.
    ctx.fillStyle = waking ? PAL.orange : PAL.yellow
    for (let i = 0; i < 3; i += 1) {
      const a = frame / 9 + (i * Math.PI * 2) / 3
      ctx.fillRect(px(beetle.x) + Math.cos(a) * r - 1.5, px(beetle.y) - r * 0.7 + Math.sin(a) * r * 0.35 - 1.5, 3, 3)
    }
  }
}

function drawSunflower(ctx: CanvasRenderingContext2D, x: number, y: number, frame: number) {
  const r = T * 0.46 * (1 + Math.sin(frame / 14) * 0.07)
  ctx.fillStyle = '#ffb300'
  for (let i = 0; i < 9; i += 1) {
    const a = (i * Math.PI * 2) / 9 + frame / 160
    ctx.beginPath()
    ctx.ellipse(x + Math.cos(a) * r * 0.72, y + Math.sin(a) * r * 0.72, r * 0.46, r * 0.23, a, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = '#5a3517'
  ctx.beginPath()
  ctx.arc(x, y, r * 0.5, 0, Math.PI * 2)
  ctx.fill()
}

function drawBonus(ctx: CanvasRenderingContext2D, kind: BonusKind, x: number, y: number, s = T * 0.62) {
  const dot = (cx: number, cy: number, r: number, color: string) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x + cx * s, y + cy * s, r * s, 0, Math.PI * 2)
    ctx.fill()
  }
  const stem = () => {
    ctx.strokeStyle = '#5fae57'
    ctx.lineWidth = 1.8
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x, y + s)
    ctx.stroke()
  }
  switch (kind) {
    case 'clover':
      stem()
      for (const [a, b] of [
        [-0.34, -0.1],
        [0.34, -0.1],
        [0, -0.52],
      ])
        dot(a, b, 0.36, '#58c46a')
      break
    case 'daisy':
      stem()
      for (let i = 0; i < 8; i += 1)
        dot(Math.cos((i * Math.PI) / 4) * 0.46, Math.sin((i * Math.PI) / 4) * 0.46 - 0.2, 0.2, PAL.ink)
      dot(0, -0.2, 0.25, PAL.yellow)
      break
    case 'poppy':
      stem()
      for (const [a, b] of [
        [-0.3, -0.3],
        [0.3, -0.3],
        [-0.22, 0.08],
        [0.22, 0.08],
      ])
        dot(a, b, 0.38, PAL.red)
      dot(0, -0.12, 0.2, SHELL)
      break
    case 'tulip':
      stem()
      ctx.fillStyle = PAL.pink
      ctx.beginPath()
      ctx.moveTo(x - s * 0.48, y - s * 0.75)
      ctx.lineTo(x - s * 0.18, y - s * 0.4)
      ctx.lineTo(x, y - s * 0.85)
      ctx.lineTo(x + s * 0.18, y - s * 0.4)
      ctx.lineTo(x + s * 0.48, y - s * 0.75)
      ctx.quadraticCurveTo(x + s * 0.55, y + s * 0.2, x, y + s * 0.25)
      ctx.quadraticCurveTo(x - s * 0.55, y + s * 0.2, x - s * 0.48, y - s * 0.75)
      ctx.fill()
      break
    case 'comb':
      for (const [a, b] of [
        [0, -0.44],
        [-0.42, 0.22],
        [0.42, 0.22],
      ]) {
        ctx.fillStyle = '#e59a1c'
        ctx.beginPath()
        for (let i = 0; i < 6; i += 1)
          ctx.lineTo(x + (a + Math.sin((i * Math.PI) / 3) * 0.44) * s, y + (b + Math.cos((i * Math.PI) / 3) * 0.44) * s)
        ctx.fill()
        dot(a, b, 0.22, PAL.yellow)
      }
      break
    case 'jar':
      fillRound(ctx, x - s * 0.55, y - s * 0.45, s * 1.1, s * 1.25, 4, '#f0a51f')
      fillRound(ctx, x - s * 0.4, y - s * 0.8, s * 0.8, s * 0.32, 2, '#a9723a')
      ctx.fillStyle = PAL.ink
      ctx.fillRect(x - s * 0.55, y - s * 0.02, s * 1.1, s * 0.42)
      break
  }
}

export default function MuncherTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1 })
  const game = useRef<Muncher>(freshMuncher(Date.now()))
  const want = useRef<Dir | null>(null)
  const fx = useRef({ particles: new Particles(), popups: new Popups(), shake: new Shake() })
  const walls = useRef<{ normal: HTMLCanvasElement; flash: HTMLCanvasElement; dpr: number } | null>(null)
  const hum = useRef(0)
  const { ref, get } = useCanvas(W, H)
  const stageRef = useRef<HTMLCanvasElement>(null)
  const phaseRef = useRef(phase)
  phaseRef.current = phase

  const steer = (dir: Dir) => {
    if (phaseRef.current === 'playing') want.current = dir
  }

  useKeys((key) => {
    const dir = KEY_DIR[key]
    if (dir === undefined) return false
    steer(dir)
    return true
  }, phase === 'playing')
  useSwipe(stageRef, (name) => steer(DIR_OF[name]))

  const update = () => {
    const { particles, popups, shake } = fx.current
    particles.step()
    popups.step()
    shake.step()
    if (phaseRef.current !== 'playing') return
    const state = game.current
    stepMuncher(state, want.current)
    want.current = null
    for (const event of state.events) {
      switch (event.type) {
        case 'pollen':
          hum.current = (hum.current + 1) % 3
          sfx('blip', 0.8 + hum.current * 0.1)
          break
        case 'sunflower':
          sfx('power')
          buzz(15)
          particles.burst(px(state.bee.x), px(state.bee.y), { color: [PAL.yellow, PAL.white], count: 12, speed: 2 })
          break
        case 'beetle':
          sfx('score', 0.8 + event.combo * 0.18)
          buzz(20)
          popups.add(px(event.x), px(event.y), String(event.points), PAL.cyan, 13)
          particles.burst(px(event.x), px(event.y), { color: ['#6f86b8', PAL.white], count: 16, speed: 2.6 })
          break
        case 'bonus':
          sfx('coin')
          popups.add(px(event.x), px(event.y), String(event.points), PAL.pink, 13)
          particles.burst(px(event.x), px(event.y), { color: [PAL.pink, PAL.yellow], count: 14, speed: 2.2 })
          break
        case 'bonusShow':
          sfx('select')
          break
        case 'death':
          sfx('hurt')
          shake.add(8)
          buzz(60)
          break
        case 'clear':
          sfx('level')
          break
        case 'level':
          sfx('start')
          break
        case 'extra':
          sfx('level')
          popups.add(px(state.bee.x), px(state.bee.y) - 12, 'Extra life', PAL.lime, 13)
          break
        case 'over':
          sfx('lose')
          setPhase('over')
          break
      }
    }
    if (state.stage === 'dying' && state.timer === 130) {
      particles.burst(px(state.bee.x), px(state.bee.y), { color: [PAL.lime, PAL.ink], count: 24, speed: 3 })
      sfx('lose')
    }
    if (hud.score !== state.score || hud.lives !== state.lives || hud.level !== state.level) {
      setHud({ score: state.score, lives: state.lives, level: state.level })
    }
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const state = game.current
    const { particles, popups, shake } = fx.current
    // Whole pixels per tile, or the tiles that make up a hedge show hairline seams.
    const dpr = Math.ceil(T * ctx.getTransform().a) / T
    if (!walls.current || walls.current.dpr !== dpr) {
      walls.current = {
        normal: paintHedges(HEDGE, dpr),
        flash: paintHedges(HEDGE_BLOOM, dpr),
        dpr,
      }
    }
    shake.apply(ctx)
    ctx.fillStyle = PAL.bg
    ctx.fillRect(-20, -20, W + 40, H + 40)
    const flashing =
      state.stage === 'clear' && state.timer > 40 && (prefersReducedMotion() || Math.floor(state.timer / 12) % 2 === 0)
    ctx.drawImage(flashing ? walls.current.flash : walls.current.normal, 0, 0, W, H)

    // Pollen and sunflowers.
    for (let i = 0; i < state.dots.length; i += 1) {
      const dot = state.dots[i]
      if (!dot) continue
      const x = px(i % MUNCHER_COLS)
      const y = px(Math.floor(i / MUNCHER_COLS))
      if (dot === 1) {
        ctx.fillStyle = '#ffd98a'
        ctx.beginPath()
        ctx.arc(x, y, 2.2, 0, Math.PI * 2)
        ctx.fill()
      } else drawSunflower(ctx, x, y, state.frame)
    }

    if (state.bonus) {
      const bob = Math.sin(state.frame / 10) * 1.2
      drawBonus(ctx, state.bonus.kind, px(BONUS_SPOT.x), px(BONUS_SPOT.y) + bob)
    }

    // Gaps in the hedge fade into the dark so the insects slip out of view.
    const fade = (x0: number, dir: number) => {
      const grad = ctx.createLinearGradient(x0, 0, x0 + dir * T * 2, 0)
      grad.addColorStop(0, PAL.bg)
      grad.addColorStop(1, 'rgba(18,20,14,0)')
      ctx.fillStyle = grad
    }

    const dying = state.stage === 'dying'
    const showBeetles = !(dying && state.timer > 40) && state.stage !== 'clear' && state.stage !== 'over'
    if (showBeetles) for (const beetle of state.beetles) drawBeetle(ctx, beetle, state.frame, state.dizzyFor)

    const bee = state.bee
    const nose = Math.atan2(DY[bee.dir], DX[bee.dir])
    const flutter = Math.sin(state.frame * 1.4)
    if (dying) {
      // Caught: the bee spirals down and away.
      const t = Math.max(0, Math.min(1, (state.timer - 40) / 90))
      drawBee(ctx, px(bee.x), px(bee.y), nose + t * Math.PI * 5, flutter * (1 - t), 1 - t)
    } else if (state.stage !== 'over') {
      drawBee(ctx, px(bee.x), px(bee.y) + Math.sin(state.frame / 9) * 0.8, nose, flutter)
    }

    for (const row of TUNNEL_ROWS) {
      fade(0, 1)
      ctx.fillRect(0, row * T, T * 2, T)
      fade(W, -1)
      ctx.fillRect(W - T * 2, row * T, T * 2, T)
    }

    if (state.stage === 'ready') {
      text(ctx, state.level > 1 && state.timer < 60 ? `Level ${state.level}` : 'Get ready', W / 2, px(BURROW.y1 + 1), {
        size: 16,
        color: PAL.yellow,
        weight: 800,
      })
    }
    if (state.freeze > 0 && !prefersReducedMotion()) {
      ctx.fillStyle = 'rgba(103,232,249,0.04)'
      ctx.fillRect(0, 0, W, H)
    }
    particles.draw(ctx)
    popups.draw(ctx)
    shake.restore(ctx)
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const restart = () => {
    game.current = freshMuncher(Date.now())
    want.current = null
    fx.current.particles.clear()
    fx.current.popups.clear()
    setHud({ score: 0, lives: 3, level: 1 })
    setPhase('playing')
  }

  return (
    <GameShell
      id="muncher"
      title="Pollen Run"
      lede="Fly the hedge maze and gather every grain of pollen while four beetles hunt you. A sunflower leaves them dizzy for a few seconds."
      phase={phase}
      score={hud.score}
      hud={[
        { label: 'Score', value: hud.score, tone: 'accent' },
        { label: 'Level', value: hud.level },
        {
          label: 'Lives',
          value: (
            <span className="muncher-lives" aria-label={`${hud.lives} lives`}>
              {Array.from({ length: Math.max(0, Math.min(5, hud.lives)) }, (_, i) => (
                <i key={i} />
              ))}
            </span>
          ),
        },
      ]}
      onStart={() => setPhase('playing')}
      onRestart={restart}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Gather all the pollen to clear the level. Each beetle hunts differently: the red stag chases you, the purple
          rhino cuts you off, the teal one flanks, and the orange scarab wanders. A sunflower makes them dizzy; bump
          them while it lasts, and each one is worth double the last.
        </p>
      }
      help={[
        ['← ↑ → ↓', 'steer (or WASD); press early to turn at the next corner'],
        ['Swipe', 'steer on a phone'],
      ]}
      message={`You reached level ${hud.level}.`}
      stageWidth={W}
      stageHeight={H}
      maxWidth={640}
      pad={
        <TouchPad>
          <DPad onPress={(name) => steer(DIR_OF[name])} />
        </TouchPad>
      }
    >
      <canvas
        ref={(el) => {
          ref.current = el
          stageRef.current = el
        }}
        role="img"
        aria-label={`Pollen Run hedge maze, level ${hud.level}. Score ${hud.score}, ${hud.lives} lives.`}
      />
    </GameShell>
  )
}
