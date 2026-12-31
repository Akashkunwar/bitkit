import { useRef, useState } from 'react'
import {
  ARENA,
  BASE_AT,
  brickAt,
  enemiesLeft,
  FOE_STATS,
  freshTanks,
  groundAt,
  stepTanks,
  TANK_MAPS,
  TANK_STAGE_NAMES,
  type FoeKind,
  type PowerKind,
  type TankDir,
  type TankEvent,
  type Tanks,
  type TankUnit,
} from '../../lib/games/tanks'
import {
  circle,
  DPad,
  GameShell,
  PadActions,
  PadButton,
  PAL,
  Particles,
  Popups,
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
import { banner, flare, hash, keyMap, useHud } from './retroArt'

const PAD = 8
const SIDE = 36
const W = PAD + ARENA + PAD + SIDE
const H = PAD + ARENA + PAD
const ZOOM = 3
const INTRO = 110
const STAGES = TANK_MAPS.length
const KEYS = keyMap({ fire: ['z', 'Z', 'j', 'J', ' ', 'Enter'] })
const DIRS = ['up', 'down', 'left', 'right'] as const
const ANGLE: Record<TankDir, number> = { up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 }

const FOE_NAME: Record<FoeKind, string> = { basic: 'Scout', fast: 'Runner', heavy: 'Gunner', armor: 'Bulwark' }
const POWER_NAME: Record<PowerKind, string> = {
  star: 'Gun up',
  helmet: 'Shield',
  shovel: 'Steel wall',
  clock: 'Freeze',
  grenade: 'Blast',
  tank: 'Extra tank',
}

type Livery = { hull: string; dark: string; light: string; turret: string }
const LIVERY: Record<'player' | FoeKind, Livery> = {
  player: { hull: PAL.lime, dark: PAL.limeDeep, light: '#e6ff9a', turret: '#b4dc3c' },
  basic: { hull: '#b9bfae', dark: '#7c8272', light: '#e4e8da', turret: '#a2a896' },
  fast: { hull: '#e0b85a', dark: '#9c7a2e', light: '#f6dc9a', turret: '#c89e44' },
  heavy: { hull: '#d8714e', dark: '#8e3e26', light: '#f3a88a', turret: '#bd5a3a' },
  armor: { hull: '#7f92c4', dark: '#46567e', light: '#b8c6ea', turret: '#6a7cae' },
}
/** Armoured tanks change colour as they lose plating. */
const ARMOR_HP: Livery[] = [
  { hull: '#e88c8c', dark: '#9a4848', light: '#ffc6c6', turret: '#cc7070' },
  { hull: '#c98ac8', dark: '#7c4a7a', light: '#ecc4ea', turret: '#ae70ac' },
  { hull: '#a08ad8', dark: '#5e4a90', light: '#d0c4f4', turret: '#8a72c4' },
  LIVERY.armor,
]
const BONUS: Livery = { hull: '#ff6b5b', dark: '#a8352a', light: '#ffc0b6', turret: '#e0503f' }
const FROZEN: Livery = { hull: '#9fd8ec', dark: '#5a8fa4', light: '#e2f6ff', turret: '#82c2d8' }

type Fx = {
  particles: Particles
  popups: Popups
  shake: Shake
  flashes: { x: number; y: number; r: number; life: number; max: number }[]
  muzzles: { x: number; y: number; dir: TankDir; life: number }[]
}

export default function TanksTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const game = useRef<Tanks>(freshTanks())
  const intro = useRef(INTRO)
  const frame = useRef(0)
  const fx = useRef<Fx>({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    flashes: [],
    muzzles: [],
  })
  const { ref, get } = useCanvas(W * ZOOM, H * ZOOM)
  const input = useInput(KEYS, phase === 'playing')
  const [hud, pushHud] = useHud({ score: 0, lives: 3, stage: 0, left: 18, lost: '' })

  const sync = () => {
    const s = game.current
    pushHud({ score: s.score, lives: s.lives, stage: s.stage, left: enemiesLeft(s), lost: s.lost })
  }

  const boom = (x: number, y: number, big: boolean) => {
    const { particles, flashes } = fx.current
    particles.burst(x + PAD, y + PAD, {
      color: [PAL.yellow, PAL.orange, PAL.red, '#fff6c8', '#5a5040'],
      count: big ? 30 : 10,
      speed: big ? 2.6 : 1.4,
      life: big ? 36 : 18,
      size: big ? 3 : 2,
      gravity: 0,
    })
    flashes.push({ x: x + PAD, y: y + PAD, r: big ? 26 : 10, life: big ? 18 : 8, max: big ? 18 : 8 })
  }

  const handle = (event: TankEvent) => {
    const { particles, popups, shake } = fx.current
    const x = event.x + PAD
    const y = event.y + PAD
    switch (event.type) {
      case 'fire':
        if (event.value) sfx('shoot', 1.25)
        else sfx('shoot', 0.6)
        break
      case 'brick':
        if (event.value) sfx('hit', 0.7)
        particles.burst(x, y, { color: ['#c8693e', '#8a4426', '#e8a070'], count: 6, speed: 1.2, life: 14, size: 2 })
        boom(event.x, event.y, false)
        break
      case 'steel':
        if (event.value) sfx('tick')
        particles.burst(x, y, { color: [PAL.white, '#c8ccd4'], count: 4, speed: 1.2, life: 8, size: 1.5 })
        break
      case 'cancel':
        sfx('tick', 0.7)
        particles.burst(x, y, { color: [PAL.white, PAL.yellow], count: 6, speed: 1.5, life: 10, size: 1.5 })
        break
      case 'hit':
        sfx('hit', 1.4)
        particles.burst(x, y, { color: [PAL.white, '#c8ccd4', PAL.yellow], count: 6, speed: 1.6, life: 12, size: 2 })
        break
      case 'kill':
        sfx('boom', event.kind === 'armor' ? 0.8 : 1.1)
        boom(event.x, event.y, true)
        shake.add(3)
        if (event.value) popups.add(x, y - 6, String(event.value), PAL.ink, 8)
        break
      case 'die':
        sfx('hurt')
        window.setTimeout(() => sfx('boom', 0.7), 80)
        boom(event.x, event.y, true)
        shake.add(8)
        break
      case 'respawn':
        sfx('whoosh')
        break
      case 'base':
        sfx('boom', 0.5)
        window.setTimeout(() => sfx('lose'), 300)
        boom(event.x, event.y, true)
        boom(event.x - 6, event.y + 4, true)
        shake.add(14)
        break
      case 'spawn':
        sfx('blip', 0.7)
        break
      case 'drop':
        sfx('select')
        break
      case 'power':
        sfx('power')
        popups.add(x, y - 10, POWER_NAME[event.kind as PowerKind], PAL.lime, 8)
        particles.burst(x, y, { color: [PAL.lime, PAL.yellow, PAL.white], count: 16, speed: 2 })
        if (event.kind === 'grenade') shake.add(10)
        break
      case 'clear':
        sfx('level')
        break
      case 'stage':
        intro.current = INTRO
        break
      case 'won':
        sfx('win')
        break
    }
  }

  const update = () => {
    const { particles, popups, shake } = fx.current
    particles.step()
    popups.step()
    shake.step()
    fx.current.flashes = fx.current.flashes.filter((f) => (f.life -= 1) > 0)
    fx.current.muzzles = fx.current.muzzles.filter((m) => (m.life -= 1) > 0)
    frame.current += 1
    if (phaseRef.current !== 'playing') return
    if (intro.current > 0) {
      intro.current -= 1
      if (intro.current > 40) return
    }
    const i = input.current
    const prev = game.current
    const next = stepTanks(prev, { dir: i.latest(DIRS) as TankDir | null, fire: i.down('fire') })
    game.current = next
    for (const event of next.events) {
      if (event.type === 'fire') {
        const owner = event.value
          ? next.player
          : next.foes.find((f) => Math.hypot(f.x + 8 - event.x, f.y + 8 - event.y) < 12)
        if (owner) fx.current.muzzles.push({ x: event.x, y: event.y, dir: owner.dir, life: 4 })
      }
      handle(event)
    }
    // The tally rows tick in as the clear screen fills.
    if (next.clear && [40, 70, 100, 130].includes(next.clear)) sfx('score')
    sync()
    if (next.won) setPhase('won')
    else if (next.dead) setPhase('over')
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    ctx.scale(ZOOM, ZOOM)
    const s = game.current
    const t = frame.current
    const { particles, popups, shake, flashes, muzzles } = fx.current
    ctx.fillStyle = '#0e100b'
    ctx.fillRect(0, 0, W, H)
    shake.apply(ctx)
    ctx.save()
    ctx.translate(PAD, PAD)
    drawFloor(ctx, s, t)
    drawBase(ctx, s, t)
    for (const item of s.powerups) {
      if (item.life < 180 && Math.floor(t / 6) % 2) continue
      drawPower(ctx, item.kind, item.x, item.y, t)
    }
    for (const f of s.foes) drawUnit(ctx, s, f, t)
    if (s.player.hp > 0 && s.respawn === 0) drawUnit(ctx, s, s.player, t)
    drawTrees(ctx, s)
    for (const m of muzzles) drawMuzzle(ctx, m.x, m.y, m.dir, m.life)
    drawShells(ctx, s)
    ctx.restore()
    particles.draw(ctx)
    for (const f of flashes) flare(ctx, f.x, f.y, f.r, 'rgba(255,200,120,0.9)', f.life / f.max)
    popups.draw(ctx)
    shake.restore(ctx)
    drawSide(ctx, s, t)
    if (s.freeze > 0) {
      ctx.fillStyle = `rgba(150,220,255,${0.06 + 0.03 * Math.sin(t / 8)})`
      ctx.fillRect(PAD, PAD, ARENA, ARENA)
    }
    if (intro.current > 0 && phaseRef.current === 'playing' && !s.clear) {
      banner(
        ctx,
        PAD * 2 + ARENA,
        H,
        `Stage ${s.stage + 1} · ${TANK_STAGE_NAMES[s.stage]}`,
        `${enemiesLeft(s)} tanks inbound. Guard the beacon.`,
        Math.min(1, intro.current / 20),
      )
    }
    if (s.clear) drawTally(ctx, s)
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const load = (at: number) => {
    game.current = freshTanks((Date.now() % 100000) + 1, at)
    intro.current = INTRO
    fx.current.particles.clear()
    fx.current.popups.clear()
    fx.current.flashes = []
    fx.current.muzzles = []
    sync()
  }
  const stages = useStageStart('tanks', phase, hud.stage, STAGES, load)
  const restart = () => {
    stages.begin()
    load(stages.from)
    setPhase('playing')
  }

  return (
    <GameShell
      id="tanks"
      title="Tank Defence"
      lede="Drive a light tank through six arenas and hold off every wave. Bricks chip away, steel holds, trees hide you, and the beacon at the bottom must not fall."
      phase={phase}
      score={hud.score}
      practice={stages.practice}
      toolbar={stages.picker}
      hud={[
        { label: 'Score', value: hud.score, tone: 'accent' },
        { label: 'Stage', value: `${hud.stage + 1}/${STAGES}` },
        { label: 'Foes', value: hud.left },
      ]}
      onStart={() => {
        stages.begin()
        intro.current = INTRO
        setPhase('playing')
      }}
      onRestart={restart}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Each stage sends a column of enemy tanks from the three gates at the top. Destroy them all before they break
          through the wall round your beacon. Red flashing tanks drop a power-up when hit: a stronger gun, a shield, a
          steel wall, a freeze, a blast, or an extra tank.
        </p>
      }
      help={[
        ['← → ↑ ↓', 'drive'],
        ['Z J Space', 'fire (hold)'],
      ]}
      overTitle={hud.lost === 'base' ? 'Beacon destroyed' : 'Game over'}
      wonTitle="All arenas held"
      message={
        phase === 'won'
          ? 'Every wave is down and the beacon still shines.'
          : hud.lost === 'base'
            ? `The beacon fell on stage ${hud.stage + 1}.`
            : `Out of tanks on stage ${hud.stage + 1}.`
      }
      stageWidth={W}
      stageHeight={H}
      maxWidth={600}
      pad={
        <TouchPad>
          <DPad input={input} />
          <PadActions>
            <PadButton name="fire" label="Fire" input={input} />
          </PadActions>
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`Tank battle, stage ${hud.stage + 1} of ${STAGES}. Score ${hud.score}, ${hud.lives} lives, ${hud.left} enemy tanks left.`}
      />
    </GameShell>
  )
}

/* ---------- Drawing ---------- */

function drawFloor(ctx: CanvasRenderingContext2D, s: Tanks, t: number) {
  ctx.fillStyle = '#171a12'
  ctx.fillRect(0, 0, ARENA, ARENA)
  // Faint gravel and cell seams.
  ctx.fillStyle = 'rgba(255,255,255,0.025)'
  for (let i = 0; i < 13; i += 1) {
    ctx.fillRect(i * 16, 0, 0.5, ARENA)
    ctx.fillRect(0, i * 16, ARENA, 0.5)
  }
  for (let i = 0; i < 140; i += 1) {
    ctx.fillStyle = hash(i) > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.25)'
    ctx.fillRect(hash(i + 0.3) * ARENA, hash(i + 0.7) * ARENA, 1, 1)
  }
  // Ground under the bricks: water, ice, steel.
  for (let hy = 0; hy < 26; hy += 1) {
    for (let hx = 0; hx < 26; hx += 1) {
      const g = groundAt(s, hx, hy)
      const x = hx * 8
      const y = hy * 8
      if (g === '~') {
        ctx.fillStyle = '#1d4f7a'
        ctx.fillRect(x, y, 8, 8)
        const wave = Math.floor(t / 14 + hx * 0.7 + hy * 1.3) % 3
        ctx.fillStyle = 'rgba(160,210,255,0.55)'
        ctx.fillRect(x + 1 + wave, y + 2, 3, 0.8)
        ctx.fillRect(x + 4 - wave, y + 5.5, 3, 0.8)
      } else if (g === '=') {
        ctx.fillStyle = '#b9d4de'
        ctx.fillRect(x, y, 8, 8)
        ctx.fillStyle = 'rgba(255,255,255,0.7)'
        ctx.fillRect(x + ((hx + hy) % 2) * 3 + 1, y + 1, 2, 0.8)
        ctx.fillStyle = 'rgba(80,120,140,0.35)'
        ctx.fillRect(x, y + 7.5, 8, 0.5)
      } else if (g === 'S') {
        ctx.fillStyle = '#6f7680'
        ctx.fillRect(x, y, 8, 8)
        ctx.fillStyle = '#c8ced6'
        ctx.fillRect(x, y, 8, 1)
        ctx.fillRect(x, y, 1, 8)
        ctx.fillStyle = '#3e434a'
        ctx.fillRect(x, y + 7, 8, 1)
        ctx.fillRect(x + 7, y, 1, 8)
        ctx.fillStyle = '#a4abb4'
        ctx.fillRect(x + 2.5, y + 2.5, 3, 3)
      }
    }
  }
  // Bricks, 4-unit bits laid in courses.
  for (let by = 0; by < 52; by += 1) {
    for (let bx = 0; bx < 52; bx += 1) {
      if (!brickAt(s, bx, by)) continue
      const x = bx * 4
      const y = by * 4
      ctx.fillStyle = (bx + (by >> 1)) % 3 === 0 ? '#b8623a' : '#c66e42'
      ctx.fillRect(x, y, 4, 4)
      ctx.fillStyle = '#e39a6c'
      ctx.fillRect(x, y, 4, 0.6)
      ctx.fillStyle = '#6e3420'
      ctx.fillRect(x, y + 3.4, 4, 0.6)
      if ((bx + by) % 2 === 0) ctx.fillRect(x, y, 0.6, 3.4)
    }
  }
}

function drawTrees(ctx: CanvasRenderingContext2D, s: Tanks) {
  for (let hy = 0; hy < 26; hy += 1) {
    for (let hx = 0; hx < 26; hx += 1) {
      if (groundAt(s, hx, hy) !== '%') continue
      const x = hx * 8
      const y = hy * 8
      ctx.fillStyle = '#1f5a26'
      ctx.fillRect(x, y, 8, 8)
      circle(ctx, x + 2.5, y + 2.5, 2.8, '#2f7a32')
      circle(ctx, x + 6, y + 3, 2.6, '#3b8f3a')
      circle(ctx, x + 3.5, y + 6, 2.6, '#357f35')
      circle(ctx, x + 6.5, y + 6.5, 2, '#2a6c2e')
      ctx.fillStyle = 'rgba(190,240,140,0.35)'
      ctx.fillRect(x + 1.5, y + 1.5, 1.2, 1.2)
      ctx.fillRect(x + 5.2, y + 2, 1.2, 1.2)
    }
  }
}

function drawBase(ctx: CanvasRenderingContext2D, s: Tanks, t: number) {
  const x = BASE_AT.x
  const y = BASE_AT.y
  ctx.fillStyle = '#20241a'
  ctx.fillRect(x, y, 16, 16)
  if (!s.base) {
    // Rubble and smoke.
    ctx.fillStyle = '#3a3a34'
    ctx.fillRect(x + 2, y + 10, 12, 5)
    ctx.fillStyle = '#55554c'
    ctx.fillRect(x + 4, y + 8, 4, 3)
    ctx.fillRect(x + 9, y + 9, 4, 2)
    for (let i = 0; i < 3; i += 1) {
      const k = (t / 40 + i / 3) % 1
      circle(
        ctx,
        x + 6 + i * 2 + Math.sin(t / 20 + i) * 2,
        y + 8 - k * 14,
        2 + k * 3,
        `rgba(90,90,90,${0.5 * (1 - k)})`,
      )
    }
    return
  }
  // A beacon tower: stepped plinth, mast, and a pulsing lamp.
  const pulse = 0.5 + 0.5 * Math.sin(t / 12)
  flare(ctx, x + 8, y + 5, 14, `rgba(201,241,80,${0.25 + pulse * 0.25})`)
  ctx.fillStyle = '#4a5240'
  ctx.fillRect(x + 2, y + 12, 12, 3)
  ctx.fillStyle = '#5f6a50'
  ctx.fillRect(x + 4, y + 9, 8, 3)
  ctx.fillStyle = '#7a8666'
  ctx.fillRect(x + 4, y + 9, 8, 1)
  ctx.fillStyle = '#8a9476'
  ctx.fillRect(x + 7, y + 5, 2, 4)
  circle(ctx, x + 8, y + 4.5, 2.8, PAL.limeDeep)
  circle(ctx, x + 8, y + 4.5, 1.8 + pulse * 0.5, PAL.lime)
  circle(ctx, x + 7.4, y + 3.8, 0.7, '#f8ffe0')
  // A small pennant.
  ctx.fillStyle = PAL.lime
  ctx.beginPath()
  ctx.moveTo(x + 9, y + 0.5)
  ctx.lineTo(x + 13 + Math.sin(t / 10), y + 1.5)
  ctx.lineTo(x + 9, y + 2.5)
  ctx.fill()
  ctx.fillStyle = '#8a9476'
  ctx.fillRect(x + 8.5, y, 0.8, 3)
}

function liveryOf(s: Tanks, u: TankUnit, t: number): Livery {
  if (u.kind === 'player') return LIVERY.player
  if (u.bonus && Math.floor(t / 8) % 2 === 0) return BONUS
  if (s.freeze > 0) return FROZEN
  if (u.kind === 'armor') return ARMOR_HP[Math.max(0, Math.min(3, u.hp - 1))]
  return LIVERY[u.kind]
}

function drawUnit(ctx: CanvasRenderingContext2D, s: Tanks, u: TankUnit, t: number) {
  const cx = u.x + 8
  const cy = u.y + 8
  if (u.spawn > 0) {
    drawSparkle(ctx, cx, cy, t, u.spawn)
    return
  }
  const L = liveryOf(s, u, t)
  const flash = u.flash > 0 && u.flash % 2 === 0
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(ANGLE[u.dir])
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  ctx.fillRect(-7, -6, 15, 15)
  drawHull(ctx, u.kind, flash ? { hull: '#fff', dark: '#ddd', light: '#fff', turret: '#eee' } : L, u.tread)
  ctx.restore()
  if (u.kind === 'player' && u.shield > 0) {
    const a = u.shield < 90 && Math.floor(t / 4) % 2 ? 0.25 : 0.7
    ctx.strokeStyle = `rgba(140,230,255,${a})`
    ctx.lineWidth = 1
    ctx.setLineDash([2, 2])
    ctx.lineDashOffset = -t / 2
    ctx.beginPath()
    ctx.arc(cx, cy, 10.5, 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])
  }
}

/** A tank facing up, centred on the origin. */
function drawHull(ctx: CanvasRenderingContext2D, kind: TankUnit['kind'], L: Livery, tread: number) {
  const slim = kind === 'fast'
  const wide = kind === 'armor'
  const tw = slim ? 3 : 4
  const half = wide ? 8 : 7.5
  // Treads with moving links.
  for (const side of [-1, 1]) {
    const x = side < 0 ? -half : half - tw
    ctx.fillStyle = '#25271f'
    ctx.fillRect(x, -7.5, tw, 15)
    ctx.fillStyle = '#4a4d40'
    const off = (tread * 1.6) % 3
    for (let k = -8 + off; k < 7.5; k += 3) ctx.fillRect(x + 0.4, Math.max(-7.5, k), tw - 0.8, 1)
  }
  // Hull.
  const hx = -half + tw - 0.5
  const hw = (half - tw + 0.5) * 2
  ctx.fillStyle = L.dark
  ctx.fillRect(hx, -6, hw, 13)
  ctx.fillStyle = L.hull
  ctx.fillRect(hx + 0.6, -5.4, hw - 1.2, 11.4)
  ctx.fillStyle = L.light
  ctx.fillRect(hx + 0.6, -5.4, hw - 1.2, 1)
  if (wide) {
    ctx.fillStyle = L.dark
    ctx.fillRect(hx + 1.5, -3.5, hw - 3, 0.8)
    ctx.fillRect(hx + 1.5, 3, hw - 3, 0.8)
  }
  // Barrel.
  const long = kind === 'heavy' ? 10 : 8.5
  const bw = kind === 'heavy' ? 2.6 : 2
  ctx.fillStyle = L.dark
  ctx.fillRect(-bw / 2, -long, bw, long - 1)
  ctx.fillStyle = L.light
  ctx.fillRect(-bw / 2, -long, bw / 2, long - 2)
  ctx.fillStyle = '#1a1c16'
  ctx.fillRect(-bw / 2 - 0.4, -long, bw + 0.8, 1.2)
  // Turret.
  circle(ctx, 0, 0.6, kind === 'armor' ? 4.2 : 3.6, L.dark)
  circle(ctx, 0, 0.2, kind === 'armor' ? 3.6 : 3, L.turret)
  circle(ctx, -1, -0.8, 1, L.light)
  if (kind === 'player') {
    ctx.fillStyle = '#1a1d15'
    ctx.fillRect(-1, 3.5, 2, 2)
  }
}

function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, left: number) {
  const r = 3 + Math.abs(Math.sin(t / 4)) * 5
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(t / 10)
  ctx.fillStyle = left % 8 < 4 ? PAL.white : PAL.yellow
  ctx.beginPath()
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2
    const rr = i % 2 ? r * 0.3 : r
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
  flare(ctx, x, y, 10, 'rgba(255,240,180,0.6)')
}

function drawMuzzle(ctx: CanvasRenderingContext2D, x: number, y: number, dir: TankDir, life: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(ANGLE[dir])
  ctx.globalAlpha = life / 4
  ctx.fillStyle = '#fff6c8'
  ctx.beginPath()
  ctx.moveTo(-3, 1)
  ctx.lineTo(0, -5)
  ctx.lineTo(3, 1)
  ctx.fill()
  ctx.fillStyle = PAL.orange
  ctx.fillRect(-1, -2, 2, 3)
  ctx.restore()
}

function drawShells(ctx: CanvasRenderingContext2D, s: Tanks) {
  for (const b of s.shells) {
    const vertical = b.dir === 'up' || b.dir === 'down'
    const back = b.dir === 'up' || b.dir === 'left' ? 1 : -1
    ctx.fillStyle = b.foe ? 'rgba(255,120,90,0.35)' : 'rgba(220,255,140,0.35)'
    if (vertical) ctx.fillRect(b.x - 1, b.y + (back > 0 ? 0 : -6), 2, 6)
    else ctx.fillRect(b.x + (back > 0 ? 0 : -6), b.y - 1, 6, 2)
    ctx.fillStyle = b.power ? PAL.cyan : b.foe ? '#ffd2c8' : '#f4ffd0'
    ctx.fillRect(b.x - 1.5, b.y - 1.5, 3, 3)
  }
}

function drawPower(ctx: CanvasRenderingContext2D, kind: PowerKind, x: number, y: number, t: number) {
  const cx = x + 8
  const cy = y + 8
  flare(ctx, cx, cy, 14, `rgba(201,241,80,${0.3 + Math.sin(t / 6) * 0.12})`)
  ctx.fillStyle = '#1a1d15'
  ctx.fillRect(x + 1, y + 1, 14, 14)
  ctx.strokeStyle = PAL.lime
  ctx.lineWidth = 1
  ctx.strokeRect(x + 1.5, y + 1.5, 13, 13)
  ctx.fillStyle = PAL.ink
  ctx.strokeStyle = PAL.ink
  switch (kind) {
    case 'star': {
      ctx.fillStyle = PAL.yellow
      ctx.beginPath()
      for (let i = 0; i < 10; i += 1) {
        const a = -Math.PI / 2 + (i / 10) * Math.PI * 2
        const r = i % 2 ? 2.2 : 5
        ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
      }
      ctx.closePath()
      ctx.fill()
      break
    }
    case 'helmet':
      ctx.fillStyle = PAL.cyan
      ctx.beginPath()
      ctx.arc(cx, cy + 2, 5, Math.PI, 0)
      ctx.fill()
      ctx.fillRect(cx - 6, cy + 2, 12, 1.5)
      break
    case 'shovel':
      ctx.fillStyle = '#c8ccd4'
      ctx.fillRect(cx - 0.75, cy - 5, 1.5, 6)
      ctx.fillRect(cx - 2.5, cy - 6, 5, 1.2)
      ctx.beginPath()
      ctx.moveTo(cx - 3, cy + 1)
      ctx.lineTo(cx + 3, cy + 1)
      ctx.lineTo(cx, cy + 6)
      ctx.fill()
      break
    case 'clock':
      circle(ctx, cx, cy, 5, PAL.cyan)
      circle(ctx, cx, cy, 3.8, '#1a1d15')
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      ctx.lineTo(cx, cy - 3)
      ctx.moveTo(cx, cy)
      ctx.lineTo(cx + 2.2, cy)
      ctx.stroke()
      break
    case 'grenade':
      circle(ctx, cx, cy + 1, 4.2, PAL.orange)
      ctx.fillStyle = '#8a4a1a'
      ctx.fillRect(cx - 4, cy + 0.5, 8, 0.8)
      ctx.fillStyle = '#c8ccd4'
      ctx.fillRect(cx - 1, cy - 5, 2, 2.5)
      circle(ctx, cx + 2.4, cy - 4.4, 1.2, '#c8ccd4')
      break
    case 'tank':
      ctx.save()
      ctx.translate(cx, cy + 0.5)
      ctx.scale(0.62, 0.62)
      drawHull(ctx, 'player', LIVERY.player, 0)
      ctx.restore()
      break
  }
}

function drawSide(ctx: CanvasRenderingContext2D, s: Tanks, t: number) {
  const x0 = PAD + ARENA + PAD
  ctx.fillStyle = '#14170f'
  ctx.fillRect(x0 - 2, 0, SIDE + 2, H)
  ctx.fillStyle = 'rgba(201,241,80,0.15)'
  ctx.fillRect(x0 - 2, 0, 0.6, H)
  // The enemy reserve as small icons, two per row.
  text(ctx, 'Foes', x0 + SIDE / 2 - 1, PAD + 4, { size: 6, color: PAL.dim, weight: 700 })
  const waiting = s.reserve.length
  for (let i = 0; i < waiting; i += 1) {
    const ix = x0 + 6 + (i % 2) * 12
    const iy = PAD + 12 + Math.floor(i / 2) * 10
    drawMini(ctx, ix, iy, LIVERY[s.reserve[i]])
  }
  // Lives.
  const ly = H - 74
  text(ctx, 'Lives', x0 + SIDE / 2 - 1, ly, { size: 6, color: PAL.dim, weight: 700 })
  drawMini(ctx, x0 + 6, ly + 6, LIVERY.player)
  text(ctx, String(s.lives), x0 + 24, ly + 10, { size: 8, color: PAL.ink, weight: 800 })
  // Gun level as pips.
  text(ctx, 'Gun', x0 + SIDE / 2 - 1, ly + 24, { size: 6, color: PAL.dim, weight: 700 })
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = i < s.level ? PAL.yellow : 'rgba(255,255,255,0.12)'
    ctx.fillRect(x0 + 5 + i * 8, ly + 30, 6, 3)
  }
  // Stage flag.
  const fy = H - 30
  ctx.fillStyle = '#8a9476'
  ctx.fillRect(x0 + 8, fy, 1, 14)
  ctx.fillStyle = PAL.lime
  ctx.beginPath()
  ctx.moveTo(x0 + 9, fy)
  ctx.lineTo(x0 + 17 + Math.sin(t / 12), fy + 3)
  ctx.lineTo(x0 + 9, fy + 6)
  ctx.fill()
  text(ctx, String(s.stage + 1), x0 + 24, fy + 8, { size: 9, color: PAL.ink, weight: 800 })
  if (s.freeze > 0 || s.fortify > 0) {
    const label = s.freeze > 0 ? 'Freeze' : 'Steel'
    const left = s.freeze > 0 ? s.freeze / 600 : s.fortify / 900
    text(ctx, label, x0 + SIDE / 2 - 1, ly - 16, { size: 5.5, color: PAL.cyan, weight: 700 })
    ctx.fillStyle = 'rgba(255,255,255,0.1)'
    ctx.fillRect(x0 + 4, ly - 11, SIDE - 10, 2)
    ctx.fillStyle = PAL.cyan
    ctx.fillRect(x0 + 4, ly - 11, (SIDE - 10) * left, 2)
  }
}

function drawMini(ctx: CanvasRenderingContext2D, x: number, y: number, L: Livery) {
  ctx.fillStyle = '#25271f'
  ctx.fillRect(x, y, 2, 7)
  ctx.fillRect(x + 6, y, 2, 7)
  ctx.fillStyle = L.hull
  ctx.fillRect(x + 1.5, y + 1, 5, 5.5)
  ctx.fillStyle = L.dark
  ctx.fillRect(x + 3.5, y - 1, 1, 3)
}

function drawTally(ctx: CanvasRenderingContext2D, s: Tanks) {
  const w = PAD * 2 + ARENA
  const a = Math.min(1, s.clear / 20)
  ctx.save()
  ctx.globalAlpha = a
  ctx.fillStyle = 'rgba(10,12,8,0.82)'
  ctx.fillRect(PAD, PAD, ARENA, ARENA)
  text(ctx, `Stage ${s.stage + 1} clear`, w / 2, 44, { size: 14, weight: 800, color: PAL.lime })
  const kinds: FoeKind[] = ['basic', 'fast', 'heavy', 'armor']
  let total = 0
  kinds.forEach((kind, i) => {
    if (s.clear < 40 + i * 30) return
    const y = 76 + i * 20
    const count = s.kills[kind]
    total += count
    ctx.save()
    ctx.translate(w / 2 - 66, y)
    ctx.scale(0.7, 0.7)
    drawHull(ctx, kind, LIVERY[kind], 0)
    ctx.restore()
    text(ctx, FOE_NAME[kind], w / 2 - 54, y, { size: 8, align: 'left', color: PAL.ink, weight: 700 })
    text(ctx, `${count} × ${FOE_STATS[kind].points}`, w / 2 + 70, y, {
      size: 8,
      align: 'right',
      color: PAL.dim,
      weight: 700,
    })
  })
  if (s.clear >= 160) {
    ctx.fillStyle = 'rgba(201,241,80,0.4)'
    ctx.fillRect(w / 2 - 70, 160, 140, 0.8)
    text(ctx, `${total} tanks · score ${s.score}`, w / 2, 174, { size: 9, color: PAL.ink, weight: 800 })
  }
  ctx.restore()
}
