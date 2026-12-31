import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Segmented } from '../../components/Segmented'
import { BOUND_H, BOUND_HALF, BOUND_W, freshBound, stepBound, type Bound, type BoundPad } from '../../lib/games/bound'
import { eye, limb, mix } from './actionArt'
import {
  DPad,
  fillRound,
  GameShell,
  PAL,
  Particles,
  pointerAt,
  Popups,
  Shake,
  sfx,
  text,
  TouchPad,
  useAfterglow,
  useCanvas,
  useInput,
  useLoop,
  useSetting,
  type Phase,
} from './engine'

const W = BOUND_W
const H = BOUND_H

type Steer = 'touch' | 'tilt'
type OrientationCtor = { requestPermission?: () => Promise<'granted' | 'denied'> }

const PAD_COLOURS: Record<BoundPad['kind'], [string, string]> = {
  normal: [PAL.teal, '#1d8a7d'],
  moving: [PAL.purple, '#7d5fb8'],
  breaking: ['#a1704a', '#6f4a2e'],
  vanish: ['#ece7d2', '#b9b4a0'],
}

function drawPad(ctx: CanvasRenderingContext2D, pad: BoundPad, y: number) {
  const [top, side] = PAD_COLOURS[pad.kind]
  if (pad.broken) {
    // Two halves tumbling apart.
    const spread = pad.fall * 3
    for (const k of [-1, 1]) {
      ctx.save()
      ctx.translate(pad.x + pad.w / 2 + k * (pad.w / 4 + spread), y + 6)
      ctx.rotate(k * pad.fall * 0.08)
      fillRound(ctx, -pad.w / 4, -6, pad.w / 2, 12, 5, side)
      ctx.restore()
    }
    return
  }
  fillRound(ctx, pad.x, y + 2, pad.w, 12, 6, side)
  fillRound(ctx, pad.x, y, pad.w, 10, 5, top)
  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  ctx.fillRect(pad.x + 6, y + 2, pad.w - 12, 2)
  if (pad.kind === 'breaking') {
    ctx.strokeStyle = '#4a2e1a'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    const m = pad.x + pad.w / 2
    ctx.moveTo(m - 3, y)
    ctx.lineTo(m + 2, y + 4)
    ctx.lineTo(m - 2, y + 7)
    ctx.lineTo(m + 3, y + 11)
    ctx.stroke()
  }
  if (pad.kind === 'vanish') {
    ctx.setLineDash([4, 3])
    ctx.strokeStyle = '#8b877a'
    ctx.lineWidth = 1
    ctx.strokeRect(pad.x + 3, y + 3, pad.w - 6, 4)
    ctx.setLineDash([])
  }
  if (pad.spring >= 0) {
    const sx = pad.x + pad.spring
    const squash = pad.sprung > 0 ? 0 : 1
    const h = 6 + squash * 7
    ctx.strokeStyle = '#c9c5b4'
    ctx.lineWidth = 2
    ctx.beginPath()
    for (let i = 0; i <= 4; i += 1) ctx.lineTo(sx + 3 + (i % 2) * 8, y - (i * h) / 4)
    ctx.stroke()
    fillRound(ctx, sx, y - h - 3, 14, 4, 2, pad.sprung > 0 ? PAL.yellow : '#e8e4d4')
  }
}

/** The bouncer: a round rubber ball of a creature in boots and a bobble hat. */
function drawBouncer(ctx: CanvasRenderingContext2D, s: Bound, sx: number, sy: number, dead: boolean) {
  const f = s.face
  // Squash briefly after a bounce, stretch while rising fast.
  const stretch = s.vy < -6 ? 1.1 : s.vy > 6 ? 0.94 : 1
  const rx = BOUND_HALF * (2 - stretch)
  const ry = 14 * stretch
  const body = dead ? '#8d93a8' : PAL.orange
  ctx.save()
  ctx.translate(sx, sy)
  // Boots tuck in while rising and hang while falling.
  const tuck = s.vy < 0 ? 3 : 0
  for (const side of [-1, 1]) {
    limb(ctx, side * 5, -8, side * (5 + tuck), -3, 3, '#b8642a')
    fillRound(ctx, side * (5 + tuck) - 4 + f, -4, 9, 5, 2, '#3b4b8f')
  }
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.ellipse(0, -7 - ry, rx, ry, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  ctx.beginPath()
  ctx.ellipse(f * 2, -2 - ry, rx * 0.58, ry * 0.46, 0, 0, Math.PI * 2)
  ctx.fill()
  // Bobble hat: a striped dome that lags a little behind the jump.
  const brim = -8 - ry * 1.62
  const lean = Math.max(-3, Math.min(3, s.vy * 0.4))
  ctx.fillStyle = '#4f63c6'
  ctx.beginPath()
  ctx.moveTo(-rx * 0.78, brim)
  ctx.quadraticCurveTo(-f * lean, brim - 19, rx * 0.78, brim)
  ctx.fill()
  fillRound(ctx, -rx * 0.88, brim - 2, rx * 1.76, 5, 2.5, PAL.ink)
  ctx.fillStyle = PAL.pink
  ctx.beginPath()
  ctx.arc(-f * lean * 0.7, brim - 11, 3.6, 0, Math.PI * 2)
  ctx.fill()
  // Face.
  const look = s.vy > 4 ? 0.6 : -0.2
  eye(ctx, f * 2 - 5, -9 - ry, 3.8, f, look, dead)
  eye(ctx, f * 2 + 5, -9 - ry, 3.8, f, look, dead)
  ctx.strokeStyle = '#5a2c10'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  if (dead) ctx.arc(f * 2, 0 - ry, 3, Math.PI * 1.15, Math.PI * 1.85)
  else ctx.arc(f * 2, -5 - ry, 3.4, Math.PI * 0.15, Math.PI * 0.85)
  ctx.stroke()
  ctx.restore()
}

export default function BoundTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const [score, setScore] = useState(0)
  const [steerMode, setSteerMode] = useSetting<Steer>('bound', 'steer', 'touch')
  const [canTilt] = useState(
    () =>
      typeof window !== 'undefined' &&
      'DeviceOrientationEvent' in window &&
      (window.matchMedia?.('(any-pointer: coarse)').matches ?? false),
  )
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const game = useRef<Bound>(freshBound())
  const touch = useRef<Map<number, number>>(new Map())
  const tilt = useRef(0)
  const deadCam = useRef(0)
  const fx = useRef({ particles: new Particles(), popups: new Popups(), shake: new Shake(), milestone: 0 })
  const { ref, get } = useCanvas(W, H)
  const input = useInput(undefined, phase === 'playing')

  useEffect(() => {
    if (steerMode !== 'tilt' || !canTilt) return
    const on = (event: DeviceOrientationEvent) => {
      tilt.current = Math.max(-1, Math.min(1, (event.gamma ?? 0) / 22))
    }
    window.addEventListener('deviceorientation', on)
    return () => window.removeEventListener('deviceorientation', on)
  }, [steerMode, canTilt])

  const chooseSteer = (next: Steer) => {
    setSteerMode(next)
    const Ctor = (window as unknown as { DeviceOrientationEvent?: OrientationCtor }).DeviceOrientationEvent
    if (next === 'tilt' && Ctor?.requestPermission) void Ctor.requestPermission().catch(() => setSteerMode('touch'))
  }

  const steer = () => {
    const key = input.current.latest(['left', 'right'])
    if (key) return key === 'left' ? -1 : 1
    let sum = 0
    for (const side of touch.current.values()) sum += side
    if (sum) return Math.sign(sum)
    if (steerMode === 'tilt' && canTilt) return Math.abs(tilt.current) < 0.08 ? 0 : tilt.current
    return 0
  }

  const update = () => {
    const f = fx.current
    f.particles.step()
    f.popups.step()
    f.shake.step()
    if (phaseRef.current !== 'playing') {
      // Let the camera follow the fall after a run ends.
      if (game.current.dead) deadCam.current = Math.min(deadCam.current + 9, H * 0.9)
      return
    }
    const before = game.current
    const s = stepBound(before, steer())
    game.current = s
    for (const e of s.events) {
      const sy = e.type === 'fall' ? 0 : e.y - s.cam
      if (e.type === 'bounce') {
        sfx(e.kind === 'vanish' ? 'flip' : 'bounce', 1 + Math.min(0.5, s.score / 4000))
        f.particles.burst(e.x, sy, {
          color: e.kind === 'vanish' ? ['#ece7d2', PAL.white] : [PAL.lime, PAL.white],
          count: e.kind === 'vanish' ? 14 : 5,
          speed: 1.8,
          life: 18,
        })
      } else if (e.type === 'spring') {
        sfx('power')
        f.particles.burst(e.x, sy, { color: [PAL.yellow, PAL.white], count: 16, speed: 3 })
        f.popups.add(e.x, sy - 20, 'Boing', PAL.yellow, 14)
      } else if (e.type === 'break') {
        sfx('hit', 0.7)
        f.particles.burst(e.x, sy, { color: ['#a1704a', '#6f4a2e'], count: 12, speed: 2.4, gravity: 0.2 })
      } else if (e.type === 'fall') {
        sfx('lose')
        deadCam.current = 0
        setPhase('over')
      }
    }
    // Particles live in screen space; shift them when the camera climbs.
    const dy = before.cam - s.cam
    if (dy) {
      for (const p of f.particles.list) p.y += dy
      for (const p of f.popups.list) p.y += dy
    }
    const mark = Math.floor(s.score / 500)
    if (mark > f.milestone) {
      f.milestone = mark
      sfx('level')
      f.popups.add(W / 2, 90, `${mark * 500}`, PAL.lime, 22)
    }
    if (s.score !== score) setScore(s.score)
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const s = game.current
    const f = fx.current
    const cam = s.cam + (s.dead ? deadCam.current : 0)
    f.shake.apply(ctx)
    ctx.fillStyle = PAL.bg
    ctx.fillRect(-20, -20, W + 40, H + 40)
    // Night sky: it deepens with height, and the clouds thin out into stars.
    const high = Math.min(1, -cam / 24000)
    const sky = ctx.createLinearGradient(0, 0, 0, H)
    sky.addColorStop(0, mix('#1b2547', '#0b0d1c', high))
    sky.addColorStop(1, mix('#33406b', '#171b38', high))
    ctx.fillStyle = sky
    ctx.fillRect(-20, -20, W + 40, H + 40)
    for (let i = 0; i < 46; i += 1) {
      const y = (((i * 137.5 - cam * 0.08) % H) + H) % H
      ctx.fillStyle = `rgba(255,255,255,${(0.12 + (i % 5) * 0.07) * (0.5 + high * 0.5)})`
      ctx.fillRect((i * 83.3) % W, y, i % 9 === 0 ? 2 : 1.2, i % 9 === 0 ? 2 : 1.2)
    }
    ctx.fillStyle = `rgba(214,224,255,${0.075 * (1 - high * 0.7)})`
    for (let i = 0; i < 5; i += 1) {
      const span = H + 120
      const y = ((((i * 151 - cam * 0.3) % span) + span) % span) - 60
      const x = (i * 167 + 30) % W
      ctx.beginPath()
      for (const [a, b, r] of [
        [-30, 4, 16],
        [-8, -6, 24],
        [20, 2, 19],
        [42, 7, 12],
      ]) {
        ctx.moveTo(x + a + r, y + b)
        ctx.arc(x + a, y + b, r, 0, Math.PI * 2)
      }
      ctx.fill()
    }
    // Height marks every 100 points on the left margin.
    const step = 1000
    const first = Math.floor(-(cam + H) / step) * step
    for (let h = first; h <= -cam + step; h += step) {
      if (h <= 0) continue
      const y = -h - cam
      ctx.fillStyle = 'rgba(244,241,228,0.12)'
      ctx.fillRect(0, y, 10, 1)
      text(ctx, String(h / 10), 14, y, { size: 10, align: 'left', color: 'rgba(244,241,228,0.25)', mono: true })
    }
    for (const pad of s.pads) {
      const y = pad.y - cam
      if (y < -30 || y > H + 30) continue
      drawPad(ctx, pad, y)
    }
    const px = s.x
    const py = s.y - cam
    drawBouncer(ctx, s, px, py, s.dead)
    if (px < BOUND_HALF + 8) drawBouncer(ctx, s, px + W, py, s.dead)
    if (px > W - BOUND_HALF - 8) drawBouncer(ctx, s, px - W, py, s.dead)
    f.particles.draw(ctx)
    f.popups.draw(ctx)
    f.shake.restore(ctx)
    text(ctx, String(s.score), 16, 24, { size: 22, align: 'left', weight: 800, color: 'rgba(244,241,228,0.9)' })
  }

  const glow = useAfterglow(phase, 1400)
  useLoop(update, render, phase === 'playing' || glow)

  const begin = () => {
    game.current = freshBound((Date.now() % 100000) + 1)
    fx.current.particles.clear()
    fx.current.popups.clear()
    fx.current.milestone = 0
    deadCam.current = 0
    touch.current.clear()
    setScore(0)
    setPhase('playing')
  }

  const press = (event: PointerEvent<HTMLCanvasElement>) => {
    if (phaseRef.current !== 'playing') return
    event.currentTarget.setPointerCapture(event.pointerId)
    const p = pointerAt(event, event.currentTarget, W, H)
    touch.current.set(event.pointerId, p.x < W / 2 ? -1 : 1)
  }
  const release = (event: PointerEvent<HTMLCanvasElement>) => {
    touch.current.delete(event.pointerId)
  }

  return (
    <GameShell
      id="bound"
      title="Sky Bounce"
      lede="Bounce ever higher. Moving pads slide, brown pads crumble, white pads vanish after one bounce, and springs launch you."
      phase={phase}
      score={score}
      hud={[{ label: 'Height', value: score, tone: 'accent' }]}
      onStart={begin}
      onRestart={begin}
      onPause={() => {
        touch.current.clear()
        setPhase('paused')
      }}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          You bounce on your own; just steer. Walk off one side to come back on the other. Teal and purple pads are
          safe, brown ones break under you.
        </p>
      }
      help={[
        ['← → A D', 'steer'],
        ['Hold left / right half', 'steer on a phone'],
      ]}
      overTitle="Fell off"
      message={`You climbed to ${score}.`}
      toolbar={
        canTilt ? (
          <Segmented
            label="Steering"
            value={steerMode}
            onChange={chooseSteer}
            options={[
              { value: 'touch', label: 'Touch' },
              { value: 'tilt', label: 'Tilt phone' },
            ]}
          />
        ) : undefined
      }
      stageWidth={W}
      stageHeight={H}
      maxWidth={400}
      pad={
        <TouchPad>
          <DPad input={input} dirs={['left', 'right']} />
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`Sky Bounce. Height ${score}.`}
        onPointerDown={press}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      />
    </GameShell>
  )
}
