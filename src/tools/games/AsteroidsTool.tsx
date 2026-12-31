import { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react'
import { mulberry32 } from '../../lib/games/random'
import { AST_H, AST_W, freshAsteroids, stepAsteroids, type Asteroids, type Rock } from '../../lib/games/asteroids'
import {
  circle,
  clear,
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
  type Phase,
} from './engine'
import { showNumber } from '../../lib/numberStyle'

const W = AST_W
const H = AST_H

const KEYS: Record<string, string> = {
  ArrowLeft: 'left',
  a: 'left',
  A: 'left',
  ArrowRight: 'right',
  d: 'right',
  D: 'right',
  ArrowUp: 'thrust',
  w: 'thrust',
  W: 'thrust',
  ' ': 'fire',
  ArrowDown: 'hyper',
  s: 'hyper',
  S: 'hyper',
  Shift: 'hyper',
}

type Debris = { x: number; y: number; vx: number; vy: number; a: number; spin: number; len: number; life: number }

function shipPath(ctx: CanvasRenderingContext2D, x: number, y: number, a: number, scale = 1) {
  const p = (angle: number, r: number) => [x + Math.cos(a + angle) * r * scale, y + Math.sin(a + angle) * r * scale]
  ctx.beginPath()
  ctx.moveTo(...(p(0, 15) as [number, number]))
  ctx.lineTo(...(p(2.45, 12) as [number, number]))
  ctx.lineTo(...(p(Math.PI, 5) as [number, number]))
  ctx.lineTo(...(p(-2.45, 12) as [number, number]))
  ctx.closePath()
}

function rockPath(ctx: CanvasRenderingContext2D, rock: Rock, ox: number, oy: number) {
  const n = rock.shape.length
  ctx.beginPath()
  rock.shape.forEach((k, i) => {
    const angle = rock.angle + (i / n) * Math.PI * 2
    const px = rock.x + ox + Math.cos(angle) * rock.r * k
    const py = rock.y + oy + Math.sin(angle) * rock.r * k
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  })
  ctx.closePath()
}

/** Offsets that draw an object again across an edge, so wrapping looks seamless. */
function wraps(x: number, y: number, r: number): [number, number][] {
  const xs = [0]
  const ys = [0]
  if (x < r) xs.push(W)
  if (x > W - r) xs.push(-W)
  if (y < r) ys.push(H)
  if (y > H - r) ys.push(-H)
  const out: [number, number][] = []
  for (const ox of xs) for (const oy of ys) out.push([ox, oy])
  return out
}

export default function AsteroidsTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ score: 0, lives: 3, wave: 1 })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const rand = useRef(mulberry32(7))
  const game = useRef<Asteroids>(freshAsteroids(rand.current))
  const fx = useRef({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    debris: [] as Debris[],
    frame: 0,
    banner: 0,
  })
  const { ref, get } = useCanvas(W, H)
  const input = useInput(KEYS, phase === 'playing')

  const update = () => {
    const { particles, popups, shake } = fx.current
    particles.step()
    popups.step()
    shake.step()
    fx.current.frame += 1
    if (fx.current.banner > 0) fx.current.banner -= 1
    fx.current.debris = fx.current.debris.filter((d) => {
      d.x += d.vx
      d.y += d.vy
      d.a += d.spin
      d.life -= 1
      return d.life > 0
    })
    if (phaseRef.current !== 'playing') return
    const keys = input.current
    const state = stepAsteroids(
      game.current,
      {
        left: keys.down('left'),
        right: keys.down('right'),
        thrust: keys.down('thrust'),
        fire: keys.down('fire'),
        hyper: keys.take('hyper'),
      },
      rand.current,
    )
    game.current = state
    if (state.ship.thrust && fx.current.frame % 2 === 0) {
      const back = state.ship.a + Math.PI
      particles.burst(state.ship.x + Math.cos(back) * 8, state.ship.y + Math.sin(back) * 8, {
        color: [PAL.orange, PAL.yellow],
        count: 1,
        speed: 1.2,
        life: 14,
        size: 2,
        gravity: 0,
      })
    }
    for (const event of state.events) {
      if (event.type === 'fire') sfx('shoot')
      else if (event.type === 'rock') {
        const big = event.size === 3
        particles.burst(event.x, event.y, {
          color: [PAL.ink, PAL.dim, PAL.faint],
          count: big ? 22 : event.size === 2 ? 14 : 9,
          speed: big ? 3 : 2.4,
          gravity: 0,
          life: 34,
        })
        if (event.points) popups.add(event.x, event.y, `+${event.points}`, PAL.lime, 11)
        shake.add(big ? 3 : 1.5)
        sfx('boom', big ? 0.7 : event.size === 2 ? 1 : 1.35)
      } else if (event.type === 'ship') {
        shake.add(12)
        particles.burst(event.x, event.y, { color: [PAL.lime, PAL.orange, PAL.white], count: 40, speed: 4, gravity: 0 })
        for (let i = 0; i < 5; i += 1) {
          const dir = Math.random() * Math.PI * 2
          fx.current.debris.push({
            x: event.x,
            y: event.y,
            vx: Math.cos(dir) * (0.6 + Math.random() * 1.4),
            vy: Math.sin(dir) * (0.6 + Math.random() * 1.4),
            a: Math.random() * 6,
            spin: (Math.random() - 0.5) * 0.2,
            len: 6 + Math.random() * 8,
            life: 70 + Math.random() * 30,
          })
        }
        if (state.dead) {
          sfx('lose')
          setPhase('over')
        } else sfx('hurt')
      } else if (event.type === 'ufo') sfx('power', event.small ? 1.3 : 0.8)
      else if (event.type === 'ufo-fire') sfx('shoot', 0.6)
      else if (event.type === 'ufo-down') {
        particles.burst(event.x, event.y, {
          color: [PAL.pink, PAL.purple, PAL.white],
          count: 30,
          speed: 3.5,
          gravity: 0,
        })
        if (event.points) popups.add(event.x, event.y - 10, `+${event.points}`, PAL.pink, 14)
        shake.add(5)
        sfx('boom', 1.2)
      } else if (event.type === 'wave') {
        fx.current.banner = 110
        sfx('level')
      } else if (event.type === 'life') {
        popups.add(W / 2, H / 2 - 40, 'Extra ship', PAL.lime, 16)
        sfx('coin')
      } else if (event.type === 'hyper') {
        particles.burst(event.fromX, event.fromY, { color: [PAL.cyan, PAL.white], count: 16, speed: 2.4, gravity: 0 })
        particles.burst(event.x, event.y, { color: [PAL.cyan, PAL.white], count: 16, speed: 2.4, gravity: 0 })
        sfx('whoosh')
      } else if (event.type === 'respawn') sfx('start')
    }
    if (state.score !== hud.score || state.lives !== hud.lives || state.wave !== hud.wave)
      setHud({ score: state.score, lives: state.lives, wave: state.wave })
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const state = game.current
    const { particles, popups, shake, debris, frame, banner } = fx.current
    shake.apply(ctx)
    clear(ctx, W, H, 0, '#0d0f0a')
    const nebula = ctx.createRadialGradient(W * 0.7, H * 0.3, 10, W * 0.7, H * 0.3, W * 0.6)
    nebula.addColorStop(0, 'rgba(183,148,246,0.08)')
    nebula.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = nebula
    ctx.fillRect(0, 0, W, H)
    stars(ctx, W, H, 110)

    // Rocks: dark faces with a pale rim and a crater or two.
    for (const rock of state.rocks) {
      for (const [ox, oy] of wraps(rock.x, rock.y, rock.r)) {
        rockPath(ctx, rock, ox, oy)
        ctx.fillStyle = '#23261c'
        ctx.fill()
        ctx.strokeStyle = '#c9c6b4'
        ctx.lineWidth = 1.6
        ctx.lineJoin = 'round'
        ctx.stroke()
        ctx.fillStyle = 'rgba(0,0,0,0.3)'
        for (let i = 0; i < rock.size; i += 1) {
          const angle = rock.angle * 1.3 + i * 2.1
          const dist = rock.r * 0.38
          ctx.beginPath()
          ctx.arc(
            rock.x + ox + Math.cos(angle) * dist,
            rock.y + oy + Math.sin(angle) * dist,
            rock.r * 0.16,
            0,
            Math.PI * 2,
          )
          ctx.fill()
        }
      }
    }

    // Saucer.
    if (state.ufo) {
      const { x, y, small } = state.ufo
      const s = small ? 0.65 : 1
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(s, s)
      ctx.shadowColor = PAL.pink
      ctx.shadowBlur = 12
      ctx.fillStyle = '#3a2033'
      ctx.strokeStyle = PAL.pink
      ctx.lineWidth = 1.6 / s
      ctx.beginPath()
      ctx.ellipse(0, 2, 20, 7, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.ellipse(0, -3, 9, 7, 0, Math.PI, 0)
      ctx.fillStyle = 'rgba(103,232,249,0.5)'
      ctx.fill()
      ctx.stroke()
      ctx.restore()
      for (let i = -1; i <= 1; i += 1) {
        ctx.fillStyle = (frame >> 3) % 3 === i + 1 ? PAL.yellow : PAL.pink
        ctx.fillRect(x + i * 9 * s - 1.5, y + 1, 3, 3)
      }
    }

    // Bolts.
    for (const bolt of state.bolts) {
      ctx.save()
      ctx.shadowColor = bolt.enemy ? PAL.red : PAL.lime
      ctx.shadowBlur = 8
      ctx.fillStyle = bolt.enemy ? PAL.red : PAL.lime
      ctx.beginPath()
      ctx.arc(bolt.x, bolt.y, bolt.enemy ? 2.4 : 2, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    // Ship, flame, and shield.
    const ship = state.ship
    if (ship.alive && !(ship.inv > 0 && Math.floor(frame / 5) % 2 === 0 && ship.inv < 40)) {
      for (const [ox, oy] of wraps(ship.x, ship.y, 16)) {
        const x = ship.x + ox
        const y = ship.y + oy
        if (ship.thrust) {
          const flicker = 10 + Math.random() * 9
          const back = ship.a + Math.PI
          ctx.beginPath()
          ctx.moveTo(x + Math.cos(ship.a + 2.75) * 9, y + Math.sin(ship.a + 2.75) * 9)
          ctx.lineTo(x + Math.cos(back) * flicker, y + Math.sin(back) * flicker)
          ctx.lineTo(x + Math.cos(ship.a - 2.75) * 9, y + Math.sin(ship.a - 2.75) * 9)
          ctx.closePath()
          ctx.fillStyle = PAL.orange
          ctx.fill()
          ctx.beginPath()
          ctx.moveTo(x + Math.cos(ship.a + 2.9) * 6, y + Math.sin(ship.a + 2.9) * 6)
          ctx.lineTo(x + Math.cos(back) * flicker * 0.6, y + Math.sin(back) * flicker * 0.6)
          ctx.lineTo(x + Math.cos(ship.a - 2.9) * 6, y + Math.sin(ship.a - 2.9) * 6)
          ctx.closePath()
          ctx.fillStyle = PAL.yellow
          ctx.fill()
        }
        ctx.save()
        ctx.shadowColor = PAL.lime
        ctx.shadowBlur = 10
        shipPath(ctx, x, y, ship.a)
        ctx.fillStyle = '#2b3317'
        ctx.fill()
        ctx.strokeStyle = PAL.lime
        ctx.lineWidth = 1.8
        ctx.lineJoin = 'round'
        ctx.stroke()
        ctx.restore()
        circle(ctx, x + Math.cos(ship.a) * 4, y + Math.sin(ship.a) * 4, 2, PAL.cyan)
        if (ship.inv > 0) {
          ctx.strokeStyle = `rgba(103,232,249,${0.15 + 0.25 * (ship.inv / 120)})`
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.arc(x, y, 20 + Math.sin(frame / 6) * 1.5, 0, Math.PI * 2)
          ctx.stroke()
        }
      }
    }
    for (const d of debris) {
      ctx.globalAlpha = Math.min(1, d.life / 40)
      ctx.strokeStyle = PAL.lime
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(d.x - Math.cos(d.a) * d.len * 0.5, d.y - Math.sin(d.a) * d.len * 0.5)
      ctx.lineTo(d.x + Math.cos(d.a) * d.len * 0.5, d.y + Math.sin(d.a) * d.len * 0.5)
      ctx.stroke()
    }
    ctx.globalAlpha = 1

    particles.draw(ctx)
    popups.draw(ctx)

    // Spare ships.
    for (let i = 0; i < Math.min(8, state.lives - (ship.alive ? 1 : 0)); i += 1) {
      shipPath(ctx, 20 + i * 18, 22, -Math.PI / 2, 0.7)
      ctx.strokeStyle = PAL.limeDeep
      ctx.lineWidth = 1.4
      ctx.stroke()
    }
    if (ship.hyper > 0 && ship.alive) {
      ctx.fillStyle = 'rgba(103,232,249,0.25)'
      ctx.fillRect(W - 74, 18, 60 * (1 - ship.hyper / 90), 4)
      text(ctx, 'Hyperspace', W - 14, 32, { size: 9, color: PAL.faint, align: 'right' })
    }

    if (!ship.alive && !state.dead && phaseRef.current === 'playing' && !state.ship.respawn) {
      text(ctx, 'Waiting for a clear space…', W / 2, H / 2 + 40, { size: 13, color: PAL.dim, weight: 600 })
    }
    if (banner > 0) {
      ctx.globalAlpha = Math.min(1, banner / 30)
      text(ctx, `Wave ${state.wave}`, W / 2, H / 2 - 30, { size: 30, color: PAL.lime, weight: 800 })
      ctx.globalAlpha = 1
    }
    if (state.waveDelay > 0 && state.rocks.length === 0) {
      text(ctx, 'Field clear', W / 2, H / 2 - 30, { size: 22, color: PAL.ink, weight: 800 })
    }
    shake.restore(ctx)
  }

  const glow = useAfterglow(phase, 1600)
  useLoop(update, render, phase === 'playing' || glow)

  const begin = () => {
    rand.current = mulberry32((Date.now() % 1000000) + 1)
    game.current = freshAsteroids(rand.current)
    fx.current.particles.clear()
    fx.current.popups.clear()
    fx.current.debris = []
    fx.current.banner = 90
    setHud({ score: 0, lives: 3, wave: 1 })
    setPhase('playing')
  }

  return (
    <GameShell
      id="asteroids"
      title="Space Rocks"
      lede="Turn, thrust, and shoot the rocks apart before they hit you. Big rocks split in two. Watch for the saucer."
      phase={phase}
      score={hud.score}
      formatScore={(value) => showNumber(value)}
      hud={[
        { label: 'Score', value: showNumber(hud.score), tone: 'accent' },
        { label: 'Wave', value: hud.wave },
        { label: 'Ships', value: hud.lives, tone: hud.lives <= 1 ? 'danger' : undefined },
      ]}
      onStart={begin}
      onRestart={begin}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Large rocks are worth 20, medium 50, small 100, and the saucer 200 or 1,000. A new ship every 10,000 points.
          Hyperspace throws you somewhere random, so use it when cornered.
        </p>
      }
      help={[
        ['← →', 'turn (or A D)'],
        ['↑ or W', 'thrust'],
        ['Space', 'fire (hold to keep firing)'],
        ['↓ or Shift', 'hyperspace'],
      ]}
      message={`You reached wave ${hud.wave}.`}
      stageWidth={W}
      stageHeight={H}
      maxWidth={880}
      pad={
        <TouchPad>
          <div className="game-dpad is-row">
            <PadButton name="left" label="Turn left" input={input}>
              <ArrowLeft size={22} aria-hidden="true" />
            </PadButton>
            <PadButton name="right" label="Turn right" input={input}>
              <ArrowRight size={22} aria-hidden="true" />
            </PadButton>
            <PadButton name="thrust" label="Thrust" input={input}>
              <ArrowUp size={22} aria-hidden="true" />
            </PadButton>
          </div>
          <PadActions>
            <PadButton name="hyper" label="Jump" input={input} />
            <PadButton name="fire" label="Fire" input={input} />
          </PadActions>
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`Space Rocks. Score ${hud.score}, wave ${hud.wave}, ${hud.lives} ships.`}
      />
    </GameShell>
  )
}
