import { describe, expect, it } from 'vitest'
import { mulberry32 } from '../lib/games/random'
import { freshAsteroids, makeRock, stepAsteroids } from '../lib/games/asteroids'
import { freshInvaders, marchInterval, stepInvaders } from '../lib/games/invaders'
import { BASE_X, freshMissile, launchMissile, multiplier, stepMissile } from '../lib/games/missile'
import { freshFlap, gapSize, medalFor, nextGap, stepFlap } from '../lib/games/flap'
import { freshPong, predictY, stepPong } from '../lib/games/pong'
import { freshBreakout, layout, stepBreakout } from '../lib/games/breakout'

const still = { left: false, right: false, thrust: false, fire: false }

describe('arcade games', () => {
  it('loses an asteroids ship to a rock, then respawns it shielded once the middle is clear', () => {
    const rand = mulberry32(5)
    const base = freshAsteroids(rand)
    const ship = { ...base.ship, inv: 0 }
    let state = { ...base, ship, rocks: [{ ...makeRock(ship.x, ship.y, 1, 1, rand), vx: 0, vy: 0 }] }
    state = stepAsteroids(state, still, rand)
    expect(state.lives).toBe(2)
    expect(state.ship.alive).toBe(false)
    for (let i = 0; i < 400 && !state.ship.alive; i += 1) state = stepAsteroids({ ...state, rocks: [] }, still, rand)
    expect(state.ship.alive).toBe(true)
    expect(state.ship.inv).toBeGreaterThan(0)
  })

  it('jumps through hyperspace and starts the next wave once the field is clear', () => {
    const rand = mulberry32(6)
    const jumped = stepAsteroids({ ...freshAsteroids(rand), rocks: [] }, { ...still, hyper: true }, rand)
    expect(jumped.events.some((event) => event.type === 'hyper')).toBe(true)
    expect(jumped.ship.hyper).toBeGreaterThan(0)
    let state = jumped
    for (let i = 0; i < 200 && state.wave === 1; i += 1) state = stepAsteroids(state, still, rand)
    expect(state.wave).toBe(2)
    expect(state.rocks).toHaveLength(5)
  })

  it('speeds the invaders up as they thin out and lets a shield absorb a bomb', () => {
    expect(marchInterval(1, 1)).toBeLessThan(marchInterval(55, 1))
    const state = freshInvaders()
    const shield = state.shields[0]
    state.bombs = [{ x: shield.x + 20, y: shield.y - 2, vy: 4, kind: 0 }]
    const before = shield.cells.reduce((a, b) => a + b, 0)
    const next = stepInvaders(state, 0, false, () => 0.99)
    expect(next.bombs).toHaveLength(0)
    expect(next.shields[0].cells.reduce((a, b) => a + b, 0)).toBeLessThan(before)
    expect(next.lives).toBe(3)
  })

  it('allows one invaders shot at a time and costs a life when a bomb lands', () => {
    let state = stepInvaders(freshInvaders(), 0, true, () => 0.99)
    expect(state.shot).not.toBeNull()
    const shot = state.shot
    state = stepInvaders(state, 0, true, () => 0.99)
    expect(state.fired).toBe(1)
    expect(state.shot!.y).toBeLessThan(shot!.y)
    const hit = { ...freshInvaders(), bombs: [{ x: 240, y: 480, vy: 4, kind: 0 }] }
    const after = stepInvaders(hit, 0, false, () => 0.99)
    expect(after.lives).toBe(2)
    expect(after.dying).toBeGreaterThan(0)
  })

  it('chains city defence bursts and destroys a city on impact', () => {
    const state = {
      ...freshMissile(),
      toSpawn: 0,
      booms: [{ x: 200, y: 100, t: 20, max: 20, enemy: false, chain: 0 }],
      incoming: [
        { x0: 205, y0: 0, x: 205, y: 100, tx: 205, ty: 420, speed: 0.5, mirv: false },
        { x0: 230, y0: 0, x: 230, y: 100, tx: 230, ty: 420, speed: 0.5, mirv: false },
      ],
    }
    let next = stepMissile(state, () => 0.5)
    expect(next.score).toBe(25)
    for (let i = 0; i < 20 && next.incoming.length; i += 1) next = stepMissile(next, () => 0.5)
    expect(next.incoming).toHaveLength(0)
    expect(next.score).toBe(50)
    const strike = {
      ...freshMissile(),
      toSpawn: 0,
      incoming: [{ x0: 114, y0: 0, x: 114, y: 435, tx: 114, ty: 436, speed: 2, mirv: false }],
    }
    expect(stepMissile(strike).cities[0]).toBe(false)
  })

  it('fires city defence shots from the nearest base that has missiles', () => {
    const fired = launchMissile(freshMissile(), BASE_X[0] + 10, 200)
    expect(fired.bases[0].ammo).toBe(9)
    const empty = { ...freshMissile(), bases: freshMissile().bases.map((base) => ({ ...base, ammo: 0 })) }
    expect(launchMissile(empty, 100, 100).counters).toHaveLength(0)
    expect(multiplier(1)).toBe(1)
    expect(multiplier(5)).toBe(3)
    expect(multiplier(20)).toBe(6)
  })

  it('keeps tower gaps reachable, hovers until the first flap, and awards medals', () => {
    const rand = mulberry32(9)
    let gap = nextGap(null, gapSize(0), rand)
    for (let i = 0; i < 200; i += 1) {
      const next = nextGap(gap, gapSize(i), rand)
      expect(Math.abs(next - gap)).toBeLessThanOrEqual(150)
      expect(next).toBeGreaterThanOrEqual(64)
      gap = next
    }
    const hovering = stepFlap(freshFlap(), false)
    expect(hovering.started).toBe(false)
    expect(hovering.pipes).toHaveLength(0)
    expect(medalFor(9)).toBeNull()
    expect(medalFor(25)).toBe('silver')
  })

  it('predicts where the pong ball crosses after a wall bounce', () => {
    const state = { ...freshPong(), serve: 0 }
    state.ball = { x: 100, y: 380, vx: 5, vy: 5, spin: 0 }
    const y = predictY(state, 300)
    expect(y).toBeGreaterThan(0)
    expect(y).toBeLessThan(state.height)
    expect(y).toBeLessThan(380)
  })

  it('moves breakout to the next level when the last brick breaks', () => {
    const state = freshBreakout()
    const last = layout(1)[0]
    state.stuck = false
    state.bricks = [last]
    state.balls = [{ x: last.x + last.w / 2, y: last.y + last.h + 7, vx: 0, vy: -5 }]
    const next = stepBreakout(state, 0)
    expect(next.level).toBe(2)
    expect(next.stuck).toBe(true)
    expect(next.bricks.length).toBeGreaterThan(0)
  })
})
