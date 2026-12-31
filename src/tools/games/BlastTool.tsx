import { useRef, useState } from 'react'
import {
  BLAST_CELL,
  BLAST_DX,
  BLAST_DY,
  BLAST_H,
  BLAST_W,
  freshBlast,
  stepBlast,
  type Blast,
  type Crawler,
  type EnemyKind,
  type PowerKind,
} from '../../lib/games/blast'
import {
  buzz,
  DEFAULT_KEYS,
  DPad,
  fillRound,
  GameShell,
  PadActions,
  PadButton,
  PAL,
  Particles,
  Popups,
  roundRect,
  sfx,
  Shake,
  StageFlash,
  text,
  TouchPad,
  useAfterglow,
  useCanvas,
  useInput,
  useLoop,
  type Phase,
} from './engine'

const T = BLAST_CELL
const TOP = 34
const W = BLAST_W * T
const H = BLAST_H * T + TOP

const KEYS = { ...DEFAULT_KEYS, x: 'action', X: 'action', z: 'action', Z: 'action' }
const DIRS = ['up', 'down', 'left', 'right'] as const

const ENEMY_COLOR: Record<EnemyKind, string> = { balloon: PAL.orange, onion: PAL.blue, ghost: PAL.purple }
const POWER_LABEL: Record<PowerKind, string> = { bomb: 'Bomb +1', range: 'Fire +1', speed: 'Speed +1' }

const cx = (c: number) => c * T + T / 2
const cy = (r: number) => TOP + r * T + T / 2

function drawPillar(ctx: CanvasRenderingContext2D, x: number, y: number, border: boolean) {
  fillRound(ctx, x + 1, y + 1, T - 2, T - 2, 5, border ? '#3a4032' : '#4b5240')
  ctx.fillStyle = border ? '#474e3d' : '#646c55'
  ctx.fillRect(x + 4, y + 3, T - 8, 3)
  ctx.fillStyle = border ? '#2c3126' : '#363b2d'
  ctx.fillRect(x + 4, y + T - 6, T - 8, 3)
  if (!border) fillRound(ctx, x + 8, y + 9, T - 16, T - 18, 3, '#565e49')
}

function drawBrick(ctx: CanvasRenderingContext2D, x: number, y: number, heat = 0) {
  const base = heat ? `rgb(${200 + heat * 55}, ${105 + heat * 40}, ${55})` : '#a66a3d'
  fillRound(ctx, x + 1, y + 1, T - 2, T - 2, 3, base)
  ctx.strokeStyle = heat ? 'rgba(90,30,10,0.6)' : '#74462a'
  ctx.lineWidth = 2
  ctx.beginPath()
  const rowH = (T - 2) / 3
  for (let i = 1; i < 3; i += 1) {
    ctx.moveTo(x + 1, y + 1 + rowH * i)
    ctx.lineTo(x + T - 1, y + 1 + rowH * i)
  }
  for (let i = 0; i < 3; i += 1) {
    const off = i % 2 ? T / 2 : T / 4
    ctx.moveTo(x + off, y + 1 + rowH * i)
    ctx.lineTo(x + off, y + 1 + rowH * (i + 1))
    if (i % 2 === 0) {
      ctx.moveTo(x + off + T / 2, y + 1 + rowH * i)
      ctx.lineTo(x + off + T / 2, y + 1 + rowH * (i + 1))
    }
  }
  ctx.stroke()
  ctx.fillStyle = 'rgba(255,255,255,0.14)'
  ctx.fillRect(x + 2, y + 2, T - 4, 2)
}

function drawBomb(ctx: CanvasRenderingContext2D, x: number, y: number, fuse: number, tick: number, size = 1) {
  const urgency = 1 - fuse / 150
  const pulse = 1 + Math.sin(tick * (0.18 + urgency * 0.55)) * (0.05 + urgency * 0.06)
  const r = T * 0.34 * pulse * size
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  ctx.beginPath()
  ctx.ellipse(x + 2, y + r * 0.85, r * 0.9, r * 0.3, 0, 0, Math.PI * 2)
  ctx.fill()
  const grad = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r)
  grad.addColorStop(0, '#6c7180')
  grad.addColorStop(1, '#101116')
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  if (fuse < 45 && Math.floor(tick / 5) % 2 === 0) {
    ctx.fillStyle = 'rgba(255,107,91,0.45)'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.beginPath()
  ctx.ellipse(x - r * 0.38, y - r * 0.4, r * 0.2, r * 0.12, -0.6, 0, Math.PI * 2)
  ctx.fill()
  // Cap and fuse.
  ctx.fillStyle = '#2b2e36'
  ctx.fillRect(x + r * 0.25, y - r * 1.05, r * 0.45, r * 0.35)
  ctx.strokeStyle = '#c8b27a'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x + r * 0.48, y - r * 1.05)
  ctx.quadraticCurveTo(x + r * 0.7, y - r * 1.55, x + r * 1.05, y - r * 1.35)
  ctx.stroke()
  const sx = x + r * 1.05
  const sy = y - r * 1.35
  const flick = 2.5 + Math.sin(tick * 1.3) * 1.2
  ctx.fillStyle = PAL.yellow
  ctx.beginPath()
  ctx.arc(sx, sy, flick, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = PAL.white
  ctx.beginPath()
  ctx.arc(sx, sy, flick * 0.45, 0, Math.PI * 2)
  ctx.fill()
}

function drawFlame(ctx: CanvasRenderingContext2D, c: number, r: number, life: number, axis: 'c' | 'h' | 'v') {
  const t = life / 28
  const grow = Math.min(1, (1 - t) * 5)
  const fade = Math.min(1, t / 0.35)
  const k = Math.max(0.05, grow * fade)
  const x = c * T
  const y = TOP + r * T
  const layers: Array<[string, number]> = [
    ['#ff5a1f', 0.86],
    ['#ffab2e', 0.58],
    ['#fff4c8', 0.28],
  ]
  for (const [color, size] of layers) {
    const thick = T * size * k
    ctx.fillStyle = color
    if (axis === 'h' || axis === 'c') {
      roundRect(ctx, x - 1, y + (T - thick) / 2, T + 2, thick, thick / 2)
      ctx.fill()
    }
    if (axis === 'v' || axis === 'c') {
      roundRect(ctx, x + (T - thick) / 2, y - 1, thick, T + 2, thick / 2)
      ctx.fill()
    }
    if (axis === 'c') {
      ctx.beginPath()
      ctx.arc(x + T / 2, y + T / 2, thick * 0.62, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

function drawPower(ctx: CanvasRenderingContext2D, kind: PowerKind, x: number, y: number, tick: number) {
  const glow = 0.5 + Math.sin(tick / 9) * 0.5
  const tint = kind === 'bomb' ? PAL.ink : kind === 'range' ? PAL.orange : PAL.cyan
  fillRound(ctx, x + 3, y + 3, T - 6, T - 6, 7, '#262b1f')
  ctx.strokeStyle = tint
  ctx.globalAlpha = 0.45 + glow * 0.55
  ctx.lineWidth = 2
  roundRect(ctx, x + 3, y + 3, T - 6, T - 6, 7)
  ctx.stroke()
  ctx.globalAlpha = 1
  const mx = x + T / 2
  const my = y + T / 2
  if (kind === 'bomb') drawBomb(ctx, mx - 1, my + 2, 150, 0, 0.62)
  else if (kind === 'range') {
    ctx.fillStyle = PAL.orange
    ctx.beginPath()
    ctx.moveTo(mx, my - 9)
    ctx.quadraticCurveTo(mx + 9, my, mx + 5, my + 7)
    ctx.quadraticCurveTo(mx, my + 10, mx - 5, my + 7)
    ctx.quadraticCurveTo(mx - 9, my, mx, my - 9)
    ctx.fill()
    ctx.fillStyle = PAL.yellow
    ctx.beginPath()
    ctx.moveTo(mx, my - 2)
    ctx.quadraticCurveTo(mx + 4, my + 3, mx + 2, my + 6)
    ctx.quadraticCurveTo(mx, my + 7, mx - 2, my + 6)
    ctx.quadraticCurveTo(mx - 4, my + 3, mx, my - 2)
    ctx.fill()
  } else {
    ctx.fillStyle = PAL.cyan
    ctx.beginPath()
    ctx.moveTo(mx + 2, my - 10)
    ctx.lineTo(mx - 6, my + 1)
    ctx.lineTo(mx - 1, my + 1)
    ctx.lineTo(mx - 3, my + 10)
    ctx.lineTo(mx + 6, my - 2)
    ctx.lineTo(mx + 1, my - 2)
    ctx.closePath()
    ctx.fill()
  }
}

function drawDoor(ctx: CanvasRenderingContext2D, x: number, y: number, open: boolean, tick: number) {
  fillRound(ctx, x + 2, y + 2, T - 4, T - 4, 6, '#5b6150')
  ctx.fillStyle = '#0b0c08'
  ctx.beginPath()
  ctx.moveTo(x + 8, y + T - 4)
  ctx.lineTo(x + 8, y + 14)
  ctx.arc(x + T / 2, y + 14, T / 2 - 8, Math.PI, 0)
  ctx.lineTo(x + T - 8, y + T - 4)
  ctx.closePath()
  ctx.fill()
  if (open) {
    const pulse = 0.5 + Math.sin(tick / 8) * 0.5
    const grad = ctx.createRadialGradient(x + T / 2, y + T * 0.6, 1, x + T / 2, y + T * 0.6, T * 0.5)
    grad.addColorStop(0, `rgba(201,241,80,${0.6 + pulse * 0.4})`)
    grad.addColorStop(1, 'rgba(201,241,80,0)')
    ctx.fillStyle = grad
    ctx.fill()
    ctx.strokeStyle = PAL.lime
    ctx.lineWidth = 2
    ctx.stroke()
  } else {
    ctx.fillStyle = Math.floor(tick / 20) % 2 ? PAL.red : '#8a3328'
    ctx.beginPath()
    ctx.arc(x + T / 2, y + 7, 2.5, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawPlayer(ctx: CanvasRenderingContext2D, state: Blast) {
  const x = state.x * T + T / 2
  const y = TOP + state.y * T + T / 2
  const dying = state.mode === 'dying'
  const t = dying ? Math.min(1, state.timer / 60) : 0
  if (dying && state.timer > 60) return
  ctx.save()
  ctx.translate(x, y)
  if (dying) {
    ctx.rotate(t * Math.PI * 3)
    ctx.scale(1 - t * 0.8, 1 - t * 0.8)
  }
  const step = Math.sin(state.walk * Math.PI * 2.2)
  const bob = Math.abs(step) * 1.5
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  ctx.beginPath()
  ctx.ellipse(0, T * 0.4, T * 0.28, T * 0.08, 0, 0, Math.PI * 2)
  ctx.fill()
  // Feet.
  ctx.fillStyle = '#2b3d8f'
  ctx.beginPath()
  ctx.ellipse(-T * 0.13, T * 0.36 + step * 1.5, T * 0.1, T * 0.06, 0, 0, Math.PI * 2)
  ctx.ellipse(T * 0.13, T * 0.36 - step * 1.5, T * 0.1, T * 0.06, 0, 0, Math.PI * 2)
  ctx.fill()
  // Body.
  fillRound(ctx, -T * 0.2, T * 0.05 - bob, T * 0.4, T * 0.3, 6, PAL.lime)
  ctx.fillStyle = PAL.limeDeep
  ctx.fillRect(-T * 0.2, T * 0.2 - bob, T * 0.4, 3)
  // Head with an antenna.
  const hy = -T * 0.14 - bob
  ctx.strokeStyle = PAL.ink
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(0, hy - T * 0.26)
  ctx.lineTo(0, hy - T * 0.4)
  ctx.stroke()
  ctx.fillStyle = PAL.pink
  ctx.beginPath()
  ctx.arc(0, hy - T * 0.42, 3, 0, Math.PI * 2)
  ctx.fill()
  const head = ctx.createRadialGradient(-T * 0.1, hy - T * 0.1, 2, 0, hy, T * 0.3)
  head.addColorStop(0, '#ffffff')
  head.addColorStop(1, '#cfccbd')
  ctx.fillStyle = head
  ctx.beginPath()
  ctx.arc(0, hy, T * 0.29, 0, Math.PI * 2)
  ctx.fill()
  if (state.facing !== 0) {
    const shift = state.facing === 1 ? 3 : state.facing === 3 ? -3 : 0
    fillRound(ctx, -T * 0.2 + shift, hy - T * 0.1, T * 0.4, T * 0.22, 5, '#1d2233')
    ctx.fillStyle = dying ? PAL.red : PAL.lime
    const blink = Math.floor(state.tick / 6) % 40 === 0
    for (const side of [-1, 1]) {
      ctx.fillRect(side * T * 0.08 + shift - 1.5, hy - T * 0.05, 3, blink ? 1 : 5)
    }
  }
  ctx.restore()
}

function drawEnemy(ctx: CanvasRenderingContext2D, enemy: Crawler, tick: number) {
  const x = cx(enemy.c)
  const y = cy(enemy.r)
  const dyingT = enemy.alive ? 0 : 1 - enemy.dying / 40
  ctx.save()
  ctx.translate(x, y)
  if (!enemy.alive) {
    ctx.scale(1 - dyingT * 0.7, 1 - dyingT * 0.7)
    ctx.globalAlpha = 1 - dyingT * 0.6
  }
  const color = !enemy.alive && Math.floor(tick / 3) % 2 ? PAL.white : ENEMY_COLOR[enemy.kind]
  const bounce = Math.sin(tick / 7 + enemy.c + enemy.r) * 1.5
  const lx = BLAST_DX[enemy.dir] * 2
  const ly = BLAST_DY[enemy.dir] * 2
  ctx.fillStyle = 'rgba(0,0,0,0.3)'
  ctx.beginPath()
  ctx.ellipse(0, T * 0.4, T * 0.26, T * 0.07, 0, 0, Math.PI * 2)
  ctx.fill()
  if (enemy.kind === 'balloon') {
    const r = T * 0.36
    const grad = ctx.createRadialGradient(-r * 0.4, bounce - r * 0.4, 2, 0, bounce, r)
    grad.addColorStop(0, '#ffd2a1')
    grad.addColorStop(1, color)
    ctx.fillStyle = enemy.alive ? grad : color
    ctx.beginPath()
    ctx.arc(0, bounce, r, 0, Math.PI * 2)
    ctx.fill()
  } else if (enemy.kind === 'onion') {
    const r = T * 0.34
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, -r * 1.35 + bounce)
    ctx.quadraticCurveTo(r * 1.2, bounce, r, r * 0.5 + bounce)
    ctx.arc(0, r * 0.3 + bounce, r, 0.2, Math.PI - 0.2)
    ctx.quadraticCurveTo(-r * 1.2, bounce, 0, -r * 1.35 + bounce)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.3)'
    ctx.beginPath()
    ctx.ellipse(-r * 0.4, -r * 0.3 + bounce, r * 0.15, r * 0.3, 0.4, 0, Math.PI * 2)
    ctx.fill()
  } else {
    const r = T * 0.36
    ctx.globalAlpha *= 0.88
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(0, bounce - 2, r, Math.PI, 0)
    const bottom = r * 0.9 + bounce
    ctx.lineTo(r, bottom)
    const wave = Math.floor(tick / 8) % 2
    for (let i = 0; i < 6; i += 1) {
      const wx = r - ((i + 1) * 2 * r) / 6
      ctx.lineTo(wx, (i + wave) % 2 ? bottom - 4 : bottom)
    }
    ctx.closePath()
    ctx.fill()
    ctx.globalAlpha = enemy.alive ? 1 : 1 - dyingT * 0.6
  }
  // Eyes on the heading; onions and ghosts frown.
  const ey = -T * 0.06 + bounce
  for (const side of [-1, 1]) {
    ctx.fillStyle = PAL.white
    ctx.beginPath()
    ctx.ellipse(side * T * 0.12 + lx * 0.5, ey, T * 0.08, T * 0.1, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = PAL.bg
    ctx.beginPath()
    ctx.arc(side * T * 0.12 + lx, ey + ly + 1, T * 0.045, 0, Math.PI * 2)
    ctx.fill()
    if (enemy.kind !== 'balloon') {
      ctx.strokeStyle = PAL.bg
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(side * T * 0.2, ey - T * 0.14)
      ctx.lineTo(side * T * 0.05, ey - T * 0.09)
      ctx.stroke()
    }
  }
  if (enemy.kind === 'balloon') {
    ctx.strokeStyle = 'rgba(60,20,0,0.7)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(0, T * 0.08 + bounce, T * 0.1, 0.2, Math.PI - 0.2)
    ctx.stroke()
  }
  ctx.restore()
}

function banner(ctx: CanvasRenderingContext2D, title: string, sub: string) {
  const mid = TOP + (H - TOP) / 2
  ctx.fillStyle = 'rgba(10,12,8,0.8)'
  ctx.fillRect(0, mid - 42, W, 84)
  ctx.fillStyle = PAL.lime
  ctx.fillRect(0, mid - 42, W, 2)
  ctx.fillRect(0, mid + 40, W, 2)
  text(ctx, title, W / 2, mid - 10, { size: 26, weight: 800, color: PAL.ink })
  text(ctx, sub, W / 2, mid + 20, { size: 13, weight: 600, color: PAL.dim })
}

export default function BlastTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ score: 0, stage: 1, lives: 3 })
  const game = useRef<Blast>(freshBlast(Date.now() % 100000))
  const fx = useRef({ particles: new Particles(), popups: new Popups(), shake: new Shake() })
  const { ref, get } = useCanvas(W, H)
  const input = useInput(KEYS, phase === 'playing')
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const flash = useRef(new StageFlash())

  const update = () => {
    const { particles, popups, shake } = fx.current
    particles.step()
    popups.step()
    shake.step()
    flash.current.step()
    if (phaseRef.current !== 'playing') return
    const state = game.current
    const keys = input.current
    const dir = keys.latest(DIRS)
    const bomb = keys.take('action')
    stepBlast(state, {
      dc: dir === 'left' ? -1 : dir === 'right' ? 1 : 0,
      dr: dir === 'up' ? -1 : dir === 'down' ? 1 : 0,
      bomb,
    })
    for (const event of state.events) {
      switch (event.type) {
        case 'place':
          sfx('place')
          break
        case 'boom': {
          const chain = Math.min(event.chain, 5)
          sfx('boom', 1 - chain * 0.06)
          shake.add(5 + chain * 1.5)
          buzz(25)
          flash.current.add(4)
          particles.burst(cx(event.c), cy(event.r), {
            color: [PAL.orange, PAL.yellow, PAL.white, '#ff5a1f'],
            count: 26,
            speed: 4,
            gravity: -0.02,
          })
          if (event.chain > 0) popups.add(cx(event.c), cy(event.r) - 12, `Chain ×${event.chain + 1}`, PAL.yellow, 12)
          break
        }
        case 'brick':
          particles.burst(cx(event.c), cy(event.r), { color: ['#a66a3d', '#74462a', '#d99b62'], count: 12, speed: 2.6 })
          break
        case 'kill':
          sfx('hit')
          popups.add(cx(event.c), cy(event.r), String(event.points), PAL.ink, 14)
          particles.burst(cx(event.c), cy(event.r), {
            color: [ENEMY_COLOR[event.kind], PAL.white],
            count: 18,
            speed: 3,
          })
          break
        case 'item':
          sfx('power')
          popups.add(cx(event.c), cy(event.r) - 6, POWER_LABEL[event.kind], PAL.lime, 13)
          particles.burst(cx(event.c), cy(event.r), { color: [PAL.lime, PAL.white], count: 14, speed: 2.4, gravity: 0 })
          break
        case 'reveal':
          sfx(event.what === 'door' ? 'select' : 'blip')
          break
        case 'burnItem':
          sfx('error')
          popups.add(cx(event.c), cy(event.r), 'Burnt', PAL.red, 11)
          break
        case 'open':
          sfx('level')
          popups.add(W / 2, TOP + 26, state.door.seen ? 'Exit open' : 'Exit open: find the door', PAL.lime, 14)
          break
        case 'death':
          sfx('hurt')
          shake.add(9)
          buzz(70)
          break
        case 'clear':
          sfx('win')
          particles.burst(cx(state.door.c), cy(state.door.r), {
            color: [PAL.lime, PAL.yellow, PAL.white],
            count: 40,
            speed: 4,
          })
          break
        case 'stage':
          sfx('start')
          break
        case 'over':
          sfx('lose')
          setPhase('over')
          break
      }
    }
    if (state.mode === 'dying' && state.timer === 60) {
      particles.burst(state.x * T + T / 2, TOP + state.y * T + T / 2, {
        color: [PAL.lime, PAL.ink, PAL.pink],
        count: 26,
        speed: 3.2,
      })
    }
    if (hud.score !== state.score || hud.stage !== state.stage || hud.lives !== state.lives) {
      setHud({ score: state.score, stage: state.stage, lives: state.lives })
    }
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const state = game.current
    const { particles, popups, shake } = fx.current
    shake.apply(ctx)
    ctx.fillStyle = PAL.bg
    ctx.fillRect(-20, -20, W + 40, H + 40)

    // Floor, with soft shadows cast by blocks.
    for (let r = 0; r < BLAST_H; r += 1) {
      for (let c = 0; c < BLAST_W; c += 1) {
        ctx.fillStyle = (r + c) % 2 ? '#1f2619' : '#222a1c'
        ctx.fillRect(c * T, TOP + r * T, T, T)
      }
    }
    ctx.fillStyle = 'rgba(0,0,0,0.32)'
    state.rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c += 1) if (row[c] !== ' ') ctx.fillRect(c * T + 5, TOP + r * T + 6, T, T)
    })

    const cleared = !state.enemies.some((enemy) => enemy.alive)
    if (state.door.seen) drawDoor(ctx, state.door.c * T, TOP + state.door.r * T, cleared, state.tick)
    for (const item of state.items) drawPower(ctx, item.kind, item.c * T, TOP + item.r * T, state.tick)

    state.rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c += 1) {
        const x = c * T
        const y = TOP + r * T
        if (row[c] === '#') drawPillar(ctx, x, y, r === 0 || c === 0 || r === BLAST_H - 1 || c === BLAST_W - 1)
        else if (row[c] === '+') {
          const burn = state.burning.find((b) => b.c === c && b.r === r)
          if (burn) {
            const t = burn.life / 30
            ctx.save()
            ctx.translate(x + T / 2, y + T / 2)
            ctx.scale(0.4 + t * 0.6, 0.4 + t * 0.6)
            ctx.globalAlpha = 0.3 + t * 0.7
            drawBrick(ctx, -T / 2, -T / 2, Math.floor(state.tick / 3) % 2 ? 1 : 0.6)
            ctx.restore()
          } else drawBrick(ctx, x, y)
        }
      }
    })

    for (const bomb of state.bombs) drawBomb(ctx, cx(bomb.c), cy(bomb.r), bomb.fuse, state.tick)
    for (const flame of state.flames) drawFlame(ctx, flame.c, flame.r, flame.life, flame.axis)
    for (const enemy of state.enemies) drawEnemy(ctx, enemy, state.tick)
    if (state.mode !== 'over') drawPlayer(ctx, state)
    particles.draw(ctx)
    popups.draw(ctx)
    flash.current.draw(ctx, W, H, '255,220,160', 0.12)
    shake.restore(ctx)

    // Status bar.
    ctx.fillStyle = '#0d0f0a'
    ctx.fillRect(0, 0, W, TOP)
    ctx.fillStyle = PAL.line
    ctx.fillRect(0, TOP - 1, W, 1)
    text(ctx, `Stage ${state.stage}`, 12, TOP / 2, { size: 14, weight: 800, align: 'left', color: PAL.lime })
    const stat = (x: number, kind: PowerKind, value: number) => {
      ctx.save()
      ctx.translate(x, TOP / 2)
      ctx.scale(0.8, 0.8)
      drawPower(ctx, kind, -T / 2, -T / 2, 0)
      ctx.restore()
      text(ctx, `×${value}`, x + T * 0.45, TOP / 2, { size: 13, weight: 700, align: 'left', color: PAL.ink })
    }
    stat(104, 'bomb', state.maxBombs)
    stat(170, 'range', state.range)
    stat(236, 'speed', state.speed + 1)
    const left = state.enemies.filter((enemy) => enemy.alive).length
    text(
      ctx,
      cleared ? (state.door.seen ? 'Exit open' : 'Exit open: find the door') : `Enemies ${left}`,
      W - 12,
      TOP / 2,
      {
        size: 13,
        weight: 700,
        align: 'right',
        color: cleared ? PAL.lime : PAL.dim,
      },
    )

    if (state.mode === 'ready') banner(ctx, `Stage ${state.stage}`, 'Clear every enemy, then walk into the exit door')
    if (state.mode === 'clear') banner(ctx, 'Stage clear', '+1000')
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const restart = () => {
    game.current = freshBlast(Date.now() % 100000)
    fx.current.particles.clear()
    fx.current.popups.clear()
    setHud({ score: 0, stage: 1, lives: 3 })
    setPhase('playing')
  }

  return (
    <GameShell
      id="blast"
      title="Bomb Maze"
      lede="Bomb through the bricks, catch every enemy in the blast, and find the exit hidden under a brick. Power-ups give you more bombs, longer fire, and speed."
      phase={phase}
      score={hud.score}
      hud={[
        { label: 'Score', value: hud.score, tone: 'accent' },
        { label: 'Stage', value: hud.stage },
        { label: 'Lives', value: hud.lives, tone: hud.lives <= 1 ? 'danger' : undefined },
      ]}
      onStart={() => setPhase('playing')}
      onRestart={restart}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={<p>Fire stops at the first brick and hurts you too. Clear every enemy, then leave through the exit.</p>}
      help={[
        ['← ↑ → ↓', 'walk (or WASD)'],
        ['Space / X', 'drop a bomb'],
      ]}
      message={`You reached stage ${hud.stage}.`}
      stageWidth={W}
      stageHeight={H}
      maxWidth={700}
      pad={
        <TouchPad>
          <DPad input={input} />
          <PadActions>
            <PadButton name="action" label="Bomb" input={input} />
          </PadActions>
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`Bomb Maze arena, stage ${hud.stage}. Score ${hud.score}, ${hud.lives} lives.`}
      />
    </GameShell>
  )
}
