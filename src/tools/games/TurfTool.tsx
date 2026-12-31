import { useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import {
  cellOf,
  DX,
  DY,
  freshTurf,
  share,
  steerTurf,
  stepTurf,
  TURF_N,
  turfRanking,
  WIN_SHARE,
  type Turf,
  type TurfDir,
  type TurfLevel,
  type TurfPlayer,
} from '../../lib/games/turf'
import {
  askFirst,
  buzz,
  fillRound,
  GameShell,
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
  useKeys,
  useLoop,
  useSetting,
  useSwipe,
  type Phase,
} from './engine'
import { alpha, banner, Camera, leaderboard, shade, useAim, useArenaSize } from './ioArt'

const CELL = 20
const WORLD = TURF_N * CELL
const NAMED: Record<string, TurfDir> = { up: 0, right: 1, down: 2, left: 3 }
const TURN_ICONS = { left: ArrowLeft, up: ArrowUp, down: ArrowDown, right: ArrowRight }
const KEY_DIR: Record<string, TurfDir> = {
  ArrowUp: 0,
  ArrowRight: 1,
  ArrowDown: 2,
  ArrowLeft: 3,
  w: 0,
  W: 0,
  d: 1,
  D: 1,
  s: 2,
  S: 2,
  a: 3,
  A: 3,
}

const pct = (value: number) => `${value.toFixed(1)}%`
/** Every player starts on a 5 by 5 patch. */
const START_SHARE = Math.round((25 / (TURF_N * TURF_N)) * 1000) / 10

function zoomFor(W: number, H: number) {
  return Math.min(1.4, Math.max(0.7, Math.min(W, H) / (CELL * 19)))
}

/** Where a player's head is drawn, between its last cell and its current one. */
function headAt(p: TurfPlayer, prog: number) {
  return {
    x: (p.px + (p.x - p.px) * prog) * CELL + CELL / 2,
    y: (p.py + (p.y - p.py) * prog) * CELL + CELL / 2,
  }
}

export default function TurfTool() {
  const [W, H] = useArenaSize([640, 420], [420, 560])
  const [level, setLevel] = useSetting<TurfLevel>('turf', 'level', 'normal')
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ share: START_SHARE, rank: 0, kills: 0 })
  const [ending, setEnding] = useState({ by: '', reason: '', peak: 0, kills: 0 })
  const [first] = useState(() => {
    const state = freshTurf(7, level)
    const camera = new Camera(640, 420)
    const you = state.players[0]
    camera.snap(you.x * CELL + CELL / 2, you.y * CELL + CELL / 2, 1)
    return { state, camera }
  })
  const run = useRef<Turf>(first.state)
  const cam = useRef(first.camera)
  const fx = useRef({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    aim: { x: -1, y: -1 },
    note: { label: '', life: 0 },
  })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const { ref, get } = useCanvas(W, H)
  const stageRef = useRef<HTMLCanvasElement | null>(null)
  const aim = useAim(stageRef, W, H)
  const peakRef = useRef(0)

  const steer = (dir: TurfDir) => {
    if (phaseRef.current === 'playing') steerTurf(run.current, dir)
  }

  useKeys((key) => {
    const dir = KEY_DIR[key]
    if (dir === undefined) return false
    steer(dir)
    return true
  }, phase === 'playing')
  useSwipe(stageRef, (dir) => steer(NAMED[dir]), undefined, phase === 'playing')

  const reset = (state: Turf) => {
    run.current = state
    const you = state.players[0]
    cam.current.snap(you.x * CELL + CELL / 2, you.y * CELL + CELL / 2, zoomFor(W, H))
    fx.current.particles.clear()
    fx.current.popups.clear()
    fx.current.note = { label: '', life: 0 }
    peakRef.current = 0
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
    const you = s.players[0]
    const head = headAt(you, s.prog)
    camera.follow(head.x, head.y, zoomFor(W, H), 0.18, 0.05)
    if (phaseRef.current !== 'playing') return

    // A mouse steers by where it points from the head; the stronger axis wins.
    const pointer = aim.current
    if (pointer.active && !pointer.touch && (pointer.x !== fx.current.aim.x || pointer.y !== fx.current.aim.y)) {
      fx.current.aim = { x: pointer.x, y: pointer.y }
      const dx = pointer.x - camera.sx(head.x)
      const dy = pointer.y - camera.sy(head.y)
      if (Math.hypot(dx, dy) > CELL * camera.zoom) {
        const dir: TurfDir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0
        const current = you.queue.length ? you.queue[you.queue.length - 1] : you.dir
        const strong = Math.max(Math.abs(dx), Math.abs(dy)) > Math.min(Math.abs(dx), Math.abs(dy)) * 1.3
        if (dir !== current && strong) steerTurf(s, dir)
      }
    }

    stepTurf(s)
    for (const event of s.events) {
      const p = s.players[event.id - 1]
      const x = event.type === 'leave' ? 0 : event.x * CELL + CELL / 2
      const y = event.type === 'leave' ? 0 : event.y * CELL + CELL / 2
      switch (event.type) {
        case 'claim':
          if (event.id === 1) {
            sfx(event.cells >= 40 ? 'score' : 'clear')
            if (event.cells >= 40) buzz(20)
            popups.add(
              x,
              y - 10,
              `+${pct((event.cells / (TURF_N * TURF_N)) * 100)}`,
              PAL.lime,
              event.cells >= 40 ? 18 : 14,
            )
            particles.burst(x, y, {
              color: [PAL.lime, PAL.ink],
              count: Math.min(30, 8 + event.cells / 4),
              speed: 3,
              gravity: 0,
            })
          }
          break
        case 'leave':
          if (event.id === 1) sfx('tick', 1.3)
          break
        case 'death':
          particles.burst(x, y, { color: [p.color, PAL.ink], count: 26, speed: 4, gravity: 0 })
          if (event.id === 1) {
            sfx('lose')
            buzz(60)
            shake.add(10)
            setEnding({
              by: event.by > 1 ? s.players[event.by - 1].name : '',
              reason: event.by === 0 ? 'edge' : event.by === 1 ? 'self' : 'rival',
              peak: peakRef.current,
              kills: you.kills,
            })
          } else if (event.by === 1) {
            sfx('score')
            buzz(25)
            shake.add(3)
            popups.add(x, y - 14, `${p.name} cut`, PAL.lime, 16)
          } else {
            sfx('hit', 0.8)
            if (s.players[event.by - 1]) fx.current.note = { label: `${p.name} was cut`, life: 90 }
          }
          break
      }
    }
    peakRef.current = Math.max(peakRef.current, Math.round(share(you) * 10))
    if (s.dead) {
      setPhase('over')
      return
    }
    if (s.won) {
      sfx('win')
      setEnding({ by: '', reason: 'won', peak: peakRef.current, kills: you.kills })
      setPhase('won')
      return
    }
    if (s.frame % 8 === 0) {
      const now = Math.round(share(you) * 10) / 10
      const rank = turfRanking(s).indexOf(you) + 1
      setHud((prev) =>
        prev.share === now && prev.rank === rank && prev.kills === you.kills
          ? prev
          : { share: now, rank, kills: you.kills },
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
    ctx.fillStyle = '#0b0d09'
    ctx.fillRect(0, 0, W, H)
    camera.apply(ctx)
    const view = camera.view(CELL)
    const x0 = Math.max(0, Math.floor(view.left / CELL))
    const x1 = Math.min(TURF_N - 1, Math.floor(view.right / CELL))
    const y0 = Math.max(0, Math.floor(view.top / CELL))
    const y1 = Math.min(TURF_N - 1, Math.floor(view.bottom / CELL))

    // Open ground: a soft checker.
    ctx.fillStyle = PAL.bg
    ctx.fillRect(0, 0, WORLD, WORLD)
    ctx.fillStyle = 'rgba(255,255,255,0.025)'
    for (let y = y0; y <= y1; y += 1)
      for (let x = x0 + ((x0 + y) % 2); x <= x1; x += 2) ctx.fillRect(x * CELL, y * CELL, CELL, CELL)
    ctx.strokeStyle = 'rgba(255,107,91,0.65)'
    ctx.lineWidth = 4
    ctx.strokeRect(-2, -2, WORLD + 4, WORLD + 4)

    // Territory as raised paper: a darker lip wherever the patch ends below.
    for (let y = y0; y <= y1; y += 1)
      for (let x = x0; x <= x1; x += 1) {
        const owner = s.grid[cellOf(x, y)]
        if (!owner) continue
        const below = y + 1 < TURF_N ? s.grid[cellOf(x, y + 1)] : 0
        const color = s.players[owner - 1].color
        if (below !== owner) {
          ctx.fillStyle = shade(color, -0.45)
          ctx.fillRect(x * CELL, y * CELL + CELL - 1, CELL, 5)
        }
      }
    for (let y = y0; y <= y1; y += 1)
      for (let x = x0; x <= x1; x += 1) {
        const owner = s.grid[cellOf(x, y)]
        if (!owner) continue
        ctx.fillStyle = shade(s.players[owner - 1].color, -0.12)
        ctx.fillRect(x * CELL - 0.3, y * CELL - 0.3, CELL + 0.6, CELL + 0.6)
      }

    // Trails: a ribbon from where the player left home to the head.
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const p of s.players) {
      if (!p.alive || !p.trail.length) continue
      const head = headAt(p, s.prog)
      const first = p.trail[0]
      const fxc = (first % TURF_N) - DX[dirInto(s, p)] * 0.5
      const fyc = Math.floor(first / TURF_N) - DY[dirInto(s, p)] * 0.5
      ctx.strokeStyle = alpha(p.color, 0.6)
      ctx.lineWidth = CELL * 0.62
      ctx.beginPath()
      ctx.moveTo(fxc * CELL + CELL / 2, fyc * CELL + CELL / 2)
      for (const t of p.trail) ctx.lineTo((t % TURF_N) * CELL + CELL / 2, Math.floor(t / TURF_N) * CELL + CELL / 2)
      ctx.lineTo(head.x, head.y)
      ctx.stroke()
    }

    // Heads.
    for (const p of s.players) {
      if (!p.alive) continue
      const head = headAt(p, s.prog)
      const size = CELL * 0.92
      fillRound(ctx, head.x - size / 2 + 1.5, head.y - size / 2 + 3, size, size, 5, 'rgba(0,0,0,0.35)')
      fillRound(ctx, head.x - size / 2, head.y - size / 2, size, size, 5, shade(p.color, 0.2))
      fillRound(ctx, head.x - size / 2 + 2, head.y - size / 2 + 2, size - 4, size * 0.4, 3, 'rgba(255,255,255,0.25)')
      const d = p.dir < 0 ? 2 : p.dir
      const fx0 = DX[d]
      const fy0 = DY[d]
      for (const side of [-1, 1]) {
        const ex = head.x + fx0 * 3 - fy0 * 4.5 * side
        const ey = head.y + fy0 * 3 + fx0 * 4.5 * side
        ctx.fillStyle = PAL.white
        ctx.beginPath()
        ctx.arc(ex, ey, 3, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#111'
        ctx.beginPath()
        ctx.arc(ex + fx0 * 1.2, ey + fy0 * 1.2, 1.6, 0, Math.PI * 2)
        ctx.fill()
      }
      const label = p.bot ? p.name : 'You'
      text(ctx, label, head.x, head.y - CELL * 0.95, {
        size: 11,
        color: p.bot ? 'rgba(244,241,228,0.85)' : PAL.lime,
        weight: 800,
      })
    }
    particles.draw(ctx)
    popups.draw(ctx)
    ctx.restore()
    shake.restore(ctx)

    const ranking = turfRanking(s)
    const you = s.players[0]
    leaderboard(
      ctx,
      ranking.map((p) => ({ name: p.name, value: pct(share(p)), you: !p.bot, color: p.color })),
      W - 10,
      10,
      { rank: ranking.indexOf(you) + 1 || undefined, width: 140, title: 'Territory' },
    )
    // Progress toward the win line.
    const bar = Math.min(220, W - 190)
    fillRound(ctx, 10, H - 46, bar + 24, 36, 8, 'rgba(10,12,8,0.65)')
    text(ctx, `${pct(share(you))}`, 22, H - 34, { size: 13, color: PAL.lime, align: 'left', weight: 900, mono: true })
    text(ctx, `goal ${WIN_SHARE}%`, bar + 22, H - 34, { size: 11, color: PAL.dim, align: 'right', weight: 700 })
    fillRound(ctx, 22, H - 23, bar, 6, 3, 'rgba(255,255,255,0.12)')
    fillRound(ctx, 22, H - 23, Math.max(4, (bar * Math.min(WIN_SHARE, share(you))) / WIN_SHARE), 6, 3, PAL.lime)
    // Minimap of everyone's ground.
    const map = 72
    const mx = W - map - 10
    const my = H - map - 10
    fillRound(ctx, mx - 3, my - 3, map + 6, map + 6, 6, 'rgba(10,12,8,0.92)')
    const k = map / TURF_N
    for (let i = 0; i < s.grid.length; i += 1) {
      const owner = s.grid[i]
      if (!owner) continue
      ctx.fillStyle = s.players[owner - 1].color
      ctx.fillRect(mx + (i % TURF_N) * k, my + Math.floor(i / TURF_N) * k, k + 0.2, k + 0.2)
    }
    if (you.alive) {
      ctx.strokeStyle = PAL.white
      ctx.lineWidth = 1.5
      ctx.strokeRect(mx + you.x * k - 2, my + you.y * k - 2, 4, 4)
    }
    if (phaseRef.current === 'playing' && you.dir < 0 && !you.queue.length)
      banner(ctx, 'Pick a direction to set off', W / 2, H * 0.3, 1, 14)
    else if (fx.current.note.life > 0) banner(ctx, fx.current.note.label, W / 2, H * 0.2, fx.current.note.life / 30, 13)
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const restart = (next: TurfLevel = level) => {
    reset(freshTurf((Date.now() % 9973) + 1, next))
    setHud({ share: START_SHARE, rank: 0, kills: 0 })
    setPhase('playing')
  }

  const youNow = run.current.players[0]
  const score = phase === 'over' || phase === 'won' ? ending.peak : Math.round(share(youNow) * 10)

  return (
    <GameShell
      id="turf"
      title="Turf Loop"
      lede="Leave your patch, draw a loop through open ground, and come home to claim everything inside it. Cut a rival's trail to knock them out, and never let anyone touch yours."
      phase={phase}
      score={score}
      formatScore={(value) => pct(value / 10)}
      bestLabel="Best"
      hud={[
        { label: 'Territory', value: pct(hud.share), tone: 'accent' },
        { label: 'Rank', value: hud.rank ? `#${hud.rank}` : '—' },
        { label: 'Cuts', value: hud.kills },
      ]}
      onStart={() => setPhase('playing')}
      onRestart={() => restart()}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Outside your ground you leave a trail. Get back home to claim the loop. Anyone who touches a trail, yours
          included, cuts it and knocks its owner out. Own {WIN_SHARE}% of the map to win.
        </p>
      }
      help={[
        ['← ↑ → ↓ / WASD', 'turn'],
        ['Mouse', 'point where to go'],
        ['Swipe', 'turn on a touch screen'],
      ]}
      wonTitle="The map is yours"
      overTitle="Knocked out"
      message={
        <p>
          {ending.reason === 'won'
            ? `You own ${WIN_SHARE}% of the map.`
            : ending.reason === 'edge'
              ? 'You ran off the edge of the map.'
              : ending.reason === 'self'
                ? 'You crossed your own trail.'
                : `${ending.by || 'A rival'} cut your trail.`}{' '}
          Best share {pct(ending.peak / 10)}
          {ending.kills ? `, ${ending.kills} ${ending.kills === 1 ? 'rival' : 'rivals'} cut` : ''}.
        </p>
      }
      toolbar={
        <Segmented
          label="Rivals"
          value={level}
          onChange={(next) =>
            askFirst(
              () => {
                setLevel(next)
                if (phase !== 'playing') {
                  reset(freshTurf(7, next))
                  setHud({ share: START_SHARE, rank: 0, kills: 0 })
                  setPhase('ready')
                }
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
      }
      stageWidth={W}
      stageHeight={H}
      maxWidth={900}
      pad={
        <TouchPad>
          {/* One row of turns keeps the stage large; swiping on the stage works too. */}
          <div className="io-turns">
            {(['left', 'up', 'down', 'right'] as const).map((name) => {
              const Icon = TURN_ICONS[name]
              return (
                <PadButton key={name} name={name} label={`Turn ${name}`} onPress={() => steer(NAMED[name])}>
                  <Icon size={22} aria-hidden="true" />
                </PadButton>
              )
            })}
          </div>
        </TouchPad>
      }
    >
      <canvas
        ref={(el) => {
          ref.current = el
          stageRef.current = el
        }}
        className="io-canvas"
        role="img"
        aria-label={`Territory map. You own ${pct(hud.share)}, rank ${hud.rank || 'unranked'}.`}
      />
    </GameShell>
  )
}

/** The direction a trail left home in, so its ribbon starts at the patch edge. */
function dirInto(s: Turf, p: TurfPlayer): number {
  const first = p.trail[0]
  const fx = first % TURF_N
  const fy = Math.floor(first / TURF_N)
  for (let d = 0; d < 4; d += 1) {
    const hx = fx - DX[d]
    const hy = fy - DY[d]
    if (hx >= 0 && hy >= 0 && hx < TURF_N && hy < TURF_N && s.grid[cellOf(hx, hy)] === p.id) return d
  }
  return Math.max(0, p.dir)
}
