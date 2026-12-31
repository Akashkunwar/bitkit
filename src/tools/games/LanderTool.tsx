import { useEffect, useRef, useState } from 'react'
import { RotateCcw, RotateCw } from 'lucide-react'
import {
  altitude,
  freshLander,
  LAND_H,
  LAND_W,
  landingChecks,
  landingScore,
  retryLander,
  SAFE,
  SPEED_UNIT,
  stepLander,
  type Lander,
} from '../../lib/games/lander'
import { limb, vgrad } from './actionArt'
import {
  circle,
  fillRound,
  GameShell,
  PadActions,
  PadButton,
  PAL,
  Particles,
  Popups,
  prefersReducedMotion,
  Shake,
  StageFlash,
  sfx,
  stars,
  text,
  TouchPad,
  useAfterglow,
  useCanvas,
  useInput,
  useLoop,
  type Phase,
} from './engine'

const W = LAND_W
const H = LAND_H
const LIVES = 3
const KEYS: Record<string, string> = {
  ArrowLeft: 'left',
  a: 'left',
  A: 'left',
  ArrowRight: 'right',
  d: 'right',
  D: 'right',
  ArrowUp: 'thrust',
  w: 'thrust',
  W: 'thrust',
  ' ': 'thrust',
}

type Run = { ship: Lander; score: number; lives: number; wait: number; seed: number }

function freshRun(): Run {
  const seed = (Date.now() % 100000) + 1
  return { ship: freshLander(1, seed), score: 0, lives: LIVES, wait: 0, seed }
}

function drawShip(ctx: CanvasRenderingContext2D, s: Lander, flicker: number) {
  ctx.save()
  ctx.translate(s.x, s.y)
  ctx.rotate(s.angle)
  ctx.scale(1.2, 1.2)
  if (s.thrusting) {
    const len = 14 + flicker * 10
    ctx.fillStyle = 'rgba(255,159,67,0.85)'
    ctx.beginPath()
    ctx.moveTo(-4.5, 9)
    ctx.lineTo(4.5, 9)
    ctx.lineTo(0, 9 + len)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = PAL.yellow
    ctx.beginPath()
    ctx.moveTo(-2.5, 9)
    ctx.lineTo(2.5, 9)
    ctx.lineTo(0, 9 + len * 0.55)
    ctx.closePath()
    ctx.fill()
  }
  // Legs and footpads.
  limb(ctx, -6, 3, -10, 12, 2, '#b8b4a2')
  limb(ctx, 6, 3, 10, 12, 2, '#b8b4a2')
  limb(ctx, -13, 12.5, -7, 12.5, 2.5, '#d6d3c4')
  limb(ctx, 7, 12.5, 13, 12.5, 2.5, '#d6d3c4')
  // Nozzle, gold descent stage, silver cabin.
  ctx.fillStyle = '#6f6d62'
  ctx.beginPath()
  ctx.moveTo(-3, 6)
  ctx.lineTo(3, 6)
  ctx.lineTo(4.5, 10)
  ctx.lineTo(-4.5, 10)
  ctx.closePath()
  ctx.fill()
  fillRound(ctx, -10, -1, 20, 8, 2, '#d1a23a')
  ctx.fillStyle = 'rgba(0,0,0,0.18)'
  ctx.fillRect(-10, 4, 20, 3)
  ctx.fillStyle = s.crashed ? PAL.red : '#dcd8c8'
  ctx.beginPath()
  ctx.moveTo(-6, -1)
  ctx.lineTo(-8, -6)
  ctx.lineTo(-5, -12)
  ctx.lineTo(5, -12)
  ctx.lineTo(8, -6)
  ctx.lineTo(6, -1)
  ctx.closePath()
  ctx.fill()
  fillRound(ctx, -3.5, -9, 7, 4.5, 1.5, '#1b2430')
  ctx.fillStyle = PAL.lime
  ctx.fillRect(-2.5, -8.5, 2, 1.5)
  limb(ctx, 3, -12, 5, -16, 1.2, '#b8b4a2')
  ctx.restore()
}

export default function LanderTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ score: 0, lives: LIVES, level: 1, note: '' })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const run = useRef<Run>(freshRun())
  const fx = useRef({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    frame: 0,
    flash: new StageFlash(),
  })
  const { ref, get } = useCanvas(W, H)
  const input = useInput(KEYS, phase === 'playing')
  /** Width the canvas is shown at, in CSS pixels. */
  const view = useRef(W)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      view.current = canvas.getBoundingClientRect().width || W
      if (phaseRef.current !== 'playing') render()
    })
    observer.observe(canvas)
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const sync = () => {
    const r = run.current
    setHud((h) =>
      h.score === r.score && h.lives === r.lives && h.level === r.ship.level
        ? h
        : { ...h, score: r.score, lives: r.lives, level: r.ship.level },
    )
  }

  const update = () => {
    const f = fx.current
    f.frame += 1
    f.particles.step()
    f.popups.step()
    f.shake.step()
    f.flash.step()
    if (phaseRef.current !== 'playing') return
    const r = run.current
    if (r.wait > 0) {
      r.wait -= 1
      if (r.wait === 0) {
        if (r.ship.landed) {
          r.ship = freshLander(r.ship.level + 1, r.seed + r.ship.level)
          sfx('start')
        } else if (r.lives > 0) {
          r.ship = retryLander(r.ship)
          sfx('start')
        } else {
          setHud((h) => ({ ...h, note: r.ship.reason }))
          setPhase('over')
        }
        input.current.clear()
        sync()
      }
      return
    }
    const inp = input.current
    const before = r.ship
    const s = stepLander(before, { left: inp.down('left'), right: inp.down('right'), thrust: inp.down('thrust') })
    r.ship = s
    if (s.thrusting) {
      const a = s.angle
      const nx = s.x - Math.sin(a) * 14
      const ny = s.y + Math.cos(a) * 14
      if (f.frame % 2 === 0 && !prefersReducedMotion()) {
        f.particles.list.push({
          x: nx,
          y: ny,
          vx: -Math.sin(a) * 2 + s.vx + (Math.random() - 0.5),
          vy: Math.cos(a) * 2 + s.vy + (Math.random() - 0.5),
          life: 22,
          max: 22,
          size: 3,
          color: Math.random() < 0.5 ? PAL.orange : PAL.yellow,
          gravity: 0,
        })
      }
      const alt = altitude(s)
      if (alt < 60 && f.frame % 3 === 0)
        f.particles.burst(nx, ny + alt, { color: '#8d8f80', count: 2, speed: 2.4, life: 26, gravity: -0.01 })
      if (f.frame % 9 === 0) sfx('whoosh', 0.6)
    }
    if (before.fuel > 0 && s.fuel === 0) {
      sfx('error')
      f.popups.add(s.x, s.y - 30, 'Out of fuel', PAL.red, 14)
    }
    if (s.landed) {
      const points = landingScore(s)
      r.score += points
      r.wait = 120
      sfx('win')
      f.flash.add(30)
      f.particles.burst(s.x, s.y, { color: [PAL.lime, PAL.yellow, PAL.white], count: 40, speed: 3.5, gravity: 0.04 })
      f.popups.add(s.x, s.y - 34, `+${points}`, PAL.lime, 22)
      if (s.vy < 0.45) f.popups.add(s.x, s.y - 58, 'Feather touch', PAL.yellow, 13)
    } else if (s.crashed) {
      r.lives -= 1
      r.wait = r.lives > 0 ? 120 : 70
      sfx('boom')
      f.shake.add(14)
      f.particles.burst(s.x, s.y, { color: [PAL.orange, PAL.yellow, PAL.red, '#ccc'], count: 60, speed: 5 })
    }
    sync()
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const r = run.current
    const s = r.ship
    const f = fx.current
    // On a phone the canvas is shown at about half size; k scales the readouts back up.
    const k = Math.min(2.2, Math.max(1, (W * 1.1) / Math.max(1, view.current)))
    const top = k > 1.25 ? 24 * k : 0
    f.shake.apply(ctx)
    vgrad(ctx, -20, -20, W + 40, H + 40, '#06080d', '#131826')
    stars(ctx, W, H * 0.8, 110)
    // Earth on the horizon.
    circle(ctx, W - 80, 70, 30, 'rgba(96,165,250,0.12)')
    circle(ctx, W - 80, 70, 22, '#2f6fb3')
    ctx.fillStyle = '#4c9a5a'
    ctx.beginPath()
    ctx.ellipse(W - 86, 64, 9, 6, 0.4, 0, Math.PI * 2)
    ctx.ellipse(W - 72, 80, 6, 4, -0.3, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(6,8,13,0.55)'
    ctx.beginPath()
    ctx.arc(W - 72, 70, 22, -Math.PI / 2, Math.PI / 2)
    ctx.fill()

    // Terrain.
    const ground = ctx.createLinearGradient(0, H * 0.4, 0, H)
    ground.addColorStop(0, '#3a3c34')
    ground.addColorStop(1, '#1a1b16')
    ctx.fillStyle = ground
    ctx.beginPath()
    ctx.moveTo(0, H)
    for (const p of s.terrain) ctx.lineTo(p.x, p.y)
    ctx.lineTo(W, H)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = '#8d8f80'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    s.terrain.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
    ctx.stroke()
    for (const pad of s.pads) {
      const on = s.pad === pad
      ctx.fillStyle = on ? PAL.lime : pad.mult === 5 ? PAL.yellow : PAL.lime
      ctx.fillRect(pad.x1, pad.y - 1, pad.x2 - pad.x1, 4)
      const blink = (f.frame >> 4) % 2 === 0
      circle(ctx, pad.x1 + 2, pad.y - 4, 2.5, blink ? PAL.red : '#5a2a24')
      circle(ctx, pad.x2 - 2, pad.y - 4, 2.5, blink ? '#5a2a24' : PAL.red)
      text(ctx, `×${pad.mult}`, (pad.x1 + pad.x2) / 2, pad.y + 15, {
        size: 13 * Math.min(k, 1.6),
        weight: 800,
        color: pad.mult === 5 ? PAL.yellow : PAL.lime,
      })
    }

    if (!s.crashed || r.wait > 100) drawShip(ctx, s, Math.random())
    f.particles.draw(ctx)
    f.popups.draw(ctx)
    f.shake.restore(ctx)
    f.flash.draw(ctx, W, H, '201,241,80', 0.12)

    if (s.y < -6) {
      ctx.fillStyle = PAL.ink
      ctx.beginPath()
      ctx.moveTo(s.x, top + 6)
      ctx.lineTo(s.x - 6 * k, top + 6 + 10 * k)
      ctx.lineTo(s.x + 6 * k, top + 6 + 10 * k)
      ctx.fill()
      text(ctx, `${Math.round(-s.y)}`, s.x, top + 16 + 14 * k, { size: 11 * k, color: PAL.dim })
    }

    // Instrument panel: live readings against the safe-landing limits.
    const checks = landingChecks(s)
    const alt = Math.max(0, Math.round(altitude(s)))
    const deg = Math.round((s.angle * 180) / Math.PI)
    const fuel = s.fuel / s.maxFuel
    const fuelColour = fuel < 0.2 ? PAL.red : fuel < 0.4 ? PAL.orange : PAL.lime
    const tone = (ok: boolean | null) => (ok === null ? PAL.ink : ok ? PAL.green : PAL.red)
    const readings: Array<[string, string, string, boolean | null]> = [
      ['Altitude', String(alt), '', null],
      ['Descent', String(Math.round(s.vy * SPEED_UNIT)), `≤${SAFE.descent * SPEED_UNIT}`, checks.descent],
      ['Drift', String(Math.round(Math.abs(s.vx) * SPEED_UNIT)), `≤${SAFE.drift * SPEED_UNIT}`, checks.drift],
      ['Tilt', `${Math.abs(deg)}°`, `≤${Math.round((SAFE.tilt * 180) / Math.PI)}°`, checks.tilt],
    ]
    // Small screens get one larger strip of readings along the top instead of the panel.
    if (top) {
      const h = top
      ctx.fillStyle = 'rgba(10,12,9,0.78)'
      ctx.fillRect(0, 0, W, h)
      const short = ['Alt', '↓', '↔', '∠']
      readings.forEach(([, value, , ok], i) => {
        const cx = (W / 4) * (i + 0.5)
        text(ctx, short[i], cx - 6 * k, h / 2 - 1, { size: 9 * k, align: 'right', color: PAL.dim, weight: 650 })
        text(ctx, value, cx - 2 * k, h / 2 - 1, { size: 11 * k, align: 'left', mono: true, color: tone(ok) })
      })
      ctx.fillStyle = 'rgba(244,241,228,0.1)'
      ctx.fillRect(0, h - 3 * k, W, 3 * k)
      ctx.fillStyle = fuelColour
      ctx.fillRect(0, h - 3 * k, W * fuel, 3 * k)
    } else {
      // The panel fades when the lander flies behind it.
      const behind = s.x > 0 && s.x < 196 && s.y < 140
      ctx.globalAlpha = behind ? 0.35 : 1
      fillRound(ctx, 10, 10, 168, 112, 8, 'rgba(10,12,9,0.72)')
      ctx.strokeStyle = 'rgba(244,241,228,0.12)'
      ctx.lineWidth = 1
      ctx.strokeRect(10.5, 10.5, 167, 111)
      readings.forEach(([label, value, limit, ok], i) => {
        const y = 26 + i * 20
        text(ctx, label, 20, y, { size: 11, align: 'left', color: PAL.dim, weight: 650 })
        text(ctx, value, 128, y, { size: 13, align: 'right', mono: true, color: tone(ok) })
        if (limit) text(ctx, limit, 168, y, { size: 10, align: 'right', mono: true, color: PAL.faint })
      })
      text(ctx, 'Fuel', 20, 106, { size: 11, align: 'left', color: PAL.dim, weight: 650 })
      fillRound(ctx, 58, 101, 110, 9, 4, 'rgba(244,241,228,0.1)')
      if (fuel > 0) fillRound(ctx, 58, 101, 110 * fuel, 9, 4, fuelColour)
      ctx.globalAlpha = 1
    }
    if (s.wind) {
      text(
        ctx,
        `Wind ${s.wind < 0 ? '←' : '→'} ${Math.round(Math.abs(s.wind) * 1000)}`,
        W - 14,
        k > 1.25 ? 34 * k : 24,
        {
          size: 11 * Math.min(k, 1.5),
          align: 'right',
          color: PAL.cyan,
        },
      )
    }
    const big = Math.min(k, 1.6)
    if (s.landed && r.wait > 0) {
      text(ctx, 'Touchdown', W / 2, 170, { size: 24 * big, weight: 800, color: PAL.lime })
      text(ctx, `×${s.pad?.mult ?? 1} pad · level ${s.level + 1} next`, W / 2, 170 + 30 * big, {
        size: 13 * big,
        color: PAL.ink,
      })
    } else if (s.crashed && r.wait > 0 && r.lives > 0) {
      text(ctx, 'Crashed', W / 2, 170, { size: 24 * big, weight: 800, color: PAL.red })
      text(ctx, s.reason, W / 2, 170 + 30 * big, { size: 13 * big, color: PAL.ink })
      text(ctx, `${r.lives} ${r.lives === 1 ? 'ship' : 'ships'} left`, W / 2, 170 + 52 * big, {
        size: 12 * big,
        color: PAL.dim,
      })
    }
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const begin = () => {
    run.current = freshRun()
    fx.current.particles.clear()
    fx.current.popups.clear()
    input.current.clear()
    setHud({ score: 0, lives: LIVES, level: 1, note: '' })
    setPhase('playing')
  }

  return (
    <GameShell
      id="lander"
      title="Moon Landing"
      lede="Rotate, burn, and set the module down on a pad. Narrow pads pay more; every level has less fuel and stronger gravity."
      phase={phase}
      score={hud.score}
      hud={[
        { label: 'Score', value: hud.score, tone: 'accent' },
        { label: 'Level', value: hud.level },
        { label: 'Ships', value: hud.lives, tone: hud.lives <= 1 ? 'danger' : undefined },
      ]}
      onStart={begin}
      onRestart={begin}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Touch down with both feet on a pad, upright, sinking no faster than 10 and drifting no faster than 6. The
          panel turns green when you are within limits.
        </p>
      }
      help={[
        ['↑ W Space', 'fire the engine'],
        ['← → A D', 'rotate'],
      ]}
      overTitle="Mission over"
      message={hud.note ? `${hud.note} You reached level ${hud.level}.` : `You reached level ${hud.level}.`}
      stageWidth={W}
      stageHeight={H}
      maxWidth={760}
      pad={
        <TouchPad>
          <div className="action-pad-row">
            <PadButton name="left" label="Rotate left" input={input}>
              <RotateCcw size={22} aria-hidden="true" />
            </PadButton>
            <PadButton name="right" label="Rotate right" input={input}>
              <RotateCw size={22} aria-hidden="true" />
            </PadButton>
          </div>
          <PadActions>
            <PadButton name="thrust" label="Thrust" input={input} className="action-pad-wide" />
          </PadActions>
        </TouchPad>
      }
    >
      <canvas ref={ref} role="img" aria-label={`Moon Landing, level ${hud.level}. Score ${hud.score}.`} />
    </GameShell>
  )
}
