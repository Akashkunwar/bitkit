export const PONG_W = 640
export const PONG_H = 400
export const PADDLE_H = 72
export const PADDLE_W = 12
export const BALL_R = 7
/** Distance from each wall to the paddle's outer edge. */
export const PADDLE_GAP = 22

export type PongLevel = 'easy' | 'normal' | 'hard'
export type PongEvent = 'paddle' | 'wall' | 'point' | 'serve'

export type Paddle = {
  /** Top edge. */
  y: number
  /** Movement this frame, used for spin. */
  vy: number
}

export type PongState = {
  width: number
  height: number
  ball: { x: number; y: number; vx: number; vy: number; spin: number }
  left: Paddle
  right: Paddle
  paddle: number
  score: [number, number]
  /** Frames until the ball is served. */
  serve: number
  /** The side the ball will travel towards on the serve: 0 left, 1 right. */
  toward: 0 | 1
  rally: number
  longest: number
  /** Computer's aim offset from the paddle centre, re-rolled each return. */
  aim: number
  events: PongEvent[]
  /** Index of the paddle that last returned the ball, for effects. */
  lastHit: 0 | 1 | null
}

/** A paddle is moved by key direction, or towards a pointer's y. */
export type PongControl = { dir: -1 | 0 | 1 } | { to: number }

const AI: Record<PongLevel, { speed: number; error: number; react: number }> = {
  easy: { speed: 3.4, error: 30, react: 0.62 },
  normal: { speed: 5.2, error: 18, react: 0.42 },
  hard: { speed: 7.4, error: 8, react: 0.08 },
}

const MAX_SPEED = 13
const START_SPEED = 5
const KEY_SPEED = 7.5
const DRAG_SPEED = 16

export function freshPong(toward: 0 | 1 = 0): PongState {
  const top = (PONG_H - PADDLE_H) / 2
  return {
    width: PONG_W,
    height: PONG_H,
    ball: { x: PONG_W / 2, y: PONG_H / 2, vx: 0, vy: 0, spin: 0 },
    left: { y: top, vy: 0 },
    right: { y: top, vy: 0 },
    paddle: PADDLE_H,
    score: [0, 0],
    serve: 70,
    toward,
    rally: 0,
    longest: 0,
    aim: 0,
    events: [],
    lastHit: null,
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function movePaddle(paddle: Paddle, control: PongControl, height: number, size: number): Paddle {
  let target: number
  if ('to' in control) {
    const want = control.to - size / 2
    target = paddle.y + clamp(want - paddle.y, -DRAG_SPEED, DRAG_SPEED)
  } else target = paddle.y + control.dir * KEY_SPEED
  const y = clamp(target, 0, height - size)
  return { y, vy: y - paddle.y }
}

/** Where the ball will cross `x`, following wall bounces (ignoring spin). */
export function predictY(state: PongState, x: number): number {
  const { ball, height } = state
  if (ball.vx === 0) return ball.y
  const t = (x - ball.x) / ball.vx
  if (t < 0) return ball.y
  const span = height - BALL_R * 2
  let y = ball.y - BALL_R + ball.vy * t
  y = ((y % (span * 2)) + span * 2) % (span * 2)
  if (y > span) y = span * 2 - y
  return y + BALL_R
}

function computer(state: PongState, level: PongLevel): PongControl {
  const { speed, react } = AI[level]
  const paddle = state.right
  const center = paddle.y + state.paddle / 2
  const coming = state.ball.vx > 0 && state.serve === 0
  let target = state.height / 2
  if (coming) {
    // Slower computers only react once the ball has crossed part of the table.
    const seen = state.ball.x > state.width * react
    target = seen ? predictY(state, state.width - PADDLE_GAP - PADDLE_W) + state.aim : center
  }
  const diff = target - center
  if (Math.abs(diff) < 3) return { dir: 0 }
  const step = clamp(diff, -speed, speed)
  return { to: center + step }
}

/** Bounces the ball off a paddle, angled by where it struck and curved by the paddle's motion. */
function bounce(state: PongState, paddle: Paddle, side: 0 | 1) {
  const ball = state.ball
  const offset = clamp((ball.y - (paddle.y + state.paddle / 2)) / (state.paddle / 2 + BALL_R), -1, 1)
  const angle = offset * (Math.PI / 3.2)
  const speed = Math.min(MAX_SPEED, Math.hypot(ball.vx, ball.vy) + 0.35)
  const dir = side === 0 ? 1 : -1
  ball.vx = dir * Math.cos(angle) * speed
  ball.vy = Math.sin(angle) * speed + paddle.vy * 0.18
  ball.spin = clamp(paddle.vy * 0.012, -0.12, 0.12)
}

/**
 * One frame. The left paddle is always a player; the right is a second player
 * when `right` is given, otherwise the computer at `level`.
 */
export function stepPong(
  state: PongState,
  left: PongControl | -1 | 0 | 1,
  right: PongControl | null = null,
  level: PongLevel = 'normal',
): PongState {
  const next: PongState = {
    ...state,
    ball: { ...state.ball },
    score: [state.score[0], state.score[1]],
    events: [],
  }
  const leftControl: PongControl = typeof left === 'number' ? { dir: left } : left
  next.left = movePaddle(state.left, leftControl, state.height, state.paddle)
  next.right = movePaddle(state.right, right ?? computer(state, level), state.height, state.paddle)

  const ball = next.ball
  if (next.serve > 0) {
    next.serve -= 1
    if (next.serve === 0) {
      const angle = (Math.random() - 0.5) * (Math.PI / 3)
      const dir = next.toward === 0 ? -1 : 1
      ball.vx = dir * Math.cos(angle) * START_SPEED
      ball.vy = Math.sin(angle) * START_SPEED
      ball.spin = 0
      next.events.push('serve')
    }
    return next
  }

  // Sub-steps keep a fast ball from passing through a paddle.
  const steps = Math.ceil(Math.max(Math.abs(ball.vx), Math.abs(ball.vy)) / 4)
  for (let i = 0; i < steps; i += 1) {
    ball.vy += ball.spin
    ball.x += ball.vx / steps
    ball.y += ball.vy / steps
    if (ball.y < BALL_R) {
      ball.y = BALL_R * 2 - ball.y
      ball.vy = Math.abs(ball.vy)
      ball.spin *= -0.5
      next.events.push('wall')
    } else if (ball.y > state.height - BALL_R) {
      ball.y = (state.height - BALL_R) * 2 - ball.y
      ball.vy = -Math.abs(ball.vy)
      ball.spin *= -0.5
      next.events.push('wall')
    }
    const leftFace = PADDLE_GAP + PADDLE_W
    const rightFace = state.width - PADDLE_GAP - PADDLE_W
    const within = (paddle: Paddle) => ball.y + BALL_R >= paddle.y && ball.y - BALL_R <= paddle.y + state.paddle
    if (ball.vx < 0 && ball.x - BALL_R <= leftFace && ball.x - BALL_R > leftFace - 14 && within(next.left)) {
      ball.x = leftFace + BALL_R
      bounce(next, next.left, 0)
      next.rally += 1
      next.lastHit = 0
      next.events.push('paddle')
    } else if (ball.vx > 0 && ball.x + BALL_R >= rightFace && ball.x + BALL_R < rightFace + 14 && within(next.right)) {
      ball.x = rightFace - BALL_R
      bounce(next, next.right, 1)
      next.rally += 1
      next.lastHit = 1
      next.aim = (Math.random() - 0.5) * 2 * AI[level].error
      next.events.push('paddle')
    }
  }
  ball.spin *= 0.985
  if (Math.abs(ball.vy) > Math.abs(ball.vx) * 2.2) ball.vy = Math.sign(ball.vy) * Math.abs(ball.vx) * 2.2

  if (ball.x < -BALL_R * 2 || ball.x > state.width + BALL_R * 2) {
    const scorer = ball.x < 0 ? 1 : 0
    next.score[scorer] += 1
    next.longest = Math.max(next.longest, next.rally)
    next.rally = 0
    next.serve = 60
    next.toward = scorer === 0 ? 1 : 0
    next.lastHit = null
    next.aim = (Math.random() - 0.5) * 2 * AI[level].error
    ball.x = state.width / 2
    ball.y = state.height / 2 + (Math.random() - 0.5) * 120
    ball.vx = 0
    ball.vy = 0
    ball.spin = 0
    next.events.push('point')
  }
  return next
}
