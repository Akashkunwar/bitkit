import { useRef, useState } from 'react'
import {
  AIM_FLOOR,
  BASE_X,
  boomRadius,
  CITY_X,
  freshMissile,
  GROUND,
  launchMissile,
  MISS_H,
  MISS_W,
  multiplier,
  stepMissile,
  type Missile,
} from '../../lib/games/missile'
import {
  clear,
  GameShell,
  PAL,
  Particles,
  pointerAt,
  Popups,
  sfx,
  Shake,
  StageFlash,
  stars,
  text,
  useAfterglow,
  useCanvas,
  useInput,
  useLoop,
  type Phase,
  usePrompt,
} from './engine'
import { showNumber } from '../../lib/numberStyle'

const W = MISS_W
const H = MISS_H
const AIM_SPEED = 6

const KEYS: Record<string, string> = {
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
  ' ': 'fire',
  Enter: 'fire',
  z: 'b0',
  Z: 'b0',
  x: 'b1',
  X: 'b1',
  c: 'b2',
  C: 'b2',
}

// Each city is a little skyline: [x offset, width, height] per building.
const SKYLINES = [
  [
    [-16, 8, 14],
    [-8, 9, 22],
    [1, 7, 16],
    [8, 9, 11],
  ],
  [
    [-15, 9, 18],
    [-6, 7, 12],
    [1, 8, 24],
    [9, 6, 14],
  ],
  [
    [-16, 7, 10],
    [-9, 9, 19],
    [0, 7, 13],
    [7, 9, 20],
  ],
]

function groundPath(ctx: CanvasRenderingContext2D) {
  ctx.beginPath()
  ctx.moveTo(0, H)
  ctx.lineTo(0, GROUND)
  for (const bx of BASE_X) {
    ctx.lineTo(Math.max(0, bx - 34), GROUND)
    ctx.lineTo(bx - 18, GROUND - 16)
    ctx.lineTo(bx + 18, GROUND - 16)
    ctx.lineTo(Math.min(W, bx + 34), GROUND)
  }
  ctx.lineTo(W, GROUND)
  ctx.lineTo(W, H)
  ctx.closePath()
}

export default function MissileTool() {
  const say = usePrompt()
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ score: 0, wave: 1, cities: 6, ammo: 30 })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const game = useRef<Missile>(freshMissile())
  const aim = useRef({ x: W / 2, y: H / 3 })
  const fx = useRef({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    frame: 0,
    banner: 0,
    flash: new StageFlash(),
  })
  const { ref, get } = useCanvas(W, H)
  const input = useInput(KEYS, phase === 'playing')

  const handle = (state: Missile) => {
    const { particles, popups, shake } = fx.current
    for (const event of state.events) {
      if (event.type === 'launch') sfx('shoot', event.base === 1 ? 1 : 0.8)
      else if (event.type === 'empty') sfx('error')
      else if (event.type === 'boom') sfx('boom', 1.3)
      else if (event.type === 'kill') {
        particles.burst(event.x, event.y, {
          color: [PAL.yellow, PAL.white, PAL.red],
          count: 10,
          speed: 2.2,
          gravity: 0.03,
        })
        popups.add(event.x, event.y - 14, `+${event.points}`, PAL.yellow, 11)
        if (event.chain >= 2) popups.add(event.x, event.y - 30, `Chain ×${event.chain}`, PAL.cyan, 12)
        sfx('hit', 1 + Math.min(6, event.chain) * 0.08)
      } else if (event.type === 'impact') {
        particles.burst(event.x, event.y, {
          color: [PAL.orange, PAL.red, PAL.faint],
          count: 16,
          speed: 2.6,
          gravity: 0.08,
        })
        shake.add(4)
        sfx('boom', 0.6)
      } else if (event.type === 'city') {
        const x = CITY_X[event.index]
        particles.burst(x, GROUND - 10, { color: [PAL.cyan, PAL.orange, PAL.red, PAL.ink], count: 36, speed: 3.5 })
        shake.add(9)
        fx.current.flash.add(8)
        sfx('hurt')
      } else if (event.type === 'base') {
        particles.burst(BASE_X[event.index], GROUND - 18, { color: [PAL.lime, PAL.orange], count: 30, speed: 3.2 })
        shake.add(7)
        sfx('hurt', 0.8)
      } else if (event.type === 'split') sfx('blip', 0.7)
      else if (event.type === 'bonus') {
        sfx('win')
        fx.current.banner = 0
      } else if (event.type === 'wave') {
        fx.current.banner = 120
        sfx('level')
      } else if (event.type === 'spare') {
        popups.add(W / 2, H / 2, 'Bonus city rebuilt', PAL.lime, 16)
        sfx('power')
      }
    }
  }

  const fire = (x: number, y: number, base?: number) => {
    if (phaseRef.current !== 'playing') return
    const state = launchMissile(game.current, x, y, base)
    game.current = state
    handle(state)
    state.events = []
    syncHud(state)
  }

  const syncHud = (state: Missile) => {
    const cities = state.cities.filter(Boolean).length
    const ammo = state.bases.reduce((sum, base) => sum + (base.alive ? base.ammo : 0), 0)
    setHud((current) =>
      current.score === state.score && current.wave === state.wave && current.cities === cities && current.ammo === ammo
        ? current
        : { score: state.score, wave: state.wave, cities, ammo },
    )
  }

  const update = () => {
    const { particles, popups, shake } = fx.current
    particles.step()
    popups.step()
    shake.step()
    fx.current.frame += 1
    if (fx.current.banner > 0) fx.current.banner -= 1
    fx.current.flash.step()
    if (phaseRef.current !== 'playing') return
    const keys = input.current
    const point = aim.current
    if (keys.down('left')) point.x -= AIM_SPEED
    if (keys.down('right')) point.x += AIM_SPEED
    if (keys.down('up')) point.y -= AIM_SPEED
    if (keys.down('down')) point.y += AIM_SPEED
    point.x = Math.max(4, Math.min(W - 4, point.x))
    point.y = Math.max(8, Math.min(AIM_FLOOR, point.y))
    if (keys.take('fire')) fire(point.x, point.y)
    for (let b = 0; b < 3; b += 1) if (keys.take(`b${b}`)) fire(point.x, point.y, b)

    const state = stepMissile(game.current)
    game.current = state
    handle(state)
    syncHud(state)
    if (state.dead) {
      sfx('lose')
      setPhase('over')
    }
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const state = game.current
    const { particles, popups, shake, frame, banner, flash } = fx.current
    shake.apply(ctx)
    clear(ctx, W, H, 0, '#0b0d0a')
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND)
    sky.addColorStop(0, 'rgba(96,165,250,0.04)')
    sky.addColorStop(1, 'rgba(255,159,67,0.1)')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, W, GROUND)
    stars(ctx, W, GROUND - 60, 80)
    flash.draw(ctx, W, H, '255,107,91', 0.2)

    // Warhead trails: a fading red line from where each came in.
    for (const w of state.incoming) {
      const trail = ctx.createLinearGradient(w.x0, w.y0, w.x, w.y)
      trail.addColorStop(0, 'rgba(255,107,91,0)')
      trail.addColorStop(1, 'rgba(255,107,91,0.85)')
      ctx.strokeStyle = trail
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(w.x0, w.y0)
      ctx.lineTo(w.x, w.y)
      ctx.stroke()
      ctx.fillStyle = frame % 8 < 4 ? PAL.white : PAL.red
      ctx.fillRect(w.x - 1.5, w.y - 1.5, 3, 3)
    }

    // Counter-missiles and their target marks.
    for (const c of state.counters) {
      ctx.strokeStyle = 'rgba(201,241,80,0.55)'
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.moveTo(c.x0, c.y0)
      ctx.lineTo(c.x, c.y)
      ctx.stroke()
      ctx.fillStyle = PAL.white
      ctx.fillRect(c.x - 1.5, c.y - 1.5, 3, 3)
      ctx.strokeStyle = PAL.lime
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(c.tx - 4, c.ty - 4)
      ctx.lineTo(c.tx + 4, c.ty + 4)
      ctx.moveTo(c.tx + 4, c.ty - 4)
      ctx.lineTo(c.tx - 4, c.ty + 4)
      ctx.stroke()
    }

    // Explosions shimmer through hot colours.
    for (const b of state.booms) {
      const r = boomRadius(b)
      if (r <= 0) continue
      const colors = b.enemy ? [PAL.orange, PAL.red, PAL.yellow] : [PAL.white, PAL.yellow, PAL.lime, PAL.cyan]
      const color = colors[Math.floor((frame + b.x) / 3) % colors.length]
      const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, r)
      g.addColorStop(0, PAL.white)
      g.addColorStop(0.45, color)
      g.addColorStop(1, b.enemy ? 'rgba(255,107,91,0.15)' : 'rgba(201,241,80,0.2)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(b.x, b.y, r, 0, Math.PI * 2)
      ctx.fill()
    }

    // Ground with three launch mounds.
    groundPath(ctx)
    ctx.fillStyle = '#2a2d1d'
    ctx.fill()
    ctx.strokeStyle = PAL.limeDeep
    ctx.lineWidth = 2
    ctx.stroke()

    // Cities.
    state.cities.forEach((alive, index) => {
      const x = CITY_X[index]
      if (!alive) {
        ctx.fillStyle = '#3a3a30'
        ctx.beginPath()
        ctx.moveTo(x - 18, GROUND)
        ctx.lineTo(x - 10, GROUND - 6)
        ctx.lineTo(x - 2, GROUND - 3)
        ctx.lineTo(x + 6, GROUND - 7)
        ctx.lineTo(x + 16, GROUND)
        ctx.closePath()
        ctx.fill()
        if (frame % 30 < 20) {
          ctx.fillStyle = 'rgba(255,159,67,0.6)'
          ctx.fillRect(x - 4, GROUND - 5, 2, 2)
          ctx.fillRect(x + 5, GROUND - 4, 2, 2)
        }
        return
      }
      for (const [dx, w, h] of SKYLINES[index % SKYLINES.length]) {
        ctx.fillStyle = '#2f6b73'
        ctx.fillRect(x + dx, GROUND - h, w, h)
        ctx.fillStyle = 'rgba(255,255,255,0.12)'
        ctx.fillRect(x + dx, GROUND - h, w, 2)
        ctx.fillStyle = PAL.yellow
        for (let wy = GROUND - h + 4; wy < GROUND - 3; wy += 5) {
          for (let wx = x + dx + 2; wx < x + dx + w - 2; wx += 3) {
            if ((wx * 7 + wy * 3 + index) % 5 < 2) ctx.fillRect(wx, wy, 1.5, 2)
          }
        }
      }
    })

    // Bases: the remaining missiles stacked on each mound.
    state.bases.forEach((base, index) => {
      const x = BASE_X[index]
      const top = GROUND - 16
      if (!base.alive) {
        ctx.fillStyle = '#16180f'
        ctx.beginPath()
        ctx.ellipse(x, top + 1, 14, 4, 0, 0, Math.PI * 2)
        ctx.fill()
        return
      }
      let left = base.ammo
      const rows = [4, 3, 2, 1]
      rows.forEach((count, row) => {
        for (let i = 0; i < count; i += 1) {
          if (left <= 0) return
          left -= 1
          const mx = x - (count - 1) * 3.5 + i * 7
          const my = top - 1 - row * 6.5
          ctx.fillStyle = index === 1 ? PAL.lime : PAL.cyan
          ctx.beginPath()
          ctx.moveTo(mx, my - 6)
          ctx.lineTo(mx + 2.5, my)
          ctx.lineTo(mx - 2.5, my)
          ctx.closePath()
          ctx.fill()
        }
      })
      if (base.ammo === 0) text(ctx, 'Out', x, top + 8, { size: 10, color: PAL.red, weight: 800 })
      else if (base.ammo <= 3) text(ctx, 'Low', x, GROUND + 14, { size: 9, color: PAL.orange, weight: 700 })
    })
    const baseKeys = say(['', ''], ['ZXC', 'ZXC'])
    ;[...baseKeys].forEach((key, index) =>
      text(ctx, key, BASE_X[index], GROUND + 28, { size: 9, color: PAL.faint, weight: 700, mono: true }),
    )

    // Crosshair.
    if (phaseRef.current === 'playing' && state.stage === 'play') {
      const { x, y } = aim.current
      ctx.strokeStyle = PAL.lime
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(x, y, 7, 0, Math.PI * 2)
      ctx.moveTo(x - 12, y)
      ctx.lineTo(x - 4, y)
      ctx.moveTo(x + 4, y)
      ctx.lineTo(x + 12, y)
      ctx.moveTo(x, y - 12)
      ctx.lineTo(x, y - 4)
      ctx.moveTo(x, y + 4)
      ctx.lineTo(x, y + 12)
      ctx.stroke()
    }

    particles.draw(ctx)
    popups.draw(ctx)

    if (banner > 0 && state.stage === 'play') {
      ctx.globalAlpha = Math.min(1, banner / 30)
      text(ctx, `Wave ${state.wave}`, W / 2, H / 2 - 40, { size: 30, color: PAL.lime, weight: 800 })
      text(ctx, `${multiplier(state.wave)}× points · defend the cities`, W / 2, H / 2 - 10, {
        size: 13,
        color: PAL.dim,
        weight: 600,
      })
      ctx.globalAlpha = 1
    }
    if (state.stage === 'bonus' && state.lastBonus) {
      const { ammo, cities, points } = state.lastBonus
      const mult = multiplier(state.wave)
      const shown = 200 - state.stageTimer
      text(ctx, `Wave ${state.wave} cleared`, W / 2, H / 2 - 70, { size: 26, color: PAL.lime, weight: 800 })
      if (shown > 20)
        text(ctx, `${ammo} missiles left × ${5 * mult}`, W / 2, H / 2 - 34, { size: 14, color: PAL.cyan, weight: 600 })
      if (shown > 45)
        text(ctx, `${cities} cities saved × ${100 * mult}`, W / 2, H / 2 - 12, {
          size: 14,
          color: PAL.yellow,
          weight: 600,
        })
      if (shown > 70) text(ctx, `+${showNumber(points)}`, W / 2, H / 2 + 20, { size: 22, color: PAL.ink, weight: 800 })
    }
    shake.restore(ctx)
  }

  const glow = useAfterglow(phase, 1600)
  useLoop(update, render, phase === 'playing' || glow)

  const begin = () => {
    game.current = freshMissile()
    aim.current = { x: W / 2, y: H / 3 }
    fx.current.particles.clear()
    fx.current.popups.clear()
    fx.current.banner = 120
    setHud({ score: 0, wave: 1, cities: 6, ammo: 30 })
    setPhase('playing')
  }

  return (
    <GameShell
      id="missile"
      title="City Defence"
      lede="Defend six cities from falling warheads. Fire ahead of them: each burst lingers, and every warhead it catches bursts too."
      phase={phase}
      score={hud.score}
      formatScore={(value) => showNumber(value)}
      hud={[
        { label: 'Score', value: showNumber(hud.score), tone: 'accent' },
        { label: 'Wave', value: hud.wave },
        { label: 'Cities', value: hud.cities, tone: hud.cities <= 2 ? 'danger' : undefined },
        { label: 'Missiles', value: hud.ammo, tone: hud.ammo <= 5 ? 'danger' : 'muted' },
      ]}
      onStart={begin}
      onRestart={begin}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Click or tap the sky to fire from the nearest base. Each base holds ten missiles; the middle one fires
          fastest. Lead your shots, and catch warheads in clusters to chain the explosions. Every saved city and unused
          missile scores a bonus.
        </p>
      }
      help={[
        ['Click or tap', 'fire at that point'],
        ['Arrows', 'move the crosshair (or WASD)'],
        ['Space', 'fire from the nearest base'],
        ['Z X C', 'fire from the left, middle, or right base'],
      ]}
      message={`The last city fell on wave ${hud.wave}.`}
      overTitle="The end"
      stageWidth={W}
      stageHeight={H}
      maxWidth={900}
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`City Defence. Score ${hud.score}, wave ${hud.wave}, ${hud.cities} cities, ${hud.ammo} missiles.`}
        style={{ cursor: phase === 'playing' ? 'none' : undefined }}
        onPointerMove={(event) => {
          if (event.pointerType !== 'mouse') return
          const point = pointerAt(event, event.currentTarget, W, H)
          aim.current = { x: point.x, y: Math.min(AIM_FLOOR, point.y) }
        }}
        onPointerDown={(event) => {
          event.preventDefault()
          const point = pointerAt(event, event.currentTarget, W, H)
          aim.current = { x: point.x, y: Math.min(AIM_FLOOR, point.y) }
          fire(point.x, point.y)
        }}
      />
    </GameShell>
  )
}
