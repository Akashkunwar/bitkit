import { useRef, useState } from 'react'
import { Segmented } from '../../components/Segmented'
import {
  BLOB_WORLD,
  blobRanking,
  freshBlob,
  massOf,
  radius,
  START_MASS,
  stepBlob,
  type BlobGame,
  type BlobLevel,
} from '../../lib/games/blob'
import {
  askFirst,
  DEFAULT_KEYS,
  fillRound,
  formatTime,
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
  useSetting,
  type Phase,
} from './engine'
import { Camera, face, leaderboard, shade, useAim, useArenaSize } from './ioArt'

const KEYS = { ...DEFAULT_KEYS, e: 'eject', E: 'eject', q: 'eject', Q: 'eject', Enter: 'eject' }

function centroid(state: BlobGame) {
  let x = 0
  let y = 0
  let m = 0
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const cell of state.cells) {
    if (cell.owner !== 0) continue
    const r = radius(cell.mass)
    x += cell.x * cell.mass
    y += cell.y * cell.mass
    m += cell.mass
    minX = Math.min(minX, cell.x - r)
    maxX = Math.max(maxX, cell.x + r)
    minY = Math.min(minY, cell.y - r)
    maxY = Math.max(maxY, cell.y + r)
  }
  if (!m) return null
  return { x: x / m, y: y / m, mass: m, spanX: maxX - minX, spanY: maxY - minY }
}

function zoomFor(mass: number, spanX: number, spanY: number, W: number, H: number) {
  const r = radius(mass)
  // Tall phone stages are narrower, so they look a little further out.
  const fit = Math.min(1, Math.min(W, H) / 400)
  const base = Math.min(1.35, Math.max(0.3, Math.pow(36 / r, 0.42) * 1.1)) * (0.75 + 0.25 * fit)
  return Math.min(base, (W * 0.7) / Math.max(1, spanX), (H * 0.7) / Math.max(1, spanY))
}

export default function BlobTool() {
  const [W, H] = useArenaSize([640, 400], [420, 560])
  const [level, setLevel] = useSetting<BlobLevel>('blob', 'level', 'normal')
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ mass: START_MASS, rank: 1, time: 0, peak: START_MASS })
  const [ending, setEnding] = useState({ by: '', kills: 0 })
  const [first] = useState(() => {
    const state = freshBlob(7, level)
    const camera = new Camera(640, 400)
    const home = state.cells.find((cell) => cell.owner === 0)
    camera.snap(home?.x ?? BLOB_WORLD / 2, home?.y ?? BLOB_WORLD / 2, 1.3)
    return { state, camera }
  })
  const run = useRef<BlobGame>(first.state)
  const cam = useRef(first.camera)
  const fx = useRef({ particles: new Particles(), popups: new Popups(), shake: new Shake(), chomp: 0 })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const { ref, get } = useCanvas(W, H)
  const aim = useAim(ref, W, H)
  const input = useInput(KEYS, phase === 'playing')
  const target = useRef({ dx: 0, dy: 0 })

  const update = () => {
    const s = run.current
    const camera = cam.current
    camera.width = W
    camera.height = H
    const { particles, popups, shake } = fx.current
    particles.step()
    popups.step()
    shake.step()
    const mid = centroid(s)
    if (mid) camera.follow(mid.x, mid.y, zoomFor(mid.mass, mid.spanX, mid.spanY, W, H), 0.14, 0.03)
    if (phaseRef.current !== 'playing') return
    const keys = input.current
    const kx = (keys.down('right') ? 1 : 0) - (keys.down('left') ? 1 : 0)
    const ky = (keys.down('down') ? 1 : 0) - (keys.down('up') ? 1 : 0)
    // Keys steer when held; otherwise the pointer does, and its last offset sticks.
    if (kx || ky) target.current = { dx: kx * 400, dy: ky * 400 }
    else if (aim.current.active) {
      target.current = { dx: (aim.current.x - W / 2) / camera.zoom, dy: (aim.current.y - H / 2) / camera.zoom }
    }
    const origin = mid ?? { x: camera.x, y: camera.y }
    stepBlob(s, {
      tx: origin.x + target.current.dx,
      ty: origin.y + target.current.dy,
      split: keys.take('action'),
      eject: keys.take('eject'),
    })
    for (const event of s.events) {
      switch (event.type) {
        case 'pellet':
          if (s.frame - fx.current.chomp > 5) {
            sfx('blip', 1.4 + Math.random() * 0.3)
            fx.current.chomp = s.frame
          }
          break
        case 'eat':
          if (event.eater === 0) {
            sfx(event.kill ? 'score' : 'coin')
            particles.burst(event.x, event.y, { color: [event.color, PAL.ink], count: 16, speed: 3, gravity: 0 })
            popups.add(event.x, event.y, `+${event.mass}`, PAL.lime, 16)
          } else if (event.eaten === 0) {
            sfx('hurt')
            shake.add(5)
            particles.burst(event.x, event.y, { color: [PAL.lime, PAL.ink], count: 16, speed: 3, gravity: 0 })
          }
          break
        case 'split':
          if (event.owner === 0) sfx('whoosh')
          break
        case 'pop':
          if (event.owner === 0) {
            sfx('boom')
            shake.add(6)
          }
          particles.burst(event.x, event.y, { color: [PAL.green, PAL.ink], count: 20, speed: 4, gravity: 0 })
          break
        case 'death': {
          sfx('lose')
          shake.add(10)
          setEnding({ by: event.by >= 0 ? s.owners[event.by].name : '', kills: s.kills })
          break
        }
      }
    }
    if (s.dead) {
      setHud((prev) => ({ ...prev, mass: 0, peak: s.peak }))
      setPhase('over')
      return
    }
    if (s.frame % 10 === 0) {
      const ranking = blobRanking(s)
      const rank = ranking.findIndex((row) => row.owner.id === 0) + 1
      const mass = Math.floor(massOf(s, 0))
      setHud((prev) =>
        prev.mass === mass && prev.rank === rank && Math.floor(prev.time / 60) === Math.floor(s.frame / 60)
          ? prev
          : { mass, rank, time: s.frame, peak: s.peak },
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
    ctx.fillStyle = PAL.bg
    ctx.fillRect(0, 0, W, H)
    camera.apply(ctx)
    const view = camera.view(60)
    // Grid and world edge.
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'
    ctx.lineWidth = 1 / camera.zoom
    ctx.beginPath()
    const step = 50
    for (let x = Math.max(0, Math.floor(view.left / step) * step); x <= Math.min(BLOB_WORLD, view.right); x += step) {
      ctx.moveTo(x, Math.max(0, view.top))
      ctx.lineTo(x, Math.min(BLOB_WORLD, view.bottom))
    }
    for (let y = Math.max(0, Math.floor(view.top / step) * step); y <= Math.min(BLOB_WORLD, view.bottom); y += step) {
      ctx.moveTo(Math.max(0, view.left), y)
      ctx.lineTo(Math.min(BLOB_WORLD, view.right), y)
    }
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255,107,91,0.5)'
    ctx.lineWidth = 4 / camera.zoom
    ctx.strokeRect(0, 0, BLOB_WORLD, BLOB_WORLD)

    for (const food of s.food) {
      if (food.x < view.left || food.x > view.right || food.y < view.top || food.y > view.bottom) continue
      ctx.fillStyle = `hsl(${food.hue} 80% 62%)`
      ctx.beginPath()
      ctx.arc(food.x, food.y, 4, 0, Math.PI * 2)
      ctx.fill()
    }
    for (const shot of s.shots) {
      ctx.fillStyle = shot.color
      ctx.beginPath()
      ctx.arc(shot.x, shot.y, radius(shot.mass), 0, Math.PI * 2)
      ctx.fill()
    }

    const drawVirus = (x: number, y: number) => {
      const r = radius(100)
      ctx.beginPath()
      const spikes = 22
      for (let i = 0; i <= spikes * 2; i += 1) {
        const a = (i / (spikes * 2)) * Math.PI * 2 + s.frame * 0.002
        const rr = i % 2 ? r : r + 6
        ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
      }
      ctx.closePath()
      ctx.fillStyle = 'rgba(74,222,128,0.55)'
      ctx.fill()
      ctx.strokeStyle = PAL.green
      ctx.lineWidth = 3
      ctx.stroke()
    }

    const cells = s.cells
      .filter((cell) => {
        const r = radius(cell.mass)
        return cell.x + r > view.left && cell.x - r < view.right && cell.y + r > view.top && cell.y - r < view.bottom
      })
      .sort((a, b) => a.mass - b.mass)
    let virusesDrawn = false
    for (const cell of cells) {
      if (!virusesDrawn && cell.mass > 100) {
        for (const virus of s.viruses) drawVirus(virus.x, virus.y)
        virusesDrawn = true
      }
      const owner = s.owners[cell.owner]
      const r = radius(cell.mass)
      const wobble = 1 + Math.sin(s.frame * 0.08 + cell.id) * 0.012
      ctx.fillStyle = shade(owner.color, -0.28)
      ctx.beginPath()
      ctx.arc(cell.x, cell.y, r * wobble, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = owner.color
      ctx.beginPath()
      ctx.arc(cell.x, cell.y, r * wobble - Math.max(2, r * 0.08), 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.18)'
      ctx.beginPath()
      ctx.arc(cell.x - r * 0.3, cell.y - r * 0.35, r * 0.28, 0, Math.PI * 2)
      ctx.fill()
      const look = Math.atan2(owner.ty - cell.y, owner.tx - cell.x)
      face(ctx, cell.x, cell.y - r * 0.2, look, r * 0.55)
      if (cell.owner === 0 && s.shield > 0) {
        ctx.strokeStyle = `rgba(201,241,80,${Math.min(0.8, s.shield / 60) * (0.6 + Math.sin(s.frame * 0.3) * 0.4)})`
        ctx.lineWidth = 3 / camera.zoom
        ctx.beginPath()
        ctx.arc(cell.x, cell.y, r + 6 / camera.zoom, 0, Math.PI * 2)
        ctx.stroke()
      }
      // Names only once a cell is big enough on screen to hold them clear of the eyes.
      if (r * camera.zoom > 24) {
        const size = Math.min(r * 0.3, 26)
        text(ctx, owner.name, cell.x, cell.y + r * 0.38, { size, color: PAL.ink, weight: 800 })
        if (cell.owner === 0 && r * camera.zoom > 40)
          text(ctx, String(Math.floor(cell.mass)), cell.x, cell.y + r * 0.38 + size * 0.95, {
            size: size * 0.62,
            color: 'rgba(18,20,14,0.75)',
            weight: 800,
          })
      }
    }
    if (!virusesDrawn) for (const virus of s.viruses) drawVirus(virus.x, virus.y)

    particles.draw(ctx)
    popups.draw(ctx)
    ctx.restore()
    shake.restore(ctx)

    // Leaderboard, mass and minimap.
    const ranking = blobRanking(s)
    const rank = ranking.findIndex((row) => row.owner.id === 0) + 1
    leaderboard(
      ctx,
      ranking.map((row) => ({
        name: row.owner.name,
        value: String(Math.floor(row.mass)),
        you: row.owner.id === 0,
        color: row.owner.color,
      })),
      W - 10,
      10,
      { rank: rank || undefined, width: 140 },
    )
    const mass = Math.floor(massOf(s, 0))
    fillRound(ctx, 10, H - 40, 108, 30, 8, 'rgba(10,12,8,0.6)')
    text(ctx, 'Mass', 20, H - 25, { size: 10, color: PAL.dim, align: 'left', weight: 700 })
    text(ctx, String(mass), 108, H - 25, { size: 15, color: PAL.lime, align: 'right', weight: 900, mono: true })
    const map = 78
    const mx = W - map - 10
    const my = H - map - 10
    fillRound(ctx, mx, my, map, map, 6, 'rgba(10,12,8,0.6)')
    for (const row of ranking.slice(0, 5)) {
      if (row.owner.id === 0) continue
      const top = s.cells.find((cell) => cell.owner === row.owner.id)
      if (!top) continue
      ctx.fillStyle = row.owner.color
      ctx.globalAlpha = 0.7
      ctx.fillRect(mx + (top.x / BLOB_WORLD) * map - 1.5, my + (top.y / BLOB_WORLD) * map - 1.5, 3, 3)
      ctx.globalAlpha = 1
    }
    const mid = centroid(s)
    if (mid) {
      ctx.fillStyle = PAL.lime
      ctx.beginPath()
      ctx.arc(mx + (mid.x / BLOB_WORLD) * map, my + (mid.y / BLOB_WORLD) * map, 3, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const restart = (next: BlobLevel = level) => {
    run.current = freshBlob((Date.now() % 9973) + 1, next)
    const home = run.current.cells.find((cell) => cell.owner === 0)
    cam.current.snap(home?.x ?? BLOB_WORLD / 2, home?.y ?? BLOB_WORLD / 2, 1.3)
    target.current = { dx: 0, dy: 0 }
    fx.current.particles.clear()
    fx.current.popups.clear()
    setHud({ mass: START_MASS, rank: 1, time: 0, peak: START_MASS })
    setPhase('playing')
  }

  return (
    <GameShell
      id="blob"
      title="Blob Arena"
      lede="You are a small cell in a big dish. Eat the pellets and any cell smaller than you, and stay away from the ones that can eat you."
      phase={phase}
      score={hud.peak}
      hud={[
        { label: 'Mass', value: hud.mass, tone: 'accent' },
        { label: 'Rank', value: hud.rank ? `#${hud.rank}` : '—' },
        { label: 'Time', value: formatTime(hud.time / 60) },
      ]}
      bestLabel="Best mass"
      onStart={() => setPhase('playing')}
      onRestart={() => restart()}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Your cell follows the pointer. A cell can eat another that is a fifth smaller. Bigger cells are slower, so
          split to lunge at prey, and keep clear of the green viruses once you are large.
        </p>
      }
      help={[
        ['Mouse / touch', 'steer'],
        ['← ↑ → ↓ / WASD', 'steer with keys'],
        ['Space', 'split toward the pointer'],
        ['E / Q', 'eject mass'],
      ]}
      overTitle="Eaten"
      message={
        <p>
          {ending.by ? `${ending.by} swallowed your last cell.` : 'Your last cell was swallowed.'} Peak mass {hud.peak}
          {ending.kills ? `, ${ending.kills} ${ending.kills === 1 ? 'rival' : 'rivals'} eaten` : ''}.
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
                  run.current = freshBlob(7, next)
                  const home = run.current.cells.find((cell) => cell.owner === 0)
                  cam.current.snap(home?.x ?? BLOB_WORLD / 2, home?.y ?? BLOB_WORLD / 2, 1.3)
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
          <p className="io-pad-hint">Drag on the stage to steer</p>
          <PadActions>
            <PadButton name="eject" label="Eject" input={input} />
            <PadButton name="action" label="Split" input={input} />
          </PadActions>
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        className="io-canvas"
        role="img"
        aria-label={`Cell arena. Mass ${hud.mass}, rank ${hud.rank}.`}
      />
    </GameShell>
  )
}
