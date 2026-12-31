import { useRef, useState } from 'react'
import {
  CLIMB_DRUM,
  CLIMB_GIRDERS,
  CLIMB_H,
  CLIMB_LADDERS,
  CLIMB_ROBOT,
  CLIMB_STAGES,
  CLIMB_TOP,
  CLIMB_W,
  freshClimb,
  stepClimb,
  surface,
  type Climb,
  type ClimbEvent,
  type Keg,
} from '../../lib/games/climb'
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
import { banner, drawSprite, flare, gradient, hash, keyMap, sheet, useHud, ZOOM, type Palette } from './retroArt'

const W = CLIMB_W
const H = CLIMB_H
const KEYS = keyMap({ jump: [' ', 'x', 'X', 'z', 'Z', 'k', 'K'] })
const INTRO = 90

/* ---------- Sprites (12 x 16, facing right) ---------- */

const TOP = [
  '...cccccc...',
  '..cccccccc..',
  '.CCCCCCCCCC.',
  '..kksssess..',
  '..kssssess..',
  '...sssssss..',
  '....ssss....',
]
const STAND = sheet(
  ...TOP,
  '..rroorr....',
  '.rrrorrorr..',
  'rrrroooorrr.',
  'ssroooooorss',
  'ss.oooooo.ss',
  '...oo..oo...',
  '..ooo..ooo..',
  '.hhh....hhh.',
  'hhhh....hhhh',
)
const WALK = [
  sheet(
    ...TOP,
    '..rroorr....',
    '.rrrorrorr..',
    'rrrroooorrr.',
    'ssroooooorss',
    'ss.oooooo.ss',
    '..ooo..oo...',
    '.ooo....oo..',
    'hhh.....hhh.',
    'hh.......hhh',
  ),
  sheet(
    ...TOP,
    '..rroorr....',
    '..rrorrorr..',
    '..rroooorr..',
    '..sooooooss.',
    '..ssoooooss.',
    '...oooooo...',
    '....oooo....',
    '...hhhhhh...',
    '...hhhhhh...',
  ),
]
const CLIMBING = sheet(
  '...cccccc...',
  '..cccccccc..',
  '.CCCCCCCCCC.',
  '..kkkkkkkk..',
  '..kkkkkkkk..',
  's..kkkkkk..s',
  'ss..kkkk..ss',
  '.rrrrrrrrrr.',
  '..rrorrorr..',
  '..rroooorr..',
  '...oooooo...',
  '...oooooo...',
  '...oo..oo...',
  '...oo...oo..',
  '..hhh...hhh.',
  '..........hh',
)
const JUMPING = sheet(
  '...cccccc.ss',
  '..cccccccc.r',
  '.CCCCCCCCCCr',
  '..kksssessr.',
  '..kssssessr.',
  '...sssssssr.',
  '....ssss.r..',
  '..rroorrr...',
  '.rrrorrorr..',
  'srrroooorr..',
  'ss.oooooo...',
  '...ooooooo..',
  '..ooo..ooo..',
  '.ooo....ohh.',
  'hhh.....hhh.',
  'hh..........',
)
// A builder in a lime hard hat and a hi-vis vest.
const HERO: Palette = {
  c: PAL.lime,
  C: PAL.limeDeep,
  k: '#3a2a1a',
  s: '#f2c79a',
  e: '#1a1712',
  r: PAL.orange,
  o: '#34507a',
  h: '#6b3f1f',
}

const PLANK = '#b98a54'
const PLANK_DARK = '#6b4a2a'
const LADDER = '#c8d2de'

type Fx = { particles: Particles; popups: Popups; shake: Shake }

export default function ClimbTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const run = useRef<Climb>(freshClimb())
  const intro = useRef(INTRO)
  const frame = useRef(0)
  const fx = useRef<Fx>({ particles: new Particles(), popups: new Popups(), shake: new Shake() })
  const { ref, get } = useCanvas(W * ZOOM, H * ZOOM)
  const input = useInput(KEYS, phase === 'playing')
  const [hud, pushHud] = useHud({ score: 0, lives: 3, stage: 0, bonus: CLIMB_STAGES[0].bonus })

  const sync = () => {
    const s = run.current
    pushHud({ score: s.score, lives: s.lives, stage: s.stage, bonus: s.bonus })
  }

  const handle = (event: ClimbEvent) => {
    const { particles, popups, shake } = fx.current
    switch (event.type) {
      case 'jump':
        sfx('jump', 1.1)
        break
      case 'land':
        sfx('drop', 1.4)
        break
      case 'step':
        sfx('move', 1.6)
        break
      case 'hop':
        sfx('coin', 0.8)
        popups.add(event.x, event.y, '100', PAL.ink, 9)
        break
      case 'smash':
        sfx('boom', 1.4)
        shake.add(3)
        particles.burst(event.x, event.y, {
          color: ['#a0602a', '#6a3a1a', PAL.yellow],
          count: 14,
          speed: 2.4,
          gravity: 0.15,
        })
        if (event.value) popups.add(event.x, event.y - 8, String(event.value), PAL.yellow, 10)
        break
      case 'hammer':
        sfx('power')
        popups.add(event.x, event.y - 10, 'Hammer', PAL.lime, 10)
        break
      case 'throw':
        sfx('whoosh')
        break
      case 'fire':
        sfx('boom', 2)
        particles.burst(event.x + 10, event.y, {
          color: [PAL.orange, PAL.yellow],
          count: 10,
          speed: 1.6,
          gravity: -0.05,
        })
        break
      case 'die':
        sfx('hurt')
        window.setTimeout(() => sfx('lose'), 300)
        shake.add(8)
        break
      case 'clear':
        sfx('win')
        if (event.value) popups.add(event.x + 6, event.y - 14, `Bonus ${event.value}`, PAL.yellow, 11)
        break
      case 'stage':
        intro.current = INTRO
        break
      case 'tick':
        sfx('tick')
        break
      case 'won':
        sfx('level')
        break
    }
  }

  const update = () => {
    const { particles, popups, shake } = fx.current
    particles.step()
    popups.step()
    shake.step()
    frame.current += 1
    if (phaseRef.current !== 'playing') return
    if (intro.current > 0) {
      intro.current -= 1
      return
    }
    const i = input.current
    const next = stepClimb(run.current, {
      left: i.down('left'),
      right: i.down('right'),
      up: i.down('up'),
      down: i.down('down'),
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
    const { particles, popups, shake } = fx.current
    shake.apply(ctx)
    drawScene(ctx, t)
    drawLadders(ctx)
    drawGirders(ctx)
    drawDrum(ctx, s, t)
    drawCrusher(ctx, s, t)
    drawCaptive(ctx, s, t)
    for (const h of s.hammers) if (!h.taken) drawHammer(ctx, h.x, h.y + Math.sin(t / 12) * 1.5, -0.4)
    for (const b of s.barrels) drawBarrel(ctx, b)
    for (const f of s.flames) drawFlame(ctx, f.x, f.y, t)
    drawHero(ctx, s, t)
    particles.draw(ctx)
    popups.draw(ctx)
    shake.restore(ctx)
    drawPanel(ctx, s, t)
    if (intro.current > 0 && phaseRef.current === 'playing') {
      banner(ctx, W, H, `Stage ${s.stage + 1}`, 'Climb to the top', Math.min(1, intro.current / 20))
    }
    if (s.clear > 30 && !s.won) banner(ctx, W, H, 'Rescued', `Bonus ${s.bonus}`, Math.min(1, (s.clear - 30) / 20))
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const load = (at: number) => {
    run.current = freshClimb((Date.now() % 100000) + 1, at)
    intro.current = INTRO
    fx.current.particles.clear()
    fx.current.popups.clear()
    sync()
  }
  const stages = useStageStart('climb', phase, hud.stage, CLIMB_STAGES.length, load)
  const restart = () => {
    stages.begin()
    load(stages.from)
    setPhase('playing')
  }

  return (
    <GameShell
      id="climb"
      title="Barrel Climb"
      lede="Climb the site to the kitten stuck on the top beam. Jump the drums the scrap robot rolls down, grab a hammer to smash them, and beat the bonus timer. Four stages, each faster."
      phase={phase}
      score={hud.score}
      practice={stages.practice}
      toolbar={stages.picker}
      hud={[
        { label: 'Score', value: hud.score, tone: 'accent' },
        { label: 'Bonus', value: hud.bonus, tone: hud.bonus <= 1000 ? 'danger' : undefined },
        { label: 'Stage', value: `${hud.stage + 1}/${CLIMB_STAGES.length}` },
        { label: 'Lives', value: hud.lives },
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
          Walk to a ladder and hold up to climb. Jump over drums for points. A hammer smashes drums and fireballs for a
          few seconds, but you cannot climb while you hold it. Broken ladders cannot be climbed.
        </p>
      }
      help={[
        ['← →', 'walk'],
        ['↑ ↓', 'climb ladders'],
        ['Space X', 'jump'],
      ]}
      wonTitle="All stages clear"
      message={phase === 'won' ? 'You climbed all four stages.' : `Out of lives on stage ${hud.stage + 1}.`}
      stageWidth={W}
      stageHeight={H}
      maxWidth={600}
      pad={
        <TouchPad>
          <DPad input={input} />
          <PadActions>
            <PadButton name="jump" label="Jump" input={input} />
          </PadActions>
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`Climbing game, stage ${hud.stage + 1} of ${CLIMB_STAGES.length}. Score ${hud.score}, bonus ${hud.bonus}, ${hud.lives} lives.`}
      />
    </GameShell>
  )
}

/* ---------- Drawing ---------- */

function drawScene(ctx: CanvasRenderingContext2D, t: number) {
  gradient(ctx, 0, 0, W, H, ['#0a0c16', '#101626', '#141a22'])
  // Distant city and a faint scaffold.
  for (let i = 0; i < 14; i += 1) {
    const x = i * 30 + hash(i) * 10
    const h = 40 + hash(i + 7) * 90
    ctx.fillStyle = '#121a2c'
    ctx.fillRect(x, H - h, 26, h)
    for (let k = 0; k < 6; k += 1) {
      if (hash(i * 13 + k) < 0.5) continue
      ctx.fillStyle = `rgba(255,214,120,${0.12 + 0.1 * Math.sin(t / 50 + i + k)})`
      ctx.fillRect(x + 4 + (k % 2) * 12, H - h + 8 + Math.floor(k / 2) * 12, 6, 4)
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.03)'
  ctx.beginPath()
  for (let x = 16; x < W; x += 32) {
    ctx.moveTo(x + 0.5, 0)
    ctx.lineTo(x + 0.5, H)
  }
  ctx.stroke()
}

function drawGirders(ctx: CanvasRenderingContext2D) {
  // Steel poles and cross-braces stand behind the planks.
  ctx.strokeStyle = 'rgba(150,166,190,0.2)'
  ctx.lineWidth = 3
  ctx.beginPath()
  const poles = [64, 192, 336]
  for (const x of poles) {
    ctx.moveTo(x, surface(CLIMB_TOP - 1, x) + 6)
    ctx.lineTo(x, H)
  }
  ctx.stroke()
  ctx.lineWidth = 1.5
  ctx.beginPath()
  for (let level = 0; level < CLIMB_TOP - 1; level += 1) {
    const from = poles[level % 2]
    const to = poles[(level % 2) + 1]
    ctx.moveTo(from, surface(level, from))
    ctx.lineTo(to, surface(level + 1, to) + 8)
  }
  ctx.stroke()
  ctx.lineWidth = 1
  CLIMB_GIRDERS.forEach((g, level) => {
    for (let x = g.x0; x < g.x1; x += 4) {
      const w = Math.min(4, g.x1 - x)
      const y = surface(level, x + w / 2)
      ctx.fillStyle = PLANK_DARK
      ctx.fillRect(x, y, w, 8)
      ctx.fillStyle = PLANK
      ctx.fillRect(x, y, w, 5)
      ctx.fillStyle = 'rgba(255,240,210,0.35)'
      ctx.fillRect(x, y, w, 1)
      const along = x - g.x0
      if (along % 48 === 0 && along) {
        ctx.fillStyle = 'rgba(40,24,10,0.7)'
        ctx.fillRect(x, y, 1, 8)
      } else if (along % 48 === 4 || along % 48 === 40) {
        ctx.fillStyle = 'rgba(40,24,10,0.6)'
        ctx.fillRect(x + 1, y + 2, 1.5, 1.5)
      }
    }
  })
}

function drawLadders(ctx: CanvasRenderingContext2D) {
  for (const l of CLIMB_LADDERS) {
    const top = surface(l.top, l.x) + 4
    const bottom = surface(l.bottom, l.x)
    const gapA = top + (bottom - top) * 0.35
    const gapB = top + (bottom - top) * 0.65
    ctx.fillStyle = l.broken ? 'rgba(200,210,222,0.45)' : LADDER
    for (const side of [-6, 5]) {
      if (l.broken) {
        ctx.fillRect(l.x + side, top, 1.5, gapA - top)
        ctx.fillRect(l.x + side, gapB, 1.5, bottom - gapB)
      } else ctx.fillRect(l.x + side, top, 1.5, bottom - top)
    }
    for (let y = top + 4; y < bottom - 1; y += 6) {
      if (l.broken && y > gapA && y < gapB) continue
      ctx.fillRect(l.x - 6, y, 12.5, 1.5)
    }
  }
}

function drawDrum(ctx: CanvasRenderingContext2D, s: Climb, t: number) {
  // A fire barrel: rolling drums that reach it light it up.
  const x = CLIMB_DRUM.x - 10
  const base = surface(0, CLIMB_DRUM.x)
  const y = base - 22
  ctx.fillStyle = '#3a3e46'
  ctx.fillRect(x, y, 22, 22)
  ctx.fillStyle = '#5a606a'
  ctx.fillRect(x - 1, y, 24, 3)
  ctx.fillRect(x, y + 10, 22, 2)
  ctx.fillStyle = '#26282e'
  for (let k = 0; k < 4; k += 1) ctx.fillRect(x + 3 + k * 5, y + 14, 2, 6)
  const lit = s.flames.length > 0 || s.thrown > 0
  ctx.fillStyle = lit ? `rgba(255,150,60,${0.6 + 0.3 * Math.sin(t / 4)})` : 'rgba(255,120,60,0.18)'
  for (let k = 0; k < 4; k += 1) ctx.fillRect(x + 3 + k * 5, y + 15, 2, 4)
  ctx.fillStyle = 'rgba(255,255,255,0.18)'
  ctx.fillRect(x + 2, y + 3, 2, 19)
  if (!lit) return
  for (let i = 0; i < 4; i += 1) {
    const h = 6 + Math.abs(Math.sin(t / 5 + i * 1.7)) * 8
    ctx.fillStyle = i % 2 ? PAL.orange : PAL.yellow
    ctx.beginPath()
    ctx.moveTo(x + 2 + i * 5, y)
    ctx.lineTo(x + 4.5 + i * 5, y - h)
    ctx.lineTo(x + 7 + i * 5, y)
    ctx.fill()
  }
  flare(ctx, x + 11, y - 4, 18, 'rgba(255,140,60,0.5)')
}

function drawCrusher(ctx: CanvasRenderingContext2D, s: Climb, t: number) {
  // A scrapyard robot on treads, hurling drums from its stack.
  const base = surface(CLIMB_ROBOT.level, CLIMB_ROBOT.x + 14)
  const x = CLIMB_ROBOT.x + 14
  const lifting = s.throwAnim > 0
  const stomp = !lifting && Math.floor(t / 20) % 4 === 0
  const hull = '#6a7484'
  const hullDark = '#454c58'
  const hullLight = '#8e98a8'
  // Drum stack.
  for (let i = 0; i < 4; i += 1) {
    const bx = -2 + (i % 2) * 9
    const by = base - 12 - Math.floor(i / 2) * 12
    ctx.fillStyle = '#9a5a26'
    ctx.fillRect(bx, by, 9, 12)
    ctx.fillStyle = '#5a321a'
    ctx.fillRect(bx, by + 2, 9, 1.5)
    ctx.fillRect(bx, by + 8.5, 9, 1.5)
  }
  // Treads.
  ctx.fillStyle = '#26282e'
  ctx.fillRect(x - 16, base - 9, 34, 9)
  ctx.fillStyle = '#3a3e46'
  const roll = Math.floor(t / 4) % 4
  for (let k = 0; k < 8; k += 1) ctx.fillRect(x - 15 + k * 4 + (roll % 2), base - 8, 2, 7)
  circle(ctx, x - 12, base - 4.5, 3, '#5a606a')
  circle(ctx, x + 14, base - 4.5, 3, '#5a606a')
  // Body.
  const bob = stomp ? 1 : 0
  ctx.fillStyle = hullDark
  ctx.fillRect(x - 15, base - 34 + bob, 32, 26)
  ctx.fillStyle = hull
  ctx.fillRect(x - 14, base - 33 + bob, 30, 22)
  ctx.fillStyle = hullLight
  ctx.fillRect(x - 14, base - 33 + bob, 30, 2)
  ctx.fillStyle = '#e8a832'
  for (let k = 0; k < 5; k += 1) ctx.fillRect(x - 12 + k * 6, base - 16 + bob, 3, 4)
  circle(ctx, x + 1, base - 24 + bob, 4, '#2a2e36')
  circle(ctx, x + 1, base - 24 + bob, 2, Math.floor(t / 12) % 2 ? PAL.red : '#7a2020')
  // Arms on pistons.
  ctx.fillStyle = hullDark
  if (lifting) {
    ctx.fillRect(x - 21, base - 60, 7, 30)
    ctx.fillRect(x + 16, base - 60, 7, 30)
    const p = s.throwAnim / 24
    drawBarrelAt(ctx, x + 1 + (1 - p) * 26, base - 64 + (1 - p) * 20, 0, false)
  } else {
    const lift = stomp ? -6 : 0
    ctx.fillRect(x - 22, base - 32 + lift, 7, 22)
    ctx.fillRect(x + 17, base - 32 - lift, 7, 22)
    ctx.fillStyle = hullLight
    ctx.fillRect(x - 24, base - 12 + lift, 11, 5)
    ctx.fillRect(x + 15, base - 12 - lift, 11, 5)
  }
  // Head with one visor eye and an antenna.
  ctx.fillStyle = hullDark
  ctx.fillRect(x - 10, base - 50 + bob, 22, 16)
  ctx.fillStyle = hull
  ctx.fillRect(x - 9, base - 49 + bob, 20, 14)
  ctx.fillStyle = '#14161a'
  ctx.fillRect(x - 7, base - 45 + bob, 16, 6)
  const look = lifting ? 3 : Math.sin(t / 30) * 4
  ctx.fillStyle = lifting || stomp ? PAL.red : PAL.orange
  ctx.fillRect(x - 1 + look, base - 44 + bob, 5, 4)
  flare(ctx, x + 1.5 + look, base - 42 + bob, 8, 'rgba(255,110,60,0.6)')
  ctx.fillStyle = hullDark
  ctx.fillRect(x + 0.5, base - 57 + bob, 1.5, 7)
  circle(ctx, x + 1.2, base - 58 + bob, 2, Math.floor(t / 15) % 2 ? PAL.yellow : '#7a6020')
  ctx.fillStyle = '#14161a'
  ctx.fillRect(x - 5, base - 37 + bob, 12, 1.5)
}

function drawCaptive(ctx: CanvasRenderingContext2D, s: Climb, t: number) {
  // A kitten stranded on the top beam.
  const g = CLIMB_GIRDERS[CLIMB_TOP]
  const x = g.x0 + 22
  const base = g.yL
  const hop = s.clear ? Math.abs(Math.sin(t / 6)) * 3 : 0
  const fur = '#f0a050'
  const furDark = '#c07028'
  const y = base - hop
  // Tail.
  ctx.strokeStyle = furDark
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x - 5, y - 3)
  ctx.quadraticCurveTo(x - 11, y - 6, x - 9 + Math.sin(t / 12) * 2, y - 13)
  ctx.stroke()
  ctx.lineCap = 'butt'
  ctx.lineWidth = 1
  // Body and head.
  ctx.fillStyle = fur
  ctx.beginPath()
  ctx.ellipse(x, y - 5, 6, 5, 0, 0, Math.PI * 2)
  ctx.fill()
  circle(ctx, x + 3, y - 12, 5, fur)
  ctx.beginPath()
  ctx.moveTo(x - 1, y - 15)
  ctx.lineTo(x, y - 20)
  ctx.lineTo(x + 2.5, y - 16)
  ctx.moveTo(x + 4, y - 16)
  ctx.lineTo(x + 7, y - 20)
  ctx.lineTo(x + 7.5, y - 14)
  ctx.fill()
  ctx.fillStyle = furDark
  ctx.fillRect(x - 3, y - 8, 2, 4)
  ctx.fillRect(x + 1, y - 9, 2, 4)
  ctx.fillStyle = '#fff6e0'
  ctx.fillRect(x + 2, y - 10, 4, 3)
  ctx.fillStyle = '#1a1210'
  ctx.fillRect(x + 1.5, y - 13.5, 1.2, 1.6)
  ctx.fillRect(x + 5, y - 13.5, 1.2, 1.6)
  ctx.fillStyle = PAL.pink
  ctx.fillRect(x + 3.4, y - 11.4, 1.2, 0.8)
  if (s.clear) {
    // A heart between the two.
    const hx = x + 18
    const hy = base - 30 - Math.min(10, s.clear / 6)
    ctx.fillStyle = PAL.pink
    ctx.beginPath()
    ctx.moveTo(hx, hy + 6)
    ctx.bezierCurveTo(hx - 9, hy, hx - 5, hy - 7, hx, hy - 2)
    ctx.bezierCurveTo(hx + 5, hy - 7, hx + 9, hy, hx, hy + 6)
    ctx.fill()
  } else if (Math.floor(t / 70) % 2 === 0) {
    ctx.fillStyle = 'rgba(244,241,228,0.92)'
    ctx.fillRect(x + 10, base - 34, 28, 12)
    ctx.beginPath()
    ctx.moveTo(x + 12, base - 22)
    ctx.lineTo(x + 8, base - 18)
    ctx.lineTo(x + 17, base - 22)
    ctx.fill()
    text(ctx, 'Mew!', x + 24, base - 27.5, { size: 8, weight: 800, color: '#a05a20' })
  }
}

function drawHammer(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.fillStyle = '#b07a3a'
  ctx.fillRect(-1, -2, 2.5, 12)
  ctx.fillStyle = '#9aa0aa'
  ctx.fillRect(-5, -7, 11, 6)
  ctx.fillStyle = '#d8dce2'
  ctx.fillRect(-5, -7, 11, 1.5)
  ctx.restore()
}

function drawBarrelAt(ctx: CanvasRenderingContext2D, x: number, y: number, spin: number, blue: boolean, side = false) {
  const body = blue ? '#3a6ad8' : '#a0602a'
  const band = blue ? '#1a3a8a' : '#5a321a'
  if (side) {
    ctx.fillStyle = body
    ctx.fillRect(x - 8, y - 5, 16, 10)
    ctx.fillStyle = band
    ctx.fillRect(x - 8, y - 5, 16, 1.5)
    ctx.fillRect(x - 8, y + 3.5, 16, 1.5)
    ctx.fillRect(x - 4, y - 5, 1.5, 10)
    ctx.fillRect(x + 3, y - 5, 1.5, 10)
    return
  }
  circle(ctx, x, y, 6.5, band)
  circle(ctx, x, y, 5.2, body)
  ctx.strokeStyle = band
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(x + Math.cos(spin) * 5, y + Math.sin(spin) * 5)
  ctx.lineTo(x - Math.cos(spin) * 5, y - Math.sin(spin) * 5)
  ctx.moveTo(x + Math.cos(spin + 1.57) * 5, y + Math.sin(spin + 1.57) * 5)
  ctx.lineTo(x - Math.cos(spin + 1.57) * 5, y - Math.sin(spin + 1.57) * 5)
  ctx.stroke()
  ctx.lineWidth = 1
  circle(ctx, x - 2, y - 2, 1.2, 'rgba(255,255,255,0.35)')
}

function drawBarrel(ctx: CanvasRenderingContext2D, b: Keg) {
  drawBarrelAt(ctx, b.x, b.y, b.spin, b.blue, b.mode === 'ladder')
}

function drawFlame(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  flare(ctx, x, y, 14, 'rgba(255,120,40,0.5)')
  const f = Math.sin(t / 3 + x) * 1.5
  ctx.fillStyle = PAL.orange
  ctx.beginPath()
  ctx.moveTo(x - 6, y + 6)
  ctx.quadraticCurveTo(x - 8, y - 2, x - 1 + f, y - 10)
  ctx.quadraticCurveTo(x + 8, y - 2, x + 6, y + 6)
  ctx.fill()
  ctx.fillStyle = PAL.yellow
  ctx.beginPath()
  ctx.ellipse(x, y + 2, 4, 4.5, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#1a1210'
  ctx.fillRect(x - 2.5, y, 1.5, 2)
  ctx.fillRect(x + 1, y, 1.5, 2)
}

function drawHero(ctx: CanvasRenderingContext2D, s: Climb, t: number) {
  const x = s.x
  const y = s.y
  if (s.dying) {
    const spin = s.dying < 60 ? Math.floor(s.dying / 6) % 4 : 1
    ctx.save()
    ctx.translate(x + 6, y + 8)
    ctx.rotate((spin * Math.PI) / 2)
    drawSprite(ctx, STAND, HERO, -6, -8)
    ctx.restore()
    if (s.dying > 60) {
      for (let i = 0; i < 3; i += 1) {
        const a = t / 10 + (i * Math.PI * 2) / 3
        circle(ctx, x + 6 + Math.cos(a) * 9, y - 2 + Math.sin(a) * 3, 1.5, PAL.yellow)
      }
    }
    return
  }
  const face = s.face
  if (s.ladder >= 0) {
    drawSprite(ctx, CLIMBING, HERO, x, y, { flip: Math.floor(s.stride * 2) % 2 === 1 })
    return
  }
  if (!s.grounded) {
    drawSprite(ctx, JUMPING, HERO, x, y, { flip: face < 0 })
    return
  }
  const moving = s.vx !== 0
  const art = moving
    ? Math.floor(s.stride * 2) % 3 === 1
      ? WALK[1]
      : Math.floor(s.stride * 2) % 3 === 2
        ? WALK[0]
        : STAND
    : STAND
  drawSprite(ctx, art, HERO, x, y, { flip: face < 0 })
  if (s.hammer > 0) {
    const up = Math.floor(s.tick / 8) % 2 === 0
    const blink = s.hammer < 120 && Math.floor(t / 5) % 2 === 0
    if (!blink) {
      if (up) drawHammer(ctx, x + 6 + face * 2, y - 6, 0)
      else drawHammer(ctx, x + 6 + face * 12, y + 6, (face * Math.PI) / 2)
    }
  }
}

function drawPanel(ctx: CanvasRenderingContext2D, s: Climb, t: number) {
  const x = W - 74
  const y = 8
  ctx.fillStyle = 'rgba(10,12,8,0.7)'
  ctx.fillRect(x, y, 66, 26)
  ctx.strokeStyle = s.bonus <= 1000 && Math.floor(t / 15) % 2 ? PAL.red : PAL.cyan
  ctx.strokeRect(x + 0.5, y + 0.5, 65, 25)
  text(ctx, 'Bonus', x + 33, y + 8, { size: 7, color: PAL.dim, weight: 700 })
  text(ctx, String(s.bonus), x + 33, y + 18, {
    size: 10,
    color: s.bonus <= 1000 ? PAL.red : PAL.ink,
    weight: 800,
    mono: true,
  })
  for (let i = 0; i < s.lives; i += 1) drawSprite(ctx, STAND, HERO, 8 + i * 10, 8, { scale: 0.6 })
}
