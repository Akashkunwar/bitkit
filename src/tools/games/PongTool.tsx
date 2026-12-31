import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Segmented } from '../../components/Segmented'
import {
  BALL_R,
  freshPong,
  PADDLE_GAP,
  PADDLE_W,
  PONG_H,
  PONG_W,
  stepPong,
  type PongControl,
  type PongLevel,
  type PongState,
} from '../../lib/games/pong'
import {
  askFirst,
  circle,
  clear,
  fillRound,
  GameShell,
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
  useRecord,
  useSetting,
  type Phase,
} from './engine'

const W = PONG_W
const H = PONG_H

type Mode = '1p' | '2p'
type Target = '5' | '7' | '11'

const ONE_KEYS: Record<string, string> = {
  ArrowUp: 'lup',
  ArrowDown: 'ldown',
  w: 'lup',
  W: 'lup',
  s: 'ldown',
  S: 'ldown',
}
const TWO_KEYS: Record<string, string> = {
  w: 'lup',
  W: 'lup',
  s: 'ldown',
  S: 'ldown',
  ArrowUp: 'rup',
  ArrowDown: 'rdown',
}

const LEFT_COLOR = PAL.lime
const RIGHT_COLOR = PAL.pink

export default function PongTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const [mode, setMode] = useSetting<Mode>('pong', 'mode', '1p')
  const [level, setLevel] = useSetting<PongLevel>('pong', 'level', 'normal')
  const [target, setTarget] = useSetting<Target>('pong', 'target', '7')
  const { record, add } = useRecord('pong')
  const [hud, setHud] = useState({ left: 0, right: 0, rally: 0 })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const game = useRef<PongState>(freshPong())
  const pointers = useRef<{ left: number | null; right: number | null; ids: Map<number, 'left' | 'right'> }>({
    left: null,
    right: null,
    ids: new Map(),
  })
  const fx = useRef({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    trail: [] as { x: number; y: number }[],
    flash: [0, 0],
    frame: 0,
  })
  const { ref, get } = useCanvas(W, H)
  const input = useInput(mode === '2p' ? TWO_KEYS : ONE_KEYS, phase === 'playing')
  const goal = Number(target)
  const two = mode === '2p'

  const control = (up: string, down: string, side: 'left' | 'right'): PongControl => {
    const keys = input.current
    const held = keys.latest([up, down])
    if (held) {
      pointers.current[side] = null
      return { dir: held === up ? -1 : 1 }
    }
    const to = pointers.current[side]
    return to === null ? { dir: 0 } : { to }
  }

  const update = () => {
    const { particles, popups, shake, flash } = fx.current
    particles.step()
    popups.step()
    shake.step()
    fx.current.frame += 1
    flash[0] = Math.max(0, flash[0] - 1)
    flash[1] = Math.max(0, flash[1] - 1)
    if (phaseRef.current !== 'playing') return
    const before = game.current
    const left = control('lup', 'ldown', 'left')
    const right = two ? control('rup', 'rdown', 'right') : null
    const state = stepPong(before, left, right, level)
    game.current = state
    const trail = fx.current.trail
    if (state.serve === 0) {
      trail.push({ x: state.ball.x, y: state.ball.y })
      if (trail.length > 10) trail.shift()
    } else trail.length = 0

    for (const event of state.events) {
      if (event === 'paddle') {
        const side = state.lastHit ?? 0
        flash[side] = 10
        const x = side === 0 ? PADDLE_GAP + PADDLE_W : W - PADDLE_GAP - PADDLE_W
        particles.burst(x, state.ball.y, {
          color: [side === 0 ? LEFT_COLOR : RIGHT_COLOR, PAL.white],
          count: 10,
          speed: 2.6,
          gravity: 0,
          life: 20,
        })
        const speed = Math.hypot(state.ball.vx, state.ball.vy)
        sfx('bounce', 0.9 + speed / 30)
        if (speed > 10) shake.add(2)
      } else if (event === 'wall') {
        sfx('tick')
        particles.burst(state.ball.x, state.ball.y < H / 2 ? 0 : H, {
          color: PAL.dim,
          count: 5,
          speed: 1.4,
          gravity: 0,
          life: 14,
        })
      } else if (event === 'serve') sfx('blip')
      else if (event === 'point') {
        const scorer = state.score[0] > before.score[0] ? 0 : 1
        const exitX = scorer === 0 ? W - 6 : 6
        particles.burst(exitX, before.ball.y, {
          color: [scorer === 0 ? LEFT_COLOR : RIGHT_COLOR, PAL.yellow, PAL.white],
          count: 34,
          speed: 4.5,
          gravity: 0,
        })
        shake.add(7)
        const label = two
          ? scorer === 0
            ? 'Point left'
            : 'Point right'
          : scorer === 0
            ? 'Your point'
            : 'Computer scores'
        popups.add(W / 2, H / 2 - 40, label, scorer === 0 ? LEFT_COLOR : RIGHT_COLOR, 18)
        if (before.rally >= 6) popups.add(W / 2, H / 2 - 16, `${before.rally}-hit rally`, PAL.dim, 12)
        const finished = state.score[scorer] >= goal
        if (finished) {
          if (two) {
            sfx('win')
            setPhase('won')
          } else if (scorer === 0) {
            sfx('win')
            add('win')
            setPhase('won')
          } else {
            sfx('lose')
            add('loss')
            setPhase('over')
          }
        } else sfx(two || scorer === 0 ? 'score' : 'hurt')
      }
    }
    if (state.score[0] !== hud.left || state.score[1] !== hud.right || state.rally !== hud.rally)
      setHud({ left: state.score[0], right: state.score[1], rally: state.rally })
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const state = game.current
    const { particles, popups, shake, trail, flash, frame } = fx.current
    shake.apply(ctx)
    clear(ctx, W, H)
    // Court: a soft vignette, side lines and a dashed net.
    const gradient = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.7)
    gradient.addColorStop(0, 'rgba(201,241,80,0.04)')
    gradient.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = 'rgba(255,255,255,0.08)'
    ctx.fillRect(0, 0, W, 3)
    ctx.fillRect(0, H - 3, W, 3)
    for (let y = 10; y < H; y += 22) fillRound(ctx, W / 2 - 2, y, 4, 12, 2, 'rgba(244,241,228,0.14)')

    // Big score digits behind the play.
    text(ctx, String(state.score[0]), W / 2 - 70, 58, { size: 64, color: 'rgba(201,241,80,0.22)', weight: 800 })
    text(ctx, String(state.score[1]), W / 2 + 70, 58, { size: 64, color: 'rgba(244,114,182,0.22)', weight: 800 })
    const matchPoint = Math.max(state.score[0], state.score[1]) === goal - 1 && phaseRef.current === 'playing'
    if (matchPoint) text(ctx, 'Match point', W / 2, 104, { size: 11, color: PAL.yellow, weight: 700 })

    // Paddles.
    const paddle = (x: number, y: number, color: string, glow: number) => {
      ctx.save()
      ctx.shadowColor = color
      ctx.shadowBlur = 8 + glow * 1.6
      fillRound(ctx, x, y, PADDLE_W, state.paddle, 6, color)
      ctx.restore()
      ctx.fillStyle = 'rgba(255,255,255,0.35)'
      ctx.fillRect(x + 3, y + 6, 2, state.paddle - 12)
      if (glow) {
        ctx.globalAlpha = glow / 10
        fillRound(ctx, x, y, PADDLE_W, state.paddle, 6, PAL.white)
        ctx.globalAlpha = 1
      }
    }
    paddle(PADDLE_GAP, state.left.y, LEFT_COLOR, flash[0])
    paddle(W - PADDLE_GAP - PADDLE_W, state.right.y, RIGHT_COLOR, flash[1])

    // Ball with a fading trail.
    trail.forEach((point, index) => {
      ctx.globalAlpha = (index / trail.length) * 0.35
      circle(ctx, point.x, point.y, BALL_R * (0.4 + (index / trail.length) * 0.6), PAL.ink)
    })
    ctx.globalAlpha = 1
    const serving = state.serve > 0 && phaseRef.current === 'playing'
    const blink = serving ? 0.45 + 0.55 * Math.abs(Math.sin(frame / 8)) : 1
    ctx.globalAlpha = blink
    ctx.save()
    ctx.shadowColor = 'rgba(255,255,255,0.6)'
    ctx.shadowBlur = 12
    circle(ctx, state.ball.x, state.ball.y, BALL_R, PAL.white)
    ctx.restore()
    // A seam that turns with the spin.
    ctx.strokeStyle = 'rgba(18,20,14,0.35)'
    ctx.lineWidth = 1.5
    const turn = frame * state.ball.spin * 4
    ctx.beginPath()
    ctx.arc(state.ball.x, state.ball.y, BALL_R - 2.5, turn, turn + Math.PI * 0.9)
    ctx.stroke()
    ctx.globalAlpha = 1

    if (serving) {
      const count = Math.min(3, Math.ceil(state.serve / 20))
      text(ctx, String(count), W / 2, H / 2 + 64, { size: 28, color: PAL.ink, weight: 800 })
      const dir = state.toward === 0 ? -1 : 1
      const ax = W / 2 + dir * 40
      ctx.fillStyle = 'rgba(244,241,228,0.5)'
      ctx.beginPath()
      ctx.moveTo(ax + dir * 10, H / 2 + 64)
      ctx.lineTo(ax - dir * 2, H / 2 + 56)
      ctx.lineTo(ax - dir * 2, H / 2 + 72)
      ctx.closePath()
      ctx.fill()
    }

    text(ctx, two ? 'W · S' : 'You', PADDLE_GAP + 2, H - 16, { size: 10, color: PAL.faint, align: 'left' })
    text(ctx, two ? '↑ · ↓' : 'Computer', W - PADDLE_GAP - 2, H - 16, { size: 10, color: PAL.faint, align: 'right' })

    particles.draw(ctx)
    popups.draw(ctx)
    shake.restore(ctx)
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const begin = () => {
    game.current = freshPong(Math.random() < 0.5 ? 0 : 1)
    fx.current.particles.clear()
    fx.current.popups.clear()
    fx.current.trail = []
    pointers.current.left = null
    pointers.current.right = null
    setHud({ left: 0, right: 0, rally: 0 })
    setPhase('playing')
  }

  const aim = (event: ReactPointerEvent<HTMLCanvasElement>, pressed: boolean) => {
    const canvas = event.currentTarget
    const point = pointerAt(event, canvas, W, H)
    const store = pointers.current
    let side = store.ids.get(event.pointerId)
    if (!side) {
      if (event.pointerType !== 'mouse' && !pressed) return
      side = two && point.x > W / 2 ? 'right' : 'left'
      if (event.pointerType !== 'mouse') store.ids.set(event.pointerId, side)
    }
    store[side] = point.y
  }

  const release = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    pointers.current.ids.delete(event.pointerId)
  }

  const [l, r] = [hud.left, hud.right]
  const resultMessage = two
    ? `${l > r ? 'Left' : 'Right'} player wins ${Math.max(l, r)}–${Math.min(l, r)}.`
    : `${phase === 'won' ? 'You won' : 'The computer won'} ${Math.max(l, r)}–${Math.min(l, r)}. Your record: ${record.win} won, ${record.loss} lost.`

  return (
    <GameShell
      id={two ? 'pong.2p' : 'pong.1p'}
      outcome={two ? 'none' : undefined}
      title="Paddle Duel"
      lede="Return the ball past the other paddle. Where it hits your paddle sets the angle, and a moving paddle puts spin on it."
      phase={phase}
      bestMode="none"
      hud={[
        { label: two ? 'Left' : 'You', value: hud.left, tone: 'accent' },
        { label: two ? 'Right' : 'Computer', value: hud.right },
        { label: 'Rally', value: hud.rally, tone: 'muted' },
        ...(two ? [] : [{ label: 'Record', value: `${record.win}–${record.loss}`, tone: 'muted' as const }]),
      ]}
      onStart={begin}
      onRestart={begin}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          First to {goal} wins. Hit the ball near the end of your paddle for a steep angle, and move as you hit it to
          curve the shot.
        </p>
      }
      help={
        two
          ? [
              ['W S', 'left paddle'],
              ['↑ ↓', 'right paddle'],
              ['Drag', 'each half of the table'],
            ]
          : [
              ['↑ ↓', 'move (or W S)'],
              ['Mouse', 'point to move the paddle'],
              ['Drag', 'on a phone'],
            ]
      }
      wonTitle={two ? 'Match over' : 'You win'}
      overTitle="Computer wins"
      message={resultMessage}
      toolbar={
        <>
          <Segmented
            label="Players"
            value={mode}
            onChange={(value) =>
              askFirst(() => {
                setMode(value)
                if (phaseRef.current !== 'ready') setPhase('ready')
              })
            }
            options={[
              { value: '1p', label: 'Vs computer' },
              { value: '2p', label: 'Two players' },
            ]}
          />
          {two ? null : (
            <Segmented
              label="Computer"
              value={level}
              onChange={setLevel}
              options={[
                { value: 'easy', label: 'Easy' },
                { value: 'normal', label: 'Normal' },
                { value: 'hard', label: 'Hard' },
              ]}
            />
          )}
          <Segmented
            label="Play to"
            value={target}
            onChange={(value) =>
              askFirst(() => {
                setTarget(value)
                if (phaseRef.current !== 'ready') setPhase('ready')
              })
            }
            options={[
              { value: '5', label: '5' },
              { value: '7', label: '7' },
              { value: '11', label: '11' },
            ]}
          />
        </>
      }
      stageWidth={W}
      stageHeight={H}
      maxWidth={880}
      pad={
        <TouchPad>
          <div className="game-dpad is-row">
            <PadButton name="lup" label="Left paddle up" input={input}>
              ↑
            </PadButton>
            <PadButton name="ldown" label="Left paddle down" input={input}>
              ↓
            </PadButton>
          </div>
          {two ? (
            <div className="game-dpad is-row">
              <PadButton name="rup" label="Right paddle up" input={input}>
                ↑
              </PadButton>
              <PadButton name="rdown" label="Right paddle down" input={input}>
                ↓
              </PadButton>
            </div>
          ) : (
            <p className="arcade-pad-note">Or drag on the table</p>
          )}
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`Paddle Duel. ${two ? 'Left' : 'You'} ${hud.left}, ${two ? 'right' : 'computer'} ${hud.right}.`}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture?.(event.pointerId)
          aim(event, true)
        }}
        onPointerMove={(event) => aim(event, false)}
        onPointerUp={release}
        onPointerCancel={release}
      />
    </GameShell>
  )
}
