import { useRef, useState } from 'react'
import { dropStack, freshStack, stepStack, type Slab, type StackGame } from '../../lib/games/stack'
import { lerp } from './actionArt'
import {
  GameShell,
  PAL,
  Particles,
  Popups,
  sfx,
  Shake,
  StageFlash,
  text,
  useAfterglow,
  useCanvas,
  useKeys,
  useLoop,
  type Phase,
} from './engine'

const W = 400
const H = 600
const LH = 20
const COS = Math.cos(Math.PI / 6) * 0.95
const SIN = 0.5 * 0.95

type Falling = { slab: Slab; level: number; dy: number; vy: number; spin: number; life: number; back: boolean }
type Ripple = { slab: Slab; level: number; t: number }
type View = { cam: number; zoom: number; anchor: number }

function hsl(h: number, s: number, l: number) {
  return `hsl(${h % 360} ${s}% ${l}%)`
}

export default function StackTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ score: 0, combo: 0, perfects: 0 })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const game = useRef<StackGame>(freshStack(75))
  const view = useRef<View>({ cam: 0, zoom: 1, anchor: H * 0.46 })
  const fx = useRef({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    falling: [] as Falling[],
    ripples: [] as Ripple[],
    frame: 0,
    flash: new StageFlash(),
  })
  const { ref, get } = useCanvas(W, H)

  const project = (x: number, z: number, v: number) => {
    const { cam, zoom, anchor } = view.current
    return { x: W / 2 + (x - z) * COS * zoom, y: anchor + ((x + z) * SIN - (v - cam)) * zoom }
  }

  const drop = () => {
    if (phaseRef.current !== 'playing') return
    const before = game.current
    const next = dropStack(before)
    game.current = next
    const res = next.last
    if (!res) return
    const { particles, popups, shake } = fx.current
    if (next.dead) {
      if (res.cut)
        fx.current.falling.push({ slab: res.cut, level: res.level, dy: 0, vy: 0, spin: 0, life: 140, back: false })
      sfx('drop', 0.7)
      sfx('lose')
      shake.add(8)
      setPhase('over')
      setHud({ score: next.score, combo: 0, perfects: next.perfects })
      return
    }
    const placed = next.blocks[next.blocks.length - 1]
    const centre = project(placed.x + placed.w / 2, placed.z + placed.d / 2, (res.level + 1) * LH)
    if (res.perfect) {
      fx.current.ripples.push({ slab: placed, level: res.level, t: 0 })
      if (res.grew) fx.current.ripples.push({ slab: placed, level: res.level, t: -10 })
      sfx('coin', Math.min(2.2, 1 + next.combo * 0.12))
      particles.burst(centre.x, centre.y, { color: [PAL.white, hsl(placed.hue, 80, 75)], count: 14, speed: 3 })
      popups.add(centre.x, centre.y - 30, next.combo > 1 ? `Perfect ×${next.combo}` : 'Perfect', PAL.white, 16)
      fx.current.flash.add(10)
    } else {
      sfx('place', 0.9 + Math.min(0.8, next.score * 0.02))
      shake.add(1.5)
      if (res.cut) {
        const axis = before.axis
        const back = axis === 'x' ? res.cut.x < placed.x : res.cut.z < placed.z
        fx.current.falling.push({ slab: res.cut, level: res.level, dy: 0, vy: -0.5, spin: 0, life: 120, back })
      }
    }
    if (next.score % 10 === 0) sfx('level')
    setHud({ score: next.score, combo: next.combo, perfects: next.perfects })
  }

  useKeys((key) => {
    if (key === ' ' || key === 'ArrowDown' || key === 's' || key === 'S' || key === 'Enter') {
      drop()
      return true
    }
    return false
  }, phase === 'playing')

  const update = () => {
    const f = fx.current
    f.frame += 1
    f.particles.step()
    f.popups.step()
    f.shake.step()
    f.flash.step()
    for (const piece of f.falling) {
      piece.vy += 0.35
      piece.dy += piece.vy
      piece.life -= 1
    }
    f.falling = f.falling.filter((piece) => piece.life > 0)
    for (const r of f.ripples) r.t += 1
    f.ripples = f.ripples.filter((r) => r.t < 36)

    const g = game.current
    const v = view.current
    const levels = g.blocks.length
    if (phaseRef.current === 'over' || phaseRef.current === 'won') {
      // Pull back to show the whole tower.
      const tall = levels * LH + 220
      const zoom = Math.min(1, (H * 0.78) / tall)
      v.zoom = lerp(v.zoom, zoom, 0.06)
      v.cam = lerp(v.cam, (levels * LH) / 2, 0.06)
      v.anchor = lerp(v.anchor, H * 0.52, 0.06)
    } else {
      v.zoom = lerp(v.zoom, 1, 0.1)
      v.cam = lerp(v.cam, levels * LH, 0.08)
      v.anchor = lerp(v.anchor, H * 0.46, 0.1)
    }
    if (phaseRef.current === 'playing') game.current = stepStack(g)
  }

  const slab = (
    ctx: CanvasRenderingContext2D,
    s: Slab,
    level: number,
    opts: { dy?: number; alpha?: number; thick?: number } = {},
  ) => {
    const { dy = 0, alpha = 1, thick = LH } = opts
    const top = (level + 1) * LH
    const p = (x: number, z: number, v: number) => {
      const pt = project(x, z, v)
      return { x: pt.x, y: pt.y + dy * view.current.zoom }
    }
    const A = p(s.x, s.z, top)
    const B = p(s.x + s.w, s.z, top)
    const C = p(s.x + s.w, s.z + s.d, top)
    const D = p(s.x, s.z + s.d, top)
    const B2 = p(s.x + s.w, s.z, top - thick)
    const C2 = p(s.x + s.w, s.z + s.d, top - thick)
    const D2 = p(s.x, s.z + s.d, top - thick)
    ctx.globalAlpha = alpha
    const poly = (pts: { x: number; y: number }[], color: string) => {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.moveTo(pts[0].x, pts[0].y)
      for (const pt of pts.slice(1)) ctx.lineTo(pt.x, pt.y)
      ctx.closePath()
      ctx.fill()
    }
    poly([D, C, C2, D2], hsl(s.hue, 48, 46))
    poly([B, C, C2, B2], hsl(s.hue, 46, 34))
    poly([A, B, C, D], hsl(s.hue, 62, 64))
    // A light rim on the top face's near edges.
    ctx.strokeStyle = hsl(s.hue, 70, 78)
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(D.x, D.y)
    ctx.lineTo(C.x, C.y)
    ctx.lineTo(B.x, B.y)
    ctx.stroke()
    ctx.globalAlpha = 1
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const g = game.current
    const f = fx.current
    const hue = g.cur.hue
    const bg = ctx.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, hsl(hue + 180, 22, 10))
    bg.addColorStop(1, hsl(hue + 200, 26, 19))
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, W, H)
    // Drifting dust gives the backdrop depth.
    for (let i = 0; i < 30; i += 1) {
      const x = (i * 97 + f.frame * (0.1 + (i % 5) * 0.04)) % W
      const y = (i * 151 + view.current.cam * (0.3 + (i % 3) * 0.2)) % H
      ctx.fillStyle = `rgba(244,241,228,${0.05 + (i % 4) * 0.03})`
      ctx.fillRect(x, y, 2, 2)
    }
    f.shake.apply(ctx)
    for (const piece of f.falling)
      if (piece.back) slab(ctx, piece.slab, piece.level, { dy: piece.dy, alpha: Math.min(1, piece.life / 40) })
    const base = g.blocks[0]
    slab(ctx, base, 0, { thick: LH * 40 })
    const from = Math.max(1, g.blocks.length - 60)
    for (let i = from; i < g.blocks.length; i += 1) slab(ctx, g.blocks[i], i)
    for (const r of f.ripples) {
      if (r.t < 0) continue
      const grow = 4 + r.t * 1.4
      const s = r.slab
      const top = (r.level + 1) * LH
      const pts = [
        project(s.x - grow, s.z - grow, top),
        project(s.x + s.w + grow, s.z - grow, top),
        project(s.x + s.w + grow, s.z + s.d + grow, top),
        project(s.x - grow, s.z + s.d + grow, top),
      ]
      ctx.strokeStyle = `rgba(255,255,255,${1 - r.t / 36})`
      ctx.lineWidth = 2
      ctx.beginPath()
      pts.forEach((pt, i) => (i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)))
      ctx.closePath()
      ctx.stroke()
    }
    if (phaseRef.current === 'playing' || phaseRef.current === 'paused' || phaseRef.current === 'ready')
      slab(ctx, g.cur, g.blocks.length)
    for (const piece of f.falling)
      if (!piece.back) slab(ctx, piece.slab, piece.level, { dy: piece.dy, alpha: Math.min(1, piece.life / 40) })
    f.particles.draw(ctx)
    f.popups.draw(ctx)
    f.shake.restore(ctx)
    f.flash.draw(ctx, W, H, '255,255,255', 0.12)
    text(ctx, String(g.score), W / 2, 62, { size: 56, weight: 800, color: 'rgba(244,241,228,0.92)' })
    if (g.combo > 1) text(ctx, `${g.combo} perfect in a row`, W / 2, 100, { size: 13, color: 'rgba(244,241,228,0.6)' })
  }

  const glow = useAfterglow(phase, 2500)
  useLoop(update, render, phase === 'playing' || glow)

  const begin = () => {
    game.current = freshStack(Math.floor(Math.random() * 360))
    view.current = { cam: LH, zoom: 1, anchor: H * 0.46 }
    fx.current.falling = []
    fx.current.ripples = []
    fx.current.particles.clear()
    fx.current.popups.clear()
    setHud({ score: 0, combo: 0, perfects: 0 })
    setPhase('playing')
  }

  return (
    <GameShell
      id="stack"
      title="Stack"
      lede="Drop each sliding slab onto the tower. Overhangs are sliced off, so the tower narrows unless you line it up."
      phase={phase}
      score={hud.score}
      hud={[{ label: 'Height', value: hud.score, tone: 'accent' }]}
      onStart={begin}
      onRestart={begin}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Drop when the slab lines up with the one below. A perfect drop keeps its full size, and three perfect drops in
          a row grow it back.
        </p>
      }
      help={[
        ['Space ↓', 'drop the slab'],
        ['Click / tap', 'drop the slab'],
      ]}
      overTitle="Toppled"
      message={`A tower ${hud.score} ${hud.score === 1 ? 'slab' : 'slabs'} tall, with ${hud.perfects} perfect ${hud.perfects === 1 ? 'drop' : 'drops'}.`}
      stageWidth={W}
      stageHeight={H}
      maxWidth={420}
    >
      <canvas
        ref={ref}
        className="action-pointer"
        role="img"
        aria-label={`Stack tower, ${hud.score} slabs tall.`}
        onPointerDown={(event) => {
          event.preventDefault()
          drop()
        }}
      />
    </GameShell>
  )
}
