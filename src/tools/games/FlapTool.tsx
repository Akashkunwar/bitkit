import { useRef, useState } from 'react'
import {
  BIRD_R,
  BIRD_X,
  FLAP_H,
  FLAP_W,
  freshFlap,
  GROUND_Y,
  medalFor,
  PIPE_W,
  stepFlap,
  type Flap,
} from '../../lib/games/flap'
import {
  clear,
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
  useInput,
  useLoop,
  type Phase,
  usePrompt,
} from './engine'

const W = FLAP_W
const H = FLAP_H

const KEYS: Record<string, string> = {
  ' ': 'flap',
  ArrowUp: 'flap',
  w: 'flap',
  W: 'flap',
}

const MEDAL_COLORS = { bronze: '#d08a4c', silver: '#cfd3d6', gold: PAL.yellow, platinum: PAL.cyan } as const

/** A wavy silhouette band, repeated every `period` pixels, scrolled by `offset`. */
function hills(
  ctx: CanvasRenderingContext2D,
  base: number,
  amp: number,
  period: number,
  offset: number,
  color: string,
  seed: number,
) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, H)
  for (let x = 0; x <= W + 8; x += 8) {
    const t = (x + offset) / period
    const y = base - Math.abs(Math.sin(t * Math.PI + seed)) * amp - Math.sin(t * 2.7 + seed * 3) * amp * 0.25
    ctx.lineTo(x, y)
  }
  ctx.lineTo(W, H)
  ctx.closePath()
  ctx.fill()
}

function skyline(ctx: CanvasRenderingContext2D, offset: number) {
  const period = 360
  const start = -((offset % period) + period) % period
  for (let tile = start; tile < W; tile += period) {
    let x = tile
    let i = 0
    while (x < tile + period) {
      const w = 22 + ((i * 37) % 26)
      const h = 40 + ((i * 53) % 70)
      ctx.fillStyle = '#1d2619'
      ctx.fillRect(x, GROUND_Y - 30 - h, w - 3, h + 30)
      ctx.fillStyle = 'rgba(255,213,74,0.22)'
      for (let wy = GROUND_Y - 24 - h; wy < GROUND_Y - 40; wy += 9) {
        for (let wx = x + 4; wx < x + w - 7; wx += 6) if ((wx * 3 + wy + i) % 7 < 2) ctx.fillRect(wx, wy, 2, 3)
      }
      x += w
      i += 1
    }
  }
}

/** A stone tower, or the one hanging above it, with a carved cap at the open end. */
function tower(ctx: CanvasRenderingContext2D, x: number, top: number, bottom: number, capAtBottom: boolean) {
  const body = ctx.createLinearGradient(x, 0, x + PIPE_W, 0)
  body.addColorStop(0, '#5d5a72')
  body.addColorStop(0.4, '#8c88a6')
  body.addColorStop(1, '#4a475c')
  ctx.fillStyle = body
  ctx.fillRect(x + 5, top, PIPE_W - 10, bottom - top)
  // Courses of stone, measured from the open end so they stay put.
  ctx.fillStyle = 'rgba(24,22,36,0.38)'
  const from = capAtBottom ? bottom - 20 : top + 20
  const step = capAtBottom ? -16 : 16
  for (let i = 0, y = from; capAtBottom ? y > top : y < bottom; i += 1, y += step) {
    ctx.fillRect(x + 5, y, PIPE_W - 10, 1.5)
    const seam = x + PIPE_W * (i % 2 ? 0.36 : 0.62)
    ctx.fillRect(seam, step > 0 ? y : y + step, 1.5, 16)
  }
  const capY = capAtBottom ? bottom - 20 : top
  ctx.fillStyle = '#a7a2c4'
  ctx.fillRect(x, capY, PIPE_W, 20)
  ctx.fillStyle = 'rgba(24,22,36,0.45)'
  for (let i = 0; i < 4; i += 1) ctx.fillRect(x + 5 + (i * (PIPE_W - 10)) / 4, capY + 6, (PIPE_W - 10) / 4 - 4, 8)
}

/** A small bat, seen from the side. */
function bat(ctx: CanvasRenderingContext2D, y: number, angle: number, wing: number, hurt: boolean) {
  const fur = hurt ? '#8a6f9e' : '#a884dd'
  const dark = '#5b3f8c'
  ctx.save()
  ctx.translate(BIRD_X, y)
  ctx.rotate(angle)
  const membrane = (lift: number, color: string) => {
    ctx.save()
    ctx.translate(-2, -1)
    ctx.rotate(lift)
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(6, 0)
    ctx.quadraticCurveTo(-4, -17, -22, -13)
    ctx.quadraticCurveTo(-19, -7, -22, -2)
    ctx.quadraticCurveTo(-16, -4, -13, 2)
    ctx.quadraticCurveTo(-8, -2, -4, 5)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
  membrane(wing + 0.35, dark)
  // Ears, then the round body.
  ctx.fillStyle = dark
  for (const at of [1, 9]) {
    ctx.beginPath()
    ctx.moveTo(at - 4, -BIRD_R + 5)
    ctx.lineTo(at + 1, -BIRD_R - 6)
    ctx.lineTo(at + 5, -BIRD_R + 6)
    ctx.fill()
  }
  ctx.fillStyle = fur
  ctx.beginPath()
  ctx.ellipse(1, 0, BIRD_R + 1, BIRD_R, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.25)'
  ctx.beginPath()
  ctx.ellipse(3, 5, BIRD_R - 5, BIRD_R - 8, 0, 0, Math.PI * 2)
  ctx.fill()
  membrane(wing, '#7a59b5')
  // Face: one bright eye, a smile, and a fang.
  ctx.strokeStyle = '#22163a'
  ctx.lineWidth = 1.7
  ctx.fillStyle = PAL.yellow
  if (hurt) {
    ctx.beginPath()
    ctx.moveTo(5, -6)
    ctx.lineTo(10, -1)
    ctx.moveTo(10, -6)
    ctx.lineTo(5, -1)
    ctx.stroke()
  } else {
    ctx.beginPath()
    ctx.arc(8, -3, 3.8, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#22163a'
    ctx.beginPath()
    ctx.arc(9.2, -3, 1.8, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.beginPath()
  ctx.arc(8, 2.5, 4, 0.2, Math.PI * 0.8)
  ctx.stroke()
  ctx.fillStyle = PAL.white
  ctx.beginPath()
  ctx.moveTo(8, 6)
  ctx.lineTo(9.4, 9.4)
  ctx.lineTo(10.8, 5.6)
  ctx.fill()
  ctx.restore()
}

export default function FlapTool() {
  const say = usePrompt()
  const [phase, setPhase] = useState<Phase>('ready')
  const [score, setScore] = useState(0)
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const game = useRef<Flap>(freshFlap())
  const tapped = useRef(false)
  const fx = useRef({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    flash: new StageFlash(),
    pop: 0,
  })
  const { ref, get } = useCanvas(W, H)
  const input = useInput(KEYS, phase === 'playing')

  const update = () => {
    const { particles, popups, shake } = fx.current
    particles.step()
    popups.step()
    shake.step()
    fx.current.flash.step()
    if (fx.current.pop > 0) fx.current.pop -= 1
    if (phaseRef.current !== 'playing') return
    const flap = input.current.take('flap') || tapped.current
    tapped.current = false
    const state = stepFlap(game.current, flap)
    game.current = state
    for (const event of state.events) {
      if (event === 'flap') {
        sfx('jump', 1.1)
        particles.burst(BIRD_X - 12, state.y + 6, {
          color: ['#fff8dc', PAL.dim],
          count: 3,
          speed: 1.2,
          life: 14,
          gravity: 0,
        })
      } else if (event === 'score') {
        sfx('coin')
        fx.current.pop = 12
        popups.add(BIRD_X + 30, state.y - 24, '+1', PAL.lime, 14)
        setScore(state.score)
      } else if (event === 'hit') {
        fx.current.flash.add(10)
        shake.add(9)
        sfx('hit')
        particles.burst(BIRD_X, state.y, { color: [PAL.yellow, PAL.white, PAL.orange], count: 16, speed: 3 })
      } else if (event === 'ground') {
        sfx('lose')
        shake.add(5)
        particles.burst(BIRD_X, GROUND_Y - 4, { color: ['#8a7a52', PAL.lime], count: 14, speed: 2.4 })
      }
    }
    if (state.dead) setPhase('over')
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const state = game.current
    const { particles, popups, shake, flash, pop } = fx.current
    shake.apply(ctx)
    clear(ctx, W, H, 0, '#0f130d')
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y)
    sky.addColorStop(0, '#0f1418')
    sky.addColorStop(0.7, '#1a2420')
    sky.addColorStop(1, '#2a3321')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, W, GROUND_Y)
    // Stars and a moon drift slowest.
    let seed = 7
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 50; i += 1) {
      const x = (((rand() * W * 2 - state.scroll * 0.04) % W) + W) % W
      const y = rand() * GROUND_Y * 0.6
      ctx.fillStyle = `rgba(244,241,228,${0.2 + rand() * 0.5})`
      ctx.fillRect(x, y, rand() < 0.15 ? 2 : 1, rand() < 0.15 ? 2 : 1)
    }
    const moonX = W - 80 - ((state.scroll * 0.02) % (W + 120))
    ctx.fillStyle = 'rgba(244,241,228,0.85)'
    ctx.beginPath()
    ctx.arc(moonX < -60 ? moonX + W + 120 : moonX, 90, 22, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(15,20,24,0.9)'
    ctx.beginPath()
    ctx.arc((moonX < -60 ? moonX + W + 120 : moonX) + 9, 84, 19, 0, Math.PI * 2)
    ctx.fill()

    hills(ctx, GROUND_Y - 70, 50, 260, state.scroll * 0.15, '#17201a', 0.6)
    skyline(ctx, state.scroll * 0.3)
    hills(ctx, GROUND_Y + 4, 26, 120, state.scroll * 0.6, '#24331d', 1.8)

    for (const p of state.pipes) {
      tower(ctx, p.x, -4, p.gap, true)
      tower(ctx, p.x, p.gap + p.size, GROUND_Y + 2, false)
    }

    // Ground: a cobbled street under a kerb, scrolling with the towers.
    ctx.fillStyle = '#23222e'
    ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y)
    ctx.fillStyle = '#6d6a86'
    ctx.fillRect(0, GROUND_Y, W, 7)
    ctx.fillStyle = 'rgba(255,255,255,0.05)'
    for (let row = 0; row * 15 + GROUND_Y + 12 < H; row += 1) {
      const shift = (state.scroll + (row % 2) * 15) % 30
      for (let x = -shift - 30; x < W + 30; x += 30) {
        ctx.beginPath()
        ctx.ellipse(x + 13, GROUND_Y + 19 + row * 15, 12, 5.5, 0, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Bat: nose up after a flap, tipping into a dive as it falls.
    const angle = state.started ? Math.max(-0.45, Math.min(1.45, state.vy * 0.085)) : 0
    const wing = state.hit ? 0.4 : Math.sin(state.frame / (state.started && state.vy < 0 ? 2 : 4)) * 0.6
    bat(ctx, state.y, angle, wing, state.hit)

    particles.draw(ctx)
    popups.draw(ctx)

    // Score, big and outlined, in the sky.
    if (phaseRef.current !== 'ready' && state.started) {
      const size = 46 + pop * 0.8
      ctx.lineWidth = 6
      ctx.strokeStyle = 'rgba(18,20,14,0.85)'
      ctx.font = `800 ${size}px 'Inter Variable', Inter, system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.strokeText(String(state.score), W / 2, 70)
      text(ctx, String(state.score), W / 2, 70, { size, color: PAL.white, weight: 800 })
    }
    if (!state.started && phaseRef.current === 'playing') {
      text(ctx, 'Get ready', W / 2, H * 0.24, { size: 28, color: PAL.lime, weight: 800 })
      text(
        ctx,
        say(
          ['Tap to flap', 'उड़ने के लिए टैप करें'],
          ['Click or press Space to flap', 'उड़ने के लिए क्लिक करें या Space दबाएँ'],
        ),
        W / 2,
        H * 0.24 + 34,
        { size: 13, color: PAL.ink, weight: 600 },
      )
      ctx.strokeStyle = 'rgba(244,241,228,0.6)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(BIRD_X, state.y, 30 + Math.sin(state.frame / 6) * 3, 0, Math.PI * 2)
      ctx.stroke()
    }
    flash.draw(ctx, W, H, '255,255,255', 0.7)
    shake.restore(ctx)
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const begin = () => {
    game.current = freshFlap()
    tapped.current = false
    fx.current.particles.clear()
    fx.current.popups.clear()
    setScore(0)
    setPhase('playing')
  }

  const medal = medalFor(score)

  return (
    <GameShell
      id="flap"
      title="Sky Flap"
      lede="Flap through the gaps between the stone towers. Each pair you pass is a point; touch anything and it’s over."
      phase={phase}
      score={score}
      hud={[
        { label: 'Score', value: score, tone: 'accent' },
        {
          label: 'Medal',
          value: medal ? medal[0].toUpperCase() + medal.slice(1) : '—',
          tone: medal ? undefined : 'muted',
        },
      ]}
      onStart={begin}
      onRestart={begin}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Each flap gives a short hop; let gravity do the rest. Medals at 10 (bronze), 20 (silver), 30 (gold), and 40
          towers (platinum).
        </p>
      }
      help={[
        ['Space or ↑', 'flap'],
        ['Click or tap', 'flap'],
      ]}
      message={
        medal ? (
          <span className="arcade-medal-line">
            <span className="arcade-medal" style={{ background: MEDAL_COLORS[medal] }} aria-hidden="true" />
            {medal[0].toUpperCase() + medal.slice(1)} medal for {score} towers.
          </span>
        ) : (
          `${score} ${score === 1 ? 'tower' : 'towers'}. ${10 - score} more for a bronze medal.`
        )
      }
      stageWidth={W}
      stageHeight={H}
      maxWidth={520}
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`Sky Flap. Score ${score}.`}
        onPointerDown={(event) => {
          event.preventDefault()
          if (phaseRef.current === 'playing') tapped.current = true
        }}
      />
    </GameShell>
  )
}
