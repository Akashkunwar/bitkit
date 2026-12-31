import { useRef, useState } from 'react'
import {
  DODGE,
  DODGE_SAFE,
  freshRing,
  RING_FOES,
  RING_HEARTS,
  RING_HP,
  RING_ROUNDS,
  stepRing,
  type Ring,
  type RingEvent,
} from '../../lib/games/ring'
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
  StageFlash,
  text,
  TouchPad,
  useAfterglow,
  useCanvas,
  useInput,
  useLoop,
  type Phase,
} from './engine'
import { banner, flare, gradient, hash, keyMap, meter, useHud } from './retroArt'

const W = 360
const H = 300
const CX = W / 2
const WAIST = 232
const KEYS = keyMap({
  punchL: ['z', 'Z', 'j', 'J'],
  punchR: ['x', 'X', 'k', 'K'],
  star: [' ', 'c', 'C', 'l', 'L'],
})

type Look = {
  skin: string
  shade: string
  hair: string
  trunks: string
  trim: string
  gloves: string
  gloveShade: string
  eyes: string
  width: number
  style: 'doug' | 'vera' | 'bruno' | 'mirage'
}

const LOOKS: Look[] = [
  {
    skin: '#e2b48c',
    shade: '#b98764',
    hair: '#6a4a30',
    trunks: '#7a4ab0',
    trim: '#d6c2f0',
    gloves: '#d0463c',
    gloveShade: '#8e2a24',
    eyes: '#3a2a1a',
    width: 50,
    style: 'doug',
  },
  {
    skin: '#c98d66',
    shade: '#9c6644',
    hair: '#1f1a26',
    trunks: '#1c8378',
    trim: PAL.yellow,
    gloves: '#ffd54a',
    gloveShade: '#b8922a',
    eyes: '#1a1210',
    width: 42,
    style: 'vera',
  },
  {
    skin: '#a8714e',
    shade: '#7a4c32',
    hair: '#2a1a12',
    trunks: '#b02a2a',
    trim: '#f4f1e4',
    gloves: '#3a3c46',
    gloveShade: '#1e1f26',
    eyes: '#140e0a',
    width: 58,
    style: 'bruno',
  },
  {
    skin: '#ebcaa8',
    shade: '#bf9a78',
    hair: '#14121a',
    trunks: '#1a1a22',
    trim: '#e0b040',
    gloves: '#e0b040',
    gloveShade: '#9a7420',
    eyes: '#5a3a8a',
    width: 47,
    style: 'mirage',
  },
]

type Fx = {
  particles: Particles
  popups: Popups
  shake: Shake
  hurt: StageFlash
  flashes: { x: number; y: number; r: number; life: number }[]
}

type Glove = { x: number; y: number; s: number }

export default function RingTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const bout = useRef<Ring>(freshRing())
  const frame = useRef(0)
  const fx = useRef<Fx>({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    hurt: new StageFlash(),
    flashes: [],
  })
  const { ref, get } = useCanvas(W, H)
  const input = useInput(KEYS, phase === 'playing')
  const [hud, pushHud] = useHud({ score: 0, foe: 0, round: 1, tries: 2 })

  const sync = () => {
    const s = bout.current
    pushHud({ score: s.score, foe: s.foe, round: s.round, tries: s.tries })
  }

  const hitPoint = (high: boolean | undefined) => {
    const o = bout.current.opp
    return { x: CX + o.recoil * 6, y: high === false ? WAIST - 34 : WAIST - 112 }
  }

  const handle = (event: RingEvent) => {
    const { particles, popups, shake, flashes } = fx.current
    switch (event.type) {
      case 'tell':
        sfx('tick', event.blow === 'upper' ? 0.5 : 1)
        if (event.blow === 'upper') window.setTimeout(() => sfx('tick', 0.45), 120)
        break
      case 'strike':
        sfx('whoosh', 0.7)
        break
      case 'dodge':
        sfx('move', 1.3)
        popups.add(CX, 150, 'Dodged', PAL.lime, 11)
        break
      case 'guard':
        sfx('place', 0.7)
        particles.burst(CX, 238, { color: [PAL.ink, PAL.lime], count: 6, speed: 1.6, life: 14, size: 2 })
        break
      case 'break':
      case 'hurt':
        sfx('hurt')
        buzz(40)
        shake.add(event.type === 'break' || event.blow === 'upper' ? 11 : 7)
        fx.current.hurt.add(16)
        if (event.type === 'break') popups.add(CX, 180, 'Guard broken', PAL.red, 12)
        break
      case 'swing':
        sfx('whoosh', 1.7)
        break
      case 'land':
      case 'counter': {
        const at = hitPoint(event.high)
        sfx('hit', event.type === 'counter' ? 1.25 : 0.95)
        particles.burst(at.x, at.y, {
          color: event.type === 'counter' ? [PAL.yellow, PAL.white, PAL.orange] : [PAL.white, '#cfe8ff'],
          count: event.type === 'counter' ? 12 : 6,
          speed: event.type === 'counter' ? 2.6 : 1.6,
          life: 18,
          size: 2.5,
        })
        if (event.type === 'counter') shake.add(2)
        popups.add(at.x + (event.side === 'left' ? -18 : 18), at.y - 16, String(event.value), PAL.ink, 11)
        flashes.push({ x: at.x, y: at.y, r: event.type === 'counter' ? 26 : 16, life: 10 })
        break
      }
      case 'blocked':
        sfx('bounce', 0.55)
        particles.burst(CX, event.high ? WAIST - 104 : WAIST - 40, {
          color: [PAL.dim, PAL.ink],
          count: 4,
          speed: 1.2,
          life: 10,
          size: 2,
        })
        break
      case 'star':
        sfx('coin')
        popups.add(46, 46, 'Star', PAL.yellow, 11)
        particles.burst(CX, WAIST - 112, { color: [PAL.yellow, PAL.white], count: 14, speed: 2.4, life: 24 })
        break
      case 'upper':
        sfx('boom', 1.5)
        buzz(30)
        shake.add(8)
        flashes.push({ x: CX, y: WAIST - 120, r: 44, life: 16 })
        popups.add(CX, WAIST - 150, 'Uppercut', PAL.yellow, 14)
        break
      case 'tired':
        sfx('error', 0.8)
        break
      case 'rested':
        sfx('power', 1.4)
        popups.add(CX, 250, 'Second wind', PAL.lime, 11)
        break
      case 'down':
        sfx('boom', 0.9)
        shake.add(10)
        particles.burst(CX, WAIST - 60, { color: [PAL.white, PAL.ink, PAL.yellow], count: 26, speed: 3, life: 30 })
        break
      case 'pdown':
        sfx('lose')
        shake.add(12)
        break
      case 'count':
        sfx('blip', 0.8)
        break
      case 'mash':
        sfx('tick', 1 + (event.value ?? 0))
        break
      case 'rise':
      case 'prise':
        sfx('select')
        break
      case 'bell':
        sfx('coin', 0.55)
        window.setTimeout(() => sfx('coin', 0.55), 160)
        break
      case 'ko':
      case 'tko':
      case 'decision':
        sfx('level')
        break
      case 'lose':
        sfx('lose')
        break
      case 'rematch':
      case 'next':
        sfx('start')
        break
      case 'won':
        sfx('win')
        break
      default:
        break
    }
  }

  const update = () => {
    const { particles, popups, shake } = fx.current
    particles.step()
    popups.step()
    shake.step()
    fx.current.flashes = fx.current.flashes.filter((f) => (f.life -= 1) > 0)
    fx.current.hurt.step()
    frame.current += 1
    if (phaseRef.current !== 'playing') return
    const i = input.current
    const next = stepRing(bout.current, {
      left: i.down('left'),
      right: i.down('right'),
      up: i.down('up'),
      down: i.down('down'),
      punchL: i.down('punchL'),
      punchR: i.down('punchR'),
      star: i.down('star'),
    })
    bout.current = next
    next.events.forEach(handle)
    sync()
    if (next.won) setPhase('won')
    else if (next.dead) setPhase('over')
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const s = bout.current
    const t = frame.current
    const look = LOOKS[s.foe] ?? LOOKS[0]
    const { particles, popups, shake, flashes } = fx.current
    shake.apply(ctx)
    drawArena(ctx, s, t)
    drawOpp(ctx, s, look, t)
    particles.draw(ctx)
    for (const f of flashes) flare(ctx, f.x, f.y, f.r, 'rgba(255,240,200,0.9)', f.life / 10)
    drawPlayer(ctx, s, t)
    popups.draw(ctx)
    shake.restore(ctx)
    if (fx.current.hurt.left) {
      const g = ctx.createRadialGradient(CX, H / 2, H * 0.3, CX, H / 2, H * 0.85)
      g.addColorStop(0, 'rgba(255,60,50,0)')
      g.addColorStop(1, `rgba(255,60,50,${fx.current.hurt.left * 0.45})`)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, W, H)
    }
    drawHud(ctx, s, t)
    drawBanners(ctx, s, t, phaseRef.current === 'playing')
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const restart = () => {
    bout.current = freshRing((Date.now() % 100000) + 1)
    fx.current.particles.clear()
    fx.current.popups.clear()
    fx.current.flashes = []
    fx.current.hurt.clear()
    sync()
    setPhase('playing')
  }

  const foe = RING_FOES[hud.foe]

  return (
    <GameShell
      id="ring"
      title="Boxing Ring"
      lede="Four opponents, three short rounds each. Read the wind-up, slip the punch, and hit back while they are open."
      phase={phase}
      score={hud.score}
      hud={[
        { label: 'Score', value: hud.score, tone: 'accent' },
        { label: 'Bout', value: `${hud.foe + 1}/${RING_FOES.length}` },
        { label: 'Round', value: `${hud.round}/${RING_ROUNDS}` },
        { label: 'Tries', value: hud.tries, tone: hud.tries === 0 ? 'danger' : undefined },
      ]}
      onStart={() => {
        sync()
        setPhase('playing')
      }}
      onRestart={restart}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Watch the wind-up, then dodge: away from a hook, either way for an uppercut, duck under jabs and hooks. Slip
          the last punch of a combination and your opponent is open. Punching a guard or taking a hit drains stamina.
          Your first clean counter in an opening earns a star for an uppercut.
        </p>
      }
      help={[
        ['← →', 'dodge'],
        ['↓', 'duck, hold to block'],
        ['Z J · X K', 'left · right punch'],
        ['↑ + punch', 'aim at the head'],
        ['Space C', 'star uppercut'],
      ]}
      wonTitle="Champion"
      message={
        phase === 'won'
          ? 'All four opponents beaten.'
          : `${foe?.name ?? 'Your opponent'} won in round ${hud.round}, and no tries were left.`
      }
      stageWidth={W}
      stageHeight={H}
      maxWidth={680}
      pad={
        <TouchPad>
          <DPad input={input} />
          <PadActions>
            <div style={{ display: 'grid', gridTemplateColumns: 'auto auto', gap: 8, justifyItems: 'center' }}>
              <div style={{ gridColumn: '1 / 3' }}>
                <PadButton name="star" label="Star" input={input} />
              </div>
              <PadButton name="punchL" label="Left" input={input} />
              <PadButton name="punchR" label="Right" input={input} />
            </div>
          </PadActions>
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`Boxing, bout ${hud.foe + 1} of ${RING_FOES.length} against ${foe?.name ?? ''}, round ${hud.round}. Score ${hud.score}.`}
      />
    </GameShell>
  )
}

/* ---------- Arena ---------- */

function drawArena(ctx: CanvasRenderingContext2D, s: Ring, t: number) {
  gradient(ctx, -20, -20, W + 40, H + 40, ['#0c0b12', '#17141f', '#1d1a22'])
  // Spotlights.
  for (const [x, a] of [
    [70, 0.07],
    [CX, 0.1],
    [290, 0.07],
  ] as const) {
    const g = ctx.createLinearGradient(0, 0, 0, 220)
    g.addColorStop(0, `rgba(255,244,210,${a * 1.6})`)
    g.addColorStop(1, 'rgba(255,244,210,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(x - 10, 0)
    ctx.lineTo(x + 10, 0)
    ctx.lineTo(x + 70, 220)
    ctx.lineTo(x - 70, 220)
    ctx.closePath()
    ctx.fill()
  }
  // Crowd: three rows of heads and shoulders that bob with the action.
  const excited = s.mode === 'oppDown' || s.mode === 'result' ? 3 : s.opp.flash ? 1.5 : 0.6
  for (let row = 0; row < 3; row += 1) {
    const y = 74 + row * 20
    const shade = ['#221e2c', '#2a2534', '#322c3c'][row]
    for (let i = 0; i < 16; i += 1) {
      const x = i * 24 + (row % 2) * 12 - 6 + hash(i + row * 31) * 6
      const bob = Math.max(0, Math.sin(t / (9 + hash(i * 7 + row) * 6) + i)) * excited
      ctx.fillStyle = shade
      ctx.beginPath()
      ctx.ellipse(x, y + 16 - bob, 11, 9, 0, Math.PI, 0)
      ctx.fill()
      circle(ctx, x, y + 2 - bob, 6, shade)
    }
  }
  // Camera flashes.
  for (let k = 0; k < 3; k += 1) {
    const slot = Math.floor(t / 23) + k * 13
    if (hash(slot) > 0.86)
      flare(ctx, 20 + hash(slot + 1) * 320, 70 + hash(slot + 2) * 50, 16, 'rgba(255,255,255,0.9)', 0.7)
  }
  // Ring floor.
  ctx.fillStyle = '#2b3a4a'
  ctx.beginPath()
  ctx.moveTo(24, 178)
  ctx.lineTo(W - 24, 178)
  ctx.lineTo(W + 60, H)
  ctx.lineTo(-60, H)
  ctx.closePath()
  ctx.fill()
  const floor = ctx.createLinearGradient(0, 178, 0, H)
  floor.addColorStop(0, 'rgba(255,255,255,0.08)')
  floor.addColorStop(1, 'rgba(0,0,0,0.25)')
  ctx.fillStyle = floor
  ctx.fill()
  ctx.fillStyle = '#4a6a82'
  ctx.fillRect(24, 176, W - 48, 3)
  // Back corner posts and ropes.
  for (const x of [26, W - 30]) {
    ctx.fillStyle = '#5e6470'
    ctx.fillRect(x, 104, 4, 74)
    ctx.fillStyle = '#8a909c'
    ctx.fillRect(x, 104, 4, 3)
  }
  const ropes = [PAL.pink, PAL.ink, PAL.teal]
  ropes.forEach((color, k) => {
    const y = 114 + k * 20
    ctx.strokeStyle = color
    ctx.globalAlpha = 0.75
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(28, y)
    ctx.quadraticCurveTo(CX, y + 4, W - 28, y)
    ctx.stroke()
    ctx.globalAlpha = 1
  })
  ctx.lineWidth = 1
  // Shadow under the opponent.
  const o = s.opp
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  ctx.beginPath()
  ctx.ellipse(CX + sway(s, t), WAIST + 26, 70, 9, 0, 0, Math.PI * 2)
  ctx.fill()
  if (o.pose === 'open' || o.pose === 'stun') {
    const pulse = 0.5 + Math.sin(t / 5) * 0.5
    flare(ctx, CX, WAIST - 100, 90, `rgba(201,241,80,${0.16 + pulse * 0.12})`)
  }
}

/* ---------- Opponent ---------- */

function sway(s: Ring, t: number) {
  const o = s.opp
  if (o.pose === 'idle' || o.pose === 'taunt') return Math.sin(t / 38) * 6
  if (o.pose === 'hurt' || o.pose === 'block') return o.recoil * 10
  return 0
}

function ease(x: number) {
  const v = Math.max(0, Math.min(1, x))
  return v * v * (3 - 2 * v)
}

function oppGloves(s: Ring, t: number, cx: number, top: number): { left: Glove; right: Glove; lift: number } {
  const o = s.opp
  const headY = top - 38
  const high = { y: headY + 18 }
  const low = { y: WAIST - 40 }
  const guard = o.guard === 'high' ? high.y : low.y
  let left: Glove = { x: cx - 26, y: guard, s: 1 }
  let right: Glove = { x: cx + 26, y: guard, s: 1 }
  let lift = 0
  const p = o.tellMax ? ease(1 - o.timer / o.tellMax) : 0
  switch (o.pose) {
    case 'taunt':
      left = { x: cx - 30, y: headY - 6 + Math.sin(t / 5) * 4, s: 1 }
      right = { x: cx + 30, y: headY - 6 + Math.cos(t / 5) * 4, s: 1 }
      break
    case 'block':
      left = { x: cx - 13, y: guard - 2, s: 1.05 }
      right = { x: cx + 13, y: guard - 2, s: 1.05 }
      break
    case 'open':
    case 'stun':
      left = { x: cx - 50, y: WAIST - 22 + Math.sin(t / 9) * 3, s: 0.95 }
      right = { x: cx + 50, y: WAIST - 20 + Math.cos(t / 9) * 3, s: 0.95 }
      break
    case 'hurt':
      left = { x: cx - 34, y: guard + 10, s: 1 }
      right = { x: cx + 34, y: guard + 10, s: 1 }
      break
    case 'tell': {
      const blow = o.blow === 'feint' ? (o.feintSide === 'left' ? 'hookL' : 'hookR') : o.blow
      const amount = o.blow === 'feint' ? p * 0.8 : p
      left = { x: cx - 26, y: high.y, s: 1 }
      right = { x: cx + 26, y: high.y, s: 1 }
      if (blow === 'jab') right = { x: cx + 26 + amount * 12, y: high.y - amount * 8, s: 1 - amount * 0.15 }
      if (blow === 'hookL') left = { x: cx - 26 - amount * 48, y: high.y - amount * 10, s: 1 + amount * 0.1 }
      if (blow === 'hookR') right = { x: cx + 26 + amount * 48, y: high.y - amount * 10, s: 1 + amount * 0.1 }
      if (blow === 'body') {
        right = { x: cx + 26 + amount * 22, y: high.y + amount * 60, s: 1 }
        lift = -amount * 8
      }
      if (blow === 'upper') {
        left = { x: cx - 20 - amount * 6, y: high.y + amount * 92, s: 1 }
        lift = -amount * 16 + (amount > 0.6 ? Math.sin(t * 1.7) * 1.5 : 0)
      }
      break
    }
    case 'strike': {
      const k = 1 - o.timer / 10
      const reach = ease(k * 2.2)
      const into = (from: Glove, tx: number, ty: number): Glove => ({
        x: from.x + (tx - from.x) * reach,
        y: from.y + (ty - from.y) * reach,
        s: 1 + reach * 1.5,
      })
      left = { x: cx - 26, y: high.y, s: 1 }
      right = { x: cx + 26, y: high.y, s: 1 }
      if (o.blow === 'jab') right = into({ x: cx + 26, y: high.y - 8, s: 1 }, CX + 4, 214)
      if (o.blow === 'hookL') left = into({ x: cx - 74, y: high.y - 10, s: 1 }, CX + 30, 218)
      if (o.blow === 'hookR') right = into({ x: cx + 74, y: high.y - 10, s: 1 }, CX - 30, 218)
      if (o.blow === 'body') right = into({ x: cx + 48, y: high.y + 60, s: 1 }, CX + 6, 268)
      if (o.blow === 'upper') left = into({ x: cx - 26, y: high.y + 92, s: 1 }, CX, 196)
      if (o.blow === 'upper') lift = 10 * reach
      break
    }
    default:
      break
  }
  return { left, right, lift }
}

function drawOpp(ctx: CanvasRenderingContext2D, s: Ring, look: Look, t: number) {
  const o = s.opp
  const flash = o.flash > 0 && o.flash % 2 === 1
  const down = o.pose === 'down'
  const bob = o.pose === 'idle' ? Math.sin(t / 12) * 2 : o.pose === 'taunt' ? Math.abs(Math.sin(t / 6)) * -4 : 0
  const cx = CX + sway(s, t)
  const sink = down ? Math.min(78, 30 + s.count * 8 + (s.mode === 'oppDown' ? 20 : 0)) : 0
  const w = look.width
  const gl = oppGloves(s, t, cx, WAIST - 84)
  const top = WAIST - 84 + bob - gl.lift + sink
  const skin = flash ? '#ffffff' : look.skin
  const shade = flash ? '#e8e8e8' : look.shade

  ctx.save()
  if (down) {
    ctx.translate(cx, WAIST + 20)
    ctx.rotate(-0.22)
    ctx.translate(-cx, -(WAIST + 20))
  }
  // Trunks.
  ctx.fillStyle = flash ? '#fff' : look.trunks
  ctx.beginPath()
  ctx.moveTo(cx - w * 0.64, top + 78)
  ctx.lineTo(cx + w * 0.64, top + 78)
  ctx.lineTo(cx + w * 0.74, top + 120)
  ctx.lineTo(cx - w * 0.74, top + 120)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = flash ? '#fff' : look.trim
  ctx.fillRect(cx - w * 0.66, top + 76, w * 1.32, 6)
  if (look.style === 'vera') {
    ctx.fillStyle = PAL.yellow
    ctx.beginPath()
    ctx.moveTo(cx - 14, top + 88)
    ctx.lineTo(cx - 2, top + 88)
    ctx.lineTo(cx - 8, top + 98)
    ctx.lineTo(cx + 2, top + 98)
    ctx.lineTo(cx - 12, top + 114)
    ctx.lineTo(cx - 8, top + 101)
    ctx.lineTo(cx - 17, top + 101)
    ctx.closePath()
    ctx.fill()
  }
  // Torso: broad shoulders tapering to the waist.
  ctx.fillStyle = skin
  ctx.beginPath()
  ctx.moveTo(cx - w, top + 14)
  ctx.quadraticCurveTo(cx - w - 4, top - 2, cx - w * 0.6, top - 4)
  ctx.lineTo(cx + w * 0.6, top - 4)
  ctx.quadraticCurveTo(cx + w + 4, top - 2, cx + w, top + 14)
  const belly = look.style === 'doug' ? 12 : 0
  ctx.quadraticCurveTo(cx + w * 0.78 + belly, top + 52, cx + w * 0.64, top + 80)
  ctx.lineTo(cx - w * 0.64, top + 80)
  ctx.quadraticCurveTo(cx - w * 0.78 - belly, top + 52, cx - w, top + 14)
  ctx.closePath()
  ctx.fill()
  if (!flash) {
    const g = ctx.createLinearGradient(cx - w, 0, cx + w, 0)
    g.addColorStop(0, 'rgba(0,0,0,0.22)')
    g.addColorStop(0.45, 'rgba(255,255,255,0.06)')
    g.addColorStop(1, 'rgba(0,0,0,0.3)')
    ctx.fillStyle = g
    ctx.fill()
    ctx.strokeStyle = 'rgba(20,12,8,0.55)'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.strokeStyle = shade
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(cx - w * 0.55, top + 26)
    ctx.quadraticCurveTo(cx - w * 0.25, top + 34, cx - 2, top + 26)
    ctx.moveTo(cx + 2, top + 26)
    ctx.quadraticCurveTo(cx + w * 0.25, top + 34, cx + w * 0.55, top + 26)
    if (look.style === 'doug') {
      ctx.moveTo(cx - w * 0.5, top + 60)
      ctx.quadraticCurveTo(cx, top + 72, cx + w * 0.5, top + 60)
    } else {
      ctx.moveTo(cx, top + 34)
      ctx.lineTo(cx, top + 72)
      if (look.style === 'bruno') {
        for (const y of [46, 58]) {
          ctx.moveTo(cx - 12, top + y)
          ctx.lineTo(cx + 12, top + y)
        }
      }
    }
    ctx.stroke()
    circle(ctx, cx, top + 66, 1.6, shade)
    if (look.style === 'bruno') {
      ctx.strokeStyle = 'rgba(255,220,200,0.35)'
      ctx.beginPath()
      ctx.moveTo(cx + 18, top + 8)
      ctx.lineTo(cx + 30, top + 20)
      ctx.stroke()
    }
  }
  // Sweat when tired or open.
  if ((o.pose === 'open' || o.pose === 'stun' || o.hp < o.max * 0.35) && !flash) {
    for (let k = 0; k < 3; k += 1) {
      const phase = (t / 40 + k / 3) % 1
      ctx.globalAlpha = 1 - phase
      circle(ctx, cx - 24 + k * 22, top - 30 + phase * 40, 1.8, '#bfe6ff')
    }
    ctx.globalAlpha = 1
  }
  drawHead(ctx, s, look, cx + o.recoil * 7, top - 38, t, flash)
  // Arms then gloves.
  const shoulderL = { x: cx - w + 6, y: top + 10 }
  const shoulderR = { x: cx + w - 6, y: top + 10 }
  for (const [sh, g] of [
    [shoulderL, gl.left],
    [shoulderR, gl.right],
  ] as const) {
    const thick = 15 * Math.min(1.4, g.s)
    const ex = (sh.x + g.x) / 2 + (g.x < cx ? -14 : 14)
    const ey = (sh.y + g.y) / 2 + 14
    ctx.lineCap = 'round'
    for (const [color, width] of [
      ['rgba(20,12,8,0.55)', thick + 4],
      [skin, thick],
    ] as const) {
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.moveTo(sh.x, sh.y)
      ctx.quadraticCurveTo(ex, ey, g.x, g.y + 10 * g.s)
      ctx.stroke()
    }
    ctx.lineCap = 'butt'
    ctx.lineWidth = 1
    // Shoulder cap.
    circle(ctx, sh.x, sh.y, 12, 'rgba(20,12,8,0.55)')
    circle(ctx, sh.x, sh.y, 10.5, skin)
    if (!flash) circle(ctx, sh.x - 3, sh.y - 4, 4, 'rgba(255,255,255,0.12)')
  }
  const glint = o.pose === 'tell' && o.timer > o.tellMax * 0.55
  const telling =
    o.pose === 'tell' ? (o.blow === 'feint' ? (o.feintSide === 'left' ? 'hookL' : 'hookR') : o.blow) : null
  drawGlove(ctx, gl.left, look, flash, glint && (telling === 'hookL' || telling === 'upper'), t)
  drawGlove(ctx, gl.right, look, flash, glint && (telling === 'hookR' || telling === 'jab' || telling === 'body'), t)
  ctx.restore()
  if (o.pose === 'stun') {
    for (let k = 0; k < 3; k += 1) {
      const a = t / 10 + (k * Math.PI * 2) / 3
      star(ctx, cx + Math.cos(a) * 28, top - 72 + Math.sin(a) * 7, 4, PAL.yellow)
    }
  }
}

function drawGlove(ctx: CanvasRenderingContext2D, g: Glove, look: Look, flash: boolean, glint: boolean, t: number) {
  const r = 15 * g.s
  ctx.fillStyle = flash ? '#fff' : look.trim
  ctx.fillRect(g.x - r * 0.55, g.y + r * 0.62, r * 1.1, r * 0.5)
  circle(ctx, g.x, g.y, r, flash ? '#fff' : look.gloveShade)
  circle(ctx, g.x - r * 0.08, g.y - r * 0.1, r * 0.9, flash ? '#fff' : look.gloves)
  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  ctx.beginPath()
  ctx.ellipse(g.x - r * 0.35, g.y - r * 0.4, r * 0.32, r * 0.2, -0.6, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.arc(g.x + r * 0.15, g.y + r * 0.1, r * 0.45, -0.4, 1.6)
  ctx.stroke()
  if (glint) {
    const k = 0.6 + Math.sin(t / 2) * 0.4
    flare(ctx, g.x + r * 0.3, g.y - r * 0.4, 16, `rgba(255,255,255,${k})`)
    star(ctx, g.x + r * 0.3, g.y - r * 0.4, 4 * k + 2, '#ffffff')
  }
}

function drawHead(
  ctx: CanvasRenderingContext2D,
  s: Ring,
  look: Look,
  hx: number,
  hy: number,
  t: number,
  flash: boolean,
) {
  const o = s.opp
  const skin = flash ? '#ffffff' : look.skin
  const shade = flash ? '#e8e8e8' : look.shade
  const tilt = o.pose === 'open' || o.pose === 'stun' ? Math.sin(t / 14) * 0.12 : o.recoil * 0.12
  ctx.save()
  ctx.translate(hx, hy - 4)
  ctx.rotate(tilt)
  ctx.scale(1.18, 1.18)
  // Neck.
  ctx.fillStyle = shade
  ctx.fillRect(-10, 12, 20, 18)
  // Ponytail behind the head.
  if (look.style === 'vera') {
    ctx.fillStyle = look.hair
    ctx.beginPath()
    ctx.ellipse(16 + Math.sin(t / 8) * 2, 6, 7, 16, 0.5, 0, Math.PI * 2)
    ctx.fill()
  }
  // Ears and face.
  circle(ctx, -20, 0, 5, shade)
  circle(ctx, 20, 0, 5, shade)
  ctx.fillStyle = skin
  ctx.beginPath()
  ctx.ellipse(0, 0, 20, 23, 0, 0, Math.PI * 2)
  ctx.fill()
  if (!flash) {
    ctx.fillStyle = 'rgba(0,0,0,0.14)'
    ctx.beginPath()
    ctx.ellipse(6, 3, 14, 20, 0, -Math.PI / 2, Math.PI / 2)
    ctx.fill()
  }
  // Hair.
  ctx.fillStyle = flash ? '#ddd' : look.hair
  if (look.style === 'doug') {
    ctx.beginPath()
    ctx.ellipse(0, -16, 18, 9, 0, Math.PI, 0)
    ctx.fill()
    for (let k = -2; k <= 2; k += 1) {
      ctx.beginPath()
      ctx.moveTo(k * 6 - 3, -20)
      ctx.lineTo(k * 6 + 2, -30 - Math.abs(k) * -2)
      ctx.lineTo(k * 6 + 4, -20)
      ctx.fill()
    }
    // Stubble.
    ctx.fillStyle = 'rgba(60,40,30,0.35)'
    for (let k = 0; k < 14; k += 1) ctx.fillRect(-11 + hash(k) * 22, 9 + hash(k + 20) * 9, 1.2, 1.2)
  } else if (look.style === 'vera') {
    ctx.beginPath()
    ctx.ellipse(0, -13, 20, 12, 0, Math.PI, 0)
    ctx.fill()
    ctx.fillStyle = flash ? '#fff' : PAL.teal
    ctx.fillRect(-20, -13, 40, 5)
  } else if (look.style === 'bruno') {
    ctx.fillStyle = 'rgba(255,255,255,0.18)'
    ctx.beginPath()
    ctx.ellipse(-6, -15, 8, 4, -0.3, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = flash ? '#ddd' : look.hair
    ctx.beginPath()
    ctx.moveTo(-16, 6)
    ctx.quadraticCurveTo(-14, 26, 0, 27)
    ctx.quadraticCurveTo(14, 26, 16, 6)
    ctx.quadraticCurveTo(0, 14, -16, 6)
    ctx.fill()
  } else {
    ctx.beginPath()
    ctx.moveTo(-21, -2)
    ctx.quadraticCurveTo(-22, -26, 0, -25)
    ctx.quadraticCurveTo(22, -26, 21, -2)
    ctx.quadraticCurveTo(14, -16, 0, -10)
    ctx.quadraticCurveTo(-14, -16, -21, -2)
    ctx.fill()
  }
  // Eyes and brows by mood.
  const mood =
    o.pose === 'hurt' || (o.flash > 0 && o.pose !== 'down')
      ? 'hurt'
      : o.pose === 'down'
        ? 'out'
        : o.pose === 'open' || o.pose === 'stun'
          ? 'dazed'
          : o.pose === 'tell' || o.pose === 'strike'
            ? 'angry'
            : o.pose === 'taunt'
              ? 'smug'
              : 'calm'
  const ink = '#1a1210'
  if (mood === 'hurt') {
    ctx.strokeStyle = ink
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(-12, -5)
    ctx.lineTo(-5, -2)
    ctx.lineTo(-12, 1)
    ctx.moveTo(12, -5)
    ctx.lineTo(5, -2)
    ctx.lineTo(12, 1)
    ctx.stroke()
  } else if (mood === 'out') {
    ctx.strokeStyle = ink
    ctx.lineWidth = 2
    ctx.beginPath()
    for (const ex of [-8, 8]) {
      ctx.moveTo(ex - 3, -5)
      ctx.lineTo(ex + 3, 1)
      ctx.moveTo(ex + 3, -5)
      ctx.lineTo(ex - 3, 1)
    }
    ctx.stroke()
  } else {
    const angry = o.pose === 'tell' && o.timer > o.tellMax * 0.45
    const red = o.pose === 'tell' && o.blow === 'upper' && o.timer < o.tellMax * 0.6
    for (const ex of [-8, 8]) {
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.ellipse(ex, -2, 4.4, mood === 'dazed' ? 2.6 : 3.4, 0, 0, Math.PI * 2)
      ctx.fill()
      const look2 = mood === 'dazed' ? Math.sin(t / 6 + ex) * 1.5 : 0
      circle(ctx, ex + look2, -1.4, 2.1, red ? PAL.red : look.eyes)
      if (look.style === 'doug' && mood !== 'dazed' && !angry) {
        ctx.fillStyle = skin
        ctx.fillRect(ex - 5, -6.5, 10, 4)
      }
      if (angry) flare(ctx, ex, -2, 9, red ? 'rgba(255,80,60,0.9)' : 'rgba(255,255,255,0.8)')
    }
    ctx.strokeStyle = flash ? '#bbb' : look.style === 'bruno' ? '#2a1a12' : look.hair
    ctx.lineWidth = 2.5
    ctx.beginPath()
    const slant = mood === 'angry' ? 3 : mood === 'smug' ? -1.5 : mood === 'dazed' ? -2.5 : 0
    ctx.moveTo(-13, -9 - slant * 0.3)
    ctx.lineTo(-4, -8 + slant)
    ctx.moveTo(13, -9 - slant * 0.3)
    ctx.lineTo(4, -8 + slant)
    ctx.stroke()
  }
  // Nose and mouth.
  ctx.fillStyle = shade
  ctx.beginPath()
  ctx.moveTo(0, -1)
  ctx.lineTo(-3.5, 7)
  ctx.lineTo(3.5, 7)
  ctx.closePath()
  ctx.fill()
  if (look.style === 'mirage') {
    ctx.strokeStyle = flash ? '#bbb' : look.hair
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.moveTo(0, 9.5)
    ctx.quadraticCurveTo(-8, 7, -12, 11)
    ctx.quadraticCurveTo(-13, 8, -11, 6.5)
    ctx.moveTo(0, 9.5)
    ctx.quadraticCurveTo(8, 7, 12, 11)
    ctx.quadraticCurveTo(13, 8, 11, 6.5)
    ctx.stroke()
  }
  ctx.strokeStyle = '#5a2a22'
  ctx.lineWidth = 2
  ctx.beginPath()
  if (mood === 'dazed' || mood === 'out' || mood === 'hurt') {
    ctx.fillStyle = '#4a1a18'
    ctx.ellipse(0, 14, 4, mood === 'hurt' ? 4.5 : 3, 0, 0, Math.PI * 2)
    ctx.fill()
  } else if (mood === 'smug') {
    ctx.arc(0, 10, 7, 0.2, Math.PI - 0.2)
    ctx.stroke()
  } else if (mood === 'angry') {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(-6, 12, 12, 4)
    ctx.strokeRect(-6, 12, 12, 4)
  } else {
    ctx.moveTo(-6, 14)
    ctx.lineTo(6, 13)
    ctx.stroke()
  }
  ctx.lineWidth = 1
  ctx.restore()
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  for (let k = 0; k < 10; k += 1) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5
    const rr = k % 2 ? r * 0.45 : r
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
  }
  ctx.closePath()
  ctx.fill()
}

/* ---------- Player, seen from behind ---------- */

function playerOffset(s: Ring): { dx: number; dy: number } {
  const p = s.player
  if (p.pose === 'dodgeL' || p.pose === 'dodgeR') {
    const dir = p.pose === 'dodgeL' ? -1 : 1
    const elapsed = DODGE - p.timer
    const out = Math.min(1, elapsed / 5)
    const back = p.timer <= DODGE_SAFE ? p.timer / DODGE_SAFE : 1
    return { dx: dir * 64 * ease(out) * back, dy: 8 * out * back }
  }
  if (p.pose === 'duck') return { dx: 0, dy: 30 }
  if (p.pose === 'block') return { dx: 0, dy: 8 }
  if (p.pose === 'hurt') return { dx: Math.sin(p.timer * 1.3) * 4, dy: 6 }
  if (p.pose === 'down') return { dx: 0, dy: 70 }
  return { dx: 0, dy: 0 }
}

function drawPlayer(ctx: CanvasRenderingContext2D, s: Ring, t: number) {
  const p = s.player
  const { dx, dy } = playerOffset(s)
  const breathe = p.pose === 'idle' ? Math.sin(t / 16) * 1.5 : 0
  const x = CX + dx
  const y = 262 + dy + breathe
  const tired = p.tired > 0
  const line = p.flash > 0 && p.flash % 2 ? PAL.red : tired ? PAL.pink : PAL.lime
  const fill = 'rgba(24,30,16,0.55)'
  let left: Glove = { x: x - 46, y: y - 22, s: 1 }
  let right: Glove = { x: x + 46, y: y - 22, s: 1 }
  if (tired) {
    left = { x: x - 50, y: y + 6, s: 0.95 }
    right = { x: x + 50, y: y + 6, s: 0.95 }
  }
  if (p.pose === 'block') {
    left = { x: x - 16, y: y - 34, s: 1.05 }
    right = { x: x + 16, y: y - 34, s: 1.05 }
  } else if (p.pose === 'punch') {
    const k = 15 - p.timer
    const reach = k <= 5 ? ease(k / 5) : ease(p.timer / 10)
    const tx = CX + (p.hand === 'left' ? -12 : 12)
    const ty = p.high ? WAIST - 112 : WAIST - 40
    const from = p.hand === 'left' ? left : right
    const g = { x: from.x + (tx - from.x) * reach, y: from.y + (ty - from.y) * reach, s: 1 - reach * 0.35 }
    if (p.hand === 'left') left = g
    else right = g
  } else if (p.pose === 'upper') {
    const k = 32 - p.timer
    const dip = k < 12 ? ease(k / 12) : 1 - ease((k - 12) / 6)
    const rise = k >= 12 ? (k < 18 ? ease((k - 12) / 4) : ease(p.timer / 14)) : 0
    right = {
      x: x + 46 - rise * 40,
      y: y - 22 + dip * 40 - rise * 150,
      s: 1 - rise * 0.3,
    }
  }
  ctx.save()
  // Back and shoulders.
  ctx.fillStyle = fill
  ctx.strokeStyle = line
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x - 78, y + 70)
  ctx.quadraticCurveTo(x - 80, y + 14, x - 48, y + 8)
  ctx.quadraticCurveTo(x, y - 2, x + 48, y + 8)
  ctx.quadraticCurveTo(x + 80, y + 14, x + 78, y + 70)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.globalAlpha = 0.5
  ctx.beginPath()
  ctx.moveTo(x, y + 16)
  ctx.lineTo(x, y + 60)
  ctx.moveTo(x - 30, y + 22)
  ctx.quadraticCurveTo(x - 20, y + 32, x - 6, y + 28)
  ctx.moveTo(x + 30, y + 22)
  ctx.quadraticCurveTo(x + 20, y + 32, x + 6, y + 28)
  ctx.stroke()
  ctx.globalAlpha = 1
  // Arms.
  for (const [sx, g] of [
    [x - 52, left],
    [x + 52, right],
  ] as const) {
    ctx.strokeStyle = line
    ctx.globalAlpha = 0.7
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(sx, y + 14)
    ctx.quadraticCurveTo(sx + (g.x < x ? -10 : 10), (y + 14 + g.y) / 2 + 10, g.x, g.y + 12 * g.s)
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  // Head (back view) with a lime headband.
  ctx.fillStyle = 'rgba(40,32,22,0.8)'
  ctx.beginPath()
  ctx.ellipse(x, y - 10, 18, 21, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = line
  ctx.stroke()
  ctx.fillStyle = line
  ctx.fillRect(x - 18, y - 16, 36, 4)
  ctx.beginPath()
  ctx.moveTo(x + 14, y - 14)
  ctx.lineTo(x + 24, y - 8 + Math.sin(t / 7) * 2)
  ctx.lineTo(x + 22, y - 4 + Math.sin(t / 7) * 2)
  ctx.closePath()
  ctx.fill()
  // Gloves.
  for (const g of [left, right]) {
    const r = 17 * g.s
    ctx.fillStyle = 'rgba(201,241,80,0.28)'
    ctx.strokeStyle = line
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(g.x, g.y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = line
    ctx.globalAlpha = 0.6
    ctx.fillRect(g.x - r * 0.55, g.y + r * 0.7, r * 1.1, 3)
    ctx.globalAlpha = 1
  }
  ctx.restore()
  ctx.lineWidth = 1
}

/* ---------- HUD and banners ---------- */

function drawHud(ctx: CanvasRenderingContext2D, s: Ring, t: number) {
  const p = s.player
  const o = s.opp
  const foe = RING_FOES[s.foe]
  ctx.fillStyle = 'rgba(8,9,6,0.72)'
  ctx.fillRect(0, 0, W, 42)
  ctx.fillStyle = 'rgba(201,241,80,0.35)'
  ctx.fillRect(0, 42, W, 1)
  text(ctx, 'You', 10, 10, { size: 10, color: PAL.lime, align: 'left', weight: 800 })
  meter(ctx, 10, 17, 118, 6, p.hp / RING_HP, p.hp < 30 ? PAL.red : PAL.lime)
  const tired = p.tired > 0
  meter(ctx, 10, 28, 62, 3, p.hearts / RING_HEARTS, tired && Math.floor(t / 8) % 2 ? PAL.red : PAL.pink)
  text(ctx, tired ? 'Tired' : 'Stamina', 76, 30, { size: 8, color: tired ? PAL.red : PAL.dim, align: 'left' })
  for (let k = 0; k < 3; k += 1) star(ctx, 122 + k * 9, 30, 3.6, k < p.stars ? PAL.yellow : 'rgba(255,255,255,0.14)')
  text(ctx, foe.name, W - 10, 10, { size: 10, color: PAL.red, align: 'right', weight: 800 })
  meter(ctx, W - 128, 17, 118, 6, o.hp / o.max, PAL.red)
  for (let k = 0; k < o.roundKd; k += 1) circle(ctx, W - 14 - k * 9, 31, 2.6, PAL.yellow)
  const secs = Math.ceil(s.clock / 60)
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
  text(ctx, clock, CX, 15, { size: 15, weight: 800, mono: true, color: secs <= 10 ? PAL.orange : PAL.ink })
  text(ctx, `Round ${s.round}`, CX, 32, { size: 9, color: PAL.dim, weight: 700 })
}

function drawBanners(ctx: CanvasRenderingContext2D, s: Ring, t: number, live: boolean) {
  const foe = RING_FOES[s.foe]
  if (!live && s.mode !== 'result') return
  if (s.mode === 'intro') {
    const a = Math.min(1, s.modeTimer / 20)
    banner(ctx, W, H, foe.name, `${foe.tag} · bout ${s.foe + 1} of ${RING_FOES.length}`, a, 150)
  } else if (s.mode === 'rest') {
    banner(ctx, W, H, `Round ${s.round}`, 'Health and stamina partly restored', Math.min(1, s.modeTimer / 20), 150)
  } else if (s.mode === 'oppDown' || s.mode === 'playerDown') {
    const n = s.count
    if (n > 0) {
      const scale = 1 + Math.max(0, s.modeTimer - 40) / 20
      text(ctx, String(n), CX, 110, { size: 42 * scale, weight: 900, color: PAL.ink })
    } else text(ctx, 'Down', CX, 110, { size: 26, weight: 900, color: PAL.yellow })
    if (s.mode === 'playerDown') {
      const p = s.player
      const pulse = Math.floor(t / 10) % 2 === 0
      text(ctx, 'Tap punch to get up', CX, 152, { size: 12, weight: 800, color: pulse ? PAL.lime : PAL.ink })
      meter(ctx, CX - 60, 164, 120, 6, p.mash / Math.max(1, p.need), PAL.lime)
    }
  } else if (s.mode === 'result') {
    const title =
      s.result === 'win'
        ? s.how === 'ko'
          ? 'Knockout'
          : s.how === 'tko'
            ? 'Technical knockout'
            : 'You win on points'
        : s.how === 'decision'
          ? `${foe.name} wins on points`
          : s.how === 'tko'
            ? 'Technical knockout'
            : 'Knocked out'
    const sub =
      s.result === 'win'
        ? s.foe + 1 < RING_FOES.length
          ? `Next: ${RING_FOES[s.foe + 1].name}`
          : 'Last opponent beaten'
        : s.tries > 0
          ? `Rematch · ${s.tries} ${s.tries === 1 ? 'try' : 'tries'} left`
          : 'No tries left'
    banner(ctx, W, H, title, sub, Math.min(1, (210 - s.modeTimer) / 15), 150)
  } else if (s.opp.pose === 'open' && s.mode === 'fight') {
    const a = Math.min(1, s.opp.timer / 12)
    ctx.globalAlpha = a
    text(ctx, 'Open', CX, 56, { size: 11, weight: 800, color: PAL.lime })
    ctx.globalAlpha = 1
  } else if (s.player.tired && s.mode === 'fight') {
    text(ctx, 'Out of stamina · dodge to recover', CX, 56, { size: 9, weight: 700, color: PAL.pink })
  }
}
