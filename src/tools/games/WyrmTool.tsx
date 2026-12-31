import { useRef, useState } from 'react'
import { Segmented } from '../../components/Segmented'
import {
  freshWyrm,
  START_MASS,
  stepWyrm,
  WYRM_R,
  wyrmLength,
  wyrmRadius,
  wyrmRanking,
  type Snake,
  type Wyrm,
  type WyrmLevel,
} from '../../lib/games/wyrm'
import {
  buzz,
  DEFAULT_KEYS,
  fillRound,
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
import { alpha, Camera, eyes, leaderboard, shade, useAim, useArenaSize } from './ioArt'

const KEYS = { ...DEFAULT_KEYS, Shift: 'action' }

function zoomFor(mass: number, W: number, H: number) {
  const fit = 0.78 + 0.22 * Math.min(1, Math.min(W, H) / 400)
  return Math.max(0.5, Math.min(1.15, 1.2 - Math.sqrt(mass) * 0.022)) * fit
}

function orbColor(hue: number, snakes: Snake[]) {
  if (hue >= 0) return `hsl(${hue} 85% 62%)`
  return snakes[-1 - hue]?.color ?? PAL.ink
}

function drawSnake(ctx: CanvasRenderingContext2D, snake: Snake, frame: number, zoom: number) {
  const pts = snake.pts
  if (pts.length < 2) return
  const r = wyrmRadius(snake.mass)
  const path = () => {
    ctx.beginPath()
    ctx.moveTo(pts[pts.length - 1].x, pts[pts.length - 1].y)
    for (let i = pts.length - 2; i >= 0; i -= 1) ctx.lineTo(pts[i].x, pts[i].y)
  }
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (snake.boost && snake.mass > 14) {
    ctx.strokeStyle = alpha(snake.color, 0.22 + Math.sin(frame * 0.4) * 0.08)
    ctx.lineWidth = r * 2 + 10
    path()
    ctx.stroke()
  }
  ctx.strokeStyle = shade(snake.color, -0.45)
  ctx.lineWidth = r * 2 + 2 / zoom
  path()
  ctx.stroke()
  ctx.strokeStyle = snake.color
  ctx.lineWidth = r * 2 - 1
  path()
  ctx.stroke()
  // Bands every few segments, darker toward the tail.
  ctx.fillStyle = shade(snake.color, -0.22)
  for (let i = pts.length - 1; i > 2; i -= 1) {
    if ((i + Math.floor(frame / 30)) % 6 > 1) continue
    ctx.beginPath()
    ctx.arc(pts[i].x, pts[i].y, r * 0.62, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'
  ctx.lineWidth = Math.max(1, r * 0.45)
  ctx.beginPath()
  const lift = r * 0.35
  ctx.moveTo(pts[pts.length - 1].x - lift, pts[pts.length - 1].y - lift)
  for (let i = pts.length - 2; i >= 0; i -= 1) ctx.lineTo(pts[i].x - lift, pts[i].y - lift)
  ctx.stroke()
  const head = pts[0]
  ctx.fillStyle = snake.color
  ctx.beginPath()
  ctx.arc(head.x, head.y, r * 1.08, 0, Math.PI * 2)
  ctx.fill()
  eyes(ctx, head.x, head.y, snake.angle, r * 0.95, 0.5)
}

export default function WyrmTool() {
  const [W, H] = useArenaSize([640, 400], [420, 560])
  const [level, setLevel] = useSetting<WyrmLevel>('wyrm', 'level', 'normal')
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ length: wyrmLength(START_MASS), rank: 0, kills: 0 })
  const [ending, setEnding] = useState({ by: '', peak: 0, kills: 0, rim: false })
  const [first] = useState(() => {
    const state = freshWyrm(11, level)
    const camera = new Camera(640, 400)
    const head = state.snakes[0].pts[0]
    camera.snap(head.x, head.y, 1)
    return { state, camera }
  })
  const run = useRef<Wyrm>(first.state)
  const cam = useRef(first.camera)
  const fx = useRef({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    chomp: 0,
    lastAim: { x: -1, y: -1 },
    mode: 'pointer' as 'pointer' | 'keys',
  })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const { ref, get } = useCanvas(W, H)
  const aim = useAim(ref, W, H)
  const input = useInput(KEYS, phase === 'playing')

  const reset = (state: Wyrm) => {
    run.current = state
    const head = state.snakes[0].pts[0]
    cam.current.snap(head.x, head.y, zoomFor(START_MASS, W, H))
    fx.current.particles.clear()
    fx.current.popups.clear()
    fx.current.mode = 'pointer'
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
    const you = s.snakes[0]
    if (you.alive) camera.follow(you.pts[0].x, you.pts[0].y, zoomFor(you.mass, W, H), 0.2, 0.03)
    if (phaseRef.current !== 'playing') return
    const keys = input.current
    const turn = (keys.down('right') ? 1 : 0) - (keys.down('left') ? 1 : 0)
    const pointer = aim.current
    const moved = pointer.x !== fx.current.lastAim.x || pointer.y !== fx.current.lastAim.y
    if (turn) fx.current.mode = 'keys'
    else if (pointer.active && moved) fx.current.mode = 'pointer'
    fx.current.lastAim = { x: pointer.x, y: pointer.y }
    let target = you.aim
    if (turn) target = you.angle + turn * 0.6
    else if (fx.current.mode === 'pointer' && pointer.active && you.alive) {
      const hx = camera.sx(you.pts[0].x)
      const hy = camera.sy(you.pts[0].y)
      if (Math.hypot(pointer.x - hx, pointer.y - hy) > 6) target = Math.atan2(pointer.y - hy, pointer.x - hx)
    } else if (fx.current.mode === 'keys') target = you.angle
    const boost = keys.down('action') || keys.down('up') || pointer.down
    stepWyrm(s, { aim: target, boost })

    const view = camera.view(80)
    for (const event of s.events) {
      switch (event.type) {
        case 'eat':
          if (s.frame - fx.current.chomp > 4) {
            sfx('blip', 1.3 + Math.random() * 0.4)
            fx.current.chomp = s.frame
          }
          break
        case 'boost':
          if (s.frame % 27 === 0) sfx('whoosh', 1.4)
          break
        case 'death': {
          const victim = s.snakes[event.id]
          const visible = event.x > view.left && event.x < view.right && event.y > view.top && event.y < view.bottom
          if (visible)
            particles.burst(event.x, event.y, { color: [victim.color, PAL.ink], count: 24, speed: 4, gravity: 0 })
          if (event.by === 0) {
            sfx('score')
            buzz(25)
            shake.add(3)
            popups.add(event.x, event.y - 20, `${victim.name} down`, PAL.lime, 16)
          } else if (event.id === 0) {
            sfx('lose')
            buzz(60)
            shake.add(10)
            setEnding({
              by: event.by >= 0 ? s.snakes[event.by].name : '',
              peak: wyrmLength(victim.peak),
              kills: victim.kills,
              rim: event.by === -1,
            })
          } else if (visible) sfx('hit', 0.8)
          break
        }
      }
    }
    if (s.dead) {
      setPhase('over')
      return
    }
    if (s.frame % 10 === 0) {
      const rank = wyrmRanking(s).indexOf(you) + 1
      const length = wyrmLength(you.mass)
      setHud((prev) =>
        prev.length === length && prev.rank === rank && prev.kills === you.kills
          ? prev
          : { length, rank, kills: you.kills },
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
    const view = camera.view(40)
    // Arena floor: a dark disc with a hex-like dot lattice.
    ctx.fillStyle = PAL.bg
    ctx.beginPath()
    ctx.arc(0, 0, WYRM_R, 0, Math.PI * 2)
    ctx.fill()
    ctx.save()
    ctx.clip()
    ctx.fillStyle = 'rgba(255,255,255,0.045)'
    const step = 44
    for (let y = Math.floor(view.top / step) * step; y <= view.bottom; y += step) {
      const odd = Math.round(y / step) % 2 ? step / 2 : 0
      for (let x = Math.floor(view.left / step) * step + odd; x <= view.right; x += step) {
        ctx.beginPath()
        ctx.arc(x, y, 3, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.restore()
    ctx.strokeStyle = 'rgba(255,107,91,0.7)'
    ctx.lineWidth = 8
    ctx.beginPath()
    ctx.arc(0, 0, WYRM_R, 0, Math.PI * 2)
    ctx.stroke()

    for (const orb of s.orbs) {
      if (orb.x < view.left || orb.x > view.right || orb.y < view.top || orb.y > view.bottom) continue
      const size = 3 + orb.value * 1.4
      const color = orbColor(orb.hue, s.snakes)
      ctx.globalAlpha = 0.25
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(orb.x, orb.y, size * 2, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = 1
      ctx.beginPath()
      ctx.arc(orb.x, orb.y, size, 0, Math.PI * 2)
      ctx.fill()
    }

    // Smaller snakes underneath, the player on top.
    const order = s.snakes.filter((snake) => snake.alive && snake.bot).sort((a, b) => a.mass - b.mass)
    if (s.snakes[0].alive) order.push(s.snakes[0])
    for (const snake of order) {
      const head = snake.pts[0]
      const span = snake.pts.length * 6 + 40
      if (
        head.x + span < view.left ||
        head.x - span > view.right ||
        head.y + span < view.top ||
        head.y - span > view.bottom
      )
        continue
      ctx.globalAlpha = snake.shield > 0 ? 0.55 + Math.sin(s.frame * 0.4) * 0.25 : 1
      drawSnake(ctx, snake, s.frame, camera.zoom)
      ctx.globalAlpha = 1
      if (snake.bot) {
        const r = wyrmRadius(snake.mass)
        text(ctx, snake.name, head.x, head.y - r - 12 / camera.zoom, {
          size: 11 / camera.zoom,
          color: 'rgba(244,241,228,0.8)',
          weight: 700,
        })
      }
    }
    particles.draw(ctx)
    popups.draw(ctx)
    ctx.restore()
    shake.restore(ctx)

    const ranking = wyrmRanking(s)
    const you = s.snakes[0]
    const rank = ranking.indexOf(you) + 1
    leaderboard(
      ctx,
      ranking.map((snake) => ({
        name: snake.name,
        value: String(wyrmLength(snake.mass)),
        you: !snake.bot,
        color: snake.color,
      })),
      W - 10,
      10,
      { rank: rank || undefined, width: 140 },
    )
    fillRound(ctx, 10, H - 40, 118, 30, 8, 'rgba(10,12,8,0.6)')
    text(ctx, 'Length', 20, H - 25, { size: 10, color: PAL.dim, align: 'left', weight: 700 })
    text(ctx, String(you.alive ? wyrmLength(you.mass) : 0), 118, H - 25, {
      size: 15,
      color: PAL.lime,
      align: 'right',
      weight: 900,
      mono: true,
    })
    // Minimap.
    const map = 76
    const mx = W - map / 2 - 12
    const my = H - map / 2 - 12
    ctx.fillStyle = 'rgba(10,12,8,0.6)'
    ctx.beginPath()
    ctx.arc(mx, my, map / 2, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,107,91,0.5)'
    ctx.lineWidth = 1.5
    ctx.stroke()
    const k = map / 2 / WYRM_R
    for (const snake of ranking.slice(0, 6)) {
      if (!snake.bot) continue
      ctx.fillStyle = alpha(snake.color, 0.75)
      ctx.fillRect(mx + snake.pts[0].x * k - 1.5, my + snake.pts[0].y * k - 1.5, 3, 3)
    }
    if (you.alive) {
      ctx.fillStyle = PAL.lime
      ctx.beginPath()
      ctx.arc(mx + you.pts[0].x * k, my + you.pts[0].y * k, 3, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const restart = (next: WyrmLevel = level) => {
    reset(freshWyrm((Date.now() % 9973) + 1, next))
    setHud({ length: wyrmLength(START_MASS), rank: 0, kills: 0 })
    setPhase('playing')
  }

  const score = phase === 'over' ? ending.peak : wyrmLength(run.current.snakes[0].peak)

  return (
    <GameShell
      id="wyrm"
      title="Worm Arena"
      lede="Glide around the arena eating glowing orbs. Any head that touches another snake's body is out, so cut in front of rivals and eat what they leave behind."
      phase={phase}
      score={score}
      bestLabel="Best"
      hud={[
        { label: 'Length', value: hud.length, tone: 'accent' },
        { label: 'Rank', value: hud.rank ? `#${hud.rank}` : '—' },
        { label: 'Kills', value: hud.kills },
      ]}
      onStart={() => setPhase('playing')}
      onRestart={() => restart()}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Your snake follows the pointer. You can cross your own body, but your head must never touch anyone
          else&apos;s. Boost to cut a rival off; it costs a little length.
        </p>
      }
      help={[
        ['Mouse / touch', 'steer toward the pointer'],
        ['← → / A D', 'turn with keys'],
        ['Space / ↑ / click', 'boost'],
      ]}
      overTitle="Out"
      message={
        <p>
          {ending.rim
            ? 'You hit the edge of the arena.'
            : ending.by
              ? `You ran into ${ending.by}.`
              : 'You ran into a rival.'}{' '}
          Longest {ending.peak}
          {ending.kills ? `, ${ending.kills} ${ending.kills === 1 ? 'rival' : 'rivals'} taken out` : ''}.
        </p>
      }
      toolbar={
        <Segmented
          label="Rivals"
          value={level}
          onChange={(next) => {
            setLevel(next)
            if (phase !== 'playing') {
              reset(freshWyrm(11, next))
              setPhase('ready')
            }
          }}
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
          <p className="io-pad-hint">Touch the stage to steer</p>
          <PadActions>
            <PadButton name="action" label="Boost" input={input} />
          </PadActions>
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        className="io-canvas"
        role="img"
        aria-label={`Snake arena. Length ${hud.length}, rank ${hud.rank || 'unranked'}.`}
      />
    </GameShell>
  )
}
