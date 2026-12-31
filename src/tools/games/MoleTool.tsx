import { useRef, useState, type PointerEvent } from 'react'
import { Segmented } from '../../components/Segmented'
import {
  freshMole,
  MOLE_SECONDS,
  moleHeight,
  multiplier,
  stepMole,
  whack,
  type Hole,
  type Mole,
  type MoleEvent,
  type MoleLevel,
} from '../../lib/games/mole'
import { eye, limb, vgrad } from './actionArt'
import {
  askFirst,
  circle,
  fillRound,
  GameShell,
  PAL,
  Particles,
  pointerAt,
  Popups,
  Shake,
  StageFlash,
  sfx,
  text,
  useAfterglow,
  useCanvas,
  useKeys,
  useLoop,
  useSetting,
  type Phase,
} from './engine'

const W = 480
const H = 480
const COLS = [92, 240, 388]
const ROWS = [178, 292, 406]
const SCALE = [0.86, 0.96, 1.06]

/** Number-pad layout: 7 8 9 on the top row. Q W E / A S D / Z X C work too. */
const KEY_HOLE: Record<string, number> = {
  '7': 0,
  '8': 1,
  '9': 2,
  '4': 3,
  '5': 4,
  '6': 5,
  '1': 6,
  '2': 7,
  '3': 8,
  q: 0,
  w: 1,
  e: 2,
  a: 3,
  s: 4,
  d: 5,
  z: 6,
  x: 7,
  c: 8,
}
/** Steps over the three by three holes, for the arrow keys and a controller. */
const STEP: Record<string, [across: number, down: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}
const LABELS = ['7', '8', '9', '4', '5', '6', '1', '2', '3']

function centre(index: number) {
  const row = Math.floor(index / 3)
  return { x: COLS[index % 3], y: ROWS[row], s: SCALE[row] }
}

function drawCrown(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.fillStyle = PAL.yellow
  ctx.beginPath()
  ctx.moveTo(x - 16 * s, y)
  ctx.lineTo(x - 16 * s, y - 14 * s)
  ctx.lineTo(x - 8 * s, y - 6 * s)
  ctx.lineTo(x, y - 18 * s)
  ctx.lineTo(x + 8 * s, y - 6 * s)
  ctx.lineTo(x + 16 * s, y - 14 * s)
  ctx.lineTo(x + 16 * s, y)
  ctx.closePath()
  ctx.fill()
  circle(ctx, x, y - 6 * s, 2.5 * s, PAL.red)
}

function drawMole(ctx: CanvasRenderingContext2D, hole: Hole, cx: number, cy: number, s: number, frame: number) {
  const h = moleHeight(hole)
  if (h <= 0 || !hole.kind) return
  const top = cy + 10 * s - h * 80 * s
  ctx.save()
  ctx.beginPath()
  ctx.rect(cx - 70 * s, cy - 140 * s, 140 * s, 140 * s + 2)
  ctx.clip()
  const dazed = hole.hit >= 0
  if (hole.kind === 'bomb') {
    const by = top + 30 * s
    circle(ctx, cx, by, 27 * s, '#25282e')
    circle(ctx, cx - 9 * s, by - 9 * s, 7 * s, 'rgba(255,255,255,0.18)')
    fillRound(ctx, cx - 7 * s, by - 33 * s, 14 * s, 8 * s, 2, '#55595f')
    limb(ctx, cx, by - 32 * s, cx + 8 * s, by - 44 * s, 3 * s, '#c9b89a')
    const spark = (4 + Math.sin(frame / 2) * 2) * s
    circle(ctx, cx + 8 * s, by - 45 * s, spark + 3 * s, 'rgba(255,159,67,0.45)')
    circle(ctx, cx + 8 * s, by - 45 * s, spark, PAL.yellow)
    // Angry eyes so it reads as "do not hit".
    eye(ctx, cx - 9 * s, by + 2 * s, 5 * s, 0, 0.3)
    eye(ctx, cx + 9 * s, by + 2 * s, 5 * s, 0, 0.3)
    limb(ctx, cx - 15 * s, by - 7 * s, cx - 4 * s, by - 3 * s, 2.5 * s, PAL.red)
    limb(ctx, cx + 15 * s, by - 7 * s, cx + 4 * s, by - 3 * s, 2.5 * s, PAL.red)
    ctx.restore()
    return
  }
  const gold = hole.kind === 'gold'
  const fur = dazed && hole.hit < 4 ? PAL.white : gold ? '#e2b13c' : '#8a5a3b'
  const belly = gold ? '#f6dd8a' : '#c49470'
  const mw = 62 * s
  fillRound(ctx, cx - mw / 2, top, mw, 110 * s, mw / 2, fur)
  ctx.fillStyle = belly
  ctx.beginPath()
  ctx.ellipse(cx, top + 62 * s, 20 * s, 24 * s, 0, 0, Math.PI * 2)
  ctx.fill()
  // Paws on the rim.
  circle(ctx, cx - 22 * s, top + 52 * s, 8 * s, gold ? '#f0c95a' : '#a5704c')
  circle(ctx, cx + 22 * s, top + 52 * s, 8 * s, gold ? '#f0c95a' : '#a5704c')
  const ey = top + 22 * s
  if (dazed) {
    for (const dx of [-11, 11]) {
      limb(ctx, cx + (dx - 4) * s, ey - 4 * s, cx + (dx + 4) * s, ey + 4 * s, 2.4 * s, PAL.bg)
      limb(ctx, cx + (dx + 4) * s, ey - 4 * s, cx + (dx - 4) * s, ey + 4 * s, 2.4 * s, PAL.bg)
    }
  } else {
    const blink = (frame + hole.stay * 7) % 150 < 5
    eye(ctx, cx - 11 * s, ey, 6 * s, 0, 0.2, blink)
    eye(ctx, cx + 11 * s, ey, 6 * s, 0, 0.2, blink)
  }
  ctx.fillStyle = PAL.pink
  ctx.beginPath()
  ctx.ellipse(cx, top + 34 * s, 7 * s, 5 * s, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = PAL.white
  ctx.fillRect(cx - 4 * s, top + 40 * s, 3.5 * s, 5 * s)
  ctx.fillRect(cx + 0.5 * s, top + 40 * s, 3.5 * s, 5 * s)
  ctx.strokeStyle = 'rgba(20,15,10,0.55)'
  ctx.lineWidth = 1.2
  for (const side of [-1, 1]) {
    for (const k of [-1, 0, 1]) {
      ctx.beginPath()
      ctx.moveTo(cx + side * 9 * s, top + 35 * s)
      ctx.lineTo(cx + side * 24 * s, top + (33 + k * 5) * s)
      ctx.stroke()
    }
  }
  if (gold) drawCrown(ctx, cx, top + 4 * s, s)
  ctx.restore()
  if (dazed) {
    for (let i = 0; i < 3; i += 1) {
      const a = frame / 7 + (i * Math.PI * 2) / 3
      ctx.fillStyle = PAL.yellow
      const sx = cx + Math.cos(a) * 24 * s
      const sy = top - 6 * s + Math.sin(a) * 6 * s
      ctx.beginPath()
      for (let k = 0; k < 10; k += 1) {
        const r = (k % 2 ? 2.2 : 5.5) * s
        const b = (k * Math.PI) / 5
        ctx.lineTo(sx + Math.cos(b) * r, sy + Math.sin(b) * r)
      }
      ctx.fill()
    }
  }
}

export default function MoleTool() {
  const [level, setLevel] = useSetting<MoleLevel>('mole', 'level', 'normal')
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ score: 0, seconds: MOLE_SECONDS, combo: 0, hits: 0, best: 0 })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const game = useRef<Mole>(freshMole(level))
  const fx = useRef({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    frame: 0,
    flash: new StageFlash(),
    swing: 0,
    mouse: null as { x: number; y: number } | null,
    /** Frames a tapped mallet stays on screen; touch has no hover to follow. */
    tapped: 0,
  })
  const { ref, get } = useCanvas(W, H)

  const handle = (events: MoleEvent[]) => {
    const f = fx.current
    const s = game.current
    for (const e of events) {
      if (e.type === 'whack') {
        const c = centre(e.hole)
        const y = c.y - 40 * c.s
        if (e.kind === 'bomb') {
          sfx('boom')
          f.shake.add(12)
          f.flash.add(20)
          f.particles.burst(c.x, y, { color: [PAL.orange, PAL.yellow, '#555'], count: 36, speed: 5 })
          f.popups.add(c.x, y - 30, '−5 s', PAL.red, 20)
        } else {
          sfx(e.kind === 'gold' ? 'score' : 'hit', 1 + Math.min(0.5, s.combo * 0.03))
          if (e.kind === 'gold') sfx('coin')
          f.shake.add(e.kind === 'gold' ? 5 : 2.5)
          f.particles.burst(c.x, y, {
            color: e.kind === 'gold' ? [PAL.yellow, PAL.white] : ['#8a5a3b', '#c49470', PAL.white],
            count: 14,
            speed: 3,
          })
          f.popups.add(c.x, y - 34, `+${e.points}`, e.kind === 'gold' ? PAL.yellow : PAL.ink, e.points >= 40 ? 20 : 16)
          if (e.kind === 'gold') f.popups.add(c.x, y - 56, '+2 s', PAL.lime, 14)
        }
      } else if (e.type === 'whiff') {
        const c = centre(e.hole)
        sfx('move', 0.7)
        f.particles.burst(c.x, c.y, { color: ['#6b4a2e', '#8c6a48'], count: 6, speed: 1.6, gravity: 0.12 })
      } else if (e.type === 'escape') {
        const c = centre(e.hole)
        f.popups.add(c.x, c.y - 30 * c.s, 'Missed', 'rgba(255,107,91,0.85)', 12)
      } else if (e.type === 'pop') {
        if (e.kind === 'gold') sfx('power', 1.4)
      } else if (e.type === 'end') {
        sfx('win')
      }
    }
  }

  const hit = (index: number) => {
    if (phaseRef.current !== 'playing') return
    const next = whack(game.current, index)
    game.current = { ...next, events: [] }
    fx.current.swing = 8
    handle(next.events)
    syncHud()
  }

  const syncHud = () => {
    const s = game.current
    const seconds = Math.ceil(s.time / 60)
    setHud((h) =>
      h.score === s.score && h.seconds === seconds && h.combo === s.combo
        ? h
        : { score: s.score, seconds, combo: s.combo, hits: s.hits, best: s.bestCombo },
    )
  }

  /** The hole the mallet is over when it is moved with keys. */
  const aim = useRef(4)
  const aimAt = (index: number) => {
    const c = centre(index)
    aim.current = index
    fx.current.mouse = { x: c.x, y: c.y - 40 * c.s }
    fx.current.tapped = 0
  }

  useKeys((key, event) => {
    const step = STEP[key]
    if (step) {
      const across = Math.min(2, Math.max(0, (aim.current % 3) + step[0]))
      const down = Math.min(2, Math.max(0, Math.floor(aim.current / 3) + step[1]))
      aimAt(down * 3 + across)
      return true
    }
    if (key === ' ') {
      if (event.repeat) return true
      aimAt(aim.current)
      hit(aim.current)
      return true
    }
    const index = KEY_HOLE[key.toLowerCase()]
    if (index === undefined) return false
    fx.current.mouse = null
    hit(index)
    return true
  }, phase === 'playing')

  const update = () => {
    const f = fx.current
    f.frame += 1
    f.particles.step()
    f.popups.step()
    f.shake.step()
    f.flash.step()
    if (f.swing > 0) f.swing -= 1
    if (f.tapped > 0) {
      f.tapped -= 1
      if (f.tapped === 0) f.mouse = null
    }
    if (phaseRef.current !== 'playing') return
    const before = game.current
    const s = stepMole(before)
    game.current = s
    handle(s.events)
    const secs = Math.ceil(s.time / 60)
    if (secs !== Math.ceil(before.time / 60) && secs <= 5 && secs > 0) sfx('tick')
    if (s.dead) setPhase('over')
    syncHud()
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const s = game.current
    const f = fx.current
    f.shake.apply(ctx)
    vgrad(ctx, -20, -20, W + 40, H + 40, '#2c4a26', '#1d3519')
    // Mown stripes.
    for (let i = 0; i < 8; i += 1) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.04)'
      ctx.fillRect(0, 70 + i * 52, W, 52)
    }
    ctx.fillStyle = 'rgba(0,0,0,0.25)'
    ctx.fillRect(0, 0, W, 64)
    for (let i = 0; i < 40; i += 1) {
      const x = (i * 53) % W
      const y = 80 + ((i * 97) % (H - 90))
      limb(ctx, x, y, x + 2, y - 6, 2, 'rgba(120,170,80,0.35)')
    }
    for (let i = 0; i < 9; i += 1) {
      const { x, y, s: k } = centre(i)
      ctx.fillStyle = 'rgba(0,0,0,0.22)'
      ctx.beginPath()
      ctx.ellipse(x, y + 6 * k, 64 * k, 24 * k, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#6b4a2e'
      ctx.beginPath()
      ctx.ellipse(x, y, 58 * k, 21 * k, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#140d07'
      ctx.beginPath()
      ctx.ellipse(x, y, 46 * k, 14 * k, 0, 0, Math.PI * 2)
      ctx.fill()
      drawMole(ctx, s.holes[i], x, y, k, f.frame)
      // Front lip of dirt over the mole's base.
      ctx.fillStyle = '#7d5735'
      ctx.beginPath()
      ctx.ellipse(x, y, 58 * k, 21 * k, 0, 0, Math.PI)
      ctx.ellipse(x, y + 1, 46 * k, 13 * k, 0, Math.PI, 0, true)
      ctx.fill()
      text(ctx, LABELS[i], x, y + 30 * k, { size: 11, color: 'rgba(244,241,228,0.35)', mono: true })
    }
    f.particles.draw(ctx)
    f.popups.draw(ctx)
    f.shake.restore(ctx)

    // Timer bar.
    const left = s.time / s.total
    const secs = Math.ceil(s.time / 60)
    fillRound(ctx, 16, 22, W - 112, 18, 9, 'rgba(244,241,228,0.1)')
    if (left > 0)
      fillRound(ctx, 16, 22, (W - 112) * left, 18, 9, secs <= 10 ? PAL.red : secs <= 20 ? PAL.orange : PAL.lime)
    text(ctx, `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`, W - 20, 31, {
      size: 20,
      align: 'right',
      mono: true,
      weight: 800,
      color: secs <= 10 ? PAL.red : PAL.ink,
    })
    const mult = multiplier(s.combo)
    if (s.combo > 1)
      text(ctx, `${s.combo} in a row${mult > 1 ? ` · ×${mult}` : ''}`, 18, 54, {
        size: 12,
        align: 'left',
        color: mult > 1 ? PAL.lime : PAL.dim,
      })
    f.flash.draw(ctx, W, H, '255,107,91', 0.24)
    // Mallet under the mouse.
    const m = f.mouse
    if (m && phaseRef.current === 'playing') {
      const angle = f.swing > 0 ? -0.15 - (f.swing / 8) * 0.25 : -0.75
      ctx.save()
      ctx.translate(m.x + 30, m.y + 34)
      ctx.rotate(angle)
      limb(ctx, 0, 0, -30, -40, 6, '#b98a55')
      ctx.translate(-30, -40)
      ctx.rotate(-0.9)
      fillRound(ctx, -20, -11, 40, 22, 6, PAL.red)
      fillRound(ctx, -20, -11, 8, 22, 4, '#c94a3c')
      fillRound(ctx, 12, -11, 8, 22, 4, '#c94a3c')
      ctx.restore()
    }
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const begin = () => {
    game.current = freshMole(level, (Date.now() % 100000) + 1)
    fx.current.particles.clear()
    fx.current.popups.clear()
    setHud({ score: 0, seconds: MOLE_SECONDS, combo: 0, hits: 0, best: 0 })
    setPhase('playing')
  }

  const pick = (event: PointerEvent<HTMLCanvasElement>) => {
    const p = pointerAt(event, event.currentTarget, W, H)
    let best = -1
    let bestDist = Infinity
    for (let i = 0; i < 9; i += 1) {
      const c = centre(i)
      if (Math.abs(p.x - c.x) > 66 * c.s || p.y < c.y - 110 * c.s || p.y > c.y + 30 * c.s) continue
      const d = Math.hypot(p.x - c.x, (p.y - (c.y - 30 * c.s)) * 0.7)
      if (d < bestDist) {
        bestDist = d
        best = i
      }
    }
    return best
  }

  return (
    <GameShell
      id="mole"
      title="Mole Bop"
      lede="Bop moles as they pop up in a sixty-second round. Golden moles pay big; bombs cost you time."
      phase={phase}
      score={hud.score}
      hud={[
        { label: 'Score', value: hud.score, tone: 'accent' },
        { label: 'Time', value: `${hud.seconds}s`, tone: hud.seconds <= 10 ? 'danger' : undefined },
        { label: 'Combo', value: hud.combo },
      ]}
      onStart={begin}
      onRestart={begin}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Moles are worth 10, golden ones 50 and two extra seconds. Hitting a bomb costs five seconds. Five hits in a
          row raise the multiplier; a miss resets it.
        </p>
      }
      help={[
        ['Click / tap', 'whack a hole'],
        ['1 – 9', 'number pad layout'],
        ['Q W E / A S D / Z X C', 'also whack'],
        ['← ↑ → ↓ and Space', 'move the mallet and whack'],
      ]}
      overTitle="Time’s up"
      message={`${hud.hits} moles whacked. Longest streak: ${hud.best}.`}
      toolbar={
        <Segmented
          label="Difficulty"
          value={level}
          onChange={(next) =>
            askFirst(
              () => {
                setLevel(next)
                if (phaseRef.current === 'playing') return
                game.current = freshMole(next)
                if (phaseRef.current === 'paused') setPhase('ready')
              },
              // While playing, the choice waits for the next game. Paused, it deals a new one.
              { lost: phase === 'paused' },
            )
          }
          options={[
            { value: 'easy', label: 'Easy' },
            { value: 'normal', label: 'Normal' },
            { value: 'hard', label: 'Hard' },
          ]}
        />
      }
      stageWidth={W}
      stageHeight={H}
      maxWidth={500}
    >
      <canvas
        ref={ref}
        className={phase === 'playing' ? 'action-none' : undefined}
        role="img"
        aria-label={`Mole Bop. Score ${hud.score}, ${hud.seconds} seconds left.`}
        onPointerDown={(event) => {
          event.preventDefault()
          fx.current.mouse = pointerAt(event, event.currentTarget, W, H)
          fx.current.tapped = event.pointerType === 'mouse' ? 0 : 14
          const index = pick(event)
          if (index >= 0) hit(index)
          else if (phaseRef.current === 'playing') fx.current.swing = 8
        }}
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse') fx.current.mouse = pointerAt(event, event.currentTarget, W, H)
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') fx.current.mouse = null
        }}
      />
    </GameShell>
  )
}
