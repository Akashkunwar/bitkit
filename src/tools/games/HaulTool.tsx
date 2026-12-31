import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import {
  ANCHORS,
  freshHaul,
  haulGround,
  haulMeters,
  haulScore,
  HAUL_H,
  HAUL_W,
  HEAD,
  HEAD_R,
  PX_PER_M,
  START_X,
  stepHaul,
  WHEEL_R,
  type Haul,
} from '../../lib/games/haul'
import {
  buzz,
  fillRound,
  GameShell,
  PadButton,
  PAL,
  Particles,
  Popups,
  sfx,
  Shake,
  text,
  useAfterglow,
  useCanvas,
  useInput,
  useLoop,
  useSetting,
  type Phase,
} from './engine'
import { banner, Camera } from './ioArt'

const W = HAUL_W
const H = HAUL_H

function ridge(x: number, seed: number) {
  return Math.sin(x * 0.004 + seed) * 30 + Math.sin(x * 0.011 + seed * 2) * 14 + Math.sin(x * 0.0023 + seed * 3) * 40
}

function drawBackdrop(ctx: CanvasRenderingContext2D, camX: number, camY: number) {
  const sky = ctx.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#1d2a48')
  sky.addColorStop(0.55, '#5a6f96')
  sky.addColorStop(1, '#e3a77c')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, W, H)
  // Clouds drift slowly with the camera.
  ctx.fillStyle = 'rgba(255,255,255,0.12)'
  for (let i = 0; i < 6; i += 1) {
    const span = W + 240
    const x = ((((i * 197 - camX * 0.08) % span) + span) % span) - 120
    const y = 40 + ((i * 53) % 70)
    ctx.beginPath()
    ctx.ellipse(x, y, 46, 11, 0, 0, Math.PI * 2)
    ctx.ellipse(x + 26, y - 7, 28, 10, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  const layers: Array<[number, number, string, number]> = [
    [0.12, H * 0.5, '#33405e', 1],
    [0.3, H * 0.62, '#2a3a3c', 2.4],
  ]
  for (const [speed, base, color, seed] of layers) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, H)
    const lift = -camY * speed * 0.3
    for (let x = 0; x <= W; x += 8) ctx.lineTo(x, base + lift - ridge(x + camX * speed, seed))
    ctx.lineTo(W, H)
    ctx.closePath()
    ctx.fill()
  }
}

function drawGround(ctx: CanvasRenderingContext2D, cam: Camera) {
  const view = cam.view(20)
  const step = 6
  const start = Math.floor(view.left / step) * step
  ctx.beginPath()
  ctx.moveTo(start, view.bottom + 400)
  for (let x = start; x <= view.right + step; x += step) ctx.lineTo(x, haulGround(x))
  ctx.lineTo(view.right + step, view.bottom + 400)
  ctx.closePath()
  const dirt = ctx.createLinearGradient(0, view.top, 0, view.bottom)
  dirt.addColorStop(0, '#7a5434')
  dirt.addColorStop(1, '#3a2617')
  ctx.fillStyle = dirt
  ctx.fill()
  // Pebbles, fixed to the world.
  ctx.fillStyle = 'rgba(0,0,0,0.18)'
  for (let x = Math.floor(view.left / 37) * 37; x < view.right; x += 37) {
    const h = (Math.sin(x * 12.9898) * 43758.5453) % 1
    const depth = 18 + Math.abs(h) * 70
    ctx.beginPath()
    ctx.ellipse(x + h * 10, haulGround(x) + depth, 4 + Math.abs(h) * 4, 2.5, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let x = start; x <= view.right + step; x += step) {
    if (x === start) ctx.moveTo(x, haulGround(x) + 3)
    else ctx.lineTo(x, haulGround(x) + 3)
  }
  ctx.strokeStyle = '#3f7d2e'
  ctx.lineWidth = 9
  ctx.stroke()
  ctx.beginPath()
  for (let x = start; x <= view.right + step; x += step) {
    if (x === start) ctx.moveTo(x, haulGround(x))
    else ctx.lineTo(x, haulGround(x))
  }
  ctx.strokeStyle = '#7cc24a'
  ctx.lineWidth = 3
  ctx.stroke()
}

function drawMarker(ctx: CanvasRenderingContext2D, x: number, label: string, color: string) {
  const y = haulGround(x)
  ctx.fillStyle = '#d8d4c6'
  ctx.fillRect(x - 1.5, y - 46, 3, 46)
  fillRound(ctx, x - 24, y - 60, 48, 18, 5, color)
  text(ctx, label, x, y - 51, { size: 10, color: PAL.bg, weight: 800 })
}

function drawCoin(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  const squash = Math.abs(Math.cos(t * 0.06 + x * 0.01))
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(Math.max(0.2, squash), 1)
  ctx.fillStyle = '#b8860b'
  ctx.beginPath()
  ctx.arc(0, 0, 8, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = PAL.yellow
  ctx.beginPath()
  ctx.arc(0, 0, 6.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#e0a800'
  ctx.fillRect(-1.2, -3.5, 2.4, 7)
  ctx.restore()
}

function drawCan(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  const bob = Math.sin(t * 0.08) * 2
  ctx.save()
  ctx.translate(x, y + bob)
  ctx.fillStyle = 'rgba(255,107,91,0.2)'
  ctx.beginPath()
  ctx.arc(0, 0, 17, 0, Math.PI * 2)
  ctx.fill()
  fillRound(ctx, -9, -11, 18, 22, 3, '#d8392b')
  fillRound(ctx, -6, -15, 8, 5, 2, '#9b261c')
  ctx.strokeStyle = '#f4f1e4'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(-5, -5)
  ctx.lineTo(5, 7)
  ctx.moveTo(5, -5)
  ctx.lineTo(-5, 7)
  ctx.stroke()
  ctx.restore()
}

function drawWheel(ctx: CanvasRenderingContext2D, x: number, y: number, spin: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(spin)
  ctx.fillStyle = '#16171a'
  ctx.beginPath()
  ctx.arc(0, 0, WHEEL_R, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#2b2d31'
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2
    ctx.fillRect(Math.cos(a) * (WHEEL_R - 2) - 1.5, Math.sin(a) * (WHEEL_R - 2) - 1.5, 3, 3)
  }
  ctx.fillStyle = '#c9cbc4'
  ctx.beginPath()
  ctx.arc(0, 0, 6.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#6d7066'
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2
    ctx.moveTo(0, 0)
    ctx.lineTo(Math.cos(a) * 6, Math.sin(a) * 6)
  }
  ctx.stroke()
  ctx.restore()
}

function drawCar(ctx: CanvasRenderingContext2D, s: Haul, braking: boolean) {
  const car = s.car
  const cos = Math.cos(car.a)
  const sin = Math.sin(car.a)
  // Suspension struts first, behind the body.
  ctx.strokeStyle = '#8d8f93'
  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  s.wheels.forEach((wheel, i) => {
    const [ax, ay] = ANCHORS[i]
    ctx.beginPath()
    ctx.moveTo(car.x + ax * cos - ay * sin, car.y + ax * sin + ay * cos)
    ctx.lineTo(wheel.x, wheel.y)
    ctx.stroke()
  })
  ctx.save()
  ctx.translate(car.x, car.y)
  ctx.rotate(car.a)
  // Roll cage.
  ctx.strokeStyle = '#2b2e24'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(-18, -5)
  ctx.lineTo(-14, -24)
  ctx.lineTo(10, -23)
  ctx.lineTo(18, -5)
  ctx.stroke()
  // Driver.
  fillRound(ctx, -10, -19, 11, 15, 4, '#3b5bdb')
  ctx.strokeStyle = '#3b5bdb'
  ctx.lineWidth = 3.5
  ctx.beginPath()
  ctx.moveTo(-2, -14)
  ctx.lineTo(9, -10)
  ctx.stroke()
  ctx.fillStyle = '#f1c27d'
  ctx.beginPath()
  ctx.arc(HEAD[0], HEAD[1], HEAD_R, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = PAL.red
  ctx.beginPath()
  ctx.arc(HEAD[0], HEAD[1] - 1, HEAD_R + 0.5, Math.PI * 1.05, Math.PI * 2.1)
  ctx.fill()
  ctx.fillStyle = '#1b1b1b'
  ctx.fillRect(HEAD[0] + 3, HEAD[1] - 1, 2, 2)
  ctx.strokeStyle = '#1b1b1b'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(10, -14)
  ctx.lineTo(13, -6)
  ctx.stroke()
  // Body.
  ctx.fillStyle = PAL.limeDeep
  ctx.beginPath()
  ctx.moveTo(-36, -6)
  ctx.lineTo(16, -6)
  ctx.lineTo(24, -11)
  ctx.lineTo(36, -9)
  ctx.lineTo(37, 4)
  ctx.lineTo(33, 10)
  ctx.lineTo(-34, 10)
  ctx.lineTo(-37, 2)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = PAL.lime
  ctx.beginPath()
  ctx.moveTo(-36, -6)
  ctx.lineTo(16, -6)
  ctx.lineTo(24, -11)
  ctx.lineTo(36, -9)
  ctx.lineTo(36, -1)
  ctx.lineTo(-36, -1)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = 'rgba(0,0,0,0.25)'
  ctx.fillRect(-36, 6, 70, 4)
  fillRound(ctx, 32, -7, 4, 5, 1.5, '#fff6c8')
  fillRound(ctx, -38, -4, 3, 5, 1, braking ? '#ff3b30' : '#8a1f18')
  ctx.restore()
  s.wheels.forEach((wheel) => drawWheel(ctx, wheel.x, wheel.y, wheel.spin))
}

function centre(s: Haul) {
  const x = s.car.x + 150 + Math.max(-80, Math.min(120, s.car.vx * 0.25))
  return { x, y: Math.min(s.car.y, haulGround(s.car.x + 120)) - 30 }
}

export default function HaulTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ meters: 0, coins: 0, score: 0 })
  const [farthest, setFarthest] = useSetting<number>('haul', 'farthest', 0)
  const [reason, setReason] = useState<Haul['reason']>('')
  const [first] = useState(() => {
    const state = freshHaul()
    const camera = new Camera(W, H)
    const c = centre(state)
    camera.snap(c.x, c.y, 1)
    return { state, camera }
  })
  const run = useRef<Haul>(first.state)
  const cam = useRef(first.camera)
  const fx = useRef({ particles: new Particles(), popups: new Popups(), shake: new Shake(), t: 0, marker: 0 })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const { ref, get } = useCanvas(W, H)
  const input = useInput(undefined, phase === 'playing')
  const touches = useRef(new Map<number, string>())

  const snapCamera = () => {
    const c = centre(run.current)
    cam.current.snap(c.x, c.y, 1)
  }

  const update = () => {
    const s = run.current
    const { particles, popups, shake } = fx.current
    fx.current.t += 1
    particles.step()
    popups.step()
    shake.step()
    const c = centre(s)
    const speed = Math.hypot(s.car.vx, s.car.vy)
    cam.current.follow(c.x, c.y, 1 - Math.min(0.18, speed / 3000), 0.1, 0.03)
    if (fx.current.marker > 0) fx.current.marker -= 1
    if (phaseRef.current !== 'playing') return
    const keys = input.current
    const gas = keys.down('right') || keys.down('up')
    const brake = keys.down('left') || keys.down('down')
    stepHaul(s, { gas, brake })
    for (const event of s.events) {
      switch (event.type) {
        case 'coin':
          sfx('coin', 1 + Math.random() * 0.1)
          particles.burst(event.x, event.y, { color: [PAL.yellow, '#fff1a8'], count: 8, speed: 2, gravity: 0 })
          break
        case 'fuel':
          sfx('power')
          particles.burst(event.x, event.y, {
            color: [PAL.red, PAL.orange, PAL.ink],
            count: 18,
            speed: 2.6,
            gravity: 0,
          })
          popups.add(event.x, event.y - 20, 'Fuel full', PAL.lime, 14)
          break
        case 'land':
          if (event.force > 260) {
            sfx('drop', 0.8)
            shake.add(Math.min(6, event.force / 120))
            for (const wheel of s.wheels)
              particles.burst(wheel.x, wheel.y + WHEEL_R, { color: ['#9b7653', '#c2a07a'], count: 6, speed: 1.6 })
          }
          break
        case 'flip':
          sfx('level')
          popups.add(
            s.car.x,
            s.car.y - 50,
            `${event.count > 1 ? `${event.count}× flip` : 'Flip'} +${event.bonus}`,
            PAL.lime,
            16,
          )
          break
        case 'air':
          sfx('score')
          popups.add(s.car.x, s.car.y - 34, `Air time +${event.bonus}`, PAL.cyan, 13)
          break
        case 'marker':
          sfx('blip', 1.3)
          fx.current.marker = 90
          break
        case 'skid':
          particles.burst(event.x, event.y, {
            color: ['#9b7653', '#b58e66'],
            count: 2,
            speed: 1.1,
            life: 22,
            gravity: -0.02,
          })
          break
        case 'empty':
          sfx('error')
          break
        case 'crash':
          sfx('boom')
          buzz(80)
          shake.add(12)
          particles.burst(s.car.x, s.car.y - 20, { color: [PAL.orange, PAL.yellow, PAL.ink], count: 36, speed: 4 })
          break
      }
    }
    if (s.dead) {
      if (s.reason === 'fuel') sfx('lose')
      const meters = haulMeters(s)
      if (meters > farthest) setFarthest(meters)
      setReason(s.reason)
      setHud({ meters, coins: s.coins, score: haulScore(s) })
      setPhase('over')
      return
    }
    if (s.frame % 6 === 0) {
      const next = { meters: haulMeters(s), coins: s.coins, score: haulScore(s) }
      setHud((prev) => (prev.meters === next.meters && prev.score === next.score ? prev : next))
    }
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const s = run.current
    const camera = cam.current
    const { particles, popups, shake } = fx.current
    shake.apply(ctx)
    drawBackdrop(ctx, camera.x, camera.y)
    camera.apply(ctx)
    drawGround(ctx, camera)
    const view = camera.view(80)
    const step = 100 * PX_PER_M
    for (let x = Math.ceil((view.left - START_X) / step) * step + START_X; x < view.right; x += step) {
      if (x > START_X) drawMarker(ctx, x, `${Math.round((x - START_X) / PX_PER_M)} m`, PAL.ink)
    }
    if (farthest > 0) {
      const bx = START_X + farthest * PX_PER_M
      if (bx > view.left && bx < view.right) drawMarker(ctx, bx, 'Best', PAL.lime)
    }
    for (const item of s.items) {
      if (item.taken || item.x < view.left || item.x > view.right) continue
      if (item.kind === 'coin') drawCoin(ctx, item.x, item.y, fx.current.t)
      else drawCan(ctx, item.x, item.y, fx.current.t)
    }
    drawCar(ctx, s, input.current.down('left') || input.current.down('down'))
    particles.draw(ctx)
    popups.draw(ctx)
    ctx.restore()
    shake.restore(ctx)

    // Fuel gauge and distance.
    fillRound(ctx, 12, 12, 150, 30, 8, 'rgba(10,12,8,0.62)')
    const low = s.fuel < 22
    const blink = low && Math.floor(fx.current.t / 15) % 2 === 0
    fillRound(ctx, 20, 19, 12, 16, 2, blink ? PAL.ink : PAL.red)
    fillRound(ctx, 40, 23, 112, 8, 4, 'rgba(255,255,255,0.12)')
    const fuelColor = s.fuel > 50 ? PAL.lime : s.fuel > 22 ? PAL.yellow : PAL.red
    if (s.fuel > 0) fillRound(ctx, 40, 23, (112 * s.fuel) / 100, 8, 4, fuelColor)
    const meters = haulMeters(s)
    fillRound(ctx, W / 2 - 52, 12, 104, 30, 8, 'rgba(10,12,8,0.62)')
    text(ctx, `${meters} m`, W / 2, 28, { size: 16, color: PAL.ink, weight: 900, mono: true })
    fillRound(ctx, W - 92, 12, 80, 30, 8, 'rgba(10,12,8,0.62)')
    drawCoin(ctx, W - 76, 27, 0)
    text(ctx, String(s.coins), W - 22, 28, { size: 14, color: PAL.yellow, weight: 800, align: 'right', mono: true })
    if (phaseRef.current === 'playing') {
      if (s.fuel <= 0) banner(ctx, 'Out of fuel', W / 2, H * 0.3, 1, 18)
      else if (low) banner(ctx, 'Low fuel', W / 2, H * 0.3, blink ? 1 : 0.6, 15)
      else if (fx.current.marker > 0)
        banner(ctx, `${Math.floor(meters / 100) * 100} m`, W / 2, H * 0.3, fx.current.marker / 40, 20)
    }
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const restart = () => {
    run.current = freshHaul((Date.now() % 9973) + 1)
    fx.current.particles.clear()
    fx.current.popups.clear()
    snapCamera()
    setHud({ meters: 0, coins: 0, score: 0 })
    setPhase('playing')
  }

  // Each half of the stage is a pedal on a touch screen.
  const pedal = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (phase !== 'playing' || event.pointerType === 'mouse') return
    const box = event.currentTarget.getBoundingClientRect()
    const name = event.clientX - box.left < box.width / 2 ? 'left' : 'right'
    event.currentTarget.setPointerCapture(event.pointerId)
    touches.current.set(event.pointerId, name)
    input.current.press(name)
  }
  const lift = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const name = touches.current.get(event.pointerId)
    if (!name) return
    touches.current.delete(event.pointerId)
    if (![...touches.current.values()].includes(name)) input.current.release(name)
  }

  return (
    <GameShell
      id="haul"
      title="Hill Haul"
      lede="Drive a jeep as far as the hills allow. Ease off before the steep faces, keep the tank topped up with fuel cans, and do not land on your head."
      phase={phase}
      score={hud.score}
      hud={[
        { label: 'Score', value: hud.score, tone: 'accent' },
        { label: 'Distance', value: `${hud.meters} m` },
        { label: 'Coins', value: hud.coins },
      ]}
      onStart={() => setPhase('playing')}
      onRestart={restart}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Gas pulls the nose up and the brake pushes it down, on the ground and in the air. Grab the red cans before the
          tank runs dry. Every coin, long jump, and flip adds to your score.
        </p>
      }
      help={[
        ['→ / D', 'gas (tilts back in the air)'],
        ['← / A', 'brake and reverse (tilts forward)'],
        ['Touch', 'left half brakes, right half gas'],
      ]}
      overTitle={reason === 'fuel' ? 'Out of fuel' : 'Crashed'}
      message={
        <p>
          {reason === 'fuel' ? 'The tank ran dry' : 'The driver hit their head'} after {hud.meters} m with {hud.coins}{' '}
          coins.
        </p>
      }
      stageWidth={W}
      stageHeight={H}
      maxWidth={880}
      pad={
        <div className="io-pedals">
          <PadButton name="left" label="Brake" input={input} className="io-pedal" />
          <PadButton name="right" label="Gas" input={input} className="io-pedal is-gas" />
        </div>
      }
    >
      <canvas
        ref={ref}
        className="io-canvas"
        role="img"
        aria-label={`Hill Haul. ${hud.meters} metres, ${hud.coins} coins.`}
        onPointerDown={pedal}
        onPointerUp={lift}
        onPointerCancel={lift}
      />
    </GameShell>
  )
}
