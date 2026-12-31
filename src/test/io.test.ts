import { describe, expect, it } from 'vitest'
import { searchTools } from '../registry'
import { freshHaul, haulMeters, haulSlope, stepHaul } from '../lib/games/haul'
import { BOUND_H, BOUND_W, freshBound, stepBound, type Bound, type BoundPad } from '../lib/games/bound'
import {
  BONUS_LETTERS,
  freshFuse,
  FUSE_WORDS,
  fuseWinner,
  isWord,
  submitFuse,
  stepFuse,
  unpackWords,
} from '../lib/games/fuse'
import { freshBlob, SHIELD_FRAMES, stepBlob, type BlobGame } from '../lib/games/blob'
import { freshWyrm, ORBS, stepWyrm, WYRM_R } from '../lib/games/wyrm'
import { freshPit, PIT_KINDS, START_R, stepPit } from '../lib/games/pit'
import { cellOf, claimTurf, freshTurf, STEP, steerTurf, stepTurf, TURF_N, type Turf } from '../lib/games/turf'

describe('haul', () => {
  it('gains ground on the gas and holds back on the brake', () => {
    const gas = freshHaul()
    const brake = freshHaul()
    for (let i = 0; i < 60; i += 1) {
      stepHaul(gas, { gas: true, brake: false })
      stepHaul(brake, { gas: false, brake: true })
    }
    expect(gas.car.x).toBeGreaterThan(brake.car.x + 20)
    expect(gas.car.vx).toBeGreaterThan(0)
    expect(gas.fuel).toBeLessThan(100)
  })

  it('rests on its wheels, crosses the hills with care, and crashes on its roof', () => {
    const rest = freshHaul()
    for (let i = 0; i < 120; i += 1) stepHaul(rest, { gas: false, brake: false })
    expect(rest.dead).toBe(false)
    expect(rest.wheels.every((wheel) => wheel.contact)).toBe(true)

    const run = freshHaul()
    for (let i = 0; i < 60 * 30 && !run.dead; i += 1) {
      const air = !run.wheels[0].contact && !run.wheels[1].contact
      const tipping = run.car.a < -0.6
      stepHaul(run, { gas: !tipping, brake: tipping && (air || run.car.a < -1) })
    }
    expect(run.dead).toBe(false)
    expect(haulMeters(run)).toBeGreaterThan(300)
    expect(run.coins).toBeGreaterThan(0)
    expect(haulSlope(run.car.x)).not.toBeNaN()

    const flipped = freshHaul()
    flipped.car.a = Math.PI
    flipped.car.y -= 30
    for (let i = 0; i < 120 && !flipped.dead; i += 1) stepHaul(flipped, { gas: false, brake: false })
    expect(flipped.dead).toBe(true)
    expect(flipped.reason).toBe('crash')
  })
})

describe('bound', () => {
  const pad = (kind: BoundPad['kind'], extra: Partial<BoundPad> = {}): BoundPad => ({
    id: 99,
    x: 20,
    y: 90,
    w: 80,
    kind,
    vx: 0,
    spring: -1,
    sprung: 0,
    broken: false,
    fall: 0,
    ...extra,
  })

  it('bounces off a pad, falls through a breaking one, and dies off the bottom', () => {
    const base: Bound = { ...freshBound(1), x: 40, y: 88, vx: 0, vy: 2, cam: -200 }
    const bounced = stepBound({ ...base, pads: [pad('normal')] }, 0)
    expect(bounced.vy).toBeLessThan(0)
    expect(bounced.events.some((e) => e.type === 'bounce')).toBe(true)

    const broke = stepBound({ ...base, pads: [pad('breaking')] }, 0)
    expect(broke.vy).toBeGreaterThan(0)
    expect(broke.pads.find((p) => p.id === 99)?.broken).toBe(true)

    const sprung = stepBound({ ...base, pads: [pad('normal', { spring: 13 })] }, 0)
    expect(sprung.vy).toBeLessThan(bounced.vy)

    const gone = stepBound({ ...base, pads: [pad('vanish')] }, 0)
    expect(gone.pads.some((p) => p.id === 99)).toBe(false)

    const fell = stepBound({ ...base, y: base.cam + BOUND_H + 28, vy: 4, pads: [] }, 0)
    expect(fell.dead).toBe(true)
  })

  it('steers sideways and wraps around the screen edges', () => {
    const start = freshBound(1)
    const left = stepBound(start, -1)
    const right = stepBound(start, 1)
    expect(left.x).toBeLessThan(start.x)
    expect(right.x).toBeGreaterThan(start.x)
    const wrapped = stepBound({ ...start, x: 1, vx: -4 }, -1)
    expect(wrapped.x).toBeGreaterThan(BOUND_W / 2)
  })

  it('always leaves a reachable pad above', () => {
    let state = freshBound(9)
    let worst = 0
    for (let i = 0; i < 400; i += 1) {
      state = stepBound({ ...state, y: state.cam + 100, vy: -11 }, 0)
      const solid = state.pads
        .filter((p) => p.kind !== 'breaking')
        .map((p) => p.y)
        .sort((a, b) => a - b)
      for (let k = 1; k < solid.length; k += 1) worst = Math.max(worst, solid[k] - solid[k - 1])
    }
    expect(state.height).toBeGreaterThan(20000)
    expect(worst).toBeLessThan(160)
  })
})

describe('fuse', () => {
  it('accepts a listed word that contains the prompt and rejects the rest', () => {
    const state = freshFuse(4)
    const word = FUSE_WORDS.find((entry) => entry.includes(state.prompt))
    expect(word).toBeTruthy()
    const hit = submitFuse(state, word ?? '')
    expect(hit.score).toBe(1)
    expect(hit.time).toBe(hit.fuse)
    expect(hit.prompt).not.toBe('')
    expect(hit.used).toEqual([word])
    expect(submitFuse({ ...hit, prompt: state.prompt }, word ?? '').note).toMatch(/Already/)
    expect(submitFuse(state, `zz${state.prompt}zz`).note).toMatch(/list/)
    expect(submitFuse(state, 'qqqq').note).toMatch(/No /)
    expect(submitFuse(state, 'people').score).toBe(state.prompt && 'people'.includes(state.prompt) ? 1 : 0)
    let dying = { ...state, time: 1 }
    dying = stepFuse(dying)
    expect(dying.dead).toBe(false)
    expect(dying.players[0].lives).toBe(2)
    expect(dying.last?.kind).toBe('miss')
    dying = stepFuse({ ...dying, time: 1, players: [{ ...dying.players[0], lives: 1 }] })
    expect(dying.dead).toBe(true)
  })

  it('accepts plain inflections, unpacks the dictionary, and passes the bomb', () => {
    const has = (word: string) => ['stop', 'happy', 'make', 'cat'].includes(word)
    expect(isWord('cats', has)).toBe(true)
    expect(isWord('stopped', has)).toBe(true)
    expect(isWord('happily', has)).toBe(true)
    expect(isWord('making', has)).toBe(true)
    expect(isWord('catz', has)).toBe(false)
    expect(unpackWords('0cat2ts0dog')).toEqual(['cat', 'cats', 'dog'])
    const duel = freshFuse(3, { players: ['Ann', 'Bo'] })
    const word = FUSE_WORDS.find((entry) => entry.includes(duel.prompt)) ?? ''
    const passed = submitFuse(duel, word)
    expect(passed.turn).toBe(1)
    const out = stepFuse({ ...passed, time: 1, players: [passed.players[0], { ...passed.players[1], lives: 1 }] })
    expect(out.dead).toBe(true)
    expect(fuseWinner(out)).toBe(0)
  })

  it('gives a life back once every bonus letter is used', () => {
    const state = freshFuse(5)
    const word = FUSE_WORDS.find((entry) => entry.includes(state.prompt)) ?? ''
    const ready = {
      ...state,
      players: [{ ...state.players[0], lives: 2, letters: BONUS_LETTERS.filter((ch) => !word.includes(ch)) }],
    }
    const hit = submitFuse(ready, word)
    expect(hit.players[0].lives).toBe(3)
    expect(hit.players[0].letters).toEqual([])
  })
})

describe('blob', () => {
  it('steers, eats a pellet, splits, and loses to a larger cell once the shield is gone', () => {
    const state = freshBlob(2)
    const you = state.cells.find((cell) => cell.owner === 0)!
    const x0 = you.x
    stepBlob(state, { tx: you.x + 300, ty: you.y })
    expect(you.x).toBeGreaterThan(x0)
    const before = you.mass
    state.food.push({ x: you.x, y: you.y, hue: 0 })
    stepBlob(state, { tx: you.x, ty: you.y })
    expect(you.mass).toBeGreaterThan(before)

    you.mass = 80
    stepBlob(state, { tx: you.x + 200, ty: you.y, split: true })
    expect(state.cells.filter((cell) => cell.owner === 0)).toHaveLength(2)

    const setup = (shield: number): BlobGame => {
      const game = freshBlob(3)
      const mine = game.cells.find((cell) => cell.owner === 0)!
      game.cells = [mine, { ...game.cells.find((cell) => cell.owner === 1)!, x: mine.x + 4, y: mine.y, mass: 300 }]
      game.owners = game.owners.slice(0, 2)
      game.shield = shield
      return game
    }
    const shielded = setup(SHIELD_FRAMES)
    const home = shielded.cells[0]
    stepBlob(shielded, { tx: home.x, ty: home.y })
    expect(shielded.dead).toBe(false)
    const open = setup(0)
    stepBlob(open, { tx: open.cells[0].x, ty: open.cells[0].y })
    expect(open.dead).toBe(true)
    expect(open.events.some((event) => event.type === 'death' && event.by === 1)).toBe(true)
  })
})

describe('wyrm', () => {
  it('turns toward the aim, eats an orb, boosts at a cost, and dies on a rival body or the rim', () => {
    const state = freshWyrm(1)
    const you = state.snakes[0]
    const angle = you.angle
    stepWyrm(state, { aim: angle + 1, boost: false })
    expect(you.angle).toBeGreaterThan(angle)
    expect(you.angle - angle).toBeLessThan(0.2)

    const mass = you.mass
    state.orbs.push({ x: you.pts[0].x, y: you.pts[0].y, value: 2, hue: 0 })
    stepWyrm(state, { aim: you.angle, boost: false })
    expect(you.mass).toBe(mass + 2)

    you.mass = 40
    const head = { ...you.pts[0] }
    stepWyrm(state, { aim: you.angle, boost: true })
    expect(Math.hypot(you.pts[0].x - head.x, you.pts[0].y - head.y)).toBeGreaterThan(4)
    expect(you.mass).toBeLessThan(40)

    const crash = freshWyrm(2)
    const me = crash.snakes[0]
    const rival = crash.snakes[1]
    me.shield = 0
    rival.shield = 0
    const ahead = { x: me.pts[0].x + Math.cos(me.angle) * 4, y: me.pts[0].y + Math.sin(me.angle) * 4 }
    rival.pts = rival.pts.map((_, i) => ({ x: ahead.x - Math.sin(me.angle) * i, y: ahead.y + Math.cos(me.angle) * i }))
    rival.think = 99
    stepWyrm(crash, { aim: me.angle, boost: false })
    expect(crash.dead).toBe(true)
    expect(crash.events.some((event) => event.type === 'death' && event.id === 0 && event.by === rival.id)).toBe(true)
    // A dead snake leaves its length as food.
    expect(crash.orbs.length).toBeGreaterThan(ORBS)

    const rim = freshWyrm(3)
    rim.snakes[0].pts[0] = { x: WYRM_R - 2, y: 0 }
    stepWyrm(rim, { aim: 0, boost: false })
    expect(rim.dead).toBe(true)
  })
})

describe('pit', () => {
  it('swallows what fits, leaves what does not, eats a smaller hole, and ends on the clock', () => {
    const state = freshPit(1)
    const you = state.holes[0]
    const x0 = you.x
    stepPit(state, { tx: you.x + 300, ty: you.y })
    expect(you.x).toBeGreaterThan(x0)

    const small = state.things.find((thing) => thing.kind === 'cone')!
    const big = state.things.find((thing) => thing.kind === 'house')!
    Object.assign(small, { x: you.x, y: you.y })
    stepPit(state, { tx: you.x, ty: you.y })
    expect(small.fall).toBeGreaterThan(0)
    expect(you.score).toBeGreaterThanOrEqual(PIT_KINDS.cone.points)
    expect(you.r).toBeGreaterThan(START_R)
    Object.assign(big, { x: you.x, y: you.y })
    stepPit(state, { tx: you.x, ty: you.y })
    expect(big.fall).toBe(0)

    const rival = state.holes[1]
    you.r = 80
    Object.assign(rival, { x: you.x + 5, y: you.y, r: START_R, shield: 0, tx: you.x + 5, ty: you.y, think: 99 })
    stepPit(state, { tx: you.x, ty: you.y })
    expect(rival.alive).toBe(false)
    expect(state.events.some((event) => event.type === 'swallow' && event.victim === rival.id)).toBe(true)

    const clock = freshPit(2, 'normal', 1)
    for (let i = 0; i < 70; i += 1) stepPit(clock, { tx: 0, ty: 0 })
    expect(clock.over).toBe(true)
  })
})

describe('turf', () => {
  it('captures the cells a closed trail seals off', () => {
    const grid = Array.from({ length: TURF_N * TURF_N }, () => 0)
    grid[1 * TURF_N + 1] = 1
    const trail = [
      1 * TURF_N + 2,
      1 * TURF_N + 3,
      2 * TURF_N + 3,
      3 * TURF_N + 3,
      3 * TURF_N + 2,
      3 * TURF_N + 1,
      2 * TURF_N + 1,
    ]
    const next = claimTurf(grid, trail, 1)
    expect(next[2 * TURF_N + 2]).toBe(1)
    expect(next[1 * TURF_N + 2]).toBe(1)
    expect(next[10 * TURF_N + 10]).toBe(0)
  })

  const advance = (state: Turf, moves = 1) => {
    for (let i = 0; i < moves * STEP; i += 1) stepTurf(state)
  }
  const alone = (seed: number) => {
    const state = freshTurf(seed)
    for (const bot of state.players.slice(1)) {
      bot.alive = false
      bot.respawn = 1e9
    }
    return state
  }

  it('waits in its patch until you move, then claims a loop', () => {
    const state = alone(1)
    const you = state.players[0]
    const start = { x: you.x, y: you.y }
    for (let i = 0; i < 40; i += 1) stepTurf(state)
    expect(you.x).toBe(start.x)
    const area = you.area
    // Out of the patch, across, and back in.
    steerTurf(state, 0)
    advance(state, 5)
    expect(you.trail.length).toBeGreaterThan(0)
    steerTurf(state, 1)
    advance(state, 2)
    steerTurf(state, 2)
    advance(state, 3)
    expect(state.dead).toBe(false)
    expect(you.trail).toHaveLength(0)
    expect(you.area).toBeGreaterThan(area)
  })

  it('ends you on your own trail and on the edge, and cuts a rival who leaves a trail in your way', () => {
    const self = alone(1)
    const me = self.players[0]
    steerTurf(self, 0)
    advance(self, 5)
    steerTurf(self, 1)
    advance(self, 1)
    steerTurf(self, 2)
    advance(self, 1)
    steerTurf(self, 3)
    advance(self, 1)
    expect(self.dead).toBe(true)
    expect(self.events.some((event) => event.type === 'death' && event.by === me.id)).toBe(true)

    const edge = alone(1)
    steerTurf(edge, 3)
    advance(edge, TURF_N)
    expect(edge.dead).toBe(true)

    const cut = alone(1)
    const you = cut.players[0]
    const rival = cut.players[1]
    rival.alive = true
    const mark = cellOf(you.x, you.y - 4)
    rival.trail = [mark]
    rival.x = rival.px = 0
    rival.y = rival.py = 0
    rival.dir = -1
    cut.trails[mark] = rival.id
    cut.grid[cellOf(0, 0)] = rival.id
    steerTurf(cut, 0)
    advance(cut, 4)
    expect(rival.alive).toBe(false)
    expect(you.kills).toBe(1)
    expect(cut.dead).toBe(false)
  })
})

describe('search', () => {
  it('finds the new games by name and by what you do in them', () => {
    expect(searchTools('hill haul').some((tool) => tool.id === 'haul')).toBe(true)
    expect(searchTools('bounce').some((tool) => tool.id === 'bound')).toBe(true)
    expect(searchTools('short fuse').some((tool) => tool.id === 'fuse')).toBe(true)
    expect(searchTools('skill test').some((tool) => tool.id === 'bench')).toBe(true)
    expect(searchTools('chimp').some((tool) => tool.id === 'bench')).toBe(true)
    expect(searchTools('quick clues').some((tool) => tool.id === 'show')).toBe(true)
    expect(searchTools('blob').some((tool) => tool.id === 'blob')).toBe(true)
    expect(searchTools('worm').some((tool) => tool.id === 'wyrm')).toBe(true)
    expect(searchTools('hungry').some((tool) => tool.id === 'pit')).toBe(true)
    expect(searchTools('territory').some((tool) => tool.id === 'turf')).toBe(true)
    expect(searchTools('five letter word').some((tool) => tool.id === 'guess')).toBe(true)
    expect(searchTools('sudoku')[0]?.id).toBe('sudoku')
  })
})
