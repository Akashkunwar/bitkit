import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import {
  freshSquadron,
  ROLL_TIME,
  SQUAD_H,
  SQUAD_STAGES,
  SQUAD_W,
  stepSquadron,
  type Bandit,
  type Boss,
  type ItemKind,
  type Squad,
  type SquadEvent,
} from '../../lib/games/squadron'
import {
  circle,
  DPad,
  GameShell,
  PadActions,
  PadButton,
  PAL,
  Particles,
  pointerAt,
  Popups,
  prefersReducedMotion,
  sfx,
  Shake,
  text,
  TouchPad,
  useAfterglow,
  useCanvas,
  useInput,
  useLoop,
  useStageStart,
  type Phase,
} from './engine'
import { banner, cloud, flare, gradient, hash, keyMap, meter, useHud, ZOOM } from './retroArt'

const W = SQUAD_W
const H = SQUAD_H
const KEYS = keyMap({
  fire: [' ', 'z', 'Z', 'j', 'J'],
  roll: ['x', 'X', 'k', 'K'],
})
const INTRO = 110
/** A finger dragging on the stage moves the plane this much faster than the finger. */
const DRAG_GAIN = 1.35

const ITEM_NAME: Record<ItemKind, string> = { P: 'Gun up', E: 'Escorts', R: 'Extra roll' }
const ITEM_COLOR: Record<ItemKind, string> = { P: PAL.yellow, E: PAL.cyan, R: PAL.pink }

type Look = { sea: string[]; foam: string; isle: string; isleDark: string; sand: string; cloud: string; isles: number }

const LOOKS: Look[] = [
  {
    sea: ['#0c2a40', '#0f3550', '#123c58'],
    foam: 'rgba(170,220,240,0.22)',
    isle: '#3f7a3a',
    isleDark: '#2c5a2a',
    sand: '#c8b27a',
    cloud: 'rgba(240,246,250,0.16)',
    isles: 0.25,
  },
  {
    sea: ['#0b3438', '#0e4446', '#125050'],
    foam: 'rgba(180,240,230,0.22)',
    isle: '#4a8a3c',
    isleDark: '#346a2c',
    sand: '#d8c486',
    cloud: 'rgba(240,250,246,0.14)',
    isles: 0.85,
  },
  {
    sea: ['#141c26', '#1a2430', '#1e2a36'],
    foam: 'rgba(190,200,215,0.2)',
    isle: '#3a4a36',
    isleDark: '#2a3628',
    sand: '#8a8468',
    cloud: 'rgba(160,170,185,0.24)',
    isles: 0.3,
  },
  {
    sea: ['#1c1a34', '#24223e', '#2c2846'],
    foam: 'rgba(220,200,240,0.2)',
    isle: '#4a5a3a',
    isleDark: '#36422a',
    sand: '#a89a78',
    cloud: 'rgba(255,200,190,0.13)',
    isles: 0.4,
  },
]

type PlaneLook = { body: string; wing: string; dark: string; accent: string; canopy: string }

const HERO: PlaneLook = { body: PAL.lime, wing: '#a9d23c', dark: PAL.limeDeep, accent: '#f4f1e4', canopy: '#7fd8f0' }
const ESCORT: PlaneLook = { body: '#9ccf3a', wing: '#86b52e', dark: '#5f8420', accent: '#f4f1e4', canopy: '#7fd8f0' }
const FIGHTER: PlaneLook = { body: '#b8bec6', wing: '#9aa2ac', dark: '#5e6670', accent: '#ff8a5b', canopy: '#2a3442' }
const RED_FIGHTER: PlaneLook = {
  body: '#e0584a',
  wing: '#c4443a',
  dark: '#7a2620',
  accent: '#ffd54a',
  canopy: '#2a3442',
}
const BOMBER: PlaneLook = { body: '#6a7656', wing: '#5a6648', dark: '#38402c', accent: '#d8c486', canopy: '#2a3442' }
const BOSS_LOOKS: PlaneLook[] = [
  { body: '#5e6a4c', wing: '#4e5a3e', dark: '#2e3626', accent: '#ff9f43', canopy: '#1a222c' },
  { body: '#4a5672', wing: '#3c465e', dark: '#232a3a', accent: '#67e8f9', canopy: '#1a222c' },
  { body: '#8a7a64', wing: '#6e604e', dark: '#3e352a', accent: '#ff6b5b', canopy: '#1a222c' },
  { body: '#4a4058', wing: '#3a3246', dark: '#201a2a', accent: '#ff6b5b', canopy: '#1a222c' },
]
const SHADOW: PlaneLook = { body: '#000', wing: '#000', dark: '#000', accent: '#000', canopy: '#000' }
const WHITE: PlaneLook = { body: '#fff', wing: '#fff', dark: '#fff', accent: '#fff', canopy: '#fff' }

type Fx = {
  particles: Particles
  popups: Popups
  shake: Shake
  flashes: { x: number; y: number; r: number; life: number; max: number }[]
  muzzle: number
  shots: number
  warn: number
  lastBoom: number
}

type Drag = {
  id: number
  sx: number
  sy: number
  ox: number
  oy: number
  tx: number
  ty: number
  px: number
  py: number
}

export default function SquadronTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const run = useRef<Squad>(freshSquadron())
  const intro = useRef(INTRO)
  const frame = useRef(0)
  const drag = useRef<Drag | null>(null)
  const fx = useRef<Fx>({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    flashes: [],
    muzzle: 0,
    shots: 0,
    warn: 0,
    lastBoom: 0,
  })
  const { ref, get } = useCanvas(W * ZOOM, H * ZOOM)
  const input = useInput(KEYS, phase === 'playing')
  const [hud, pushHud] = useHud({ score: 0, lives: 3, stage: 0, rolls: 3 })

  const sync = () => {
    const s = run.current
    pushHud({ score: s.score, lives: s.lives, stage: s.stage, rolls: s.rolls })
  }

  const boom = (x: number, y: number, big = false) => {
    const { particles, flashes } = fx.current
    particles.burst(x, y, {
      color: [PAL.yellow, PAL.orange, PAL.red, '#fff6c8'],
      count: big ? 28 : 12,
      speed: big ? 3 : 1.9,
      life: big ? 36 : 22,
      size: big ? 3.5 : 2.5,
      gravity: 0,
    })
    particles.burst(x, y, {
      color: ['#3a3a3a', '#5a5a5a'],
      count: big ? 10 : 4,
      speed: 0.8,
      life: 40,
      size: 4,
      gravity: -0.02,
    })
    const r = big ? 38 : 18
    flashes.push({ x, y, r, life: 16, max: 16 })
  }

  const handle = (event: SquadEvent) => {
    const f = fx.current
    const { particles, popups, shake } = f
    switch (event.type) {
      case 'shoot':
        f.muzzle = 3
        f.shots += 1
        if (f.shots % 2 === 0) sfx('shoot', 1.35 - (event.value ?? 0) * 0.1)
        break
      case 'enemyShoot':
        if (event.big) sfx('blip', 0.5)
        break
      case 'hit':
        particles.burst(event.x, event.y, { color: [PAL.ink, PAL.yellow], count: 3, speed: 1.2, life: 8, size: 1.8 })
        if (frame.current % 4 === 0) sfx('tick', 1.6)
        break
      case 'kill':
        sfx(event.big ? 'boom' : 'hit', event.big ? 1 : 0.85)
        boom(event.x, event.y, event.big)
        if (event.big) shake.add(4)
        if (event.value) popups.add(event.x, event.y - 8, String(event.value), PAL.ink, event.big ? 10 : 8)
        break
      case 'part':
        sfx('boom', 1.25)
        boom(event.x, event.y)
        shake.add(3)
        if (event.value) popups.add(event.x, event.y - 8, String(event.value), PAL.yellow, 9)
        break
      case 'bossDown':
        sfx('boom', 0.6)
        boom(event.x, event.y, true)
        shake.add(12)
        if (event.value) popups.add(event.x, event.y - 14, String(event.value), PAL.lime, 13)
        break
      case 'boom':
        if (frame.current - f.lastBoom > 5) {
          sfx('boom', 0.8 + Math.random() * 0.4)
          f.lastBoom = frame.current
        }
        boom(event.x, event.y, event.big)
        shake.add(event.big ? 7 : 2.5)
        break
      case 'power':
        sfx('power')
        if (event.item) popups.add(event.x, event.y - 10, ITEM_NAME[event.item], ITEM_COLOR[event.item], 10)
        particles.burst(event.x, event.y, {
          color: [PAL.lime, PAL.yellow, PAL.white],
          count: 18,
          speed: 2.2,
          gravity: 0,
        })
        break
      case 'roll':
        sfx('whoosh')
        break
      case 'die':
        sfx('hurt')
        window.setTimeout(() => sfx('lose'), 180)
        shake.add(9)
        boom(event.x, event.y, true)
        break
      case 'respawn': {
        sfx('whoosh', 1.2)
        const d = drag.current
        if (d) {
          d.sx = d.px
          d.sy = d.py
          d.ox = d.tx = event.x
          d.oy = d.ty = event.y
        }
        break
      }
      case 'oneup':
        sfx('level')
        popups.add(event.x, event.y - 16, '1UP', PAL.lime, 12)
        break
      case 'red':
        sfx('score')
        popups.add(event.x, event.y - 18, 'Squadron down', PAL.red, 10)
        break
      case 'boss':
        sfx('error')
        f.warn = 150
        break
      case 'clear':
        sfx('level')
        break
      case 'stage':
        intro.current = INTRO
        f.warn = 0
        break
      case 'won':
        sfx('win')
        break
    }
  }

  const update = () => {
    const f = fx.current
    f.particles.step()
    f.popups.step()
    f.shake.step()
    f.flashes = f.flashes.filter((flash) => (flash.life -= 1) > 0)
    f.muzzle = Math.max(0, f.muzzle - 1)
    f.warn = Math.max(0, f.warn - 1)
    frame.current += 1
    if (phaseRef.current !== 'playing') return
    if (intro.current > 0) {
      intro.current -= 1
      if (intro.current > 50) return
    }
    const i = input.current
    const d = drag.current
    const next = stepSquadron(run.current, {
      left: i.down('left'),
      right: i.down('right'),
      up: i.down('up'),
      down: i.down('down'),
      fire: i.down('fire') || !!d,
      roll: i.down('roll'),
      target: d ? { x: d.tx, y: d.ty } : null,
    })
    run.current = next
    next.events.forEach(handle)
    sync()
    if (next.won) setPhase('won')
    else if (next.dead) setPhase('over')
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    ctx.scale(ZOOM, ZOOM)
    const s = run.current
    const t = frame.current
    const look = LOOKS[s.stage] ?? LOOKS[0]
    const { particles, popups, shake, flashes } = fx.current
    shake.apply(ctx)
    drawSea(ctx, s, look, t)
    for (const f of s.foes) if (f.kind === 'ship') drawShip(ctx, f, s, t)
    // Shadows on the water sit under everything that flies.
    for (const f of s.foes) if (f.kind !== 'ship') drawFoe(ctx, f, t, true)
    if (s.boss) drawBoss(ctx, s.boss, s, t, true)
    if (s.dying === 0) drawHero(ctx, s, t, true)
    for (const item of s.items) drawItem(ctx, item.x, item.y, item.kind, t)
    if (s.boss) drawBoss(ctx, s.boss, s, t, false)
    for (const f of s.foes) if (f.kind !== 'ship') drawFoe(ctx, f, t, false)
    drawShots(ctx, s, t)
    if (s.dying === 0 && !(s.invuln > 0 && Math.floor(t / 4) % 2 === 0)) drawHero(ctx, s, t, false)
    if (fx.current.muzzle > 0 && s.dying === 0 && s.roll === 0) flare(ctx, s.x, s.y - 13, 7, 'rgba(255,240,160,0.9)')
    particles.draw(ctx)
    for (const f of flashes) flare(ctx, f.x, f.y, f.r, 'rgba(255,200,120,0.95)', f.life / f.max)
    drawClouds(ctx, s, look)
    if (s.stage === 2) drawRain(ctx, s, t)
    popups.draw(ctx)
    shake.restore(ctx)

    const b = s.boss
    if (b && b.arrive && !b.dying) {
      text(ctx, 'Boss', 8, 11, { size: 8, color: PAL.dim, align: 'left', weight: 800 })
      meter(ctx, 32, 8, W - 42, 5, b.hp / b.max, PAL.red)
    }
    for (let i = 0; i < s.rolls; i += 1) {
      circle(ctx, 10 + i * 9, H - 10, 3.2, 'rgba(0,0,0,0.45)')
      circle(ctx, 10 + i * 9, H - 10, 2.4, PAL.pink)
    }
    const playing = phaseRef.current === 'playing'
    if (intro.current > 0 && playing) {
      const def = SQUAD_STAGES[s.stage]
      banner(ctx, W, H, `Stage ${s.stage + 1} · ${def.name}`, def.sub, Math.min(1, intro.current / 20), H * 0.42)
    } else if (fx.current.warn > 0 && playing) {
      const pulse = 0.7 + Math.cos(fx.current.warn / 5) * 0.3
      banner(ctx, W, H, 'Warning', 'Heavy aircraft approaching', Math.min(1, fx.current.warn / 20) * pulse, H * 0.42)
    }
    if (s.phase === 'clear' && s.clear > 40 && !s.won) {
      banner(ctx, W, H, 'Stage clear', `Bonus ${s.bonus}`, Math.min(1, (s.clear - 40) / 20), H * 0.42)
    }
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const load = (at: number) => {
    run.current = freshSquadron((Date.now() % 100000) + 1, at)
    intro.current = INTRO
    drag.current = null
    const f = fx.current
    f.particles.clear()
    f.popups.clear()
    f.flashes = []
    f.warn = 0
    sync()
  }
  const stages = useStageStart('squadron', phase, hud.stage, SQUAD_STAGES.length, load)
  const restart = () => {
    stages.begin()
    load(stages.from)
    setPhase('playing')
  }

  const onDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (phaseRef.current !== 'playing') return
    const p = pointerAt(event, event.currentTarget, W, H)
    event.currentTarget.setPointerCapture(event.pointerId)
    const s = run.current
    drag.current = { id: event.pointerId, sx: p.x, sy: p.y, ox: s.x, oy: s.y, tx: s.x, ty: s.y, px: p.x, py: p.y }
  }
  const onMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current
    if (!d || d.id !== event.pointerId) return
    const p = pointerAt(event, event.currentTarget, W, H)
    d.px = p.x
    d.py = p.y
    d.tx = Math.max(10, Math.min(W - 10, d.ox + (p.x - d.sx) * DRAG_GAIN))
    d.ty = Math.max(24, Math.min(H - 14, d.oy + (p.y - d.sy) * DRAG_GAIN))
    // Pin the anchor when the plane meets an edge, so dragging back responds at once.
    d.ox = d.tx - (p.x - d.sx) * DRAG_GAIN
    d.oy = d.ty - (p.y - d.sy) * DRAG_GAIN
  }
  const onUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (drag.current?.id === event.pointerId) drag.current = null
  }

  return (
    <GameShell
      id="squadron"
      title="Sea Squadron"
      lede="Fly north across four stages of open water. Shoot down formations, bombers and gunboats, collect power-ups, and bring down the heavy aircraft waiting at the end of each stage."
      phase={phase}
      score={hud.score}
      practice={stages.practice}
      toolbar={stages.picker}
      hud={[
        { label: 'Score', value: hud.score, tone: 'accent' },
        { label: 'Stage', value: `${hud.stage + 1}/${SQUAD_STAGES.length}` },
        { label: 'Lives', value: hud.lives, tone: hud.lives <= 1 ? 'danger' : undefined },
        { label: 'Rolls', value: hud.rolls },
      ]}
      onStart={() => {
        stages.begin()
        intro.current = INTRO
        setPhase('playing')
      }}
      onRestart={restart}
      onPause={() => {
        drag.current = null
        setPhase('paused')
      }}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Hold fire and weave through the bullets: only the cockpit can be hit. A roll makes you untouchable for a
          moment, and you get three per life. Down a whole red squadron or a bomber for a power-up. On a touch screen,
          drag anywhere on the sea to fly; the guns fire while your finger is down.
        </p>
      }
      help={[
        ['← → ↑ ↓', 'fly'],
        ['Z J Space', 'fire (hold)'],
        ['X K', 'roll'],
      ]}
      wonTitle="Fleet defeated"
      message={phase === 'won' ? 'All four stages cleared.' : `Shot down on stage ${hud.stage + 1}.`}
      stageWidth={W}
      stageHeight={H}
      maxWidth={480}
      pad={
        <TouchPad>
          <DPad input={input} />
          <PadActions>
            {/* Stacked, so the pad stays one row beside the d-pad on narrow phones. */}
            <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
              <PadButton name="roll" label="Roll" input={input} />
              <PadButton name="fire" label="Fire" input={input} />
            </div>
          </PadActions>
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`Vertical shooter, stage ${hud.stage + 1} of ${SQUAD_STAGES.length}. Score ${hud.score}, ${hud.lives} lives, ${hud.rolls} rolls.`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onLostPointerCapture={onUp}
      />
    </GameShell>
  )
}

/* ---------- Drawing ---------- */

function drawSea(ctx: CanvasRenderingContext2D, s: Squad, look: Look, t: number) {
  gradient(ctx, -20, -20, W + 40, H + 40, look.sea)
  // Swell: soft bands that drift down with the scroll.
  for (let k = 0; k < 7; k += 1) {
    const y = ((k * 52 + s.scroll * 0.7) % (H + 60)) - 30
    ctx.fillStyle = 'rgba(255,255,255,0.025)'
    ctx.fillRect(0, y, W, 18)
  }
  // Whitecaps.
  ctx.strokeStyle = look.foam
  ctx.lineWidth = 1
  ctx.beginPath()
  const rows = Math.ceil(H / 14) + 2
  const base = Math.floor(s.scroll / 14)
  for (let k = 0; k < rows; k += 1) {
    const row = base - k
    const y = s.scroll - row * 14
    for (let j = 0; j < 3; j += 1) {
      const n = row * 5 + j * 17
      const x = hash(n) * W
      const len = 4 + hash(n + 3) * 6
      const lift = Math.sin(t / 30 + n) * 0.8
      ctx.moveTo(x, y + lift)
      ctx.quadraticCurveTo(x + len / 2, y - 1.6 + lift, x + len, y + lift)
    }
  }
  ctx.stroke()
  drawIslands(ctx, s, look)
}

function drawIslands(ctx: CanvasRenderingContext2D, s: Squad, look: Look) {
  const gap = 150
  const first = Math.floor((s.scroll - H - 80) / gap)
  for (let i = first; i <= first + Math.ceil(H / gap) + 2; i += 1) {
    const n = i + s.stage * 101
    if (hash(n * 1.7) > look.isles) continue
    const wy = i * gap + hash(n) * 60
    const y = s.scroll - wy
    const x = 20 + hash(n * 3.3) * (W - 40)
    const r = 14 + hash(n * 5.1) * 20
    if (y < -r * 2 || y > H + r * 2) continue
    ctx.fillStyle = 'rgba(160,230,230,0.18)'
    ctx.beginPath()
    ctx.ellipse(x, y, r + 6, r * 0.8 + 5, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = look.sand
    ctx.beginPath()
    ctx.ellipse(x, y, r + 2, r * 0.8 + 2, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = look.isleDark
    ctx.beginPath()
    ctx.ellipse(x + 1, y + 1, r - 1, r * 0.8 - 1, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = look.isle
    ctx.beginPath()
    ctx.ellipse(x - 1, y - 1, r - 3, r * 0.8 - 3, 0, 0, Math.PI * 2)
    ctx.fill()
    for (let k = 0; k < 4; k += 1) {
      const a = hash(n + k * 9) * Math.PI * 2
      const d = hash(n + k * 13) * (r - 6)
      circle(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, 3 + hash(n + k) * 2, look.isleDark)
      circle(ctx, x + Math.cos(a) * d - 1, y + Math.sin(a) * d * 0.8 - 1, 2 + hash(n + k) * 1.5, '#5a9a48')
    }
  }
}

function drawClouds(ctx: CanvasRenderingContext2D, s: Squad, look: Look) {
  const gap = 120
  const speed = 1.5
  const off = s.scroll * speed
  const first = Math.floor((off - H - 60) / gap)
  for (let i = first; i <= first + Math.ceil(H / gap) + 2; i += 1) {
    if (hash(i * 2.3 + s.stage) > 0.6) continue
    const y = off - i * gap
    const x = hash(i * 4.1) * (W + 40) - 40
    cloud(ctx, x, y, 18 + hash(i * 7.7) * 16, look.cloud)
  }
}

function drawRain(ctx: CanvasRenderingContext2D, s: Squad, t: number) {
  ctx.strokeStyle = 'rgba(190,205,225,0.28)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let i = 0; i < 46; i += 1) {
    const x = ((hash(i) * (W + 60) + t * 1.5) % (W + 60)) - 30
    const y = ((hash(i + 50) * (H + 40) + t * 7 + s.scroll) % (H + 40)) - 20
    ctx.moveTo(x, y)
    ctx.lineTo(x - 2.5, y + 8)
  }
  ctx.stroke()
  const bolt = t % 420
  if (bolt < 6 && !prefersReducedMotion()) {
    ctx.fillStyle = `rgba(230,240,255,${bolt < 3 ? 0.18 : 0.08})`
    ctx.fillRect(0, 0, W, H)
  }
}

/**
 * A propeller plane pointing up the screen at (0, 0) before rotation, about
 * 26 wide at scale 1. `squash` narrows the wings for banking and rolling.
 */
function drawPlane(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  look: PlaneLook,
  options: {
    angle?: number
    scale?: number
    squash?: number
    engines?: number
    t?: number
    alpha?: number
    belly?: boolean
  } = {},
) {
  const { angle = 0, scale = 1, squash = 1, engines = 1, t = 0, alpha = 1, belly = false } = options
  const shadow = look === SHADOW
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(scale * squash, scale)
  ctx.globalAlpha = alpha
  const wing = belly ? look.dark : look.wing
  // Main wing.
  ctx.fillStyle = wing
  ctx.beginPath()
  ctx.moveTo(-13, 0)
  ctx.lineTo(-2, -3)
  ctx.lineTo(2, -3)
  ctx.lineTo(13, 0)
  ctx.lineTo(12, 3)
  ctx.lineTo(-12, 3)
  ctx.closePath()
  ctx.fill()
  if (!shadow) {
    ctx.fillStyle = look.dark
    ctx.fillRect(-12, 2, 24, 1)
    ctx.fillStyle = look.accent
    ctx.fillRect(-13, -0.5, 2.5, 3)
    ctx.fillRect(10.5, -0.5, 2.5, 3)
  }
  // Tailplane.
  ctx.fillStyle = wing
  ctx.beginPath()
  ctx.moveTo(-6, 10)
  ctx.lineTo(6, 10)
  ctx.lineTo(5, 12.5)
  ctx.lineTo(-5, 12.5)
  ctx.closePath()
  ctx.fill()
  // Fuselage.
  ctx.fillStyle = belly ? look.dark : look.body
  ctx.beginPath()
  ctx.ellipse(0, 0, 3, 12, 0, 0, Math.PI * 2)
  ctx.fill()
  if (!shadow) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)'
    ctx.beginPath()
    ctx.ellipse(1.2, 0.5, 1.6, 11, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.28)'
    ctx.fillRect(-1.6, -8, 1, 12)
    if (!belly) {
      ctx.fillStyle = look.canopy
      ctx.beginPath()
      ctx.ellipse(0, -3.5, 1.7, 3.2, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.55)'
      ctx.fillRect(-0.9, -5.5, 0.8, 2)
    }
    ctx.fillStyle = look.dark
    ctx.fillRect(-1, 9, 2, 4)
  }
  // Engines and spinning propellers.
  const mounts = engines === 1 ? [0] : engines === 2 ? [-7] : [-9, -5]
  const spots = engines === 1 ? [0] : mounts.flatMap((m) => [m, -m])
  for (const ex of spots) {
    const ey = ex === 0 ? -12 : -2.5
    if (ex !== 0 && !shadow) {
      ctx.fillStyle = look.dark
      ctx.beginPath()
      ctx.ellipse(ex, ey + 1.5, 1.8, 3.2, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    if (shadow) continue
    ctx.fillStyle = look.dark
    circle(ctx, ex, ey, 1.4, look.dark)
    const spin = Math.sin(t * 1.7 + ex)
    ctx.fillStyle = 'rgba(230,230,220,0.38)'
    ctx.fillRect(ex - 4.5 * Math.abs(spin) - 0.5, ey - 0.6, 9 * Math.abs(spin) + 1, 1.2)
    ctx.fillStyle = 'rgba(230,230,220,0.14)'
    ctx.beginPath()
    ctx.ellipse(ex, ey, 4.5, 1.2, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

function drawHero(ctx: CanvasRenderingContext2D, s: Squad, t: number, shadowPass: boolean) {
  let squash = 1 - Math.abs(s.bank) * 0.22
  let lift = 1
  let belly = false
  if (s.roll > 0) {
    const p = 1 - s.roll / ROLL_TIME
    const c = Math.cos(p * Math.PI * 2)
    squash = Math.max(0.12, Math.abs(c))
    belly = c < 0
    lift = 1 + Math.sin(p * Math.PI) * 0.3
  }
  if (shadowPass) {
    const off = 10 + (lift - 1) * 30
    drawPlane(ctx, s.x + off * 0.6, s.y + off, SHADOW, { scale: 0.8, squash, alpha: 0.25 })
    if (s.escorts) {
      drawPlane(ctx, s.x - 20 + 6, s.y + 14, SHADOW, { scale: 0.55, alpha: 0.22 })
      drawPlane(ctx, s.x + 20 + 6, s.y + 14, SHADOW, { scale: 0.55, alpha: 0.22 })
    }
    return
  }
  if (s.escorts) {
    const bob = Math.sin(t / 14) * 1.5
    drawPlane(ctx, s.x - 20, s.y + 4 + bob, ESCORT, { scale: 0.68, t, squash: 1 - Math.abs(s.bank) * 0.2 })
    drawPlane(ctx, s.x + 20, s.y + 4 - bob, ESCORT, { scale: 0.68, t, squash: 1 - Math.abs(s.bank) * 0.2 })
  }
  drawPlane(ctx, s.x, s.y, HERO, { scale: lift, squash, t, belly })
  if (s.invuln > 0 || s.roll > 0) flare(ctx, s.x, s.y, 16, 'rgba(201,241,80,0.25)')
}

function drawFoe(ctx: CanvasRenderingContext2D, f: Bandit, t: number, shadowPass: boolean) {
  const moving = Math.hypot(f.vx, f.vy) > 0.05
  const angle = moving ? Math.atan2(f.vy, f.vx) + Math.PI / 2 : Math.PI
  const big = f.kind === 'bomber'
  const scale = big ? 1.9 : 0.78
  if (shadowPass) {
    drawPlane(ctx, f.x + 7, f.y + 11, SHADOW, { angle, scale: scale * 0.8, alpha: 0.22 })
    return
  }
  const look = f.flash > 0 ? WHITE : big ? BOMBER : f.group ? RED_FIGHTER : FIGHTER
  const bank = f.kind === 'fighter' ? 1 - Math.min(0.4, Math.abs(f.vx) * 0.15) : 1
  drawPlane(ctx, f.x, f.y, look, { angle, scale, t, engines: big ? 4 : 1, squash: bank })
  if (big && f.hp < f.max) {
    meter(ctx, f.x - 14, f.y - 20, 28, 2, f.hp / f.max, PAL.orange)
    if (f.hp < f.max / 2 && t % 6 < 3) {
      circle(ctx, f.x - 8 + hash(t) * 16, f.y - 4 + hash(t + 1) * 6, 2.5, 'rgba(70,70,70,0.6)')
    }
  }
}

function drawShip(ctx: CanvasRenderingContext2D, f: Bandit, s: Squad, t: number) {
  const { x, y } = f
  // Wake.
  const wake = ctx.createLinearGradient(0, y + 20, 0, y + 56)
  wake.addColorStop(0, 'rgba(220,240,250,0.3)')
  wake.addColorStop(1, 'rgba(220,240,250,0)')
  ctx.fillStyle = wake
  ctx.beginPath()
  ctx.moveTo(x - 7, y + 22)
  ctx.lineTo(x + 7, y + 22)
  ctx.lineTo(x + 16, y + 56)
  ctx.lineTo(x - 16, y + 56)
  ctx.closePath()
  ctx.fill()
  const flash = f.flash > 0
  // Hull.
  ctx.fillStyle = flash ? '#fff' : '#4e5662'
  ctx.beginPath()
  ctx.moveTo(x, y - 28)
  ctx.quadraticCurveTo(x + 11, y - 12, x + 10, y + 10)
  ctx.lineTo(x + 8, y + 25)
  ctx.lineTo(x - 8, y + 25)
  ctx.lineTo(x - 10, y + 10)
  ctx.quadraticCurveTo(x - 11, y - 12, x, y - 28)
  ctx.fill()
  if (!flash) {
    ctx.fillStyle = '#6a7380'
    ctx.beginPath()
    ctx.moveTo(x, y - 24)
    ctx.quadraticCurveTo(x + 8, y - 10, x + 7, y + 10)
    ctx.lineTo(x + 6, y + 22)
    ctx.lineTo(x - 6, y + 22)
    ctx.lineTo(x - 7, y + 10)
    ctx.quadraticCurveTo(x - 8, y - 10, x, y - 24)
    ctx.fill()
    ctx.fillStyle = '#3a414c'
    ctx.fillRect(x - 4, y - 2, 8, 12)
    ctx.fillStyle = '#8a929e'
    ctx.fillRect(x - 3, y, 6, 3)
    circle(ctx, x, y + 14, 2.2, '#2a3038')
    ctx.fillStyle = 'rgba(80,80,80,0.5)'
    circle(ctx, x + 1, y + 14 - ((t / 3) % 10), 2 + ((t / 3) % 10) * 0.2, 'rgba(90,90,90,0.35)')
  }
  // Deck gun, aimed at the player.
  const gx = x
  const gy = y - 10
  const a = Math.atan2(s.y - gy, s.x - gx)
  ctx.strokeStyle = flash ? '#fff' : '#1e232a'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(gx, gy)
  ctx.lineTo(gx + Math.cos(a) * 8, gy + Math.sin(a) * 8)
  ctx.stroke()
  ctx.lineWidth = 1
  circle(ctx, gx, gy, 3.6, flash ? '#fff' : '#2e353e')
  circle(ctx, gx - 0.8, gy - 0.8, 1.3, '#7a8490')
  if (f.hp < f.max) meter(ctx, x - 10, y - 34, 20, 2, f.hp / f.max, PAL.orange)
}

function drawBoss(ctx: CanvasRenderingContext2D, b: Boss, s: Squad, t: number, shadowPass: boolean) {
  const stage = s.stage
  const look = b.flash > 0 ? WHITE : BOSS_LOOKS[stage % BOSS_LOOKS.length]
  const scale = 3.3 + stage * 0.25
  const tilt = b.dying ? Math.sin(b.dying / 9) * 0.12 : 0
  if (shadowPass) {
    if (stage === 2) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)'
      ctx.beginPath()
      ctx.ellipse(b.x + 14, b.y + 26, 50, 20, 0, 0, Math.PI * 2)
      ctx.fill()
    } else drawPlane(ctx, b.x + 14, b.y + 24, SHADOW, { angle: Math.PI + tilt, scale: scale * 0.8, alpha: 0.22 })
    return
  }
  if (stage === 2) drawAirship(ctx, b, look, t)
  else drawPlane(ctx, b.x, b.y, look, { angle: Math.PI + tilt, scale, t, engines: 4 })
  if (!b.dying) {
    for (const part of b.parts) {
      const px = b.x + part.dx
      const py = b.y + part.dy
      if (part.hp <= 0) {
        circle(ctx, px, py, 4.5, '#1a1612')
        if (t % 8 < 4) circle(ctx, px + 1, py - 3 - ((t / 2) % 6), 2.5, 'rgba(80,80,80,0.5)')
        continue
      }
      const a = Math.atan2(s.y - py, s.x - px)
      ctx.strokeStyle = part.flash ? '#fff' : '#15181c'
      ctx.lineWidth = 2.4
      ctx.beginPath()
      ctx.moveTo(px, py)
      ctx.lineTo(px + Math.cos(a) * 8, py + Math.sin(a) * 8)
      ctx.stroke()
      ctx.lineWidth = 1
      circle(ctx, px, py, 5, part.flash ? '#fff' : '#262a30')
      circle(ctx, px, py, 3.4, part.flash ? '#fff' : '#3e444e')
      circle(ctx, px - 1, py - 1, 1.2, look.accent)
    }
    const pulse = 0.5 + Math.sin(t / 8) * 0.5
    flare(ctx, b.x, b.y + 4, 16, `rgba(255,90,70,${0.25 + pulse * 0.25})`)
  } else if (t % 4 < 2) flare(ctx, b.x + hash(t) * 40 - 20, b.y + hash(t + 3) * 20 - 10, 20, 'rgba(255,160,80,0.7)')
}

function drawAirship(ctx: CanvasRenderingContext2D, b: Boss, look: PlaneLook, t: number) {
  const { x, y } = b
  // Fins.
  ctx.fillStyle = look.dark
  ctx.beginPath()
  ctx.moveTo(x - 14, y - 26)
  ctx.lineTo(x - 26, y - 40)
  ctx.lineTo(x - 6, y - 30)
  ctx.moveTo(x + 14, y - 26)
  ctx.lineTo(x + 26, y - 40)
  ctx.lineTo(x + 6, y - 30)
  ctx.fill()
  // Envelope.
  ctx.fillStyle = look.body
  ctx.beginPath()
  ctx.ellipse(x, y - 2, 46, 30, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = look.wing
  ctx.beginPath()
  ctx.ellipse(x + 6, y + 2, 38, 24, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'
  ctx.lineWidth = 1
  for (let k = -2; k <= 2; k += 1) {
    ctx.beginPath()
    ctx.ellipse(x, y - 2, Math.abs(k) * 10 + 2, 30, 0, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.fillStyle = 'rgba(255,255,255,0.16)'
  ctx.beginPath()
  ctx.ellipse(x - 16, y - 14, 18, 7, -0.3, 0, Math.PI * 2)
  ctx.fill()
  // Gondola and engines.
  ctx.fillStyle = look.dark
  ctx.fillRect(x - 10, y + 18, 20, 9)
  ctx.fillStyle = look.accent
  ctx.fillRect(x - 8, y + 21, 16, 2)
  for (const ex of [-44, 44]) {
    ctx.fillStyle = look.dark
    ctx.fillRect(x + ex - 3, y - 2, 6, 10)
    const spin = Math.abs(Math.sin(t * 1.5 + ex))
    ctx.fillStyle = 'rgba(230,230,220,0.4)'
    ctx.fillRect(x + ex - 5 * spin, y + 9, 10 * spin, 1.2)
  }
}

function drawItem(ctx: CanvasRenderingContext2D, x: number, y: number, kind: ItemKind, t: number) {
  const color = ITEM_COLOR[kind]
  flare(ctx, x, y, 15, `rgba(255,255,255,${0.18 + Math.sin(t / 6) * 0.08})`)
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(Math.max(0.25, Math.abs(Math.cos(t / 18))), 1)
  circle(ctx, 0, 0, 7.5, '#14170f')
  circle(ctx, 0, 0, 6.5, color)
  circle(ctx, 0, 0, 5, '#14170f')
  ctx.restore()
  text(ctx, kind, x, y + 0.5, { size: 7, color, weight: 900 })
}

function drawShots(ctx: CanvasRenderingContext2D, s: Squad, t: number) {
  for (const shot of s.shots) {
    if (shot.foe) {
      circle(ctx, shot.x, shot.y, shot.r + 1.2, 'rgba(255,70,60,0.35)')
      circle(ctx, shot.x, shot.y, shot.r, Math.floor(t / 4) % 2 ? '#ff5a4a' : '#ff8a4a')
      circle(ctx, shot.x, shot.y, shot.r * 0.5, '#fff4d8')
      continue
    }
    const tail = shot.vx ? 0.6 : 0
    ctx.strokeStyle = 'rgba(255,240,140,0.45)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(shot.x - shot.vx * tail, shot.y + 5)
    ctx.lineTo(shot.x, shot.y - 2)
    ctx.stroke()
    ctx.strokeStyle = shot.dmg < 1 ? '#d8f0a0' : '#fffbe0'
    ctx.lineWidth = 1.4
    ctx.stroke()
    ctx.lineWidth = 1
  }
}
