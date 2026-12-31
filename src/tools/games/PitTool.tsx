import { useRef, useState } from 'react'
import { Segmented } from '../../components/Segmented'
import {
  BLOCK,
  freshPit,
  PIT_WORLD,
  pitRanking,
  ROAD,
  stepPit,
  type Pit,
  type PitHole,
  type PitLevel,
  type PitThing,
} from '../../lib/games/pit'
import {
  askFirst,
  buzz,
  DEFAULT_KEYS,
  fillRound,
  formatTime,
  GameShell,
  PAL,
  Particles,
  Popups,
  roundRect,
  sfx,
  Shake,
  text,
  TouchPad,
  useAfterglow,
  useCanvas,
  useInput,
  useLoop,
  useSetting,
  type Phase,
} from './engine'
import { alpha, banner, Camera, leaderboard, ordinal, shade, useAim, useArenaSize } from './ioArt'

type Round = '90' | '120' | '180'

function zoomFor(r: number, W: number, H: number) {
  return Math.max(0.22, Math.min(1.35, Math.min(W, H) / 2 / (r * 2.6 + 130)))
}

/** Draws one thing centred on the origin, already rotated. */
function drawShape(ctx: CanvasRenderingContext2D, t: PitThing) {
  const w = t.w
  const h = t.h
  switch (t.kind) {
    case 'person':
      ctx.fillStyle = t.color
      ctx.beginPath()
      ctx.arc(0, 0, 4, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#f2c9a0'
      ctx.beginPath()
      ctx.arc(0, 0, 2.2, 0, Math.PI * 2)
      ctx.fill()
      break
    case 'cone':
      ctx.fillStyle = PAL.orange
      ctx.beginPath()
      ctx.arc(0, 0, 4, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = PAL.white
      ctx.beginPath()
      ctx.arc(0, 0, 1.8, 0, Math.PI * 2)
      ctx.fill()
      break
    case 'hydrant':
      ctx.fillStyle = PAL.red
      ctx.beginPath()
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = shade(PAL.red, -0.35)
      ctx.beginPath()
      ctx.arc(0, 0, 2, 0, Math.PI * 2)
      ctx.fill()
      break
    case 'bin':
      fillRound(ctx, -6, -6, 12, 12, 3, '#6b7280')
      ctx.fillStyle = '#9ca3af'
      ctx.fillRect(-6, -1, 12, 2)
      break
    case 'bench':
      fillRound(ctx, -w / 2, -h / 2, w, h, 2, '#8a5a35')
      ctx.fillStyle = '#a8703f'
      for (let i = 0; i < 3; i += 1) ctx.fillRect(-w / 2 + 1, -h / 2 + 1 + i * 3, w - 2, 1.5)
      break
    case 'bush':
      ctx.fillStyle = '#3f7d3a'
      ctx.beginPath()
      ctx.arc(0, 0, 9, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#56a04c'
      ctx.beginPath()
      ctx.arc(-2, -2, 5, 0, Math.PI * 2)
      ctx.fill()
      break
    case 'tree':
      ctx.fillStyle = '#2f6b33'
      ctx.beginPath()
      ctx.arc(0, 0, 13, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#3f8a3f'
      ctx.beginPath()
      ctx.arc(-3, -3, 9, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#5aa653'
      ctx.beginPath()
      ctx.arc(-5, -5, 4.5, 0, Math.PI * 2)
      ctx.fill()
      break
    case 'car':
    case 'bus': {
      fillRound(ctx, -w / 2, -h / 2, w, h, t.kind === 'bus' ? 4 : 5, t.color)
      ctx.fillStyle = 'rgba(20,24,30,0.85)'
      if (t.kind === 'car') {
        ctx.fillRect(w * 0.12, -h / 2 + 2.5, w * 0.16, h - 5)
        ctx.fillRect(-w * 0.36, -h / 2 + 3, w * 0.1, h - 6)
        ctx.fillStyle = shade(t.color, 0.25)
        ctx.fillRect(-w * 0.24, -h / 2 + 3, w * 0.34, h - 6)
      } else {
        ctx.fillRect(-w / 2 + 4, -h / 2 + 3, w - 10, 3)
        ctx.fillRect(-w / 2 + 4, h / 2 - 6, w - 10, 3)
        ctx.fillRect(w / 2 - 6, -h / 2 + 3, 3, h - 6)
      }
      break
    }
    case 'kiosk':
      fillRound(ctx, -w / 2, -h / 2, w, h, 3, '#d9d4c2')
      for (let i = 0; i < 5; i += 1) {
        ctx.fillStyle = i % 2 ? PAL.white : t.color
        ctx.fillRect(-w / 2 + (i * w) / 5, -h / 2, w / 5, h * 0.45)
      }
      break
    case 'house':
      ctx.fillStyle = shade(t.color, 0.12)
      ctx.fillRect(-w / 2, -h / 2, w, h / 2)
      ctx.fillStyle = shade(t.color, -0.18)
      ctx.fillRect(-w / 2, 0, w, h / 2)
      ctx.strokeStyle = shade(t.color, -0.4)
      ctx.lineWidth = 2
      ctx.strokeRect(-w / 2, -h / 2, w, h)
      ctx.beginPath()
      ctx.moveTo(-w / 2, 0)
      ctx.lineTo(w / 2, 0)
      ctx.stroke()
      fillRound(ctx, w * 0.18, -h * 0.38, 8, 10, 1, '#5b4a3f')
      break
    case 'shop':
      ctx.fillStyle = '#7d8173'
      ctx.fillRect(-w / 2, -h / 2, w, h)
      ctx.fillStyle = '#6a6e61'
      ctx.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8)
      ctx.fillStyle = t.color
      ctx.fillRect(-w / 2, h / 2 - 9, w, 9)
      for (let i = 0; i < 3; i += 1) fillRound(ctx, -w / 2 + 14 + i * 26, -h / 2 + 14, 16, 12, 2, '#9a9e8f')
      break
    case 'tower': {
      ctx.fillStyle = shade(t.color, -0.25)
      ctx.fillRect(-w / 2, -h / 2, w, h)
      ctx.fillStyle = t.color
      ctx.fillRect(-w / 2 + 8, -h / 2 + 8, w - 16, h - 16)
      ctx.fillStyle = shade(t.color, 0.15)
      ctx.fillRect(-w / 2 + 22, -h / 2 + 22, w - 44, h - 44)
      ctx.strokeStyle = PAL.white
      ctx.globalAlpha *= 0.6
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(0, 0, 14, 0, Math.PI * 2)
      ctx.moveTo(-5, -7)
      ctx.lineTo(-5, 7)
      ctx.moveTo(5, -7)
      ctx.lineTo(5, 7)
      ctx.moveTo(-5, 0)
      ctx.lineTo(5, 0)
      ctx.stroke()
      ctx.globalAlpha /= 0.6
      break
    }
    case 'fountain':
      ctx.fillStyle = '#8a8c7d'
      ctx.beginPath()
      ctx.arc(0, 0, w / 2, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#3b82c4'
      ctx.beginPath()
      ctx.arc(0, 0, w / 2 - 9, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#7fbff0'
      ctx.beginPath()
      ctx.arc(0, 0, 18, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#8a8c7d'
      ctx.beginPath()
      ctx.arc(0, 0, 8, 0, Math.PI * 2)
      ctx.fill()
      break
  }
}

/** Height of the drop shadow: tall things cast longer shadows. */
const LIFT: Partial<Record<PitThing['kind'], number>> = {
  tree: 5,
  house: 8,
  shop: 9,
  tower: 18,
  kiosk: 5,
  bus: 4,
  car: 3,
  fountain: 2,
}

function drawThing(ctx: CanvasRenderingContext2D, t: PitThing) {
  ctx.save()
  ctx.translate(t.x, t.y)
  const lift = LIFT[t.kind] ?? 1.5
  if (!t.fall) {
    // Shadow first, offset down and to the right.
    ctx.save()
    ctx.translate(lift, lift * 1.2)
    ctx.rotate(t.angle)
    ctx.fillStyle = 'rgba(0,0,0,0.32)'
    if (
      t.kind === 'person' ||
      t.kind === 'cone' ||
      t.kind === 'hydrant' ||
      t.kind === 'bush' ||
      t.kind === 'tree' ||
      t.kind === 'fountain'
    ) {
      ctx.beginPath()
      ctx.arc(0, 0, t.w / 2, 0, Math.PI * 2)
      ctx.fill()
    } else ctx.fillRect(-t.w / 2, -t.h / 2, t.w, t.h)
    ctx.restore()
  } else {
    const k = Math.max(0, 1 - t.fall)
    ctx.scale(k, k)
    ctx.globalAlpha = Math.min(1, k * 1.6)
  }
  ctx.rotate(t.angle)
  drawShape(ctx, t)
  ctx.restore()
}

function drawHole(ctx: CanvasRenderingContext2D, hole: PitHole, frame: number) {
  const r = hole.r
  const g = ctx.createRadialGradient(hole.x, hole.y, r * 0.2, hole.x, hole.y, r)
  g.addColorStop(0, '#000')
  g.addColorStop(0.75, '#060706')
  g.addColorStop(1, '#1d201a')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(hole.x, hole.y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = hole.shield > 0 ? alpha(hole.color, 0.5 + Math.sin(frame * 0.35) * 0.4) : hole.color
  ctx.lineWidth = Math.max(3, r * 0.07)
  ctx.stroke()
}

export default function PitTool() {
  const [W, H] = useArenaSize([640, 400], [420, 560])
  const [level, setLevel] = useSetting<PitLevel>('pit', 'level', 'normal')
  const [round, setRound] = useSetting<Round>('pit', 'round', '120')
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ score: 0, rank: 1, time: Number(round) })
  const [result, setResult] = useState({ score: 0, rank: 1, leader: '' })
  const [first] = useState(() => {
    const state = freshPit(7, level, Number(round))
    const camera = new Camera(640, 400)
    camera.snap(state.holes[0].x, state.holes[0].y, 1)
    return { state, camera }
  })
  const run = useRef<Pit>(first.state)
  const cam = useRef(first.camera)
  const fx = useRef({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    chomp: 0,
    tier: 0,
    note: { label: '', life: 0 },
  })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const { ref, get } = useCanvas(W, H)
  const aim = useAim(ref, W, H)
  const input = useInput(DEFAULT_KEYS, phase === 'playing')
  const target = useRef({ dx: 0, dy: 0 })

  const reset = (state: Pit) => {
    run.current = state
    const you = state.holes[0]
    cam.current.snap(you.x, you.y, zoomFor(you.r, W, H))
    target.current = { dx: 0, dy: 0 }
    fx.current.particles.clear()
    fx.current.popups.clear()
    fx.current.tier = 0
    fx.current.note = { label: '', life: 0 }
  }

  const note = (label: string) => {
    fx.current.note = { label, life: 120 }
  }

  const update = () => {
    const s = run.current
    const camera = cam.current
    camera.width = W
    camera.height = H
    const { particles, popups, shake } = fx.current
    particles.step()
    popups.step()
    shake.step()
    if (fx.current.note.life > 0) fx.current.note.life -= 1
    const you = s.holes[0]
    camera.follow(you.x, you.y, zoomFor(you.r, W, H), 0.16, 0.03)
    if (phaseRef.current !== 'playing') return
    const keys = input.current
    const kx = (keys.down('right') ? 1 : 0) - (keys.down('left') ? 1 : 0)
    const ky = (keys.down('down') ? 1 : 0) - (keys.down('up') ? 1 : 0)
    if (kx || ky) target.current = { dx: kx * 400, dy: ky * 400 }
    else if (aim.current.active)
      target.current = { dx: (aim.current.x - W / 2) / camera.zoom, dy: (aim.current.y - H / 2) / camera.zoom }
    else if (aim.current.touch) target.current = { dx: 0, dy: 0 }
    stepPit(s, { tx: you.x + target.current.dx, ty: you.y + target.current.dy })

    for (const event of s.events) {
      switch (event.type) {
        case 'eat':
          if (event.hole !== 0) break
          if (event.points >= 40) {
            sfx(event.points >= 140 ? 'boom' : 'drop')
            shake.add(event.points >= 140 ? 8 : 3)
            buzz(event.points >= 140 ? 40 : 15)
            particles.burst(event.x, event.y, {
              color: ['#8a8c7d', '#c9c3ad', PAL.ink],
              count: 18,
              speed: 3,
              gravity: 0,
            })
          } else if (s.frame - fx.current.chomp > 3) {
            sfx('blip', 0.9 + Math.min(0.9, 2 / Math.sqrt(event.points)))
            fx.current.chomp = s.frame
          }
          if (event.points >= 5)
            popups.add(event.x, event.y, `+${event.points}`, PAL.lime, event.points >= 40 ? 18 : 14)
          break
        case 'grow': {
          if (event.hole !== 0) break
          const tier = Math.floor(event.r / 25)
          if (tier > fx.current.tier) {
            fx.current.tier = tier
            sfx('level')
            note('The hole grows')
          }
          break
        }
        case 'swallow':
          if (event.hole === 0) {
            sfx('score')
            buzz(30)
            popups.add(event.x, event.y, `${s.holes[event.victim].name} swallowed`, PAL.lime, 16)
          } else if (event.victim === 0) {
            sfx('lose')
            buzz(60)
            shake.add(10)
            fx.current.tier = 0
            note(`${s.holes[event.hole].name} swallowed you`)
            particles.burst(event.x, event.y, { color: [PAL.lime, PAL.ink], count: 26, speed: 4, gravity: 0 })
          }
          break
      }
    }
    if (s.time <= 600 && s.time % 60 === 0 && s.time > 0) sfx('tick')
    if (s.over) {
      const ranking = pitRanking(s)
      const rank = ranking.indexOf(you) + 1
      setResult({ score: you.score, rank, leader: ranking[0].name })
      setHud({ score: you.score, rank, time: 0 })
      sfx(rank === 1 ? 'win' : 'lose')
      setPhase(rank === 1 ? 'won' : 'over')
      return
    }
    if (s.frame % 10 === 0) {
      const rank = pitRanking(s).indexOf(you) + 1
      const time = Math.ceil(s.time / 60)
      setHud((prev) =>
        prev.score === you.score && prev.rank === rank && prev.time === time ? prev : { score: you.score, rank, time },
      )
    }
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const s = run.current
    const camera = cam.current
    camera.width = W
    camera.height = H
    const { particles, popups, shake } = fx.current
    shake.apply(ctx)
    ctx.fillStyle = '#0c0e09'
    ctx.fillRect(0, 0, W, H)
    camera.apply(ctx)
    const view = camera.view(60)

    // Streets, then the blocks with their pavements, then lane markings.
    ctx.fillStyle = '#1e201b'
    ctx.fillRect(0, 0, PIT_WORLD, PIT_WORLD)
    const b0x = Math.max(0, Math.floor(view.left / BLOCK))
    const b1x = Math.min(PIT_WORLD / BLOCK - 1, Math.floor(view.right / BLOCK))
    const b0y = Math.max(0, Math.floor(view.top / BLOCK))
    const b1y = Math.min(PIT_WORLD / BLOCK - 1, Math.floor(view.bottom / BLOCK))
    for (let by = b0y; by <= b1y; by += 1)
      for (let bx = b0x; bx <= b1x; bx += 1) {
        const x = bx * BLOCK + ROAD / 2
        const y = by * BLOCK + ROAD / 2
        const size = BLOCK - ROAD
        fillRound(ctx, x, y, size, size, 10, '#4a4d42')
        fillRound(ctx, x + 8, y + 8, size - 16, size - 16, 6, (bx * 7 + by * 3) % 5 === 0 ? '#2f4a2b' : '#33372d')
      }
    ctx.strokeStyle = 'rgba(255,213,74,0.35)'
    ctx.lineWidth = 2
    ctx.setLineDash([16, 18])
    ctx.beginPath()
    for (let v = BLOCK; v < PIT_WORLD; v += BLOCK) {
      if (v > view.left && v < view.right) {
        ctx.moveTo(v, Math.max(0, view.top))
        ctx.lineTo(v, Math.min(PIT_WORLD, view.bottom))
      }
      if (v > view.top && v < view.bottom) {
        ctx.moveTo(Math.max(0, view.left), v)
        ctx.lineTo(Math.min(PIT_WORLD, view.right), v)
      }
    }
    ctx.stroke()
    ctx.setLineDash([])
    ctx.strokeStyle = 'rgba(255,107,91,0.6)'
    ctx.lineWidth = 6
    ctx.strokeRect(0, 0, PIT_WORLD, PIT_WORLD)

    const holes = s.holes.filter((hole) => hole.alive).sort((a, b) => a.r - b.r)
    for (const hole of holes) drawHole(ctx, hole, s.frame)
    // Falling things are seen only through their hole.
    for (const thing of s.things) {
      if (!thing.fall) continue
      const hole = s.holes[thing.hole]
      ctx.save()
      ctx.beginPath()
      ctx.arc(hole.x, hole.y, hole.r - 1, 0, Math.PI * 2)
      ctx.clip()
      drawThing(ctx, thing)
      ctx.restore()
    }
    const visible = s.things
      .filter(
        (t) =>
          !t.fall &&
          t.x + t.size > view.left &&
          t.x - t.size < view.right &&
          t.y + t.size > view.top &&
          t.y - t.size < view.bottom,
      )
      .sort((a, b) => a.size - b.size)
    for (const thing of visible) drawThing(ctx, thing)

    // Rims and names again on top, so a hole under a building can still be followed.
    for (const hole of holes) {
      ctx.strokeStyle = alpha(hole.color, 0.45)
      ctx.lineWidth = 2 / camera.zoom
      ctx.setLineDash([6 / camera.zoom, 6 / camera.zoom])
      ctx.beginPath()
      ctx.arc(hole.x, hole.y, hole.r, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
      const label = hole.bot ? hole.name : 'You'
      const size = 12 / camera.zoom
      ctx.font = `800 ${size}px 'Inter Variable', Inter, system-ui, sans-serif`
      const w = ctx.measureText(label).width + size
      const ly = hole.y - hole.r - size * 1.3
      roundRect(ctx, hole.x - w / 2, ly - size * 0.75, w, size * 1.5, size * 0.5)
      ctx.fillStyle = 'rgba(10,12,8,0.6)'
      ctx.fill()
      text(ctx, label, hole.x, ly + size * 0.05, { size, color: hole.bot ? hole.color : PAL.lime, weight: 800 })
    }
    particles.draw(ctx)
    popups.draw(ctx)
    ctx.restore()
    shake.restore(ctx)

    // Clock, leaderboard and map.
    const seconds = Math.ceil(s.time / 60)
    const urgent = seconds <= 10 && phaseRef.current === 'playing'
    fillRound(ctx, W / 2 - 38, 10, 76, 30, 10, urgent ? 'rgba(255,107,91,0.85)' : 'rgba(10,12,8,0.6)')
    text(ctx, formatTime(seconds), W / 2, 26, { size: 17, color: PAL.ink, weight: 900, mono: true })
    const ranking = pitRanking(s)
    leaderboard(
      ctx,
      ranking.map((hole) => ({ name: hole.name, value: String(hole.score), you: !hole.bot, color: hole.color })),
      W - 10,
      50,
      { rank: ranking.indexOf(s.holes[0]) + 1, width: 132, title: 'Points' },
    )
    const map = 76
    const mx = W - map - 10
    const my = H - map - 10
    fillRound(ctx, mx, my, map, map, 6, 'rgba(10,12,8,0.6)')
    const k = map / PIT_WORLD
    for (const hole of s.holes) {
      if (!hole.alive) continue
      ctx.fillStyle = hole.bot ? alpha(hole.color, 0.8) : PAL.lime
      ctx.beginPath()
      ctx.arc(mx + hole.x * k, my + hole.y * k, Math.max(2, hole.r * k), 0, Math.PI * 2)
      ctx.fill()
    }
    const you = s.holes[0]
    if (!you.alive && phaseRef.current === 'playing') banner(ctx, 'Back in a moment…', W / 2, H * 0.42, 1, 15)
    else if (fx.current.note.life > 0)
      banner(ctx, fx.current.note.label, W / 2, H * 0.24, Math.min(1, fx.current.note.life / 30), 14)
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const restart = (nextLevel: PitLevel = level, nextRound: Round = round) => {
    reset(freshPit((Date.now() % 9973) + 1, nextLevel, Number(nextRound)))
    setHud({ score: 0, rank: 1, time: Number(nextRound) })
    setPhase('playing')
  }

  const idle = (nextLevel: PitLevel, nextRound: Round) => {
    if (phase === 'playing') return
    reset(freshPit(7, nextLevel, Number(nextRound)))
    setHud({ score: 0, rank: 1, time: Number(nextRound) })
    setPhase('ready')
  }

  return (
    <GameShell
      id="pit"
      title="Hungry Hole"
      lede="You are a hole in the street. Swallow anything that fits, grow, and work up from cones to cars to whole buildings before the clock runs out."
      phase={phase}
      score={phase === 'over' || phase === 'won' ? result.score : hud.score}
      hud={[
        { label: 'Points', value: hud.score, tone: 'accent' },
        { label: 'Rank', value: `#${hud.rank}` },
        { label: 'Time', value: formatTime(hud.time), tone: hud.time <= 10 ? 'danger' : undefined },
      ]}
      onStart={() => setPhase('playing')}
      onRestart={() => restart()}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          The hole follows the pointer. Anything smaller than the hole falls in; bigger things wait until you have
          grown. Rival holes can swallow you if they are clearly bigger, and you can swallow them.
        </p>
      }
      help={[
        ['Mouse / touch', 'steer the hole'],
        ['← ↑ → ↓ / WASD', 'steer with keys'],
      ]}
      wonTitle="Biggest hole in town"
      overTitle={`Finished ${ordinal(result.rank)}`}
      message={
        <p>
          {result.rank === 1
            ? `You out-swallowed every rival with ${result.score} points.`
            : `${result.leader} took the round. You finished ${ordinal(result.rank)} with ${result.score} points.`}
        </p>
      }
      toolbar={
        <>
          <Segmented
            label="Rivals"
            value={level}
            onChange={(next) =>
              askFirst(
                () => {
                  setLevel(next)
                  idle(next, round)
                },
                // While playing, the choice waits for the next game. Paused, it deals a new one.
                { lost: phase === 'paused' },
              )
            }
            options={[
              { value: 'relaxed', label: 'Relaxed' },
              { value: 'normal', label: 'Normal' },
              { value: 'fierce', label: 'Fierce' },
            ]}
          />
          <Segmented
            label="Round"
            value={round}
            onChange={(next) =>
              askFirst(
                () => {
                  setRound(next)
                  idle(level, next)
                },
                { lost: phase === 'paused' },
              )
            }
            options={[
              { value: '90', label: '1:30' },
              { value: '120', label: '2:00' },
              { value: '180', label: '3:00' },
            ]}
          />
        </>
      }
      stageWidth={W}
      stageHeight={H}
      maxWidth={900}
      pad={
        <TouchPad>
          <p className="io-pad-hint">Touch and hold the stage to steer the hole toward your finger</p>
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        className="io-canvas"
        role="img"
        aria-label={`City streets seen from above. ${hud.score} points, rank ${hud.rank}, ${hud.time} seconds left.`}
      />
    </GameShell>
  )
}
