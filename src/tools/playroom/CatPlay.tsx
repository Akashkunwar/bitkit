import { useRef, useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { Particles, pointerAt, sfx, useCanvas, useLoop } from '../games/engine'
import { targetPosition } from '../../lib/playroom'
import { ModeShell } from './shell'

const W = 720
const H = 440
type Toy = 'mouse' | 'bug'
type Pace = 'calm' | 'lively' | 'zippy'
const SPEED: Record<Pace, number> = { calm: 2.2, lively: 3.8, zippy: 6 }

type Critter = {
  x: number
  y: number
  tx: number
  ty: number
  angle: number
  rest: number
  seed: number
  wiggle: number
}

function aim(c: Critter) {
  c.seed += 1
  const p = targetPosition(c.seed, 1)
  c.tx = 60 + p.x * (W - 120)
  c.ty = 60 + p.y * (H - 120)
}

export function CatPlay() {
  const [toy, setToy] = useState<Toy>('mouse')
  const [pace, setPace] = useState<Pace>('lively')
  const [caught, setCaught] = useState(0)
  const { ref, get } = useCanvas(W, H)
  const critter = useRef<Critter>({
    x: W / 2,
    y: H / 2,
    tx: W / 2,
    ty: H / 2,
    angle: 0,
    rest: 30,
    seed: Date.now() % 1e6,
    wiggle: 0,
  })
  const parts = useRef(new Particles())
  const settings = useRef({ toy, pace })
  settings.current = { toy, pace }

  useLoop(
    () => {
      const c = critter.current
      c.wiggle += 1
      parts.current.step()
      if (c.rest > 0) {
        c.rest -= 1
        if (c.rest === 0) aim(c)
        return
      }
      const dx = c.tx - c.x
      const dy = c.ty - c.y
      const dist = Math.hypot(dx, dy)
      const speed = SPEED[settings.current.pace] * (dist < 60 ? 0.5 + dist / 120 : 1)
      if (dist < 4) {
        // Pause a moment, like prey listening, then dart off again.
        c.rest = Math.random() < 0.35 ? 40 + Math.floor(Math.random() * 70) : 4
        if (c.rest <= 4) aim(c)
        return
      }
      const want = Math.atan2(dy, dx)
      let turn = want - c.angle
      while (turn > Math.PI) turn -= Math.PI * 2
      while (turn < -Math.PI) turn += Math.PI * 2
      c.angle += turn * 0.18
      c.x += Math.cos(c.angle) * speed
      c.y += Math.sin(c.angle) * speed
    },
    () => {
      const ctx = get()
      if (!ctx) return
      const c = critter.current
      // A soft rug.
      ctx.fillStyle = '#1b1d16'
      ctx.fillRect(0, 0, W, H)
      ctx.strokeStyle = 'rgba(255,255,255,0.035)'
      ctx.lineWidth = 1
      for (let x = 24; x < W; x += 48) {
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, H)
        ctx.stroke()
      }
      for (let y = 24; y < H; y += 48) {
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(W, y)
        ctx.stroke()
      }
      // Shadow.
      ctx.fillStyle = 'rgba(0,0,0,0.35)'
      ctx.beginPath()
      ctx.ellipse(c.x + 4, c.y + 8, 26, 14, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.save()
      ctx.translate(c.x, c.y)
      ctx.rotate(c.angle)
      if (settings.current.toy === 'mouse') drawMouse(ctx, c.wiggle, c.rest > 0)
      else drawBug(ctx, c.wiggle, c.rest > 0)
      ctx.restore()
      parts.current.draw(ctx)
    },
    true,
  )

  const pounce = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = ref.current
    if (!canvas) return
    const p = pointerAt(event, canvas, W, H)
    const c = critter.current
    if (Math.hypot(p.x - c.x, p.y - c.y) > 70) return
    setCaught((n) => n + 1)
    sfx('blip', 2.2)
    parts.current.burst(c.x, c.y, { color: ['#f4f1e4', '#c9f150', '#ffd54a'], count: 18, speed: 4 })
    c.rest = 0
    aim(c)
  }

  return (
    <ModeShell
      title="Cat toy"
      wide
      controls={
        <>
          <Segmented
            label="Toy"
            value={toy}
            onChange={setToy}
            options={[
              { value: 'mouse', label: 'Mouse' },
              { value: 'bug', label: 'Beetle' },
            ]}
          />
          <Segmented
            label="Pace"
            value={pace}
            onChange={setPace}
            options={[
              { value: 'calm', label: 'Calm' },
              { value: 'lively', label: 'Lively' },
              { value: 'zippy', label: 'Zippy' },
            ]}
          />
          <p className="hint">
            Lay a tablet flat with the brightness up and the screen locked to this page. Supervise, and keep claws off
            phones with thin glass.
          </p>
        </>
      }
      result={
        <div className="cat-wrap">
          <canvas
            ref={ref}
            className="cat-canvas"
            role="img"
            aria-label={`A ${toy === 'mouse' ? 'toy mouse' : 'toy beetle'} scurrying around. Caught ${caught} times.`}
            onPointerDown={pounce}
          />
          <p className="room-note">
            {caught ? `Caught ${caught} ${caught === 1 ? 'time' : 'times'}` : 'Paws on the screen catch it.'}
          </p>
        </div>
      }
    />
  )
}

function drawMouse(ctx: CanvasRenderingContext2D, t: number, resting: boolean) {
  // Tail, swishing behind.
  ctx.strokeStyle = '#d9a9a0'
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-22, 0)
  const swish = Math.sin(t * (resting ? 0.08 : 0.3)) * 12
  ctx.bezierCurveTo(-40, swish, -52, -swish, -66, swish * 0.6)
  ctx.stroke()
  // Body.
  const body = ctx.createRadialGradient(-4, -6, 2, 0, 0, 28)
  body.addColorStop(0, '#c9c4b8')
  body.addColorStop(1, '#8d877a')
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.ellipse(0, 0, 26, 16, 0, 0, Math.PI * 2)
  ctx.fill()
  // Head and ears.
  ctx.beginPath()
  ctx.ellipse(22, 0, 13, 11, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#e9b8b0'
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.arc(16, side * 11, 7, 0, Math.PI * 2)
    ctx.fill()
  }
  // Eyes and nose.
  ctx.fillStyle = '#12140e'
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.arc(27, side * 5, 2.4, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = '#ff8a8a'
  ctx.beginPath()
  ctx.arc(35, 0, 3, 0, Math.PI * 2)
  ctx.fill()
}

function drawBug(ctx: CanvasRenderingContext2D, t: number, resting: boolean) {
  // Legs, scuttling.
  ctx.strokeStyle = '#2a2a22'
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  const step = resting ? 0 : Math.sin(t * 0.6) * 5
  for (const x of [-10, 2, 14]) {
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(x, side * 12)
      ctx.lineTo(x + (side > 0 ? step : -step), side * 26)
      ctx.stroke()
    }
  }
  // Shell.
  const shell = ctx.createRadialGradient(-2, -8, 2, 0, 0, 26)
  shell.addColorStop(0, '#ff8f6b')
  shell.addColorStop(1, '#c8321f')
  ctx.fillStyle = shell
  ctx.beginPath()
  ctx.ellipse(0, 0, 24, 19, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#1a1a14'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(-22, 0)
  ctx.lineTo(20, 0)
  ctx.stroke()
  ctx.fillStyle = '#1a1a14'
  for (const [x, y] of [
    [-10, -9],
    [4, -10],
    [-6, 9],
    [8, 9],
  ]) {
    ctx.beginPath()
    ctx.arc(x, y, 3.6, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.beginPath()
  ctx.ellipse(24, 0, 9, 11, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#f4f1e4'
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.arc(28, side * 5, 2, 0, Math.PI * 2)
    ctx.fill()
  }
}
