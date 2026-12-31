import { useRef, useState } from 'react'
import {
  BRAWL_H,
  BRAWL_STAGES,
  BRAWL_W,
  freshBrawl,
  MOVES,
  stepBrawl,
  type Brawl,
  type BrawlEvent,
  type Fighter,
  type FighterKind,
} from '../../lib/games/brawl'
import {
  buzz,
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
import { banner, cloud, flare, gradient, hash, keyMap, meter, ridge, shadow, useHud, ZOOM } from './retroArt'

const W = BRAWL_W
const H = BRAWL_H
const KEYS = keyMap({
  punch: ['z', 'Z', 'j', 'J'],
  kick: ['x', 'X', 'k', 'K'],
  jump: ['c', 'C', 'l', 'L', ' '],
})
const INTRO = 110
const BOSS_NAMES = ['Rourke', 'Mama Vex', 'Sable']
const KIND_NAMES: Record<Exclude<FighterKind, 'hero'>, string> = {
  thug: 'Street thug',
  swift: 'Runner',
  brute: 'Bruiser',
  boss: 'Boss',
}

type Look = {
  skin: string
  hair: string
  top: string
  topDark: string
  pants: string
  pantsDark: string
  shoes: string
  fist: string
  style: 'band' | 'mohawk' | 'hood' | 'bald' | 'slick'
  accent: string
  size: number
  build: number
}

const HERO: Look = {
  skin: '#e2aa7c',
  hair: '#2a1c14',
  top: '#9bc23a',
  topDark: '#6f8f22',
  pants: '#2e3a52',
  pantsDark: '#222b3e',
  shoes: '#e8e4d4',
  fist: '#f4f1e4',
  style: 'band',
  accent: PAL.lime,
  size: 1,
  build: 1,
}

const FOE_LOOKS: Record<Exclude<FighterKind, 'hero'>, Look[]> = {
  thug: [
    {
      skin: '#c98e64',
      hair: '#e05a8a',
      top: '#b0503a',
      topDark: '#80382a',
      pants: '#3a3530',
      pantsDark: '#2a2622',
      shoes: '#1a1614',
      fist: '#c98e64',
      style: 'mohawk',
      accent: '#e05a8a',
      size: 1,
      build: 1.05,
    },
    {
      skin: '#d8a27a',
      hair: '#f0c040',
      top: '#5a6a8a',
      topDark: '#3e4a62',
      pants: '#2a2a30',
      pantsDark: '#1c1c22',
      shoes: '#1a1614',
      fist: '#d8a27a',
      style: 'mohawk',
      accent: '#f0c040',
      size: 1,
      build: 1.05,
    },
  ],
  swift: [
    {
      skin: '#e2b48c',
      hair: '#1a1a20',
      top: '#3e7aa8',
      topDark: '#2a5676',
      pants: '#22262e',
      pantsDark: '#16191f',
      shoes: '#e8e4d4',
      fist: '#e2b48c',
      style: 'hood',
      accent: '#3e7aa8',
      size: 0.95,
      build: 0.85,
    },
  ],
  brute: [
    {
      skin: '#a8704c',
      hair: '#3a2418',
      top: '#5a6a3a',
      topDark: '#3e4a28',
      pants: '#3a2e26',
      pantsDark: '#2a201a',
      shoes: '#1a1210',
      fist: '#a8704c',
      style: 'bald',
      accent: '#3a2418',
      size: 1.16,
      build: 1.45,
    },
  ],
  boss: [
    {
      skin: '#d49a70',
      hair: '#141418',
      top: '#7a2430',
      topDark: '#561820',
      pants: '#1e1e26',
      pantsDark: '#141418',
      shoes: '#0e0e12',
      fist: '#2a2a30',
      style: 'slick',
      accent: '#d4af37',
      size: 1.2,
      build: 1.3,
    },
    {
      skin: '#c88a64',
      hair: '#c0c4cc',
      top: '#2a5a5a',
      topDark: '#1c3e3e',
      pants: '#1e1e26',
      pantsDark: '#141418',
      shoes: '#0e0e12',
      fist: '#2a2a30',
      style: 'slick',
      accent: '#d4af37',
      size: 1.2,
      build: 1.3,
    },
    {
      skin: '#e0b088',
      hair: '#6a2a8a',
      top: '#26262e',
      topDark: '#18181e',
      pants: '#3a1a4a',
      pantsDark: '#26102f',
      shoes: '#0e0e12',
      fist: '#b794f6',
      style: 'slick',
      accent: '#b794f6',
      size: 1.24,
      build: 1.3,
    },
  ],
}

type Fx = {
  particles: Particles
  popups: Popups
  shake: Shake
  flashes: { x: number; y: number; r: number; life: number; color: string }[]
  bossIntro: number
}

export default function BrawlTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const run = useRef<Brawl>(freshBrawl())
  const intro = useRef(INTRO)
  const frame = useRef(0)
  const fx = useRef<Fx>({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    flashes: [],
    bossIntro: 0,
  })
  const { ref, get } = useCanvas(W * ZOOM, H * ZOOM)
  const input = useInput(KEYS, phase === 'playing')
  const [hud, pushHud] = useHud({ score: 0, lives: 3, stage: 0, hp: 100 })

  const sync = () => {
    const s = run.current
    pushHud({ score: s.score, lives: s.lives, stage: s.stage, hp: Math.ceil(s.hero.hp) })
  }

  const handle = (event: BrawlEvent) => {
    const { particles, popups, shake, flashes } = fx.current
    switch (event.type) {
      case 'swing':
        sfx('whoosh', 1.3)
        break
      case 'hit':
        sfx('hit', 0.9 + Math.random() * 0.3)
        particles.burst(event.x, event.y, { color: [PAL.white, PAL.yellow], count: 7, speed: 1.8, life: 12, size: 2 })
        flashes.push({ x: event.x, y: event.y, r: 12, life: 8, color: 'rgba(255,240,200,0.9)' })
        shake.add(1.5)
        break
      case 'heavy':
        sfx('boom', 1.5)
        particles.burst(event.x, event.y, {
          color: [PAL.white, PAL.yellow, PAL.orange],
          count: 14,
          speed: 2.6,
          life: 16,
          size: 2.5,
        })
        flashes.push({ x: event.x, y: event.y, r: 20, life: 10, color: 'rgba(255,220,150,0.95)' })
        shake.add(4)
        break
      case 'down':
        sfx('drop', 0.8)
        particles.burst(event.x, event.y, { color: ['#8a8070', '#5a5448'], count: 8, speed: 1.2, life: 18, size: 2 })
        break
      case 'ko':
        sfx('score')
        if (event.value) popups.add(event.x, event.y, String(event.value), PAL.lime, 10)
        break
      case 'hurt':
        sfx('hurt')
        buzz(30)
        shake.add(3)
        break
      case 'die':
        sfx('lose')
        shake.add(6)
        break
      case 'food':
        sfx('power')
        popups.add(event.x, event.y, '+40 health', PAL.green, 9)
        particles.burst(event.x, event.y, { color: [PAL.green, PAL.lime, PAL.white], count: 12, speed: 1.6 })
        break
      case 'crate':
        sfx('hit', 0.6)
        particles.burst(event.x, event.y + 8, {
          color: ['#a87a46', '#7a5430', '#d0a060'],
          count: 14,
          speed: 2.2,
          life: 26,
          size: 3,
          gravity: 0.12,
        })
        break
      case 'go':
        sfx('select')
        break
      case 'boss':
        sfx('error')
        fx.current.bossIntro = 110
        break
      case 'stage':
        if (run.current.clear) sfx('level')
        else intro.current = INTRO
        break
      case 'won':
        sfx('win')
        break
      case 'jump':
        sfx('jump', 0.9)
        break
      case 'land':
        break
      case 'block':
        sfx('tick')
        break
    }
  }

  const update = () => {
    const { particles, popups, shake } = fx.current
    particles.step()
    popups.step()
    shake.step()
    fx.current.flashes = fx.current.flashes.filter((f) => (f.life -= 1) > 0)
    fx.current.bossIntro = Math.max(0, fx.current.bossIntro - 1)
    frame.current += 1
    if (phaseRef.current !== 'playing') return
    if (intro.current > 0) {
      intro.current -= 1
      if (intro.current > 50) return
    }
    const i = input.current
    const next = stepBrawl(run.current, {
      left: i.down('left'),
      right: i.down('right'),
      up: i.down('up'),
      down: i.down('down'),
      punch: i.down('punch'),
      kick: i.down('kick'),
      jump: i.down('jump'),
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
    const cam = Math.round(s.cam)
    const { particles, popups, shake, flashes } = fx.current
    shake.apply(ctx)
    drawScene(ctx, s.stage, cam, t)
    ctx.save()
    ctx.translate(-cam, 0)
    // Everything on the street is drawn back to front.
    type Item = { y: number; draw: () => void }
    const items: Item[] = []
    for (const c of s.crates) items.push({ y: c.y + 14, draw: () => drawCrate(ctx, c.x, c.y) })
    for (const food of s.food) {
      if (food.life < 180 && Math.floor(t / 5) % 2) continue
      items.push({ y: food.y, draw: () => drawFood(ctx, food.x, food.y, t) })
    }
    for (const f of s.foes) {
      const look = lookOf(f, s.stage)
      items.push({ y: f.y, draw: () => drawFighter(ctx, f, look, t) })
    }
    const hero = s.hero
    const blink = hero.invuln > 0 && hero.state !== 'dead' && Math.floor(t / 3) % 2 === 0
    if (!blink) items.push({ y: hero.y + 0.1, draw: () => drawFighter(ctx, hero, HERO, t) })
    items.sort((a, b) => a.y - b.y)
    for (const item of items) item.draw()
    particles.draw(ctx)
    for (const f of flashes) flare(ctx, f.x, f.y, f.r, f.color, f.life / 10)
    popups.draw(ctx)
    ctx.restore()
    shake.restore(ctx)
    drawHud(ctx, s, t)
    if (s.go > 0 && !s.locked && !s.clear && Math.floor(t / 20) % 2 === 0) drawGo(ctx)
    if (fx.current.bossIntro > 0 && phaseRef.current === 'playing') {
      banner(ctx, W, H, BOSS_NAMES[s.stage], 'Boss', Math.min(1, fx.current.bossIntro / 20), 70)
    }
    if (intro.current > 0 && phaseRef.current === 'playing') {
      banner(
        ctx,
        W,
        H,
        `Stage ${s.stage + 1} · ${BRAWL_STAGES[s.stage].name}`,
        s.stage === 0 ? 'Clear each fight, then walk on' : `${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left`,
        Math.min(1, intro.current / 20),
        80,
      )
    }
    if (s.clear > 20 && !s.won)
      banner(ctx, W, H, 'Stage clear', `${s.score} points`, Math.min(1, (s.clear - 20) / 20), 80)
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const load = (at: number) => {
    run.current = freshBrawl((Date.now() % 100000) + 1, at)
    intro.current = INTRO
    fx.current.particles.clear()
    fx.current.popups.clear()
    fx.current.flashes = []
    fx.current.bossIntro = 0
    sync()
  }
  const stages = useStageStart('brawl', phase, hud.stage, BRAWL_STAGES.length, load)
  const restart = () => {
    stages.begin()
    load(stages.from)
    setPhase('playing')
  }

  return (
    <GameShell
      id="brawl"
      title="Street Brawl"
      lede="Fight down the street, through the warehouse, and across the roof. Chain punches into an uppercut, kick to keep crowds back, and knock out each stage's boss."
      phase={phase}
      score={hud.score}
      practice={stages.practice}
      toolbar={stages.picker}
      hud={[
        { label: 'Score', value: hud.score, tone: 'accent' },
        { label: 'Stage', value: `${hud.stage + 1}/${BRAWL_STAGES.length}` },
        { label: 'HP', value: hud.hp, tone: hud.hp <= 30 ? 'danger' : undefined },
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
          Walk in any direction along the street. Press punch three times for a jab, cross, and uppercut that floors
          them. A foe that pulls back a fist is about to swing, so step off their line. Smash crates for food.
        </p>
      }
      help={[
        ['← → ↑ ↓', 'walk'],
        ['Z J', 'punch (tap for a combo)'],
        ['X K', 'kick'],
        ['C L Space', 'jump, punch or kick in the air'],
      ]}
      wonTitle="The city is yours"
      message={phase === 'won' ? 'All three bosses are down.' : `Knocked out on stage ${hud.stage + 1}.`}
      stageWidth={W}
      stageHeight={H}
      maxWidth={900}
      pad={
        <TouchPad>
          <DPad input={input} />
          <PadActions>
            <div className="retro-pad-grid">
              <PadButton name="jump" label="Jump" input={input} />
              <PadButton name="kick" label="Kick" input={input} />
              <PadButton name="punch" label="Punch" input={input} className="is-wide" />
            </div>
          </PadActions>
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`Street brawler, stage ${hud.stage + 1} of ${BRAWL_STAGES.length}. Health ${hud.hp}, ${hud.lives} lives, score ${hud.score}.`}
      />
    </GameShell>
  )
}

function lookOf(f: Fighter, stage: number): Look {
  if (f.kind === 'hero') return HERO
  const list = FOE_LOOKS[f.kind]
  return f.kind === 'boss' ? list[stage % list.length] : list[f.id % list.length]
}

/* ---------- Scenery ---------- */

function drawScene(ctx: CanvasRenderingContext2D, stage: number, cam: number, t: number) {
  if (stage === 0) drawStreet(ctx, cam, t)
  else if (stage === 1) drawWarehouse(ctx, cam, t)
  else drawRoof(ctx, cam, t)
}

const GLOW: Record<string, string> = {
  '#ff6b9a': 'rgba(255,107,154,0.22)',
  '#67e8f9': 'rgba(103,232,249,0.2)',
  [PAL.lime]: 'rgba(201,241,80,0.2)',
  '#ffd54a': 'rgba(255,213,74,0.2)',
}

const SIGNS = ['NOODLES', 'GAMES', 'TAILOR', 'RADIO', 'DINER', 'BOOKS', 'LAUNDRY']

function drawStreet(ctx: CanvasRenderingContext2D, cam: number, t: number) {
  gradient(ctx, 0, 0, W, 110, ['#0c1020', '#1c2038', '#3a2a48'])
  // Far skyline.
  const off = cam * 0.25
  for (let i = Math.floor(off / 34) - 1; i < Math.floor(off / 34) + 14; i += 1) {
    const x = i * 34 - off
    const h = 40 + hash(i) * 50
    ctx.fillStyle = '#161a2c'
    ctx.fillRect(x, 108 - h, 30, h)
    for (let k = 0; k < 6; k += 1) {
      if (hash(i * 11 + k) < 0.55) continue
      ctx.fillStyle = 'rgba(255,214,120,0.45)'
      ctx.fillRect(x + 4 + (k % 3) * 8, 112 - h + Math.floor(k / 3) * 10, 3, 4)
    }
  }
  // Shop fronts move with the street.
  const first = Math.floor(cam / 120) - 1
  for (let i = first; i < first + 6; i += 1) {
    const x = i * 120 - cam
    const tone = ['#4a2e2a', '#3a3440', '#2e3a3a'][((i % 3) + 3) % 3]
    ctx.fillStyle = tone
    ctx.fillRect(x, 30, 120, 112)
    ctx.fillStyle = 'rgba(0,0,0,0.25)'
    for (let y = 34; y < 140; y += 6) ctx.fillRect(x, y, 120, 1)
    // Upper windows.
    for (let k = 0; k < 3; k += 1) {
      const lit = hash(i * 5 + k) > 0.45
      ctx.fillStyle = '#1a1620'
      ctx.fillRect(x + 12 + k * 36, 42, 22, 24)
      if (lit) {
        ctx.fillStyle = 'rgba(255,200,110,0.55)'
        ctx.fillRect(x + 14 + k * 36, 44, 18, 20)
      }
      ctx.fillStyle = 'rgba(255,255,255,0.08)'
      ctx.fillRect(x + 12 + k * 36, 54, 22, 1)
    }
    // Shop window with a glowing sign.
    ctx.fillStyle = '#121418'
    ctx.fillRect(x + 8, 92, 70, 46)
    ctx.fillStyle = 'rgba(120,180,200,0.12)'
    ctx.fillRect(x + 10, 94, 66, 42)
    ctx.fillStyle = '#1a1414'
    ctx.fillRect(x + 86, 96, 24, 46)
    ctx.fillStyle = '#c8a040'
    ctx.fillRect(x + 104, 118, 2, 3)
    const hue = ['#ff6b9a', '#67e8f9', PAL.lime, '#ffd54a'][((i % 4) + 4) % 4]
    const on = Math.sin(t / 9 + i * 2) > -0.85
    ctx.fillStyle = '#0e0e12'
    ctx.fillRect(x + 10, 74, 66, 14)
    if (on) flare(ctx, x + 43, 81, 34, GLOW[hue] ?? 'rgba(255,255,255,0.12)')
    text(ctx, SIGNS[((i % SIGNS.length) + SIGNS.length) % SIGNS.length], x + 43, 81.5, {
      size: 8,
      color: on ? hue : '#3a3a40',
      weight: 800,
    })
    // Awning.
    ctx.fillStyle = hue
    ctx.globalAlpha = 0.55
    for (let k = 0; k < 7; k += 1) ctx.fillRect(x + 8 + k * 10, 88, 5, 4)
    ctx.globalAlpha = 1
  }
  // Pavement and kerb.
  ctx.fillStyle = '#4a4650'
  ctx.fillRect(0, 140, W, 16)
  ctx.fillStyle = 'rgba(0,0,0,0.25)'
  for (let x = -(cam % 24); x < W; x += 24) ctx.fillRect(x, 140, 1, 16)
  ctx.fillStyle = '#6a6670'
  ctx.fillRect(0, 154, W, 3)
  // Street lamps.
  for (let i = Math.floor(cam / 200) - 1; i < Math.floor(cam / 200) + 4; i += 1) {
    const x = i * 200 + 60 - cam
    ctx.fillStyle = '#22242a'
    ctx.fillRect(x, 62, 3, 92)
    ctx.fillRect(x - 6, 60, 15, 4)
    flare(ctx, x + 1, 68, 30, 'rgba(255,220,150,0.35)')
    circle(ctx, x + 1, 66, 3, '#ffe8b0')
  }
  // Road.
  gradient(ctx, 0, 157, W, H - 157, ['#2e2c34', '#24222a'])
  ctx.fillStyle = 'rgba(255,214,90,0.5)'
  for (let x = -(cam % 48); x < W; x += 48) ctx.fillRect(x, 214, 24, 2)
  ctx.fillStyle = 'rgba(255,255,255,0.04)'
  for (let i = 0; i < 30; i += 1) {
    const x = (((hash(i) * 900 - cam) % W) + W) % W
    ctx.fillRect(x, 160 + hash(i + 40) * 76, 3, 1)
  }
}

function drawWarehouse(ctx: CanvasRenderingContext2D, cam: number, t: number) {
  ctx.fillStyle = '#1a1c1e'
  ctx.fillRect(0, 0, W, H)
  // Corrugated back wall.
  const off = cam * 0.6
  for (let x = -(off % 8); x < W; x += 8) {
    ctx.fillStyle = '#2a2e30'
    ctx.fillRect(x, 20, 4, 124)
    ctx.fillStyle = '#23272a'
    ctx.fillRect(x + 4, 20, 4, 124)
  }
  ctx.fillStyle = '#121416'
  ctx.fillRect(0, 0, W, 20)
  // Roof trusses.
  ctx.strokeStyle = '#2e3236'
  ctx.lineWidth = 2
  for (let i = Math.floor(off / 80) - 1; i < Math.floor(off / 80) + 7; i += 1) {
    const x = i * 80 - off
    ctx.beginPath()
    ctx.moveTo(x, 20)
    ctx.lineTo(x + 40, 4)
    ctx.lineTo(x + 80, 20)
    ctx.stroke()
  }
  // Shelving with boxes.
  const first = Math.floor(cam / 140) - 1
  for (let i = first; i < first + 5; i += 1) {
    const x = i * 140 - cam + 10
    ctx.fillStyle = '#3a4048'
    ctx.fillRect(x, 50, 3, 94)
    ctx.fillRect(x + 97, 50, 3, 94)
    for (let shelf = 0; shelf < 3; shelf += 1) {
      const y = 76 + shelf * 30
      ctx.fillStyle = '#c86a2a'
      ctx.fillRect(x, y, 100, 3)
      for (let k = 0; k < 4; k += 1) {
        if (hash(i * 13 + shelf * 4 + k) < 0.3) continue
        const bw = 16 + hash(i + k + shelf) * 8
        const bh = 12 + hash(i * 3 + k) * 10
        ctx.fillStyle = hash(i + k * 7 + shelf) > 0.5 ? '#8a6a44' : '#a8845a'
        ctx.fillRect(x + 6 + k * 23, y - bh, bw, bh)
        ctx.fillStyle = 'rgba(0,0,0,0.2)'
        ctx.fillRect(x + 6 + k * 23 + bw / 2 - 1, y - bh, 2, bh)
      }
    }
    // Hanging lamp and its pool of light.
    const lx = x + 120
    ctx.fillStyle = '#2a2e32'
    ctx.fillRect(lx, 0, 1, 30)
    ctx.fillStyle = '#4a5058'
    ctx.beginPath()
    ctx.moveTo(lx - 8, 36)
    ctx.lineTo(lx + 9, 36)
    ctx.lineTo(lx + 4, 30)
    ctx.lineTo(lx - 3, 30)
    ctx.closePath()
    ctx.fill()
    const flicker = i % 3 === 1 && Math.sin(t / 3) > 0.85 ? 0.3 : 1
    ctx.save()
    ctx.globalAlpha = 0.07 * flicker
    ctx.fillStyle = '#ffe8b0'
    ctx.beginPath()
    ctx.moveTo(lx - 7, 36)
    ctx.lineTo(lx + 8, 36)
    ctx.lineTo(lx + 50, 220)
    ctx.lineTo(lx - 50, 220)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    circle(ctx, lx + 0.5, 37, 2.5, flicker > 0.5 ? '#fff2c8' : '#8a8060')
  }
  // Concrete floor with hazard stripe.
  gradient(ctx, 0, 144, W, H - 144, ['#3a3c3e', '#2c2e30'])
  for (let x = -(cam % 16); x < W; x += 16) {
    ctx.fillStyle = Math.floor((x + cam) / 16) % 2 ? '#e0b030' : '#1a1a1a'
    ctx.fillRect(x, 144, 8, 5)
    ctx.fillRect(x + 8, 144, 8, 5)
  }
  for (let x = -(cam % 16); x < W; x += 16) {
    ctx.fillStyle = '#1a1a1a'
    ctx.beginPath()
    ctx.moveTo(x, 149)
    ctx.lineTo(x + 6, 144)
    ctx.lineTo(x + 10, 144)
    ctx.lineTo(x + 4, 149)
    ctx.fill()
  }
  ctx.fillStyle = 'rgba(0,0,0,0.18)'
  for (let x = -(cam % 60); x < W; x += 60) ctx.fillRect(x, 150, 1, H)
  ctx.fillRect(0, 190, W, 1)
}

function drawRoof(ctx: CanvasRenderingContext2D, cam: number, t: number) {
  gradient(ctx, 0, 0, W, 140, ['#2a1a3a', '#6a2a4a', '#e0784a', '#f8c070'])
  circle(ctx, 300 - cam * 0.05, 104, 22, 'rgba(255,220,150,0.9)')
  cloud(ctx, 40 - ((cam * 0.1 + t * 0.05) % 500), 40, 18, 'rgba(255,160,140,0.35)')
  cloud(ctx, 260 - ((cam * 0.1 + t * 0.05) % 500) + 200, 60, 14, 'rgba(255,160,140,0.3)')
  ridge(ctx, W, 116, cam, 0.15, 40, 20, '#3a1e3a', 7, 160)
  const off = cam * 0.3
  for (let i = Math.floor(off / 40) - 1; i < Math.floor(off / 40) + 12; i += 1) {
    const x = i * 40 - off
    const h = 30 + hash(i * 2) * 50
    ctx.fillStyle = '#2a1630'
    ctx.fillRect(x, 130 - h, 34, h)
    for (let k = 0; k < 4; k += 1) {
      if (hash(i * 9 + k) < 0.5) continue
      ctx.fillStyle = 'rgba(255,190,120,0.5)'
      ctx.fillRect(x + 5 + (k % 2) * 14, 136 - h + Math.floor(k / 2) * 12, 4, 5)
    }
  }
  // Water tanks and vents on our roof.
  for (let i = Math.floor(cam / 260) - 1; i < Math.floor(cam / 260) + 3; i += 1) {
    const x = i * 260 + 140 - cam
    ctx.fillStyle = '#3a2a28'
    ctx.fillRect(x + 4, 92, 3, 40)
    ctx.fillRect(x + 37, 92, 3, 40)
    ctx.fillStyle = '#5a3a30'
    ctx.fillRect(x, 60, 44, 34)
    ctx.fillStyle = 'rgba(0,0,0,0.2)'
    for (let y = 64; y < 94; y += 6) ctx.fillRect(x, y, 44, 1)
    ctx.fillStyle = '#4a302a'
    ctx.beginPath()
    ctx.moveTo(x - 2, 60)
    ctx.lineTo(x + 22, 48)
    ctx.lineTo(x + 46, 60)
    ctx.fill()
  }
  // Parapet.
  ctx.fillStyle = '#5a4a48'
  ctx.fillRect(0, 128, W, 16)
  ctx.fillStyle = '#7a6662'
  ctx.fillRect(0, 128, W, 3)
  ctx.fillStyle = 'rgba(0,0,0,0.2)'
  for (let x = -(cam % 20); x < W; x += 20) ctx.fillRect(x, 131, 1, 13)
  // Gravel roof.
  gradient(ctx, 0, 144, W, H - 144, ['#4a4044', '#3a3236'])
  ctx.fillStyle = 'rgba(255,255,255,0.05)'
  for (let i = 0; i < 60; i += 1) {
    const x = (((hash(i) * 1200 - cam) % W) + W) % W
    ctx.fillRect(x, 150 + hash(i + 70) * 88, 2, 1)
  }
  for (let i = Math.floor(cam / 330) - 1; i < Math.floor(cam / 330) + 3; i += 1) {
    const x = i * 330 + 40 - cam
    ctx.fillStyle = '#6a6a70'
    ctx.fillRect(x, 146, 26, 8)
    ctx.fillStyle = '#4a4a50'
    for (let k = 0; k < 4; k += 1) ctx.fillRect(x + 3 + k * 6, 148, 3, 4)
  }
}

function drawCrate(ctx: CanvasRenderingContext2D, x: number, y: number) {
  shadow(ctx, x, y + 14, 13, 3)
  ctx.fillStyle = '#8a5e34'
  ctx.fillRect(x - 11, y - 8, 22, 22)
  ctx.fillStyle = '#a87a46'
  ctx.fillRect(x - 11, y - 8, 22, 3)
  ctx.fillRect(x - 11, y + 11, 22, 3)
  ctx.strokeStyle = '#5a3a1e'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x - 9, y - 5)
  ctx.lineTo(x + 9, y + 11)
  ctx.stroke()
  ctx.lineWidth = 1
  ctx.strokeStyle = '#5a3a1e'
  ctx.strokeRect(x - 10.5, y - 7.5, 21, 21)
}

function drawFood(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  const bob = Math.sin(t / 10) * 1
  shadow(ctx, x, y + 2, 8, 2)
  flare(ctx, x, y - 4 + bob, 12, 'rgba(120,230,120,0.25)')
  // A wrapped rice ball.
  ctx.fillStyle = '#f4f1e4'
  ctx.beginPath()
  ctx.moveTo(x, y - 12 + bob)
  ctx.lineTo(x + 8, y + bob)
  ctx.lineTo(x - 8, y + bob)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#1e3a26'
  ctx.fillRect(x - 5, y - 4 + bob, 10, 4)
  circle(ctx, x - 2, y - 7 + bob, 0.8, '#c06040')
}

/* ---------- Fighters ---------- */

type Pt = { x: number; y: number }

/** Two-bone reach from `a` toward `b`; returns the middle joint. */
function joint(a: Pt, b: Pt, l1: number, l2: number, bend: number): Pt {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const d = Math.max(0.01, Math.min(Math.hypot(dx, dy), l1 + l2 - 0.01))
  const base = Math.atan2(dy, dx)
  const cos = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)
  const angle = base + bend * Math.acos(Math.max(-1, Math.min(1, cos)))
  return { x: a.x + Math.cos(angle) * l1, y: a.y + Math.sin(angle) * l1 }
}

function limb(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, l1: number, l2: number, bend: number, w: number, c: string) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const d = Math.hypot(dx, dy)
  const reach = l1 + l2
  const end = d > reach ? { x: a.x + (dx / d) * reach, y: a.y + (dy / d) * reach } : b
  const mid = joint(a, end, l1, l2, bend)
  ctx.strokeStyle = c
  ctx.lineWidth = w
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(a.x, a.y)
  ctx.lineTo(mid.x, mid.y)
  ctx.lineTo(end.x, end.y)
  ctx.stroke()
  return end
}

type Pose = {
  lean: number
  hip: number
  back: Pt
  front: Pt
  fistF: Pt
  fistB: Pt
  tell?: boolean
}

function poseOf(f: Fighter): Pose {
  const bob = Math.sin(f.anim / 9) * 0.6
  const guard: Pose = {
    lean: 0.05,
    hip: -18 + bob,
    back: { x: -5, y: 0 },
    front: { x: 6, y: 0 },
    fistF: { x: 9, y: -29 + bob },
    fistB: { x: 4, y: -26 + bob },
  }
  switch (f.state) {
    case 'walk': {
      const p = f.anim / 6
      return {
        ...guard,
        hip: -18 + Math.abs(Math.sin(p)) * -0.8,
        back: { x: -2 + Math.sin(p) * 6, y: -Math.max(0, Math.cos(p)) * 2.5 },
        front: { x: 2 - Math.sin(p) * 6, y: -Math.max(0, -Math.cos(p)) * 2.5 },
      }
    }
    case 'windup': {
      if (f.attack === 'slam')
        return {
          ...guard,
          lean: -0.2,
          fistF: { x: 0, y: -48 },
          fistB: { x: -4, y: -46 },
          tell: true,
        }
      return { ...guard, lean: -0.18, fistF: { x: -8, y: -31 }, fistB: { x: 5, y: -28 }, tell: true }
    }
    case 'attack': {
      if (f.kind !== 'hero') {
        const ext = f.timer >= 6 ? 1 : f.timer / 6
        if (f.attack === 'slam')
          return {
            ...guard,
            lean: 0.35 * ext,
            hip: -16,
            fistF: { x: 4 + 14 * ext, y: -46 + 34 * ext },
            fistB: { x: 2 + 12 * ext, y: -44 + 32 * ext },
          }
        return { ...guard, lean: 0.2 * ext, front: { x: 9, y: 0 }, fistF: { x: 8 + 12 * ext, y: -31 } }
      }
      if (!f.attack) return { ...guard, hip: -16 }
      const [startup, active, recovery] = MOVES[f.attack === 'flying' ? 'kick' : (f.attack as keyof typeof MOVES)]
      const elapsed = startup + active + recovery - f.timer
      const ext =
        elapsed < startup ? (elapsed / startup) * 0.6 : elapsed < startup + active ? 1 : f.timer / Math.max(1, recovery)
      if (f.attack === 'jab') return { ...guard, lean: 0.08, fistF: { x: 9 + 9 * ext, y: -30 } }
      if (f.attack === 'cross')
        return { ...guard, lean: 0.12 + 0.12 * ext, front: { x: 8, y: 0 }, fistB: { x: 4 + 15 * ext, y: -30 } }
      if (f.attack === 'upper')
        return {
          ...guard,
          lean: -0.15 * ext,
          hip: -16 - ext * 2,
          fistF: { x: 9 + 3 * ext, y: -26 - 18 * ext },
          fistB: { x: 3, y: -24 },
        }
      return {
        ...guard,
        lean: -0.3 * ext,
        back: { x: -4, y: 0 },
        front: { x: 6 + 16 * ext, y: -15 * ext },
        fistF: { x: 4, y: -30 },
        fistB: { x: -4, y: -28 },
      }
    }
    case 'jump':
      if (f.attack === 'flying')
        return {
          ...guard,
          lean: -0.35,
          back: { x: -6, y: -9 },
          front: { x: 22, y: -10 },
          fistF: { x: 2, y: -32 },
          fistB: { x: -6, y: -28 },
        }
      return { ...guard, hip: -18, back: { x: -4, y: -8 }, front: { x: 8, y: -10 }, fistF: { x: 8, y: -34 } }
    case 'hurt':
      return {
        ...guard,
        lean: -0.4,
        back: { x: -6, y: 0 },
        front: { x: 4, y: 0 },
        fistF: { x: -2, y: -20 },
        fistB: { x: -6, y: -22 },
      }
    default:
      return guard
  }
}

function drawFighter(ctx: CanvasRenderingContext2D, f: Fighter, look: Look, t: number) {
  const lying = f.state === 'down' || f.state === 'dead' || f.state === 'getup'
  const size = look.size
  shadow(ctx, f.x, f.y, lying ? 24 * size : 13 * size * look.build, 3, Math.max(0.15, 0.35 - f.z * 0.005))
  if (f.state === 'dead' && f.timer < 30 && Math.floor(t / 3) % 2) return
  const white = f.flash > 0 && f.flash % 4 < 2
  const L = white
    ? {
        ...look,
        skin: '#fff',
        hair: '#fff',
        top: '#fff',
        topDark: '#eee',
        pants: '#fff',
        pantsDark: '#eee',
        shoes: '#fff',
        fist: '#fff',
      }
    : look
  ctx.save()
  ctx.translate(Math.round(f.x), Math.round(f.y - f.z))
  ctx.scale(f.face * size * 1.2, size * 1.2)
  if (lying) {
    // Knocked flat on the back, rising during the get-up.
    const rise = f.state === 'getup' ? 1 - Math.max(0, f.timer) / 20 : 0
    const air = f.state === 'down' && f.z > 0 ? 0.35 : 0
    ctx.translate(0, -3 * (1 - rise))
    ctx.rotate((-Math.PI / 2) * (1 - rise) * (1 - air) - air * 0.6)
  }
  const pose: Pose = lying
    ? {
        lean: 0,
        hip: -18,
        back: { x: -3, y: 0 },
        front: { x: 4, y: 0 },
        fistF: { x: 3, y: -16 },
        fistB: { x: -2, y: -18 },
      }
    : poseOf(f)
  const b = look.build
  const hip = { x: 0, y: pose.hip }
  const sh = { x: Math.sin(pose.lean) * 13, y: pose.hip - Math.cos(pose.lean) * 13 }
  const shift = { x: sh.x, y: sh.y + 31 }
  const fistF = { x: pose.fistF.x + shift.x, y: pose.fistF.y + shift.y }
  const fistB = { x: pose.fistB.x + shift.x, y: pose.fistB.y + shift.y }

  // Back limbs in shade.
  limb(ctx, { x: hip.x - 2, y: hip.y }, pose.back, 10, 9.5, 1, 4.2 * Math.sqrt(b), L.pantsDark)
  footAt(ctx, pose.back, L.shoes)
  const backHand = limb(ctx, { x: sh.x - 2, y: sh.y + 1 }, fistB, 7.5, 7.5, 1, 3.4 * Math.sqrt(b), shade(L))
  circle(ctx, backHand.x, backHand.y, 2.6 * Math.sqrt(b), L.fist)

  // Torso.
  ctx.strokeStyle = L.top
  ctx.lineCap = 'round'
  ctx.lineWidth = 9 * b
  ctx.beginPath()
  ctx.moveTo(hip.x, hip.y - 2)
  ctx.lineTo(sh.x, sh.y + 2)
  ctx.stroke()
  ctx.strokeStyle = L.topDark
  ctx.lineWidth = 3 * b
  ctx.beginPath()
  ctx.moveTo(hip.x - 3 * b, hip.y - 2)
  ctx.lineTo(sh.x - 3 * b, sh.y + 3)
  ctx.stroke()
  if (look.style === 'band' && !white) {
    // Open vest over bare chest.
    ctx.strokeStyle = L.skin
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.moveTo(hip.x + 3, hip.y - 4)
    ctx.lineTo(sh.x + 3, sh.y + 3)
    ctx.stroke()
  }
  if (look.style === 'slick' && !white) {
    ctx.strokeStyle = look.accent
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(sh.x + 2, sh.y + 4, 3, 0.2, Math.PI - 0.2)
    ctx.stroke()
  }
  // Belt.
  ctx.fillStyle = L.pantsDark
  ctx.fillRect(hip.x - 4.5 * b, hip.y - 2.5, 9 * b, 3)

  // Head.
  const head = { x: sh.x + Math.sin(pose.lean) * 6 + 1, y: sh.y - 6 }
  ctx.fillStyle = L.skin
  ctx.fillRect(sh.x - 1, sh.y - 3, 3, 4)
  circle(ctx, head.x, head.y, 5.2, L.skin)
  drawHair(ctx, head, L, look.style, f.anim, white)
  // Eye and brow.
  if (!white) {
    const angry = f.state === 'windup' || f.state === 'attack'
    const hurt = f.state === 'hurt' || lying
    if (look.style === 'slick') {
      ctx.fillStyle = '#0a0a0e'
      ctx.fillRect(head.x + 0.5, head.y - 1.6, 5, 2.2)
      ctx.fillStyle = 'rgba(255,255,255,0.5)'
      ctx.fillRect(head.x + 1.5, head.y - 1.3, 1.5, 0.7)
    } else if (hurt) {
      ctx.strokeStyle = '#1a1210'
      ctx.lineWidth = 0.8
      ctx.beginPath()
      ctx.moveTo(head.x + 1.8, head.y - 1.8)
      ctx.lineTo(head.x + 3.6, head.y)
      ctx.moveTo(head.x + 3.6, head.y - 1.8)
      ctx.lineTo(head.x + 1.8, head.y)
      ctx.stroke()
    } else {
      ctx.fillStyle = '#1a1210'
      ctx.fillRect(head.x + 2.2, head.y - 1.2, 1.3, 1.6)
      ctx.fillRect(head.x + 1.4, head.y - (angry ? 2.2 : 2.8), 2.8, 0.8)
    }
    ctx.fillStyle = 'rgba(0,0,0,0.25)'
    ctx.fillRect(head.x + 2, head.y + 2.4, 2.6, 0.7)
  }

  // Front limbs.
  limb(ctx, { x: hip.x + 2, y: hip.y }, pose.front, 10, 9.5, 1, 4.4 * Math.sqrt(b), L.pants)
  footAt(ctx, pose.front, L.shoes)
  const hand = limb(ctx, { x: sh.x + 1, y: sh.y + 1 }, fistF, 7.5, 7.5, 1, 3.6 * Math.sqrt(b), L.skin)
  circle(ctx, hand.x, hand.y, 2.9 * Math.sqrt(b), L.fist)
  if (look.style === 'band' && !white) {
    ctx.fillStyle = PAL.lime
    ctx.fillRect(hand.x - 2.5, hand.y - 0.5, 1.4, 1.4)
  }
  ctx.restore()

  // The tell: a glint over a fist that is about to fly.
  if (pose.tell && f.timer < 14) {
    const gx = f.x + f.face * (look.style === 'bald' ? 0 : -8) * size
    const gy = f.y - f.z - (f.attack === 'slam' ? 50 : 32) * size * 1.2
    const a = 0.5 + 0.5 * Math.sin(t / 2)
    flare(ctx, gx, gy, 10, `rgba(255,120,90,${0.6 * a})`)
    ctx.fillStyle = `rgba(255,240,200,${a})`
    ctx.fillRect(gx - 4, gy - 0.5, 8, 1)
    ctx.fillRect(gx - 0.5, gy - 4, 1, 8)
  }
}

function shade(look: Look) {
  return look.skin === '#fff' ? '#eee' : mix(look.skin)
}

const shadeCache = new Map<string, string>()
function mix(hex: string) {
  let found = shadeCache.get(hex)
  if (!found) {
    const n = parseInt(hex.slice(1), 16)
    const r = Math.round(((n >> 16) & 255) * 0.78)
    const g = Math.round(((n >> 8) & 255) * 0.78)
    const b = Math.round((n & 255) * 0.78)
    found = `rgb(${r},${g},${b})`
    shadeCache.set(hex, found)
  }
  return found
}

function footAt(ctx: CanvasRenderingContext2D, p: Pt, color: string) {
  ctx.fillStyle = color
  ctx.fillRect(p.x - 2, p.y - 2.5, 6, 3)
}

function drawHair(
  ctx: CanvasRenderingContext2D,
  head: Pt,
  L: Look,
  style: Look['style'],
  anim: number,
  white: boolean,
) {
  ctx.fillStyle = L.hair
  switch (style) {
    case 'band': {
      ctx.beginPath()
      ctx.arc(head.x - 0.5, head.y - 1, 5.4, Math.PI * 0.95, Math.PI * 2.05)
      ctx.fill()
      ctx.fillRect(head.x - 5.5, head.y - 2, 3, 5)
      ctx.fillStyle = white ? '#fff' : L.accent
      ctx.fillRect(head.x - 5.2, head.y - 3, 10.4, 1.8)
      // Band tails flutter behind.
      const flap = Math.sin(anim / 4) * 1.2
      ctx.fillRect(head.x - 9, head.y - 3 + flap * 0.5, 4, 1.4)
      ctx.fillRect(head.x - 12, head.y - 2 + flap, 3.5, 1.2)
      break
    }
    case 'mohawk':
      ctx.fillRect(head.x - 3, head.y - 9.5, 4, 5)
      ctx.fillRect(head.x - 4, head.y - 8, 2, 4)
      ctx.fillStyle = 'rgba(0,0,0,0.25)'
      ctx.fillRect(head.x - 5, head.y - 3, 4, 2)
      break
    case 'hood':
      ctx.fillStyle = L.top
      ctx.beginPath()
      ctx.arc(head.x - 0.6, head.y - 0.4, 6.2, Math.PI * 0.55, Math.PI * 2.05)
      ctx.fill()
      ctx.fillStyle = L.topDark
      ctx.fillRect(head.x - 6, head.y - 1, 3, 6)
      break
    case 'bald':
      ctx.fillStyle = 'rgba(255,255,255,0.22)'
      ctx.fillRect(head.x - 2, head.y - 4.4, 3, 1.2)
      ctx.fillStyle = L.hair
      ctx.fillRect(head.x - 1, head.y + 1.8, 6, 3)
      break
    case 'slick':
      ctx.beginPath()
      ctx.arc(head.x - 0.8, head.y - 1.2, 5.4, Math.PI * 0.9, Math.PI * 1.95)
      ctx.fill()
      ctx.fillRect(head.x - 7, head.y - 3, 4, 2.5)
      break
  }
}

/* ---------- Overlay ---------- */

function drawHud(ctx: CanvasRenderingContext2D, s: Brawl, t: number) {
  const h = s.hero
  text(ctx, 'You', 10, 12, { size: 8, color: PAL.lime, align: 'left', weight: 800 })
  meter(ctx, 30, 9, 80, 6, h.hp / h.max, h.hp / h.max <= 0.3 && Math.floor(t / 10) % 2 ? PAL.red : PAL.lime)
  for (let i = 0; i < Math.min(5, s.lives); i += 1) {
    circle(ctx, 33 + i * 8, 22, 2.6, PAL.lime)
    circle(ctx, 33 + i * 8, 22, 1.2, '#2a3a10')
  }
  // The foe you hit last, or the boss once one is on the street.
  const boss = s.foes.find((f) => f.kind === 'boss' && f.state !== 'dead')
  let focus = boss ?? null
  if (!focus) {
    let best = 0
    for (const f of s.foes) {
      if (f.state === 'dead' || f.hitClock <= best) continue
      best = f.hitClock
      focus = f
    }
  }
  if (focus) {
    const name = focus.kind === 'boss' ? BOSS_NAMES[s.stage] : KIND_NAMES[focus.kind as Exclude<FighterKind, 'hero'>]
    const wide = focus.kind === 'boss' ? 120 : 80
    text(ctx, name, W - 10 - wide, 12, { size: 8, color: PAL.ink, align: 'right', weight: 800 })
    meter(ctx, W - 10 - wide + 4, 9, wide - 4, 6, focus.hp / focus.max, PAL.red)
  }
  if (s.locked) {
    const left = s.queue.length + s.foes.filter((f) => f.state !== 'dead').length
    text(ctx, `${left} left`, W / 2, 12, { size: 8, color: PAL.dim, weight: 700 })
  }
}

function drawGo(ctx: CanvasRenderingContext2D) {
  text(ctx, 'Go', W - 46, 56, { size: 16, color: PAL.lime, weight: 900 })
  ctx.fillStyle = PAL.lime
  ctx.beginPath()
  ctx.moveTo(W - 30, 48)
  ctx.lineTo(W - 16, 56)
  ctx.lineTo(W - 30, 64)
  ctx.closePath()
  ctx.fill()
}
