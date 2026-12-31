export const BRK_W = 480
export const BRK_H = 600
export const BALL_R = 6
export const PADDLE_Y = BRK_H - 44
export const PADDLE_H = 12
export const PADDLE_BASE = 84
export const PADDLE_WIDE = 128
const COLS = 10
const MARGIN = 16
const GAP = 4
const TOP = 76
export const BRICK_W = (BRK_W - MARGIN * 2 - GAP * (COLS - 1)) / COLS
export const BRICK_H = 18

export type PowerKind = 'wide' | 'multi' | 'slow' | 'life'
export type Brick = { x: number; y: number; w: number; h: number; hp: number; max: number; row: number }
export type Ball = { x: number; y: number; vx: number; vy: number }
export type Drop = { x: number; y: number; kind: PowerKind }
export type BrkEvent =
  | { type: 'brick'; x: number; y: number; row: number; broken: boolean; points: number }
  | { type: 'paddle' }
  | { type: 'wall' }
  | { type: 'drop'; kind: PowerKind; x: number; y: number }
  | { type: 'power'; kind: PowerKind; x: number; y: number }
  | { type: 'miss' }
  | { type: 'clear' }
  | { type: 'launch' }

export type Breakout = {
  width: number
  height: number
  paddle: { x: number; w: number }
  balls: Ball[]
  bricks: Brick[]
  drops: Drop[]
  /** The ball rests on the paddle until launched. */
  stuck: boolean
  level: number
  lives: number
  score: number
  /** Frames left on timed power-ups. */
  wide: number
  slow: number
  speed: number
  lost: boolean
  events: BrkEvent[]
}

export type BrkControl = { dir: -1 | 0 | 1 } | { to: number }

/** Brick layouts: '.' empty, digits are hits needed. Later levels repeat with tougher bricks. */
const LAYOUTS: string[][] = [
  ['1111111111', '1111111111', '1111111111', '1111111111', '1111111111', '1111111111'],
  ['....11....', '...1111...', '..112211..', '.11222211.', '1112222111', '.11111111.', '..111111..'],
  ['2.2.2.2.2.', '.2.2.2.2.2', '1111111111', '1.1.1.1.1.', '.1.1.1.1.1', '1111111111', '1111111111'],
  ['3333333333', '1111111111', '..........', '2222222222', '1111111111', '..........', '1111111111', '1111111111'],
  ['..1....1..', '...1..1...', '..222222..', '.22.22.22.', '2222222222', '2.222222.2', '2.2....2.2', '...22.22..'],
  ['1.1.11.1.1', '2222222222', '1.1.11.1.1', '3333333333', '1.1.11.1.1', '2222222222', '1111111111'],
]

export function layout(level: number): Brick[] {
  const index = (level - 1) % LAYOUTS.length
  const bonus = Math.floor((level - 1) / LAYOUTS.length)
  const bricks: Brick[] = []
  LAYOUTS[index].forEach((line, row) => {
    for (let col = 0; col < COLS; col += 1) {
      const ch = line[col]
      if (!ch || ch === '.') continue
      const hp = Math.min(4, Number(ch) + bonus)
      bricks.push({
        x: MARGIN + col * (BRICK_W + GAP),
        y: TOP + row * (BRICK_H + GAP),
        w: BRICK_W,
        h: BRICK_H,
        hp,
        max: hp,
        row,
      })
    }
  })
  return bricks
}

export function baseSpeed(level: number): number {
  return Math.min(8, 5 + (level - 1) * 0.35)
}

export function freshBreakout(level = 1): Breakout {
  return {
    width: BRK_W,
    height: BRK_H,
    paddle: { x: BRK_W / 2, w: PADDLE_BASE },
    balls: [{ x: BRK_W / 2, y: PADDLE_Y - BALL_R, vx: 0, vy: 0 }],
    bricks: layout(level),
    drops: [],
    stuck: true,
    level,
    lives: 3,
    score: 0,
    wide: 0,
    slow: 0,
    speed: baseSpeed(level),
    lost: false,
    events: [],
  }
}

export function bricksLeft(state: Breakout): number {
  return state.bricks.filter((brick) => brick.hp > 0).length
}

function overlaps(ball: Ball, brick: Brick): boolean {
  const cx = Math.max(brick.x, Math.min(ball.x, brick.x + brick.w))
  const cy = Math.max(brick.y, Math.min(ball.y, brick.y + brick.h))
  const dx = ball.x - cx
  const dy = ball.y - cy
  return dx * dx + dy * dy < BALL_R * BALL_R
}

/** Sets a ball's direction from where it struck the paddle: the edge sends it out at a steep angle. */
export function paddleAngle(offset: number): number {
  return Math.max(-1, Math.min(1, offset)) * ((62 * Math.PI) / 180)
}

function aim(ball: Ball, angle: number, speed: number) {
  ball.vx = Math.sin(angle) * speed
  ball.vy = -Math.cos(angle) * speed
}

function rowPoints(row: number): number {
  return 10 + Math.max(0, 7 - row) * 5
}

/** One frame. `launch` releases a ball resting on the paddle. */
export function stepBreakout(state: Breakout, control: BrkControl | -1 | 0 | 1, launch = false, rand = Math.random) {
  if (state.lost) return state
  const next: Breakout = {
    ...state,
    paddle: { ...state.paddle },
    balls: state.balls.map((ball) => ({ ...ball })),
    bricks: state.bricks.map((brick) => ({ ...brick })),
    drops: state.drops.map((drop) => ({ ...drop })),
    events: [],
  }
  const ctl: BrkControl = typeof control === 'number' ? { dir: control } : control
  const events = next.events

  next.wide = Math.max(0, next.wide - 1)
  next.slow = Math.max(0, next.slow - 1)
  const targetW = next.wide > 0 ? PADDLE_WIDE : PADDLE_BASE
  next.paddle.w += Math.sign(targetW - next.paddle.w) * Math.min(4, Math.abs(targetW - next.paddle.w))
  const half = next.paddle.w / 2
  if ('to' in ctl) next.paddle.x = ctl.to
  else next.paddle.x += ctl.dir * 9
  next.paddle.x = Math.max(half, Math.min(next.width - half, next.paddle.x))

  if (next.stuck) {
    const ball = next.balls[0]
    ball.x = next.paddle.x
    ball.y = PADDLE_Y - BALL_R - 0.5
    if (launch) {
      next.stuck = false
      aim(ball, paddleAngle((rand() - 0.5) * 0.6), next.speed)
      events.push({ type: 'launch' })
    }
  }

  const speed = next.slow > 0 ? Math.max(3.6, next.speed * 0.65) : next.speed
  const live: Ball[] = []
  for (const ball of next.balls) {
    if (next.stuck) {
      live.push(ball)
      break
    }
    // Keep every ball at the current speed and never too flat.
    const len = Math.hypot(ball.vx, ball.vy) || 1
    ball.vx = (ball.vx / len) * speed
    ball.vy = (ball.vy / len) * speed
    if (Math.abs(ball.vy) < speed * 0.28) {
      ball.vy = Math.sign(ball.vy || -1) * speed * 0.28
      ball.vx = Math.sign(ball.vx || 1) * Math.sqrt(speed * speed - ball.vy * ball.vy)
    }
    const steps = Math.ceil(speed / 3)
    for (let s = 0; s < steps; s += 1) {
      // Move one axis at a time so a brick hit reflects the right component.
      for (const axis of ['x', 'y'] as const) {
        const prevY = ball.y
        const before = { ...ball }
        ball[axis] += (axis === 'x' ? ball.vx : ball.vy) / steps
        if (axis === 'x') {
          if (ball.x < BALL_R) {
            ball.x = BALL_R
            ball.vx = Math.abs(ball.vx)
            events.push({ type: 'wall' })
          } else if (ball.x > next.width - BALL_R) {
            ball.x = next.width - BALL_R
            ball.vx = -Math.abs(ball.vx)
            events.push({ type: 'wall' })
          }
        } else if (ball.y < BALL_R) {
          ball.y = BALL_R
          ball.vy = Math.abs(ball.vy)
          events.push({ type: 'wall' })
        }
        // Only a brick this axis's move ran into counts here; one the ball was already inside
        // is left to the vertical pass, which always bounces.
        const brick = next.bricks.find((b) => b.hp > 0 && overlaps(ball, b) && (axis === 'y' || !overlaps(before, b)))
        if (brick) {
          if (axis === 'x') {
            ball.x = ball.vx > 0 ? brick.x - BALL_R : brick.x + brick.w + BALL_R
            ball.vx = -ball.vx
          } else {
            ball.y = ball.vy > 0 ? brick.y - BALL_R : brick.y + brick.h + BALL_R
            ball.vy = -ball.vy
          }
          brick.hp -= 1
          const broken = brick.hp === 0
          const points = broken ? rowPoints(brick.row) * brick.max : 5
          next.score += points
          events.push({
            type: 'brick',
            x: brick.x + brick.w / 2,
            y: brick.y + brick.h / 2,
            row: brick.row,
            broken,
            points,
          })
          if (broken) {
            next.speed = Math.min(baseSpeed(next.level) + 2.6, next.speed + 0.025)
            if (rand() < 0.13) {
              const kinds: PowerKind[] = ['wide', 'multi', 'slow', 'wide', 'multi', 'slow', 'life']
              const kind = kinds[Math.floor(rand() * kinds.length)]
              next.drops.push({ x: brick.x + brick.w / 2, y: brick.y + brick.h / 2, kind })
              events.push({ type: 'drop', kind, x: brick.x + brick.w / 2, y: brick.y })
            }
          }
        }
        // Paddle: only the top face, only while falling.
        if (axis === 'y' && ball.vy > 0) {
          const top = PADDLE_Y
          const left = next.paddle.x - next.paddle.w / 2
          const right = next.paddle.x + next.paddle.w / 2
          if (
            prevY + BALL_R <= top + 6 &&
            ball.y + BALL_R >= top &&
            ball.x >= left - BALL_R &&
            ball.x <= right + BALL_R
          ) {
            ball.y = top - BALL_R
            aim(ball, paddleAngle((ball.x - next.paddle.x) / (next.paddle.w / 2)), speed)
            events.push({ type: 'paddle' })
          }
        }
      }
    }
    if (ball.y - BALL_R < next.height) live.push(ball)
  }
  next.balls = live

  // Falling power-ups.
  const kept: Drop[] = []
  for (const drop of next.drops) {
    drop.y += 2.2
    const left = next.paddle.x - next.paddle.w / 2
    const caught =
      drop.y + 8 >= PADDLE_Y &&
      drop.y - 8 <= PADDLE_Y + PADDLE_H &&
      drop.x >= left - 12 &&
      drop.x <= left + next.paddle.w + 12
    if (caught) {
      events.push({ type: 'power', kind: drop.kind, x: drop.x, y: drop.y })
      next.score += 50
      if (drop.kind === 'wide') next.wide = 60 * 15
      else if (drop.kind === 'slow') next.slow = 60 * 10
      else if (drop.kind === 'life') next.lives = Math.min(6, next.lives + 1)
      else if (drop.kind === 'multi' && !next.stuck) {
        const extra: Ball[] = []
        for (const ball of next.balls.slice(0, 3)) {
          const angle = Math.atan2(ball.vx, -ball.vy)
          for (const turn of [-0.5, 0.5]) {
            const copy = { ...ball }
            aim(copy, angle + turn, speed)
            if (copy.vy > -0.8) copy.vy = -speed * 0.5
            extra.push(copy)
          }
        }
        next.balls = next.balls.concat(extra).slice(0, 8)
      }
    } else if (drop.y < next.height + 12) kept.push(drop)
  }
  next.drops = kept

  if (next.balls.length === 0) {
    next.lives -= 1
    events.push({ type: 'miss' })
    next.drops = []
    next.wide = 0
    next.slow = 0
    next.speed = baseSpeed(next.level)
    if (next.lives <= 0) {
      next.lost = true
      return next
    }
    next.stuck = true
    next.balls = [{ x: next.paddle.x, y: PADDLE_Y - BALL_R, vx: 0, vy: 0 }]
  }

  if (bricksLeft(next) === 0) {
    events.push({ type: 'clear' })
    next.score += 250 * next.level
    next.level += 1
    next.bricks = layout(next.level)
    next.drops = []
    next.wide = 0
    next.slow = 0
    next.speed = baseSpeed(next.level)
    next.stuck = true
    next.balls = [{ x: next.paddle.x, y: PADDLE_Y - BALL_R, vx: 0, vy: 0 }]
  }
  return next
}
