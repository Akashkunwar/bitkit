import { useRef, useState } from 'react'
import {
  freshRunner,
  RUN_BODY_W,
  RUN_GROUND,
  RUN_H,
  RUN_W,
  RUN_X,
  runnerMetres,
  stepRunner,
  type Obstacle,
  type Runner,
} from '../../lib/games/runner'
import { eye, limb, mix, vgrad } from './actionArt'
import {
  circle,
  fillRound,
  GameShell,
  PadActions,
  PadButton,
  PAL,
  Particles,
  Popups,
  Shake,
  StageFlash,
  sfx,
  TouchPad,
  useAfterglow,
  useCanvas,
  useInput,
  useLoop,
  type Phase,
} from './engine'

const KEYS: Record<string, string> = {
  ' ': 'jump',
  ArrowUp: 'jump',
  w: 'jump',
  W: 'jump',
  ArrowDown: 'duck',
  s: 'duck',
  S: 'duck',
}

/** The stage is taller than the track scene: extra sky on top keeps it roomy on a phone held upright. */
const H = 400
const SKY = H - RUN_H

type Sky = { top: string; bottom: string; far: string; near: string; night: number }
const DAY: Sky = { top: '#2b5876', bottom: '#86aba2', far: '#36544f', near: '#26392f', night: 0 }
const DUSK: Sky = { top: '#3b2f5c', bottom: '#d27a52', far: '#553548', near: '#2f2433', night: 0.35 }
const NIGHT: Sky = { top: '#090d16', bottom: '#1d2638', far: '#18202d', near: '#10151d', night: 1 }

function blend(a: Sky, b: Sky, t: number): Sky {
  return {
    top: mix(a.top, b.top, t),
    bottom: mix(a.bottom, b.bottom, t),
    far: mix(a.far, b.far, t),
    near: mix(a.near, b.near, t),
    night: a.night + (b.night - a.night) * t,
  }
}

/** A day lasts 600 metres: day, dusk, night, dawn. */
function skyAt(metres: number): Sky {
  const t = (metres % 600) / 600
  if (t < 0.35) return DAY
  if (t < 0.45) return blend(DAY, DUSK, (t - 0.35) / 0.1)
  if (t < 0.52) return blend(DUSK, NIGHT, (t - 0.45) / 0.07)
  if (t < 0.85) return NIGHT
  if (t < 0.93) return blend(NIGHT, DUSK, (t - 0.85) / 0.08)
  return blend(DUSK, DAY, (t - 0.93) / 0.07)
}

/** Soft clouds drifting slowly across the upper sky; they thin out at night. */
function clouds(ctx: CanvasRenderingContext2D, distance: number, night: number) {
  const span = RUN_W + 240
  for (let i = 0; i < 6; i += 1) {
    const speed = 0.03 + (i % 3) * 0.015
    const x = ((((i * 173 - distance * speed) % span) + span) % span) - 120
    const y = -SKY + 30 + ((i * 47) % 110)
    const k = 0.7 + (i % 3) * 0.25
    ctx.fillStyle = `rgba(244,241,228,${(0.16 + (i % 2) * 0.06) * (1 - night * 0.75)})`
    ctx.beginPath()
    ctx.ellipse(x, y, 46 * k, 12 * k, 0, 0, Math.PI * 2)
    ctx.ellipse(x - 20 * k, y - 6 * k, 22 * k, 13 * k, 0, 0, Math.PI * 2)
    ctx.ellipse(x + 14 * k, y - 10 * k, 26 * k, 16 * k, 0, 0, Math.PI * 2)
    ctx.fill()
  }
}

function ridge(ctx: CanvasRenderingContext2D, offset: number, base: number, amp: number, color: string, k: number) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, RUN_H)
  for (let x = 0; x <= RUN_W; x += 8) {
    const u = (x + offset) * k
    const y = base - amp * (0.55 * Math.sin(u) + 0.3 * Math.sin(u * 2.3 + 1.7) + 0.15 * Math.sin(u * 5.1 + 0.4))
    ctx.lineTo(x, y)
  }
  ctx.lineTo(RUN_W, RUN_H)
  ctx.closePath()
  ctx.fill()
}

function drawObstacle(ctx: CanvasRenderingContext2D, o: Obstacle, tick: number) {
  if (o.kind === 'hurdle') {
    const top = o.y
    // Feet, posts, and a striped top bar.
    ctx.fillStyle = '#c9c5b4'
    ctx.fillRect(o.x - 3, RUN_GROUND - 3, 10, 3)
    ctx.fillRect(o.x + o.w - 7, RUN_GROUND - 3, 10, 3)
    ctx.fillStyle = '#e8e4d4'
    ctx.fillRect(o.x + 1, top + 4, 3, RUN_GROUND - top - 4)
    ctx.fillRect(o.x + o.w - 4, top + 4, 3, RUN_GROUND - top - 4)
    for (let i = 0; i < 4; i += 1) {
      ctx.fillStyle = i % 2 ? PAL.white : PAL.red
      ctx.fillRect(o.x - 4 + (i * (o.w + 8)) / 4, top, (o.w + 8) / 4 + 0.5, 7)
    }
    return
  }
  if (o.kind === 'wall') {
    const rows = Math.round(o.h / 26)
    const each = o.h / rows
    for (let i = 0; i < rows; i += 1) {
      const y = o.y + i * each
      fillRound(ctx, o.x, y + 1, o.w, each - 2, 3, '#a7703f')
      ctx.strokeStyle = '#6e4524'
      ctx.lineWidth = 2
      ctx.strokeRect(o.x + 3, y + 4, o.w - 6, each - 8)
      ctx.beginPath()
      ctx.moveTo(o.x + 4, y + 5)
      ctx.lineTo(o.x + o.w - 4, y + each - 5)
      ctx.stroke()
    }
    return
  }
  // A bird flapping at head height.
  const cx = o.x + o.w / 2
  const cy = o.y + o.h / 2 + Math.sin(tick / 5) * 2
  const flap = Math.sin(tick / 3)
  ctx.fillStyle = '#7d5bbf'
  ctx.beginPath()
  ctx.moveTo(cx - 4, cy - 2)
  ctx.lineTo(cx + 6, cy - 2)
  ctx.lineTo(cx + 2, cy - 2 - 16 * flap)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = PAL.purple
  ctx.beginPath()
  ctx.ellipse(cx, cy + 2, 15, 9, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = PAL.orange
  ctx.beginPath()
  ctx.moveTo(cx - 14, cy)
  ctx.lineTo(cx - 22, cy + 3)
  ctx.lineTo(cx - 14, cy + 5)
  ctx.closePath()
  ctx.fill()
  eye(ctx, cx - 7, cy - 1, 3.4, -1, 0)
  ctx.fillStyle = '#5e3f99'
  ctx.beginPath()
  ctx.moveTo(cx + 13, cy)
  ctx.lineTo(cx + 22, cy - 4)
  ctx.lineTo(cx + 20, cy + 6)
  ctx.closePath()
  ctx.fill()
}

function drawRunner(ctx: CanvasRenderingContext2D, s: Runner, dead: boolean) {
  const cx = RUN_X + RUN_BODY_W / 2
  const y = s.y
  const body = dead ? PAL.red : PAL.lime
  const deep = dead ? '#b23b2f' : PAL.limeDeep
  // Soft shadow shrinks while airborne.
  const lift = Math.min(1, (RUN_GROUND - y) / 110)
  ctx.fillStyle = `rgba(0,0,0,${0.35 - lift * 0.22})`
  ctx.beginPath()
  ctx.ellipse(cx, RUN_GROUND + 2, 14 - lift * 6, 3, 0, 0, Math.PI * 2)
  ctx.fill()

  if (s.ducking && !dead) {
    const p = Math.sin(s.tick / 2.4)
    limb(ctx, cx - 4, y - 8, cx - 14 + p * 4, y - 1, 5, deep)
    limb(ctx, cx - 2, y - 8, cx + 6 - p * 4, y - 1, 5, deep)
    limb(ctx, cx - 8, y - 12, cx + 10, y - 16, 13, body)
    circle(ctx, cx + 17, y - 17, 8, body)
    ctx.fillStyle = PAL.red
    ctx.fillRect(cx + 10, y - 22, 14, 3)
    eye(ctx, cx + 20, y - 17, 2.6, 1, 0)
    return
  }
  const run = s.grounded && !dead
  const phase = s.tick / 3.2
  const swing = run ? Math.sin(phase) * 0.95 : 0
  const hipX = cx
  const hipY = y - 18
  const legA = run ? swing : dead ? 0.3 : -0.9
  const legB = run ? -swing : dead ? -0.3 : 0.6
  const knee = (a: number) => ({ x: hipX + Math.sin(a) * 10, y: hipY + Math.cos(a) * 9 })
  const foot = (a: number, bend: number) => ({ x: hipX + Math.sin(a) * 10 - bend, y: Math.min(y, hipY + 18) })
  for (const [a, color] of [
    [legB, deep],
    [legA, body],
  ] as const) {
    const k = knee(a)
    const f = foot(a, run ? Math.max(0, Math.cos(phase)) * 4 : 6)
    limb(ctx, hipX, hipY, k.x, k.y, 5, color)
    limb(ctx, k.x, k.y, f.x - (s.grounded ? 0 : 4), s.grounded ? f.y : k.y + 6, 5, color)
  }
  // Torso leans forward with speed.
  const lean = 3 + s.speed * 0.3
  limb(ctx, hipX, hipY, hipX + lean, y - 34, 12, body)
  const arm = run ? -swing : -1.1
  limb(ctx, hipX + lean, y - 31, hipX + lean + Math.sin(arm) * 11, y - 31 + Math.cos(arm) * 8, 4, deep)
  const hx = hipX + lean + 3
  const hy = y - 42
  circle(ctx, hx, hy, 8.5, body)
  ctx.fillStyle = PAL.red
  ctx.fillRect(hx - 8, hy - 5, 16, 3)
  ctx.fillRect(hx - 13, hy - 5 + Math.sin(s.tick / 3) * 1.5, 6, 2.5)
  eye(ctx, hx + 3.5, hy, 2.8, 1, dead ? 1 : 0, dead)
}

export default function RunnerTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ score: 0, metres: 0, coins: 0 })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const run = useRef<Runner>(freshRunner())
  const fx = useRef({ particles: new Particles(), popups: new Popups(), shake: new Shake(), flash: new StageFlash() })
  const { ref, get } = useCanvas(RUN_W, H)
  const input = useInput(KEYS, phase === 'playing')

  const update = () => {
    const { particles, popups, shake } = fx.current
    particles.step()
    popups.step()
    shake.step()
    fx.current.flash.step()
    if (phaseRef.current !== 'playing') return
    const inp = input.current
    const state = stepRunner(run.current, { jump: inp.take('jump'), hold: inp.down('jump'), duck: inp.down('duck') })
    run.current = state
    const cx = RUN_X + RUN_BODY_W / 2
    if (state.grounded && state.tick % 6 === 0)
      particles.burst(cx - 6, RUN_GROUND - 2, {
        color: '#8a5a48',
        count: 1,
        speed: 1,
        life: 16,
        size: 3,
        gravity: -0.02,
      })
    for (const event of state.events) {
      if (event.type === 'jump') {
        sfx('jump')
        particles.burst(cx, RUN_GROUND, { color: '#b07a62', count: 6, speed: 1.6, life: 18, gravity: 0.05 })
      } else if (event.type === 'land') {
        particles.burst(cx, RUN_GROUND, { color: '#b07a62', count: 8, speed: 1.8, life: 18, gravity: 0.05 })
      } else if (event.type === 'coin') {
        sfx('coin')
        particles.burst(event.x, event.y, { color: [PAL.yellow, PAL.white], count: 10, speed: 2.2, life: 22 })
        popups.add(event.x, event.y - 12, '+10', PAL.yellow, 13)
      } else if (event.type === 'milestone') {
        sfx('level')
        fx.current.flash.add(40)
        popups.add(RUN_W / 2, 60, `${event.metres} m`, PAL.lime, 22)
      } else if (event.type === 'dead') {
        sfx('hurt')
        sfx('lose')
        shake.add(10)
        particles.burst(event.x, event.y, { color: [PAL.red, PAL.lime, PAL.white], count: 26, speed: 4 })
        setPhase('over')
      }
    }
    const metres = runnerMetres(state)
    setHud((h) =>
      h.score === state.score && h.metres === metres && h.coins === state.coinsTaken
        ? h
        : { score: state.score, metres, coins: state.coinsTaken },
    )
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const s = run.current
    const { particles, popups, shake } = fx.current
    const metres = runnerMetres(s)
    const sky = skyAt(metres)
    shake.apply(ctx)
    vgrad(ctx, -20, -20, RUN_W + 40, RUN_GROUND + SKY + 20, sky.top, sky.bottom)
    ctx.save()
    ctx.translate(0, SKY)
    if (sky.night > 0.05) {
      let seed = 99
      const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
      for (let i = 0; i < 70; i += 1) {
        const x = (rand() * RUN_W * 1.5 - s.distance * 0.02) % (RUN_W * 1.5)
        const sx = x < 0 ? x + RUN_W * 1.5 : x
        const tw = 0.5 + 0.5 * Math.sin(s.tick / 20 + i)
        ctx.fillStyle = `rgba(244,241,228,${sky.night * (0.25 + rand() * 0.5) * (0.6 + tw * 0.4)})`
        ctx.fillRect(sx, rand() * (150 + SKY) - SKY, 1.5, 1.5)
      }
    }
    // Sun by day, moon by night, each crossing the sky.
    const t = (metres % 600) / 600
    const arc = (p: number) => ({ x: 60 + p * (RUN_W - 120), y: 190 - Math.sin(p * Math.PI) * (140 + SKY * 0.8) })
    if (t < 0.5) {
      const p = arc(t / 0.5)
      circle(ctx, p.x, p.y, 34, 'rgba(255,213,74,0.12)')
      circle(ctx, p.x, p.y, 20, mix('#ffe9a0', '#ff9f43', Math.max(0, (t - 0.3) / 0.2)))
    } else {
      const p = arc((t - 0.5) / 0.5)
      circle(ctx, p.x, p.y, 26, 'rgba(244,241,228,0.08)')
      circle(ctx, p.x, p.y, 15, '#ece7d2')
      circle(ctx, p.x + 6, p.y - 4, 13, sky.top)
    }
    clouds(ctx, s.distance, sky.night)
    ridge(ctx, s.distance * 0.08, RUN_GROUND - 58, 50, sky.far, 0.011)
    ridge(ctx, s.distance * 0.22 + 400, RUN_GROUND - 22, 28, sky.near, 0.018)

    // Track: red surface, lane lines, and distance ticks that sell the speed.
    const dark = sky.night * 0.55
    ctx.fillStyle = mix('#7a3a2c', '#12140e', dark)
    ctx.fillRect(-20, RUN_GROUND, RUN_W + 40, RUN_H - RUN_GROUND + 20)
    ctx.fillStyle = mix('#a85a42', '#2b2018', dark)
    ctx.fillRect(-20, RUN_GROUND, RUN_W + 40, 3)
    ctx.fillStyle = `rgba(244,241,228,${0.5 - dark * 0.4})`
    ctx.fillRect(-20, RUN_GROUND + 16, RUN_W + 40, 2)
    ctx.fillRect(-20, RUN_GROUND + 38, RUN_W + 40, 2)
    const tick = 120
    for (let x = -((s.distance * 1) % tick); x < RUN_W; x += tick) {
      ctx.fillRect(x, RUN_GROUND + 5, 14, 2)
      ctx.fillRect(x + 50, RUN_GROUND + 26, 22, 3)
    }

    // Coins spin by squashing their width.
    for (const coin of s.coins) {
      if (coin.taken) continue
      const spin = Math.abs(Math.cos(s.tick / 8 + coin.x / 40))
      ctx.fillStyle = PAL.yellow
      ctx.beginPath()
      ctx.ellipse(coin.x, coin.y, 7 * spin + 1.5, 8, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#c9a227'
      ctx.fillRect(coin.x - 1, coin.y - 4, 2, 8)
    }
    for (const o of s.obstacles) drawObstacle(ctx, o, s.tick)
    drawRunner(ctx, s, s.dead)
    particles.draw(ctx)
    popups.draw(ctx)
    ctx.restore()
    fx.current.flash.draw(ctx, RUN_W, H, '201,241,80', 0.12)
    shake.restore(ctx)
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const restart = () => {
    run.current = freshRunner((Date.now() % 100000) + 1)
    fx.current.particles.clear()
    fx.current.popups.clear()
    input.current.clear()
    setHud({ score: 0, metres: 0, coins: 0 })
    setPhase('playing')
  }

  return (
    <GameShell
      id="runner"
      title="Hurdles"
      lede="Sprint down an endless track. Jump the hurdles and crates, duck the birds, and grab coins as the pace builds."
      phase={phase}
      score={hud.score}
      hud={[
        { label: 'Score', value: hud.score, tone: 'accent' },
        { label: 'Distance', value: `${hud.metres} m` },
        { label: 'Coins', value: hud.coins },
      ]}
      onStart={() => {
        run.current = freshRunner((Date.now() % 100000) + 1)
        setPhase('playing')
      }}
      onRestart={restart}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Tap jump for a hop, hold it to clear tall crates. Duck under birds. Each metre scores a point and each coin
          ten.
        </p>
      }
      help={[
        ['Space ↑ W', 'jump (hold for higher)'],
        ['↓ S', 'duck, or drop faster'],
        ['Tap', 'jump on a phone'],
      ]}
      overTitle="Tripped"
      message={`You ran ${hud.metres} m and picked up ${hud.coins} ${hud.coins === 1 ? 'coin' : 'coins'}.`}
      stageWidth={RUN_W}
      stageHeight={H}
      maxWidth={760}
      pad={
        <TouchPad>
          <PadButton name="duck" label="Duck" input={input} className="action-pad-wide" />
          <PadActions>
            <PadButton name="jump" label="Jump" input={input} className="action-pad-wide" />
          </PadActions>
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`Hurdles track. ${hud.metres} metres, score ${hud.score}.`}
        onPointerDown={(event) => {
          if (phaseRef.current !== 'playing') return
          event.currentTarget.setPointerCapture(event.pointerId)
          input.current.press('jump')
        }}
        onPointerUp={() => input.current.release('jump')}
        onPointerCancel={() => input.current.release('jump')}
      />
    </GameShell>
  )
}
