import { useRef, useState } from 'react'
import {
  BALL_R,
  BRK_H,
  BRK_W,
  bricksLeft,
  freshBreakout,
  PADDLE_H,
  PADDLE_Y,
  stepBreakout,
  type Breakout,
  type BrkControl,
  type PowerKind,
} from '../../lib/games/breakout'
import {
  circle,
  clear,
  DPad,
  fillRound,
  GameShell,
  PadActions,
  PadButton,
  PAL,
  Particles,
  pointerAt,
  Popups,
  sfx,
  Shake,
  text,
  TouchPad,
  useAfterglow,
  useCanvas,
  useInput,
  useLoop,
  type Phase,
  usePrompt,
} from './engine'
import { showNumber } from '../../lib/numberStyle'

const W = BRK_W
const H = BRK_H
const ROW_COLORS = [PAL.red, PAL.orange, PAL.yellow, PAL.lime, PAL.green, PAL.teal, PAL.blue, PAL.purple]
const POWER: Record<PowerKind, { color: string; label: string; name: string }> = {
  wide: { color: PAL.cyan, label: 'W', name: 'Wide paddle' },
  multi: { color: PAL.purple, label: 'M', name: 'Multi-ball' },
  slow: { color: PAL.yellow, label: 'S', name: 'Slow ball' },
  life: { color: PAL.red, label: '+', name: 'Extra life' },
}

export default function BreakoutTool() {
  const say = usePrompt()
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1 })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const game = useRef<Breakout>(freshBreakout())
  const pointer = useRef<number | null>(null)
  const launchTap = useRef(false)
  const fx = useRef({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    hits: new Map<string, number>(),
    trails: [] as { x: number; y: number }[][],
    frame: 0,
    banner: 0,
  })
  const { ref, get } = useCanvas(W, H)
  const input = useInput(undefined, phase === 'playing')

  const update = () => {
    const { particles, popups, shake, hits } = fx.current
    particles.step()
    popups.step()
    shake.step()
    fx.current.frame += 1
    if (fx.current.banner > 0) fx.current.banner -= 1
    for (const [key, value] of hits) {
      if (value <= 1) hits.delete(key)
      else hits.set(key, value - 1)
    }
    if (phaseRef.current !== 'playing') return
    const keys = input.current
    const held = keys.latest(['left', 'right'])
    let control: BrkControl = { dir: 0 }
    if (held) {
      pointer.current = null
      control = { dir: held === 'left' ? -1 : 1 }
    } else if (pointer.current !== null) control = { to: pointer.current }
    const launch = keys.take('action') || keys.take('up') || launchTap.current
    launchTap.current = false
    const before = game.current
    const state = stepBreakout(before, control, launch)
    game.current = state

    const trails = fx.current.trails
    trails.length = state.balls.length
    state.balls.forEach((ball, index) => {
      const trail = (trails[index] ??= [])
      if (state.stuck) trail.length = 0
      else {
        trail.push({ x: ball.x, y: ball.y })
        if (trail.length > 8) trail.shift()
      }
    })

    let bricked = 0
    for (const event of state.events) {
      if (event.type === 'brick') {
        const color = ROW_COLORS[event.row % ROW_COLORS.length]
        hits.set(`${Math.round(event.x)},${Math.round(event.y)}`, 8)
        if (event.broken) {
          particles.burst(event.x, event.y, { color: [color, PAL.white], count: 12, speed: 2.8, gravity: 0.14 })
          popups.add(event.x, event.y, `+${event.points}`, color, 11)
          shake.add(1.2)
        } else particles.burst(event.x, event.y, { color: PAL.dim, count: 5, speed: 1.6, gravity: 0.1, life: 16 })
        sfx(event.broken ? 'hit' : 'tick', 0.9 + bricked * 0.06 + (7 - event.row) * 0.03)
        bricked += 1
      } else if (event.type === 'paddle') sfx('bounce')
      else if (event.type === 'wall') sfx('tick', 0.7)
      else if (event.type === 'launch') sfx('jump')
      else if (event.type === 'drop') sfx('blip', 1.3)
      else if (event.type === 'power') {
        const info = POWER[event.kind]
        particles.burst(event.x, PADDLE_Y, { color: [info.color, PAL.white], count: 18, speed: 3 })
        popups.add(event.x, PADDLE_Y - 24, info.name, info.color, 13)
        sfx('power')
      } else if (event.type === 'miss') {
        shake.add(9)
        particles.burst(before.balls[0]?.x ?? W / 2, H - 4, { color: [PAL.red, PAL.orange], count: 26, speed: 4 })
        if (state.lost) {
          sfx('lose')
          setPhase('over')
        } else {
          sfx('hurt')
          popups.add(W / 2, H / 2 + 40, state.lives === 1 ? 'Last ball' : `${state.lives} balls left`, PAL.red, 16)
        }
      } else if (event.type === 'clear') {
        sfx('level')
        fx.current.banner = 120
        particles.burst(W / 2, H / 2, { color: ROW_COLORS, count: 60, speed: 6, gravity: 0.08 })
        popups.add(W / 2, H / 2 + 50, `Level bonus +${250 * before.level}`, PAL.yellow, 14)
      }
    }
    if (state.score !== hud.score || state.lives !== hud.lives || state.level !== hud.level)
      setHud({ score: state.score, lives: state.lives, level: state.level })
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const state = game.current
    const { particles, popups, shake, hits, trails, frame, banner } = fx.current
    shake.apply(ctx)
    clear(ctx, W, H, 24)
    const glow = ctx.createLinearGradient(0, 0, 0, H)
    glow.addColorStop(0, 'rgba(96,165,250,0.06)')
    glow.addColorStop(1, 'rgba(201,241,80,0.05)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, W, H)

    // Bricks.
    for (const brick of state.bricks) {
      if (brick.hp <= 0) continue
      const color = ROW_COLORS[brick.row % ROW_COLORS.length]
      const flash = hits.get(`${Math.round(brick.x + brick.w / 2)},${Math.round(brick.y + brick.h / 2)}`) ?? 0
      const tough = brick.max > 1
      fillRound(ctx, brick.x, brick.y, brick.w, brick.h, 4, tough ? '#b9bcae' : color)
      if (tough) {
        ctx.fillStyle = color
        ctx.globalAlpha = 0.55
        ctx.fillRect(brick.x + 3, brick.y + 3, brick.w - 6, brick.h - 6)
        ctx.globalAlpha = 1
        for (let i = 0; i < brick.hp - 1; i += 1) circle(ctx, brick.x + 8 + i * 7, brick.y + brick.h / 2, 2, PAL.white)
        if (brick.hp < brick.max) {
          ctx.strokeStyle = 'rgba(18,20,14,0.7)'
          ctx.lineWidth = 1.2
          ctx.beginPath()
          ctx.moveTo(brick.x + brick.w * 0.55, brick.y + 1)
          ctx.lineTo(brick.x + brick.w * 0.48, brick.y + brick.h * 0.5)
          ctx.lineTo(brick.x + brick.w * 0.62, brick.y + brick.h - 1)
          ctx.stroke()
        }
      }
      ctx.fillStyle = 'rgba(255,255,255,0.3)'
      ctx.fillRect(brick.x + 3, brick.y + 2, brick.w - 6, 3)
      ctx.fillStyle = 'rgba(0,0,0,0.18)'
      ctx.fillRect(brick.x + 3, brick.y + brick.h - 4, brick.w - 6, 2)
      if (flash) {
        ctx.globalAlpha = flash / 8
        fillRound(ctx, brick.x, brick.y, brick.w, brick.h, 4, PAL.white)
        ctx.globalAlpha = 1
      }
    }

    // Power-up capsules.
    for (const drop of state.drops) {
      const info = POWER[drop.kind]
      ctx.save()
      ctx.shadowColor = info.color
      ctx.shadowBlur = 10
      fillRound(ctx, drop.x - 15, drop.y - 8, 30, 16, 8, info.color)
      ctx.restore()
      ctx.fillStyle = 'rgba(255,255,255,0.35)'
      ctx.fillRect(drop.x - 10, drop.y - 6, 20, 3)
      text(ctx, info.label, drop.x, drop.y + 1, { size: 11, color: PAL.bg, weight: 800 })
    }

    // Paddle.
    const px = state.paddle.x - state.paddle.w / 2
    ctx.save()
    ctx.shadowColor = state.wide ? PAL.cyan : PAL.lime
    ctx.shadowBlur = 14
    fillRound(ctx, px, PADDLE_Y, state.paddle.w, PADDLE_H, 6, PAL.lime)
    ctx.restore()
    fillRound(ctx, px, PADDLE_Y, 12, PADDLE_H, 6, state.wide ? PAL.cyan : PAL.limeDeep)
    fillRound(ctx, px + state.paddle.w - 12, PADDLE_Y, 12, PADDLE_H, 6, state.wide ? PAL.cyan : PAL.limeDeep)
    ctx.fillStyle = 'rgba(255,255,255,0.45)'
    ctx.fillRect(px + 12, PADDLE_Y + 2, state.paddle.w - 24, 2)

    // Balls.
    state.balls.forEach((ball, index) => {
      const trail = trails[index] ?? []
      trail.forEach((point, i) => {
        ctx.globalAlpha = (i / trail.length) * 0.3
        circle(ctx, point.x, point.y, BALL_R * (0.5 + (i / trail.length) * 0.5), state.slow ? PAL.yellow : PAL.ink)
      })
      ctx.globalAlpha = 1
      ctx.save()
      ctx.shadowColor = 'rgba(255,255,255,0.7)'
      ctx.shadowBlur = 10
      circle(ctx, ball.x, ball.y, BALL_R, state.slow ? PAL.yellow : PAL.white)
      ctx.restore()
    })

    // Lives and level along the bottom.
    for (let i = 0; i < state.lives - 1; i += 1) fillRound(ctx, 14 + i * 26, H - 18, 20, 6, 3, PAL.limeDeep)
    text(ctx, `Level ${state.level}`, W - 14, H - 15, { size: 11, color: PAL.faint, align: 'right' })
    if (state.wide || state.slow) {
      const label = [state.wide ? 'Wide' : '', state.slow ? 'Slow' : ''].filter(Boolean).join(' · ')
      text(ctx, label, W / 2, H - 15, { size: 11, color: PAL.cyan })
    }

    if (state.stuck && phaseRef.current === 'playing') {
      const pulse = 0.55 + 0.45 * Math.abs(Math.sin(frame / 22))
      ctx.globalAlpha = pulse
      text(
        ctx,
        say(
          ['Tap to launch', 'छोड़ने के लिए टैप करें'],
          ['Click or press Space to launch', 'छोड़ने के लिए क्लिक करें या Space दबाएँ'],
        ),
        W / 2,
        PADDLE_Y - 60,
        { size: 13, color: PAL.ink, weight: 600 },
      )
      ctx.globalAlpha = 1
    }
    if (banner > 0) {
      ctx.globalAlpha = Math.min(1, banner / 30)
      text(ctx, `Level ${state.level}`, W / 2, H / 2, { size: 34, color: PAL.lime, weight: 800 })
      text(ctx, `${bricksLeft(state)} bricks`, W / 2, H / 2 + 28, { size: 13, color: PAL.dim })
      ctx.globalAlpha = 1
    }

    particles.draw(ctx)
    popups.draw(ctx)
    shake.restore(ctx)
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const begin = () => {
    game.current = freshBreakout()
    fx.current.particles.clear()
    fx.current.popups.clear()
    fx.current.banner = 90
    pointer.current = null
    setHud({ score: 0, lives: 3, level: 1 })
    setPhase('playing')
  }

  return (
    <GameShell
      id="breakout"
      title="Brick Breaker"
      lede="Bounce the ball off your paddle to clear every brick. Where the ball meets the paddle sets its angle."
      phase={phase}
      score={hud.score}
      formatScore={(value) => showNumber(value)}
      hud={[
        { label: 'Score', value: showNumber(hud.score), tone: 'accent' },
        { label: 'Level', value: hud.level },
        { label: 'Balls', value: hud.lives, tone: hud.lives <= 1 ? 'danger' : undefined },
      ]}
      onStart={begin}
      onRestart={begin}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Hit the ball near the paddle’s edge to send it out at a steep angle. Silver bricks take more than one hit.
          Catch falling capsules for a wide paddle, extra balls, a slower ball, or an extra life.
        </p>
      }
      help={[
        ['Mouse or drag', 'move the paddle'],
        ['← →', 'move (or A D)'],
        ['Space', 'launch the ball'],
      ]}
      message={`You reached level ${hud.level}.`}
      stageWidth={W}
      stageHeight={H}
      maxWidth={600}
      pad={
        <TouchPad>
          <DPad input={input} dirs={['left', 'right']} />
          <PadActions>
            <PadButton name="action" label="Launch" input={input} />
          </PadActions>
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`Brick Breaker. Score ${hud.score}, level ${hud.level}, ${hud.lives} balls left.`}
        onPointerDown={(event) => {
          if (event.pointerType !== 'mouse') event.currentTarget.setPointerCapture?.(event.pointerId)
          pointer.current = pointerAt(event, event.currentTarget, W, H).x
          if (phaseRef.current === 'playing') launchTap.current = true
        }}
        onPointerMove={(event) => {
          if (event.pointerType !== 'mouse' && event.buttons === 0) return
          pointer.current = pointerAt(event, event.currentTarget, W, H).x
        }}
      />
    </GameShell>
  )
}
