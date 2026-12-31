import { describe, expect, it } from 'vitest'
import { freshRunner, RUN_GROUND, RUN_X, stepRunner, type Runner } from '../lib/games/runner'
import { dropStack, freshStack, STACK_BASE } from '../lib/games/stack'
import { CATCH_H, CATCH_RIM, freshCatch, multiplier, stepCatch } from '../lib/games/catch'
import { altitude, freshLander, groundAt, stepLander, type Lander } from '../lib/games/lander'
import { freshMole, stepMole, whack } from '../lib/games/mole'
import { aiDirection, CYC_W, freshCycles, stepCycles } from '../lib/games/cycles'
import { freshHopper, HOP_CELL, HOP_START, itemX, stepHopper, type Hopper } from '../lib/games/hopper'

const idle = { jump: false, hold: false, duck: false }

describe('hurdles', () => {
  it('hops low on a tap and high on a hold', () => {
    const peak = (hold: boolean) => {
      let s: Runner = stepRunner(freshRunner(), { jump: true, hold: true, duck: false })
      let top = s.y
      for (let i = 0; i < 60; i += 1) {
        s = stepRunner({ ...s, obstacles: [], gap: 9999 }, { ...idle, hold })
        top = Math.min(top, s.y)
      }
      return RUN_GROUND - top
    }
    expect(peak(true)).toBeGreaterThan(90)
    expect(peak(false)).toBeLessThan(62)
  })

  it('clears a hurdle on the quickest tap but not a crate', () => {
    // A one-frame press, as a fast phone tap gives.
    const tap = (h: number) => {
      const obstacle = { kind: 'hurdle' as const, x: RUN_X + 120, y: RUN_GROUND - h, w: 16, h }
      let s: Runner = { ...freshRunner(), obstacles: [obstacle], gap: 9999 }
      // Take off so the apex lands over the obstacle.
      for (let i = 0; i < 60 && !s.dead; i += 1) {
        const left = s.obstacles[0]?.x ?? 0
        s = stepRunner({ ...s, gap: 9999 }, { ...idle, jump: s.grounded && left - RUN_X < 70 && left - RUN_X > 40 })
      }
      return s.dead
    }
    expect(tap(38)).toBe(false)
    expect(tap(58)).toBe(true)
  })

  it('trips on a hurdle and ducks under a bird', () => {
    const hurdle = { kind: 'hurdle' as const, x: RUN_X, y: RUN_GROUND - 34, w: 16, h: 34 }
    expect(stepRunner({ ...freshRunner(), obstacles: [hurdle], gap: 9999 }, idle).dead).toBe(true)
    const bird = { kind: 'bird' as const, x: RUN_X, y: RUN_GROUND - 62, w: 34, h: 26 }
    const standing = stepRunner({ ...freshRunner(), obstacles: [bird], gap: 9999 }, idle)
    const ducking = stepRunner({ ...freshRunner(), obstacles: [bird], gap: 9999 }, { ...idle, duck: true })
    expect(standing.dead).toBe(true)
    expect(ducking.dead).toBe(false)
  })

  it('spawns obstacles and speeds up with distance', () => {
    let s = freshRunner(3)
    let seen = 0
    for (let i = 0; i < 400; i += 1) {
      s = stepRunner({ ...s, obstacles: s.obstacles.filter((o) => o.x > RUN_X + 60) }, idle)
      seen = Math.max(seen, s.obstacles.length)
    }
    expect(seen).toBeGreaterThan(0)
    expect(stepRunner({ ...freshRunner(), distance: 20000 }, idle).speed).toBeGreaterThan(freshRunner().speed)
  })
})

describe('stack', () => {
  it('snaps a near-perfect drop and grows the slab after a streak', () => {
    let s = freshStack()
    s = dropStack({ ...s, cur: { ...s.cur, x: s.blocks[0].x + 30 } })
    expect(s.blocks[1].w).toBe(STACK_BASE - 30)
    for (let i = 0; i < 3; i += 1) {
      const top = s.blocks[s.blocks.length - 1]
      s = dropStack({ ...s, cur: { ...s.cur, [s.axis]: top[s.axis] + 2 } })
      expect(s.last?.perfect).toBe(true)
    }
    expect(s.combo).toBe(3)
    expect(s.last?.grew).toBe(true)
    const top = s.blocks[s.blocks.length - 1]
    expect(top.w + top.d).toBeGreaterThan(STACK_BASE * 2 - 30)
  })

  it('ends the run when the slab misses entirely', () => {
    const s = freshStack()
    const missed = dropStack({ ...s, cur: { ...s.cur, x: s.blocks[0].x + STACK_BASE + 5 } })
    expect(missed.dead).toBe(true)
    expect(missed.blocks).toHaveLength(1)
  })
})

describe('catch', () => {
  it('costs a life for a bomb in the basket and for a dropped fruit', () => {
    const bomb = stepCatch(
      { ...freshCatch(), x: 60, combo: 4, items: [{ x: 60, y: CATCH_RIM - 12, vy: 3, kind: 'bomb', spin: 0 }] },
      0,
    )
    expect(bomb.lives).toBe(2)
    expect(bomb.combo).toBe(0)
    const dropped = stepCatch(
      { ...freshCatch(), x: 300, items: [{ x: 40, y: CATCH_H + 22, vy: 3, kind: 'pear', spin: 0 }] },
      0,
    )
    expect(dropped.lives).toBe(2)
    expect(multiplier(10)).toBe(3)
  })

  it('follows a pointer target', () => {
    const s = stepCatch(freshCatch(), { dir: 0, target: 300 })
    expect(s.x).toBeGreaterThan(freshCatch().x)
  })
})

describe('moon landing', () => {
  it('builds flat pads and crashes beside them', () => {
    const s = freshLander(2, 8)
    expect(s.pads.length).toBeGreaterThanOrEqual(2)
    for (const pad of s.pads) expect(groundAt(s.terrain, (pad.x1 + pad.x2) / 2)).toBeCloseTo(pad.y)
    const pad = s.pads[0]
    const x = pad.x2 + 40
    const crashed = stepLander(
      {
        ...s,
        x,
        y: groundAt(s.terrain, x) - 30,
        vx: 0,
        vy: 0.3,
        wind: 0,
        terrain: s.terrain.map((p) => ({ ...p, y: Math.max(p.y, 0) })),
      },
      { left: false, right: false, thrust: false },
    )
    expect(crashed.landed).toBe(false)
  })

  it('can be landed by a careful pilot on every level', () => {
    // A simple autopilot: steer over the widest pad, then sink slowly with the lander upright.
    const fly = (start: Lander) => {
      let s = start
      const pad = [...s.pads].sort((a, b) => a.x2 - a.x1 - (b.x2 - b.x1)).pop()!
      const tx = (pad.x1 + pad.x2) / 2
      for (let i = 0; i < 6000 && !s.landed && !s.crashed; i += 1) {
        const dx = tx - s.x
        const above = Math.abs(dx) < (pad.x2 - pad.x1) / 2 - 10
        const ax = Math.max(-1.2, Math.min(1.2, dx * 0.015)) - s.vx
        const angle = altitude(s) < 25 && above ? 0 : Math.max(-0.5, Math.min(0.5, ax * 2))
        const high = pad.y - s.y - 18
        const vy = !above && altitude(s) < 70 ? -0.4 : high > 120 ? 1.4 : high > 40 ? 0.7 : 0.35
        const thrust = s.vy > vy || (Math.abs(ax) > 0.15 && Math.abs(s.angle) > 0.15 && s.vy > vy - 0.6)
        s = stepLander(s, { left: s.angle > angle + 0.03, right: s.angle < angle - 0.03, thrust })
      }
      return s
    }
    let landed = 0
    for (let seed = 1; seed <= 10; seed += 1)
      for (const level of [1, 3, 5]) if (fly(freshLander(level, seed)).landed) landed += 1
    expect(landed).toBeGreaterThanOrEqual(28)
  })

  it('burns fuel only while thrusting', () => {
    const s = freshLander()
    expect(stepLander(s, { left: false, right: false, thrust: true }).fuel).toBe(s.fuel - 1)
    expect(stepLander(s, { left: true, right: false, thrust: false }).fuel).toBe(s.fuel)
  })
})

describe('mole bop', () => {
  it('resets the combo when a mole escapes and docks time for a bomb', () => {
    const s = freshMole()
    s.holes[0] = { kind: 'mole', t: 200, stay: 10, hit: -1 }
    const escaped = stepMole({ ...s, combo: 6 })
    expect(escaped.combo).toBe(0)
    expect(escaped.misses).toBe(1)
    const b = freshMole()
    b.holes[4] = { kind: 'bomb', t: 12, stay: 40, hit: -1 }
    expect(whack(b, 4).time).toBe(b.time - 300)
  })

  it('ends when the clock runs out', () => {
    const s = stepMole({ ...freshMole(), time: 1 })
    expect(s.dead).toBe(true)
  })
})

describe('light trails', () => {
  it('clears a crashed bike trail and calls a head-on crash a draw', () => {
    const s = freshCycles(2, 1)
    // Put a wall right in front of the computer bike.
    const b = s.bikes[1]
    s.grid[b.y * CYC_W + b.x - 1] = 1
    const next = stepCycles(s, [null, 'left'])
    expect(next.bikes[1].alive).toBe(false)
    expect(next.grid.includes(2)).toBe(false)
    expect(next.over).toBe(true)
    expect(next.winner).toBe(0)

    const head = freshCycles(2, 1)
    head.bikes[0] = { ...head.bikes[0], x: 10, y: 5, dir: 'right' }
    head.bikes[1] = { ...head.bikes[1], x: 12, y: 5, dir: 'left' }
    const crash = stepCycles(head, [])
    expect(crash.over).toBe(true)
    expect(crash.winner).toBe(-1)
  })

  it('steers the computer away from a wall', () => {
    const s = freshCycles(2, 1)
    s.bikes[1] = { ...s.bikes[1], x: 0, y: 20, dir: 'left' }
    for (const skill of ['easy', 'normal', 'hard'] as const) {
      expect(aiDirection(s, 1, skill, () => 0.99)).not.toBe('left')
    }
  })
})

describe('road hopper', () => {
  const hopTo = (state: Hopper, dr: number) => {
    let s = stepHopper(state, { dc: 0, dr })
    for (let i = 0; i < 9; i += 1) s = stepHopper(s, null)
    return s
  }

  it('drowns in open water and rides a log', () => {
    const s = freshHopper()
    const water = hopTo(
      { ...s, frog: { ...s.frog, row: 6, fromRow: 6 }, lanes: s.lanes.filter((l) => l.row !== 5) },
      -1,
    )
    expect(water.dying).toBeGreaterThan(0)
    expect(water.lives).toBe(s.lives - 1)

    const log = s.lanes.find((l) => l.row === 4)!
    const x = itemX(log, 0) + HOP_CELL
    const riding = { ...s, frog: { ...s.frog, x, fromX: x, row: 4, fromRow: 4 }, lanes: [log] }
    const after = stepHopper(riding, null)
    expect(after.dying).toBe(0)
    expect(after.frog.x).toBeCloseTo(x + log.speed)
  })

  it('is squashed by a car and fills a home bay', () => {
    const s = freshHopper()
    const car = s.lanes.find((l) => l.row === 11)!
    const x = itemX(car, 0) + HOP_CELL / 2
    const hit = stepHopper({ ...s, frog: { ...s.frog, x, fromX: x, row: 11, fromRow: 11 } }, null)
    expect(hit.dying).toBeGreaterThan(0)

    const bay = { ...s, frog: { ...s.frog, x: 234, fromX: 234, row: 1, fromRow: 1 }, lanes: [] }
    const home = hopTo(bay, -1)
    expect(home.homes[2]).toBe(true)
    expect(home.frog.row).toBe(HOP_START)
    expect(home.score).toBeGreaterThan(50)
  })
})
