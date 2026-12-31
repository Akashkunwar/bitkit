import { describe, expect, it } from 'vitest'
import {
  clearLines,
  drop,
  emptyBoard,
  ghost,
  gravity,
  lineScore,
  lockPiece,
  nudge,
  rotate,
  sevenBag,
  spawn,
  turn,
} from '../lib/games/blocks'
import { BRICK_H, freshBreakout, PADDLE_Y, paddleAngle, stepBreakout } from '../lib/games/breakout'
import { mulberry32 } from '../lib/games/random'
import { deck, resolvePair } from '../lib/games/memory'
import { adjacent, placeMines, reveal, emptyMask } from '../lib/games/mines'
import { freshPong, PADDLE_GAP, PADDLE_W, stepPong } from '../lib/games/pong'
import { moveGrid } from '../lib/games/slide'
import { opposite, placeFood, stepSnake } from '../lib/games/snake'
import { bestMove, winner } from '../lib/games/tictactoe'

describe('classic games', () => {
  it('grows the snake when it eats and stops on a wall', () => {
    const body = [
      { x: 2, y: 2 },
      { x: 1, y: 2 },
    ]
    const eaten = stepSnake(body, 'right', { x: 3, y: 2 })
    expect(eaten.ate).toBe(true)
    expect(eaten.body).toHaveLength(3)
    expect(stepSnake([{ x: 0, y: 0 }], 'left', { x: 5, y: 5 }).dead).toBe(true)
    expect(opposite('up', 'down')).toBe(true)
    expect(placeFood(body, 2)).not.toEqual(body[0])
  })

  it('clears a full line of blocks and turns a piece', () => {
    const board = emptyBoard()
    board[19] = Array(10).fill(1)
    expect(clearLines(board).cleared).toBe(1)
    const piece = spawn(2)
    const turned = nudge(emptyBoard(), piece, 0, 0, rotate(piece.shape))
    expect(turned?.shape[0].length).toBe(piece.shape.length)
    const locked = lockPiece(emptyBoard(), { ...spawn(1), y: 18 })
    const fallen = drop(locked, spawn(0), 1)
    expect(fallen.board).toHaveLength(20)
    expect(fallen.spawned).toBe(false)
    const landed = drop(emptyBoard(), { ...spawn(1), y: 18 }, 4)
    expect(landed.spawned).toBe(true)
    expect(landed.piece.id).toBe(4)
  })

  it('deals every tetromino once per bag and scores clears by level', () => {
    const rand = mulberry32(3)
    for (let i = 0; i < 5; i += 1) expect([...sevenBag(rand)].sort()).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(lineScore(1, 1)).toBe(100)
    expect(lineScore(2, 1)).toBe(300)
    expect(lineScore(3, 2)).toBe(1000)
    expect(lineScore(4, 3)).toBe(2400)
    expect(gravity(10)).toBeGreaterThan(gravity(1))
  })

  it('kicks a piece off the wall when it turns and lands the ghost on the floor', () => {
    const board = emptyBoard()
    const t = { ...turn(board, spawn(2), 1)!, x: -1 }
    const kicked = turn(board, t, 1)
    expect(kicked).not.toBeNull()
    expect(kicked!.x).toBeGreaterThanOrEqual(0)
    const i = turn(board, spawn(0), 1)!
    expect(i.shape.map((row) => row[2])).toEqual([1, 1, 1, 1])
    const landing = ghost(board, spawn(1))
    expect(landing.y).toBe(18)
  })

  it('ends the game when a piece locks above the well', () => {
    const board = emptyBoard()
    for (let y = 0; y < 20; y += 1) board[y][4] = 1
    const result = drop(board, { ...spawn(1), y: -2 }, 2)
    expect(result.dead).toBe(true)
  })

  it('merges a row of 2048 to the left', () => {
    const moved = moveGrid(
      [
        [2, 2, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ],
      'left',
    )
    expect(moved.grid[0][0]).toBe(4)
    expect(moved.score).toBe(4)
    const column = [
      [0, 2, 0, 0],
      [0, 2, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]
    expect(moveGrid(column, 'up').grid[0][1]).toBe(4)
    expect(moveGrid(column, 'down').grid[3][1]).toBe(4)
  })

  it('keeps the first mines click safe and opens a zero', () => {
    const mines = placeMines(9, 9, 10, 0, 0, 5)
    expect(mines[0][0]).toBe(false)
    expect(adjacent(mines, 0, 0)).toBe(0)
    const opened = reveal(mines, emptyMask(9, 9, false), 0, 0)
    expect(opened.hit).toBe(false)
    expect(opened.opened[0][0]).toBe(true)
  })

  it('bounces the pong ball off the player paddle', () => {
    const start = { ...freshPong(), serve: 0 }
    start.ball = { x: PADDLE_GAP + PADDLE_W + 9, y: 150, vx: -4, vy: 0, spin: 0 }
    start.left = { y: 120, vy: 0 }
    const next = stepPong(start, 0)
    expect(next.ball.vx).toBeGreaterThan(0)
    expect(next.rally).toBe(1)
  })

  it('angles a pong return by where it hits and scores a miss for the other side', () => {
    const start = { ...freshPong(), serve: 0 }
    start.left = { y: 120, vy: 0 }
    start.ball = { x: PADDLE_GAP + PADDLE_W + 9, y: 124, vx: -4, vy: 0, spin: 0 }
    expect(stepPong(start, 0).ball.vy).toBeLessThan(0)
    start.ball = { x: -10, y: 20, vx: -6, vy: 0, spin: 0 }
    start.left = { y: 300, vy: 0 }
    const missed = stepPong(start, 0)
    expect(missed.score).toEqual([0, 1])
    expect(missed.serve).toBeGreaterThan(0)
  })

  it('removes a breakout brick the ball hits and steers off the paddle edge', () => {
    const start = freshBreakout()
    const index = start.bricks.length - 1
    const brick = start.bricks[index]
    start.stuck = false
    start.balls = [{ x: brick.x + brick.w / 2, y: brick.y + BRICK_H + 7, vx: 0, vy: -5 }]
    const next = stepBreakout(start, 0)
    expect(next.bricks[index].hp).toBe(0)
    expect(next.bricks.filter((b) => b.hp === 0)).toHaveLength(1)
    expect(next.score).toBeGreaterThan(0)
    expect(next.balls[0].vy).toBeGreaterThan(0)
    expect(paddleAngle(1)).toBeGreaterThan(paddleAngle(0))
    const edge = freshBreakout()
    edge.stuck = false
    edge.balls = [{ x: edge.paddle.x + 38, y: PADDLE_Y - 9, vx: 0, vy: 5 }]
    const bounced = stepBreakout(edge, 0)
    expect(bounced.balls[0].vy).toBeLessThan(0)
    expect(bounced.balls[0].vx).toBeGreaterThan(2)
  })

  it('loses a breakout ball below the paddle and keeps the ball on the paddle until launch', () => {
    const start = freshBreakout()
    start.stuck = false
    start.balls = [{ x: 20, y: start.height + 4, vx: 0, vy: 5 }]
    const next = stepBreakout(start, 0)
    expect(next.lives).toBe(2)
    expect(next.stuck).toBe(true)
    const launched = stepBreakout(next, 0, true)
    expect(launched.stuck).toBe(false)
    expect(launched.balls[0].vy).toBeLessThan(0)
  })

  it('pairs memory cards and lets X take a winning square', () => {
    const cards = deck(2, 1)
    expect(cards).toHaveLength(4)
    const matched = resolvePair([0, 1, 0, 1], [0, 2], [false, false, false, false])
    expect(matched[0]).toBe(true)
    const board = ['X', 'X', null, 'O', 'O', null, null, null, null] as const
    expect(bestMove([...board], 'X')).toBe(2)
    expect(winner(['X', 'X', 'X', null, null, null, null, null, null])).toBe('X')
  })
})
