import { useRef, useState } from 'react'
import {
  FLOOR,
  freshRaid,
  muzzle,
  RAID_H,
  RAID_STAGES,
  RAID_W,
  stepRaid,
  type Raid,
  type RaidEvent,
  type Soldier,
  type Weapon,
} from '../../lib/games/raid'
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
  stars,
  text,
  TouchPad,
  useAfterglow,
  useCanvas,
  useInput,
  useLoop,
  useStageStart,
  type Phase,
} from './engine'
import { banner, flare, gradient, hash, keyMap, meter, ridge, shadow, useHud, ZOOM } from './retroArt'

const W = RAID_W
const H = RAID_H
const KEYS = keyMap({
  fire: ['z', 'Z', 'j', 'J'],
  jump: ['x', 'X', 'k', 'K', ' '],
})
const INTRO = 100

const WEAPON_NAME: Record<Weapon, string> = { N: 'Rifle', M: 'Machine gun', S: 'Spread', L: 'Laser' }
const WEAPON_COLOR: Record<Weapon, string> = { N: PAL.ink, M: PAL.yellow, S: PAL.red, L: PAL.cyan }

type Look = {
  sky: string[]
  far: string
  near: string
  ground: string
  groundTop: string
  ledge: string
  ledgeTop: string
  fort: string
  fortLight: string
}

const LOOKS: Look[] = [
  {
    sky: ['#0b1420', '#16263a', '#24384a'],
    far: '#18283a',
    near: '#13241c',
    ground: '#3a3426',
    groundTop: '#4f8a2e',
    ledge: '#5a4026',
    ledgeTop: '#7a5a36',
    fort: '#4a4e58',
    fortLight: '#6a707c',
  },
  {
    sky: ['#0a0c14', '#141a28', '#1c2436'],
    far: '#1a2030',
    near: '#202838',
    ground: '#2e3442',
    groundTop: '#5a6478',
    ledge: '#3a4254',
    ledgeTop: '#7a8498',
    fort: '#3e4452',
    fortLight: '#5e6678',
  },
  {
    sky: ['#140a18', '#24102a', '#3a1636'],
    far: '#2a1230',
    near: '#341a36',
    ground: '#3a1e32',
    groundTop: '#8a3a6a',
    ledge: '#4a2440',
    ledgeTop: '#a04a7a',
    fort: '#4a2a40',
    fortLight: '#7a3a62',
  },
]

type Fx = {
  particles: Particles
  popups: Popups
  shake: Shake
  flashes: { x: number; y: number; r: number; life: number }[]
  muzzle: number
}

export default function RaidTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const run = useRef<Raid>(freshRaid())
  const intro = useRef(INTRO)
  const frame = useRef(0)
  const fx = useRef<Fx>({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    flashes: [],
    muzzle: 0,
  })
  const { ref, get } = useCanvas(W * ZOOM, H * ZOOM)
  const input = useInput(KEYS, phase === 'playing')
  const [hud, pushHud] = useHud({ score: 0, lives: 3, stage: 0, weapon: 'N' })

  const sync = () => {
    const s = run.current
    pushHud({ score: s.score, lives: s.lives, stage: s.stage, weapon: s.weapon })
  }

  const boom = (x: number, y: number, big = false) => {
    const { particles, flashes } = fx.current
    particles.burst(x, y, {
      color: [PAL.yellow, PAL.orange, PAL.red, '#fff6c8'],
      count: big ? 26 : 12,
      speed: big ? 3.2 : 2,
      life: big ? 34 : 22,
      size: big ? 3.5 : 2.5,
      gravity: 0.02,
    })
    flashes.push({ x, y, r: big ? 34 : 18, life: 14 })
  }

  const handle = (event: RaidEvent) => {
    const { particles, popups, shake } = fx.current
    switch (event.type) {
      case 'shoot':
        sfx('shoot', event.value === 2 ? 0.6 : event.value === 1 ? 0.8 : 1.1)
        fx.current.muzzle = 3
        break
      case 'enemyShoot':
        sfx('blip', 0.55)
        break
      case 'hit':
        particles.burst(event.x, event.y, { color: [PAL.ink, PAL.yellow], count: 4, speed: 1.4, life: 10, size: 2 })
        break
      case 'kill':
        sfx(event.big ? 'boom' : 'hit', event.big ? 1.2 : 0.9)
        boom(event.x, event.y, event.big)
        if (event.big) shake.add(5)
        if (event.value) popups.add(event.x, event.y - 10, String(event.value), PAL.ink, 9)
        break
      case 'boom':
        sfx('boom', 0.8 + Math.random() * 0.4)
        boom(event.x, event.y, event.big)
        shake.add(event.big ? 6 : 3)
        break
      case 'pod':
        sfx('boom', 1.5)
        boom(event.x, event.y)
        if (event.value) popups.add(event.x, event.y - 10, String(event.value), PAL.ink, 9)
        break
      case 'pickup':
        sfx('power')
        popups.add(event.x, event.y - 12, WEAPON_NAME[run.current.weapon], WEAPON_COLOR[run.current.weapon], 11)
        particles.burst(event.x, event.y, { color: [PAL.lime, PAL.yellow, PAL.white], count: 16, speed: 2.2 })
        break
      case 'jump':
        sfx('jump', 0.8)
        break
      case 'die':
        sfx('hurt')
        window.setTimeout(() => sfx('lose'), 200)
        shake.add(8)
        boom(event.x, event.y)
        break
      case 'respawn':
        sfx('whoosh')
        break
      case 'oneup':
        sfx('level')
        popups.add(event.x + 6, event.y - 10, '1UP', PAL.lime, 12)
        break
      case 'boss':
        sfx('error')
        break
      case 'bossHit':
        sfx('tick')
        particles.burst(event.x, event.y, { color: [PAL.ink, PAL.orange], count: 3, speed: 1.4, life: 10, size: 2 })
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
    fx.current.muzzle = Math.max(0, fx.current.muzzle - 1)
    frame.current += 1
    if (phaseRef.current !== 'playing') return
    if (intro.current > 0) {
      intro.current -= 1
      if (intro.current > 40) return
    }
    const i = input.current
    const next = stepRaid(run.current, {
      left: i.down('left'),
      right: i.down('right'),
      up: i.down('up'),
      down: i.down('down'),
      jump: i.down('jump'),
      fire: i.down('fire'),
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
    const cam = Math.round(s.cam)
    shake.apply(ctx)
    drawBackdrop(ctx, s, look, cam, t)
    ctx.save()
    ctx.translate(-cam, 0)
    drawTerrain(ctx, s, look, cam)
    drawFortress(ctx, s, look, t)
    for (const f of s.foes) drawFoe(ctx, f, s.stage, t)
    for (const pod of s.pods) drawPod(ctx, pod.x, pod.y, pod.weapon, t)
    for (const item of s.pickups) {
      if (item.life < 120 && Math.floor(t / 4) % 2) continue
      drawBadge(ctx, item.x, item.y, item.weapon, t)
    }
    drawPlayer(ctx, s, t)
    drawBullets(ctx, s, t)
    if (fx.current.muzzle > 0 && !s.dying && s.grounded) {
      const m = muzzle(s)
      flare(ctx, m.x, m.y, 8, 'rgba(255,230,150,0.9)')
    }
    particles.draw(ctx)
    for (const f of flashes) flare(ctx, f.x, f.y, f.r, 'rgba(255,200,120,0.9)', f.life / 14)
    popups.draw(ctx)
    ctx.restore()
    shake.restore(ctx)
    if (s.boss.awake && !s.boss.dying) {
      const core = s.boss.parts.find((part) => part.kind === 'core')
      if (core) {
        text(ctx, 'Gate', W - 128, 12, { size: 8, color: PAL.dim, align: 'left', weight: 700 })
        meter(ctx, W - 100, 9, 90, 5, core.hp / core.max, PAL.red)
      }
    }
    const wpn = s.weapon
    text(ctx, WEAPON_NAME[wpn], 10, 12, { size: 8, color: WEAPON_COLOR[wpn], align: 'left', weight: 800 })
    for (let i = 0; i < Math.min(6, s.lives); i += 1) {
      ctx.fillStyle = PAL.lime
      ctx.fillRect(10 + i * 8, 20, 5, 7)
      ctx.fillStyle = PAL.limeDeep
      ctx.fillRect(10 + i * 8, 25, 5, 2)
    }
    if (intro.current > 0 && phaseRef.current === 'playing') {
      banner(
        ctx,
        W,
        H,
        `Stage ${s.stage + 1} · ${RAID_STAGES[s.stage].name}`,
        'Break the gate at the far end',
        Math.min(1, intro.current / 20),
      )
    }
    if (s.clear > 20 && !s.won)
      banner(ctx, W, H, 'Gate destroyed', `${s.score} points`, Math.min(1, (s.clear - 20) / 20))
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const load = (at: number) => {
    run.current = freshRaid((Date.now() % 100000) + 1, at)
    intro.current = INTRO
    fx.current.particles.clear()
    fx.current.popups.clear()
    fx.current.flashes = []
    sync()
  }
  const stages = useStageStart('raid', phase, hud.stage, RAID_STAGES.length, load)
  const restart = () => {
    stages.begin()
    load(stages.from)
    setPhase('playing')
  }

  return (
    <GameShell
      id="raid"
      title="Jungle Raid"
      lede="Fight right through three stages. Aim in eight directions, shoot the flying pods for better guns, and break the gate at the end of each stage. One hit costs a life."
      phase={phase}
      score={hud.score}
      practice={stages.practice}
      toolbar={stages.picker}
      hud={[
        { label: 'Score', value: hud.score, tone: 'accent' },
        { label: 'Stage', value: `${hud.stage + 1}/${RAID_STAGES.length}` },
        { label: 'Gun', value: WEAPON_NAME[hud.weapon as Weapon] },
        { label: 'Lives', value: hud.lives, tone: hud.lives <= 1 ? 'danger' : undefined },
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
          Hold fire and keep moving. Hold up or down while running to shoot diagonally. Press down while standing to go
          prone under shots. Shoot the flying pods: M is a machine gun, S spreads five shots, L pierces.
        </p>
      }
      help={[
        ['← →', 'run'],
        ['↑ ↓', 'aim, ↓ goes prone'],
        ['Z J', 'fire (hold)'],
        ['X K Space', 'jump, ↓ + jump drops down'],
      ]}
      wonTitle="Mission complete"
      message={phase === 'won' ? 'All three gates are down.' : `Out of lives on stage ${hud.stage + 1}.`}
      stageWidth={W}
      stageHeight={H}
      maxWidth={900}
      pad={
        <TouchPad>
          <DPad input={input} />
          <PadActions>
            <PadButton name="jump" label="Jump" input={input} />
            <PadButton name="fire" label="Fire" input={input} />
          </PadActions>
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`Run-and-gun, stage ${hud.stage + 1} of ${RAID_STAGES.length}. Score ${hud.score}, ${hud.lives} lives.`}
      />
    </GameShell>
  )
}

/* ---------- Drawing ---------- */

function drawBackdrop(ctx: CanvasRenderingContext2D, s: Raid, look: Look, cam: number, t: number) {
  gradient(ctx, -20, -20, W + 40, H + 40, look.sky)
  stars(ctx, W, H * 0.55, 40)
  ridge(ctx, W, 120, cam, 0.12, 50, 40, look.far, 3 + s.stage)
  if (s.stage === 0) {
    // Palm silhouettes.
    const off = cam * 0.35
    for (let i = Math.floor(off / 70) - 1; i < Math.floor(off / 70) + 8; i += 1) {
      const x = i * 70 - off + hash(i) * 30
      const top = 120 + hash(i + 9) * 30
      ctx.strokeStyle = look.near
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(x, FLOOR)
      ctx.quadraticCurveTo(x + 6, (top + FLOOR) / 2, x + 2, top)
      ctx.stroke()
      ctx.fillStyle = look.near
      for (let k = 0; k < 5; k += 1) {
        const a = -Math.PI / 2 + (k - 2) * 0.7
        ctx.beginPath()
        ctx.ellipse(x + 2 + Math.cos(a) * 12, top + Math.sin(a) * 6 + 4, 14, 3.5, a, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  } else if (s.stage === 1) {
    const off = cam * 0.4
    for (let i = Math.floor(off / 90) - 1; i < Math.floor(off / 90) + 7; i += 1) {
      const x = i * 90 - off
      const h = 70 + hash(i) * 50
      ctx.fillStyle = look.near
      ctx.fillRect(x, FLOOR - h, 60, h)
      for (let k = 0; k < 4; k += 1) {
        const on = hash(i * 7 + k) > 0.4
        ctx.fillStyle = on ? `rgba(255,200,90,${0.25 + 0.15 * Math.sin(t / 30 + k)})` : 'rgba(0,0,0,0.25)'
        ctx.fillRect(x + 8 + (k % 2) * 26, FLOOR - h + 12 + Math.floor(k / 2) * 18, 14, 6)
      }
    }
  } else {
    const off = cam * 0.4
    for (let i = Math.floor(off / 80) - 1; i < Math.floor(off / 80) + 8; i += 1) {
      const x = i * 80 - off + hash(i) * 20
      const r = 16 + hash(i + 3) * 18
      ctx.fillStyle = look.near
      ctx.beginPath()
      ctx.ellipse(x, FLOOR - r, r, r * 1.6, 0, 0, Math.PI * 2)
      ctx.fill()
      flare(ctx, x, FLOOR - r * 1.6, 8, `rgba(255,80,160,${0.3 + 0.2 * Math.sin(t / 20 + i)})`)
    }
  }
}

function drawTerrain(ctx: CanvasRenderingContext2D, s: Raid, look: Look, cam: number) {
  for (const g of s.ground) {
    if (g.x1 < cam - 10 || g.x0 > cam + W + 10) continue
    ctx.fillStyle = look.ground
    ctx.fillRect(g.x0, g.y, g.x1 - g.x0, H - g.y)
    ctx.fillStyle = 'rgba(0,0,0,0.25)'
    for (let x = Math.max(g.x0, cam - 20); x < Math.min(g.x1, cam + W + 20); x += 12) {
      const k = Math.floor(x / 12)
      if (hash(k) > 0.4) ctx.fillRect(x + hash(k + 1) * 6, g.y + 10 + hash(k + 2) * 30, 5, 3)
    }
    ctx.fillStyle = look.groundTop
    ctx.fillRect(g.x0, g.y, g.x1 - g.x0, 5)
    ctx.fillStyle = 'rgba(255,255,255,0.18)'
    ctx.fillRect(g.x0, g.y, g.x1 - g.x0, 1)
    ctx.fillStyle = 'rgba(0,0,0,0.35)'
    ctx.fillRect(g.x0, g.y, 2, H - g.y)
    ctx.fillRect(g.x1 - 2, g.y, 2, H - g.y)
  }
  for (const p of s.platforms) {
    if (p.x + p.w < cam - 10 || p.x > cam + W + 10) continue
    ctx.fillStyle = look.ledge
    ctx.fillRect(p.x, p.y, p.w, p.h)
    ctx.fillStyle = look.ledgeTop
    ctx.fillRect(p.x, p.y, p.w, 2)
    ctx.fillStyle = 'rgba(0,0,0,0.3)'
    for (let x = p.x + 8; x < p.x + p.w; x += 14) ctx.fillRect(x, p.y + 2, 1, p.h - 2)
    ctx.fillStyle = look.ledge
    ctx.fillRect(p.x + 6, p.y + p.h, 3, 8)
    ctx.fillRect(p.x + p.w - 9, p.y + p.h, 3, 8)
  }
}

function drawFortress(ctx: CanvasRenderingContext2D, s: Raid, look: Look, t: number) {
  const boss = s.boss
  const x = boss.x - 12
  if (x > s.cam + W + 20) return
  const fall = boss.dying ? Math.min(60, boss.dying * 0.6) : 0
  ctx.save()
  ctx.translate(0, fall)
  ctx.fillStyle = look.fort
  ctx.fillRect(x, 10, 110, FLOOR - 10)
  ctx.fillStyle = look.fortLight
  ctx.fillRect(x, 10, 110, 3)
  for (let y = 26; y < FLOOR; y += 22) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)'
    ctx.fillRect(x, y, 110, 2)
  }
  for (let k = 0; k < 6; k += 1) {
    ctx.fillStyle = look.fortLight
    ctx.fillRect(x + 4 + k * 18, 2, 10, 10)
  }
  // Warning lights.
  const blink = Math.floor(t / 15) % 2 === 0
  circle(ctx, x + 60, 30, 3, blink && boss.awake ? PAL.red : '#5a2020')
  circle(ctx, x + 90, 30, 3, !blink && boss.awake ? PAL.red : '#5a2020')
  for (const part of boss.parts) {
    if (part.kind === 'cannon') {
      if (part.hp <= 0) {
        ctx.fillStyle = '#1a1a1a'
        ctx.fillRect(part.x + 4, part.y + 2, part.w - 4, part.h - 4)
        continue
      }
      ctx.fillStyle = part.flash ? PAL.white : '#2a2e36'
      ctx.fillRect(part.x + 6, part.y, part.w - 6, part.h)
      ctx.fillStyle = part.flash ? PAL.white : '#5a606c'
      ctx.fillRect(part.x - 4, part.y + 4, 14, 6)
      ctx.fillStyle = PAL.orange
      ctx.fillRect(part.x + 10, part.y + 3, 3, 3)
    } else {
      const pulse = 0.6 + Math.sin(t / 8) * 0.4
      ctx.fillStyle = '#1a1014'
      ctx.fillRect(part.x - 4, part.y - 4, part.w + 8, part.h + 8)
      ctx.fillStyle = part.flash ? PAL.white : part.hp > 0 ? `rgba(255,${60 + pulse * 60},${60},1)` : '#2a1a1a'
      ctx.beginPath()
      ctx.ellipse(part.x + part.w / 2, part.y + part.h / 2, part.w / 2, part.h / 2, 0, 0, Math.PI * 2)
      ctx.fill()
      if (part.hp > 0) {
        circle(ctx, part.x + part.w / 2 - 3, part.y + part.h / 2 - 5, 4, 'rgba(255,230,200,0.6)')
        flare(ctx, part.x + part.w / 2, part.y + part.h / 2, 30, `rgba(255,80,60,${0.35 * pulse})`)
      }
    }
  }
  ctx.restore()
}

type TrooperLook = { skin: string; shirt: string; pants: string; band: string; boots: string; gun: string }

const HERO_LOOK: TrooperLook = {
  skin: '#e8b48a',
  shirt: '#e8b48a',
  pants: '#3a5a8a',
  band: PAL.lime,
  boots: '#2a2018',
  gun: '#2a2e36',
}
const RUNNER_LOOKS: TrooperLook[] = [
  { skin: '#d8a27a', shirt: '#8a8a6a', pants: '#5a5a42', band: '#5a5a42', boots: '#2a2018', gun: '#2a2e36' },
  { skin: '#d8a27a', shirt: '#6a7488', pants: '#3a4254', band: '#3a4254', boots: '#1a1c22', gun: '#2a2e36' },
  { skin: '#c88aa0', shirt: '#8a4a6a', pants: '#5a2a44', band: '#5a2a44', boots: '#2a1420', gun: '#2a2e36' },
]
const RIFLE_LOOKS: TrooperLook[] = [
  { skin: '#d8a27a', shirt: '#b0503a', pants: '#5a2a1e', band: '#7a2a1e', boots: '#2a1a14', gun: '#1a1c22' },
  { skin: '#d8a27a', shirt: '#a0a8b8', pants: '#4a5264', band: '#4a5264', boots: '#1a1c22', gun: '#1a1c22' },
  { skin: '#c88aa0', shirt: '#c05a8a', pants: '#4a1a34', band: '#4a1a34', boots: '#2a1420', gun: '#1a1c22' },
]

function drawTrooper(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  face: number,
  stride: number,
  aimX: number,
  aimY: number,
  look: TrooperLook,
  options: { gun?: boolean; flash?: boolean; helmet?: boolean } = {},
) {
  const cx = Math.round(x + 6)
  const L = options.flash ? { ...look, skin: '#fff', shirt: '#fff', pants: '#fff', band: '#fff', boots: '#fff' } : look
  const swing = Math.sin(stride * Math.PI * 2) * 3.5
  const lift = Math.abs(Math.cos(stride * Math.PI * 2))
  // Legs.
  ctx.fillStyle = L.pants
  ctx.fillRect(cx - 3 - swing * face * 0.6, y + 14, 3, 8)
  ctx.fillRect(cx + swing * face * 0.6, y + 14, 3, 8 - (stride ? lift : 0))
  ctx.fillStyle = L.boots
  ctx.fillRect(cx - 3 - swing * face * 0.6 + (face > 0 ? 0 : -1), y + 21, 4, 3)
  ctx.fillRect(cx + swing * face * 0.6 + (face > 0 ? 0 : -1), y + 21 - (stride ? lift : 0), 4, 3)
  // Torso and belt.
  ctx.fillStyle = L.shirt
  ctx.fillRect(cx - 4, y + 7, 8, 8)
  ctx.fillStyle = 'rgba(0,0,0,0.18)'
  ctx.fillRect(face > 0 ? cx - 4 : cx + 2, y + 7, 2, 8)
  ctx.fillStyle = L.pants
  ctx.fillRect(cx - 4, y + 13, 8, 2)
  // Head.
  ctx.fillStyle = L.skin
  ctx.fillRect(cx - 3, y + 1, 6, 6)
  ctx.fillStyle = options.helmet ? L.band : '#2a1a10'
  ctx.fillRect(cx - 3, y, 6, options.helmet ? 3 : 2)
  if (options.helmet) ctx.fillRect(cx - 4, y + 2, 8, 1)
  else {
    ctx.fillStyle = L.band
    ctx.fillRect(cx - 3, y + 2, 6, 1.5)
    ctx.fillRect(cx - face * 4, y + 2, 2, 1.5)
    ctx.fillRect(cx - face * 6, y + 3, 2, 1.5)
  }
  ctx.fillStyle = '#1a1210'
  ctx.fillRect(cx + face * 1.5, y + 3.5, 1, 1)
  if (options.gun === false) return
  // Arm and gun along the aim.
  const sx = cx
  const sy = y + 9
  const gx = sx + aimX * 6
  const gy = sy + aimY * 6
  ctx.strokeStyle = L.skin
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(sx, sy)
  ctx.lineTo(gx, gy)
  ctx.stroke()
  ctx.strokeStyle = L.gun
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(gx - aimX * 2, gy - aimY * 2)
  ctx.lineTo(gx + aimX * 7, gy + aimY * 7)
  ctx.stroke()
  ctx.lineWidth = 1
}

function drawPlayer(ctx: CanvasRenderingContext2D, s: Raid, t: number) {
  // Spawn grace flickers to a ghost rather than vanishing, so the hero is
  // always on screen (the ready and paused screens freeze one frame).
  const ghost = s.hurt > 0 && !s.dying && Math.floor(t / 3) % 2 === 0
  if (ghost) {
    ctx.save()
    ctx.globalAlpha = 0.3
  }
  drawHero(ctx, s)
  if (ghost) ctx.restore()
}

function drawHero(ctx: CanvasRenderingContext2D, s: Raid) {
  const look = HERO_LOOK
  if (s.dying) {
    ctx.save()
    ctx.translate(s.x + 6, s.y + 12)
    ctx.rotate(-s.face * Math.min(Math.PI / 2, s.dying * 0.08))
    drawTrooper(ctx, -6, -12, s.face, 0, s.face, 0, look, { gun: false })
    ctx.restore()
    return
  }
  if (s.clear) {
    drawTrooper(ctx, s.x, s.y, 1, s.stride, 1, 0, look)
    return
  }
  shadow(ctx, s.x + 6, s.grounded ? s.y + 24 : FLOOR, 7, 2, 0.25)
  if (!s.grounded) {
    // Somersault: a tucked ball that spins.
    ctx.save()
    ctx.translate(s.x + 6, s.y + 12)
    ctx.rotate(s.spin)
    ctx.fillStyle = look.pants
    ctx.fillRect(-6, -2, 12, 6)
    ctx.fillStyle = look.skin
    ctx.fillRect(-5, -7, 9, 6)
    ctx.fillStyle = look.band
    ctx.fillRect(-5, -7, 9, 2)
    ctx.fillStyle = look.boots
    ctx.fillRect(3, 2, 4, 4)
    ctx.restore()
    return
  }
  if (s.prone) {
    const x = s.x + 6 - s.face * 10
    const y = s.y + 24 - 8
    ctx.fillStyle = look.pants
    ctx.fillRect(Math.min(x, x + s.face * 10), y + 2, 10, 5)
    ctx.fillStyle = look.skin
    ctx.fillRect(Math.min(x + s.face * 10, x + s.face * 18), y + 1, 8, 5)
    ctx.fillStyle = look.band
    ctx.fillRect(x + s.face * 17 - 3, y, 6, 2)
    ctx.fillStyle = look.gun
    ctx.fillRect(Math.min(x + s.face * 18, x + s.face * 28), y + 3, 10, 2.5)
    return
  }
  drawTrooper(ctx, s.x, s.y, s.face, s.stride, s.aimX, s.aimY, look)
}

function drawFoe(ctx: CanvasRenderingContext2D, f: Soldier, stage: number, t: number) {
  const flash = f.flash > 0 && f.flash % 2 === 0
  if (f.kind === 'runner') {
    drawTrooper(ctx, f.x, f.y - 2, f.face, f.grounded ? f.anim / 14 : 0.25, f.face, 0.3, RUNNER_LOOKS[stage], {
      gun: false,
      flash,
      helmet: true,
    })
    return
  }
  if (f.kind === 'rifle') {
    shadow(ctx, f.x + 6, f.y + 22, 7, 2, 0.25)
    drawTrooper(ctx, f.x, f.y - 2, f.face, 0, f.aimX, f.aimY, RIFLE_LOOKS[stage], { flash, helmet: true })
    return
  }
  if (f.kind === 'turret') {
    const cx = f.x + f.w / 2
    const cy = f.y + f.h / 2 + 2
    ctx.fillStyle = flash ? PAL.white : '#3a3e48'
    ctx.fillRect(f.x - 2, f.y + 8, f.w + 4, f.h - 8)
    ctx.fillStyle = flash ? PAL.white : '#5a606c'
    ctx.beginPath()
    ctx.arc(cx, cy, 9, Math.PI, 0)
    ctx.fill()
    ctx.strokeStyle = flash ? PAL.white : '#1a1c22'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(cx, cy - 2)
    ctx.lineTo(cx + f.aimX * 14, cy - 2 + f.aimY * 14)
    ctx.stroke()
    ctx.lineWidth = 1
    circle(ctx, cx, cy - 3, 2.5, Math.floor(t / 10) % 2 ? PAL.red : '#7a2020')
    return
  }
  // Drone.
  const cx = f.x + f.w / 2
  const cy = f.y + f.h / 2
  ctx.fillStyle = flash ? PAL.white : '#4a4e5a'
  ctx.beginPath()
  ctx.ellipse(cx, cy, 11, 5, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = flash ? PAL.white : '#6a707c'
  ctx.beginPath()
  ctx.ellipse(cx, cy - 2, 6, 4, 0, Math.PI, 0)
  ctx.fill()
  circle(ctx, cx + f.face * 3, cy, 2, PAL.red)
  ctx.fillStyle = 'rgba(200,220,255,0.5)'
  const blade = Math.abs(Math.sin(t / 2)) * 10
  ctx.fillRect(cx - blade, cy - 8, blade * 2, 1)
}

function drawPod(ctx: CanvasRenderingContext2D, x: number, y: number, weapon: Weapon, t: number) {
  ctx.fillStyle = '#8a8f9a'
  ctx.beginPath()
  ctx.ellipse(x, y, 10, 6, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#c8ccd4'
  ctx.fillRect(x - 10, y - 1, 20, 2)
  const flap = Math.sin(t / 3) * 3
  ctx.fillStyle = '#6a707c'
  ctx.fillRect(x - 16, y - 2 - flap, 6, 2)
  ctx.fillRect(x + 10, y - 2 - flap, 6, 2)
  text(ctx, weapon, x, y + 0.5, { size: 7, color: WEAPON_COLOR[weapon], weight: 900 })
}

function drawBadge(ctx: CanvasRenderingContext2D, x: number, y: number, weapon: Weapon, t: number) {
  // An ammo case with the gun's colour band.
  flare(ctx, x, y, 14, `rgba(201,241,80,${0.35 + Math.sin(t / 6) * 0.15})`)
  ctx.fillStyle = '#3a3e2a'
  ctx.fillRect(x - 8, y - 5, 16, 11)
  ctx.fillStyle = '#5a6040'
  ctx.fillRect(x - 8, y - 5, 16, 2)
  ctx.fillStyle = WEAPON_COLOR[weapon]
  ctx.fillRect(x - 8, y - 1, 16, 3)
  ctx.fillStyle = '#1a1d15'
  ctx.fillRect(x - 3, y - 7, 6, 2)
  text(ctx, weapon, x, y + 0.5, { size: 7, color: '#1a1d15', weight: 900 })
}

function drawBullets(ctx: CanvasRenderingContext2D, s: Raid, t: number) {
  for (const b of s.bullets) {
    if (b.foe) {
      if (b.kind === 'shell') {
        circle(ctx, b.x, b.y, 4, '#2a2420')
        circle(ctx, b.x - 1, b.y - 1, 1.5, Math.floor(t / 4) % 2 ? PAL.orange : PAL.yellow)
      } else {
        circle(ctx, b.x, b.y, 2.8, '#5a1a1a')
        circle(ctx, b.x, b.y, 1.8, '#ffd2c8')
      }
      continue
    }
    if (b.kind === 'l') {
      const len = 14
      const d = Math.hypot(b.vx, b.vy) || 1
      ctx.strokeStyle = 'rgba(103,232,249,0.4)'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(b.x - (b.vx / d) * len, b.y - (b.vy / d) * len)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
      ctx.strokeStyle = '#e8fdff'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.lineWidth = 1
    } else if (b.kind === 's') {
      circle(ctx, b.x, b.y, 3, PAL.red)
      circle(ctx, b.x, b.y, 1.5, '#ffe0d8')
    } else {
      circle(ctx, b.x, b.y, b.kind === 'm' ? 1.8 : 2.2, b.kind === 'm' ? PAL.yellow : '#fff6e0')
    }
  }
}
