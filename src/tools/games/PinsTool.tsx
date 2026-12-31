import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import {
  BALL_R,
  flipperLine,
  freshPins,
  LANE_FLOOR,
  LANE_X,
  PINS_BUMPERS,
  PINS_DROPS,
  PINS_H,
  PINS_LANES,
  PINS_W,
  PINS_WALLS,
  SAVE_FRAMES,
  SLINGS,
  stepPins,
  type Flipper,
  type Pins,
} from '../../lib/games/pins'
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
  type Phase,
  usePrompt,
} from './engine'
import { banner } from './ioArt'
import { showNumber } from '../../lib/numberStyle'

const W = PINS_W
const H = PINS_H

const KEYS: Record<string, string> = {
  ArrowLeft: 'left',
  a: 'left',
  A: 'left',
  z: 'left',
  Z: 'left',
  ArrowRight: 'right',
  d: 'right',
  D: 'right',
  m: 'right',
  M: 'right',
  '/': 'right',
  ' ': 'action',
  ArrowDown: 'action',
  s: 'action',
  S: 'action',
  Enter: 'action',
}

function tablePath(ctx: CanvasRenderingContext2D) {
  ctx.beginPath()
  ctx.moveTo(12, 600)
  ctx.lineTo(12, 180)
  ctx.arc(180, 180, 168, Math.PI, Math.PI * 2)
  ctx.lineTo(348, 600)
  ctx.closePath()
}

/** The static artwork, drawn once into an offscreen canvas. */
function paintTable(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = PAL.bg
  ctx.fillRect(0, 0, W, H)
  tablePath(ctx)
  const felt = ctx.createLinearGradient(0, 0, 0, H)
  felt.addColorStop(0, '#1d2747')
  felt.addColorStop(0.6, '#141b33')
  felt.addColorStop(1, '#0e1222')
  ctx.fillStyle = felt
  ctx.fill()
  ctx.save()
  tablePath(ctx)
  ctx.clip()
  // Sunburst rays behind the bumpers.
  ctx.fillStyle = 'rgba(201,241,80,0.035)'
  for (let i = 0; i < 16; i += 2) {
    const a1 = (i / 16) * Math.PI * 2
    const a2 = ((i + 1) / 16) * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(165, 190)
    ctx.lineTo(165 + Math.cos(a1) * 400, 190 + Math.sin(a1) * 400)
    ctx.lineTo(165 + Math.cos(a2) * 400, 190 + Math.sin(a2) * 400)
    ctx.closePath()
    ctx.fill()
  }
  // Centre emblem.
  ctx.strokeStyle = 'rgba(201,241,80,0.18)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(165, 330, 46, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(165, 330, 38, 0, Math.PI * 2)
  ctx.stroke()
  text(ctx, 'BITKIT', 165, 326, { size: 16, color: 'rgba(201,241,80,0.5)', weight: 900 })
  text(ctx, 'PINBALL', 165, 343, { size: 8, color: 'rgba(244,241,228,0.35)', weight: 800 })
  // Guide arrows pointing up the table.
  for (const [x, y] of [
    [80, 300],
    [250, 360],
  ]) {
    ctx.fillStyle = 'rgba(244,241,228,0.07)'
    ctx.beginPath()
    ctx.moveTo(x, y - 16)
    ctx.lineTo(x + 10, y + 4)
    ctx.lineTo(x - 10, y + 4)
    ctx.closePath()
    ctx.fill()
  }
  // Plunger lane.
  ctx.fillStyle = 'rgba(0,0,0,0.25)'
  ctx.fillRect(LANE_X, 180, 348 - LANE_X, H)
  ctx.restore()
  // Rails.
  ctx.lineCap = 'round'
  for (const w of PINS_WALLS) {
    if (w.kind === 'sling') continue
    ctx.strokeStyle = w.kind === 'gate' ? '#7a7f8c' : '#a9afbd'
    ctx.lineWidth = Math.max(3, w.r * 2 + 1)
    ctx.beginPath()
    ctx.moveTo(w.ax, w.ay)
    ctx.lineTo(w.bx, w.by)
    ctx.stroke()
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'
  ctx.lineWidth = 1
  for (const w of PINS_WALLS) {
    if (w.kind) continue
    ctx.beginPath()
    ctx.moveTo(w.ax - 0.5, w.ay - 0.5)
    ctx.lineTo(w.bx - 0.5, w.by - 0.5)
    ctx.stroke()
  }
}

function drawFlipper(ctx: CanvasRenderingContext2D, f: Flipper) {
  const [ax, ay, bx, by] = flipperLine(f)
  const angle = Math.atan2(by - ay, bx - ax)
  ctx.save()
  ctx.translate(ax, ay)
  ctx.rotate(angle)
  const len = Math.hypot(bx - ax, by - ay)
  ctx.beginPath()
  ctx.arc(0, 0, 7.5, Math.PI / 2, (Math.PI * 3) / 2)
  ctx.lineTo(len, -4.5)
  ctx.arc(len, 0, 4.5, -Math.PI / 2, Math.PI / 2)
  ctx.closePath()
  ctx.fillStyle = PAL.ink
  ctx.fill()
  ctx.strokeStyle = PAL.red
  ctx.lineWidth = 2.5
  ctx.stroke()
  ctx.fillStyle = '#8d8f93'
  ctx.beginPath()
  ctx.arc(0, 0, 2.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

export default function PinsTool() {
  const say = usePrompt()
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ score: 0, ball: 1, mult: 1 })
  const run = useRef<Pins>(freshPins())
  const fx = useRef({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    note: { label: '', life: 0 },
    trail: [] as Array<{ x: number; y: number }>,
    table: null as HTMLCanvasElement | null,
    tableScale: 0,
    t: 0,
  })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const { ref, get } = useCanvas(W, H)
  const input = useInput(KEYS, phase === 'playing')
  const touches = useRef(new Map<number, string>())

  // M is a flipper while playing; keep it from also toggling the sound.
  useEffect(() => {
    if (phase !== 'playing') return
    const stop = (event: KeyboardEvent) => {
      if (event.key === 'm' || event.key === 'M') event.stopPropagation()
    }
    window.addEventListener('keydown', stop, true)
    return () => window.removeEventListener('keydown', stop, true)
  }, [phase])

  const note = (label: string) => {
    fx.current.note = { label, life: 100 }
  }

  const update = () => {
    const s = run.current
    const { particles, popups, shake } = fx.current
    fx.current.t += 1
    particles.step()
    popups.step()
    shake.step()
    if (fx.current.note.life > 0) fx.current.note.life -= 1
    if (phaseRef.current !== 'playing') return
    const keys = input.current
    stepPins(s, { left: keys.down('left'), right: keys.down('right'), plunge: keys.down('action') })
    const trail = fx.current.trail
    trail.push({ x: s.x, y: s.y })
    if (trail.length > 6) trail.shift()
    for (const event of s.events) {
      switch (event.type) {
        case 'bumper': {
          const b = PINS_BUMPERS[event.index]
          sfx('bounce', 1 + event.index * 0.12)
          particles.burst(b.x, b.y, { color: [PAL.yellow, PAL.red, PAL.ink], count: 10, speed: 2.6, gravity: 0 })
          popups.add(b.x, b.y - 26, `+${event.points}`, PAL.yellow, 12)
          shake.add(1.5)
          break
        }
        case 'sling':
          sfx('hit', 1.3)
          popups.add(event.side === 'left' ? 70 : 250, 420, `+${event.points}`, PAL.ink, 11)
          break
        case 'drop': {
          const t = PINS_DROPS[event.index]
          sfx('place', 1.2)
          particles.burst(t.x, t.y, { color: [PAL.orange, PAL.yellow], count: 10, speed: 2 })
          popups.add(t.x - 24, t.y, `+${event.points}`, PAL.orange, 12)
          break
        }
        case 'bank':
          sfx('level')
          note(`Bank down · ${event.mult}× multiplier`)
          shake.add(3)
          break
        case 'lane': {
          const lane = PINS_LANES[event.index]
          sfx('coin', 1 + event.index * 0.15)
          popups.add(lane.x, lane.y + 26, `+${event.points}`, PAL.lime, 11)
          break
        }
        case 'lanes':
          sfx('power')
          note(`Lanes complete · ${event.mult}× multiplier`)
          break
        case 'flip':
          sfx('flip', event.side === 'left' ? 0.95 : 1.05)
          break
        case 'launch':
          sfx('whoosh', 0.8 + event.power * 0.4)
          break
        case 'wall':
          if (event.speed > 5) sfx('tick', 0.8)
          break
        case 'save':
          sfx('score')
          note('Ball saved')
          break
        case 'drain':
          sfx('lose')
          buzz(40)
          shake.add(6)
          note(event.left === 1 ? 'Last ball' : `${event.left} balls left`)
          break
        case 'over':
          sfx('lose')
          shake.add(8)
          break
      }
    }
    if (s.dead) {
      setHud({ score: s.score, ball: 3, mult: s.mult })
      setPhase('over')
      return
    }
    const ball = 4 - s.balls
    setHud((prev) =>
      prev.score === s.score && prev.ball === ball && prev.mult === s.mult
        ? prev
        : { score: s.score, ball, mult: s.mult },
    )
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const s = run.current
    const { particles, popups, shake } = fx.current
    // Repainted when the stage is shown at a new size, so the table stays sharp.
    const scale = ctx.getTransform().a
    if (!fx.current.table || fx.current.tableScale !== scale) {
      const off = document.createElement('canvas')
      off.width = Math.round(W * scale)
      off.height = Math.round(H * scale)
      const octx = off.getContext('2d')
      if (octx) {
        octx.scale(scale, scale)
        paintTable(octx)
        fx.current.table = off
        fx.current.tableScale = scale
      }
    }
    shake.apply(ctx)
    if (fx.current.table) ctx.drawImage(fx.current.table, 0, 0, W, H)
    else paintTable(ctx)
    const t = fx.current.t

    // Inserts: lanes, multipliers, ball save.
    PINS_LANES.forEach((lane, i) => {
      const lit = s.lanes[i]
      ctx.fillStyle = lit ? PAL.lime : 'rgba(201,241,80,0.15)'
      ctx.beginPath()
      ctx.arc(lane.x, lane.y + 26, 5, 0, Math.PI * 2)
      ctx.fill()
      if (lit) {
        ctx.fillStyle = 'rgba(201,241,80,0.25)'
        ctx.beginPath()
        ctx.arc(lane.x, lane.y + 26, 10, 0, Math.PI * 2)
        ctx.fill()
      }
    })
    for (let m = 2; m <= 5; m += 1) {
      const x = 165 + (m - 3.5) * 30
      const lit = s.mult >= m
      fillRound(ctx, x - 12, 418, 24, 16, 8, lit ? PAL.orange : 'rgba(255,159,67,0.14)')
      text(ctx, `${m}×`, x, 426.5, { size: 9, color: lit ? PAL.bg : 'rgba(255,159,67,0.5)', weight: 900 })
    }
    const saving = s.save > 0 && (s.save > 120 || Math.floor(t / 8) % 2 === 0)
    fillRound(ctx, 145, 448, 40, 16, 8, saving || s.ready ? PAL.teal : 'rgba(45,212,191,0.12)')
    text(ctx, 'SAVE', 165, 456.5, { size: 8, color: saving || s.ready ? PAL.bg : 'rgba(45,212,191,0.5)', weight: 900 })

    // Slingshots.
    ;(['left', 'right'] as const).forEach((side, i) => {
      const pts = SLINGS[side]
      ctx.beginPath()
      ctx.moveTo(pts[0][0], pts[0][1])
      ctx.lineTo(pts[1][0], pts[1][1])
      ctx.lineTo(pts[2][0], pts[2][1])
      ctx.closePath()
      ctx.fillStyle = s.glow.slings[i] ? 'rgba(201,241,80,0.55)' : 'rgba(201,241,80,0.12)'
      ctx.fill()
      ctx.strokeStyle = PAL.ink
      ctx.lineWidth = 5
      ctx.lineJoin = 'round'
      ctx.stroke()
    })

    // Drop targets.
    PINS_DROPS.forEach((d, i) => {
      if (s.drops[i]) {
        fillRound(ctx, d.x - 4, d.y - d.h / 2, 8, d.h, 3, PAL.orange)
        ctx.fillStyle = 'rgba(255,255,255,0.5)'
        ctx.fillRect(d.x - 3, d.y - d.h / 2 + 2, 2, d.h - 4)
      } else fillRound(ctx, d.x - 4, d.y - d.h / 2 + d.h * 0.35, 8, d.h * 0.3, 2, 'rgba(255,159,67,0.25)')
    })

    // Pop bumpers.
    PINS_BUMPERS.forEach((b, i) => {
      const lit = s.glow.bumpers[i]
      if (lit) {
        ctx.fillStyle = `rgba(255,213,74,${lit / 22})`
        ctx.beginPath()
        ctx.arc(b.x, b.y, b.r + 10, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.fillStyle = '#2a0f0c'
      ctx.beginPath()
      ctx.arc(b.x + 1.5, b.y + 2.5, b.r, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = lit ? PAL.yellow : '#e8e3d3'
      ctx.beginPath()
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
      ctx.fill()
      const cap = ctx.createRadialGradient(b.x - 4, b.y - 5, 2, b.x, b.y, b.r - 4)
      cap.addColorStop(0, lit ? '#fff2b3' : '#ff8f80')
      cap.addColorStop(1, lit ? PAL.orange : '#c2321f')
      ctx.fillStyle = cap
      ctx.beginPath()
      ctx.arc(b.x, b.y, b.r - 4, 0, Math.PI * 2)
      ctx.fill()
      text(ctx, '100', b.x, b.y + 0.5, { size: 8, color: PAL.ink, weight: 900 })
    })

    // Plunger spring and knob.
    const pull = s.ready ? s.pull : 0
    const top = LANE_FLOOR + pull * 16
    ctx.strokeStyle = '#a9afbd'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    const coils = 6
    for (let i = 0; i <= coils; i += 1) {
      const y = top + 4 + ((H - top - 4) * i) / coils
      ctx.lineTo(i % 2 ? 340 : 326, y)
    }
    ctx.stroke()
    fillRound(ctx, 322, top, 22, 6, 2, PAL.red)
    if (s.ready && phaseRef.current === 'playing') {
      fillRound(ctx, 352, 600 - 90, 5, 90, 2.5, 'rgba(255,255,255,0.1)')
      if (pull > 0) fillRound(ctx, 352, 600 - 90 * pull, 5, 90 * pull, 2.5, pull > 0.85 ? PAL.red : PAL.lime)
    }

    drawFlipper(ctx, s.flippers[0])
    drawFlipper(ctx, s.flippers[1])

    // Ball, with a faint trail when it is moving fast.
    const by = s.y + (s.ready ? pull * 16 : 0)
    if (!s.dead) {
      const speed = Math.hypot(s.vx, s.vy)
      if (speed > 7)
        fx.current.trail.forEach((p, i) => {
          ctx.fillStyle = `rgba(201,241,80,${(i / 6) * 0.18})`
          ctx.beginPath()
          ctx.arc(p.x, p.y, BALL_R * (0.5 + i / 12), 0, Math.PI * 2)
          ctx.fill()
        })
      ctx.fillStyle = 'rgba(0,0,0,0.35)'
      ctx.beginPath()
      ctx.arc(s.x + 2.5, by + 3.5, BALL_R, 0, Math.PI * 2)
      ctx.fill()
      const chrome = ctx.createRadialGradient(s.x - 3, by - 3, 1, s.x, by, BALL_R)
      chrome.addColorStop(0, '#ffffff')
      chrome.addColorStop(0.45, '#c9cdd6')
      chrome.addColorStop(1, '#5b606b')
      ctx.fillStyle = chrome
      ctx.beginPath()
      ctx.arc(s.x, by, BALL_R, 0, Math.PI * 2)
      ctx.fill()
    }

    particles.draw(ctx)
    popups.draw(ctx)
    shake.restore(ctx)

    if (phaseRef.current === 'playing') {
      if (fx.current.note.life > 0) banner(ctx, fx.current.note.label, 165, 390, fx.current.note.life / 30, 13)
      else if (s.ready)
        banner(
          ctx,
          s.pull > 0
            ? say(['Let go to launch', 'छोड़ने के लिए उँगली हटाएँ'], ['Let go to launch', 'छोड़ने के लिए हाथ हटाएँ'])
            : say(
                ['Hold Launch to pull the plunger', 'स्प्रिंग खींचने के लिए Launch दबाए रखें'],
                ['Hold Space to pull the plunger', 'स्प्रिंग खींचने के लिए Space दबाए रखें'],
              ),
          165,
          390,
          1,
          11,
        )
    }
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const restart = () => {
    run.current = freshPins()
    fx.current.particles.clear()
    fx.current.popups.clear()
    fx.current.note = { label: '', life: 0 }
    setHud({ score: 0, ball: 1, mult: 1 })
    setPhase('playing')
  }

  // Touch: the left half flips left, the right half flips right, and the
  // lane itself pulls the plunger.
  const press = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (phase !== 'playing' || event.pointerType === 'mouse') return
    const box = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - box.left) / box.width) * W
    const name = run.current.ready && x > LANE_X - 20 ? 'action' : x < W / 2 ? 'left' : 'right'
    event.currentTarget.setPointerCapture(event.pointerId)
    touches.current.set(event.pointerId, name)
    input.current.press(name)
  }
  const release = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const name = touches.current.get(event.pointerId)
    if (!name) return
    touches.current.delete(event.pointerId)
    if (![...touches.current.values()].includes(name)) input.current.release(name)
  }

  return (
    <GameShell
      id="pins"
      title="Pinball"
      lede="Three balls, two flippers, and a table of bumpers, slingshots, lanes and drop targets. Light the lanes and knock down the bank to raise the multiplier."
      phase={phase}
      score={hud.score}
      hud={[
        { label: 'Score', value: showNumber(hud.score), tone: 'accent' },
        { label: 'Ball', value: `${Math.min(3, hud.ball)}/3` },
        { label: 'Multiplier', value: `${hud.mult}×` },
      ]}
      formatScore={(value) => showNumber(value)}
      onStart={() => setPhase('playing')}
      onRestart={restart}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Hold the plunger and let go to launch. Light all three top lanes or drop all three orange targets to raise the
          multiplier, up to 5×. A ball lost in the first {SAVE_FRAMES / 60} seconds comes back.
        </p>
      }
      help={[
        ['Z / ←', 'left flipper'],
        ['M / →', 'right flipper'],
        ['Space / ↓', 'hold, then release to launch'],
        ['Touch', 'tap the left or right half'],
      ]}
      overTitle="Game over"
      message={<p>All three balls drained.</p>}
      stageWidth={W}
      stageHeight={H}
      maxWidth={420}
      pad={
        <div className="io-flippers">
          <PadButton name="left" label="Left flipper" input={input} className="io-flip">
            Left
          </PadButton>
          <PadButton name="action" label="Launch" input={input} className="io-launch">
            Launch
          </PadButton>
          <PadButton name="right" label="Right flipper" input={input} className="io-flip">
            Right
          </PadButton>
        </div>
      }
    >
      <canvas
        ref={ref}
        className="io-canvas"
        role="img"
        aria-label={`Pinball table. Score ${hud.score}, ball ${Math.min(3, hud.ball)} of 3.`}
        onPointerDown={press}
        onPointerUp={release}
        onPointerCancel={release}
      />
    </GameShell>
  )
}
