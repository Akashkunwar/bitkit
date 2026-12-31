import { describe, expect, it } from 'vitest'
import { freshLedge, isSolid, LEDGE_LEVELS, makeLedge, stepLedge, TILE } from '../lib/games/ledge'
import { freshRaid, stepRaid } from '../lib/games/raid'
import { curveAt, freshRally, MAX_SPEED, RALLY_TRACK, rallyScore, SEG, stepRally } from '../lib/games/rally'
import { BASE_AT, brickAt, freshTanks, groundAt, stepTanks, TANK_CELL, TANK_MAPS, type Tanks } from '../lib/games/tanks'
import { buildStage, freshBlast, stepBlast } from '../lib/games/blast'
import { BRAWL_STATS, freshBrawl, makeFoe, stepBrawl, type Brawl, type BrawlInput } from '../lib/games/brawl'
import { freshSquadron, makeBandit, makeBoss, stepSquadron, type Squad } from '../lib/games/squadron'
import { CLIMB_LADDERS, CLIMB_TOP, freshClimb, stepClimb, surface } from '../lib/games/climb'
import { BALL_R, flipperLine, freshPins, PINS_BUMPERS, PINS_H, stepPins } from '../lib/games/pins'
import { freshRing, RING_HP, RING_IDLE, stepRing } from '../lib/games/ring'
import { searchTools } from '../registry'

const still = { left: false, right: false, jump: false }
const raidStill = { left: false, right: false, jump: false, fire: false, aimUp: false }
const rallyStill = { left: false, right: false, accel: false, brake: false, attack: false }
const tankStill = { dir: null, fire: false } as const
const blastStill = { dc: 0, dr: 0, bomb: false }
const brawlStill: BrawlInput = { left: false, right: false, punch: false, kick: false }
const squadStill = { left: false, right: false, up: false, down: false, fire: false }
const climbStill = { left: false, right: false, up: false, down: false }
const pinsStill = { left: false, right: false, plunge: false }
const ringStill = RING_IDLE

describe('retro games', () => {
  it('jumps higher while held, stomps, banks a coin, and bumps a block', () => {
    const jumped = stepLedge(freshLedge(), { ...still, jump: true })
    expect(jumped.vy).toBeLessThan(0)
    const peak = (frames: number) => {
      let s = freshLedge()
      let top = s.y
      for (let i = 0; i < 60; i += 1) {
        s = stepLedge(s, { ...still, jump: i < frames })
        top = Math.min(top, s.y)
      }
      return freshLedge().y - top
    }
    expect(peak(30)).toBeGreaterThan(peak(3) * 1.8)

    // Coyote time: a jump pressed just after running off a ledge still works.
    const ledge = freshLedge()
    const late = stepLedge({ ...ledge, grounded: false, coyote: 3, vy: 1 }, { ...still, jump: true })
    expect(late.vy).toBeLessThan(0)
    // Buffer: a press just before landing jumps on touchdown.
    let buffered = stepLedge({ ...ledge, y: ledge.y - 6, vy: 2, grounded: false, coyote: 0 }, { ...still, jump: true })
    for (let i = 0; i < 4 && buffered.vy >= 0; i += 1) buffered = stepLedge(buffered, { ...still, jump: true })
    expect(buffered.vy).toBeLessThan(0)

    const start = freshLedge()
    const enemy = start.enemies.find((walker) => walker.alive)
    expect(enemy).toBeTruthy()
    const stomped = stepLedge({ ...start, x: enemy!.x, y: enemy!.y - 10, vy: 3 }, still)
    expect(stomped.score).toBeGreaterThanOrEqual(100)
    expect(stomped.vy).toBeLessThan(0)

    const side = stepLedge(
      { ...start, x: enemy!.x - 4, y: enemy!.y, vy: 0, enemies: [{ ...enemy!, awake: true }] },
      still,
    )
    expect(side.dying).toBeGreaterThan(0)

    const home = freshLedge()
    let cx = 0
    let cy = 0
    home.rows.forEach((row, y) => {
      ;[...row].forEach((ch, x) => {
        if (ch === 'o' && cx === 0) {
          cx = x
          cy = y
        }
      })
    })
    const coined = stepLedge({ ...home, x: cx * TILE, y: cy * TILE, vy: 0 }, still)
    expect(coined.score).toBe(200)
    expect(coined.coins).toBe(1)

    // Jumping into a ? block from below empties it and pays a coin.
    const qx = home.rows[9].indexOf('?')
    const bumped = stepLedge({ ...home, x: qx * TILE + 2, y: 10 * TILE + 1, vy: -4, grounded: false }, still)
    expect(bumped.rows[9][qx]).toBe('X')
    expect(bumped.coins).toBe(1)
  })

  it('slides down the flagpole, tallies the clock, and moves on', () => {
    const rows = LEDGE_LEVELS[LEDGE_LEVELS.length - 1]
    const fy = rows.findIndex((row) => row.includes('F'))
    const fx = rows[fy].indexOf('F')
    let state = { ...makeLedge(rows, LEDGE_LEVELS.length - 1, 0, 3), x: fx * TILE - 5, y: (fy - 6) * TILE }
    state = stepLedge(state, { ...still, right: true })
    expect(state.goal).toBeGreaterThan(0)
    expect(state.score).toBeGreaterThan(0)
    for (let i = 0; i < 2000 && !state.won; i += 1) state = stepLedge(state, still)
    expect(state.won).toBe(true)
    expect(state.time).toBe(0)
  })

  it('finishes each stage by running and jumping the gaps', () => {
    const finish = (level: number) => {
      let state = { ...makeLedge(LEDGE_LEVELS[level], level, 0, 3), enemies: [], bars: [] }
      let hold = 0
      const at = (tx: number, ty: number) => state.rows[ty]?.[tx] ?? ' '
      for (let i = 0; i < 9000 && state.level === level && !state.won && !state.dying; i += 1) {
        if (!state.goal) {
          const tx = Math.floor((state.x + 12 + 8) / TILE)
          const feet = Math.floor((state.y + 15 + 2) / TILE)
          const wall = isSolid(at(tx, Math.floor((state.y + 8) / TILE))) || isSolid(at(tx, Math.floor(state.y / TILE)))
          const pit = !isSolid(at(tx, feet)) && at(tx, feet) !== '-'
          if (state.grounded && hold > 0 && hold < 20) hold = 0
          else if ((wall || pit) && state.grounded && hold === 0) hold = 26
        }
        const jump = hold > 0
        if (hold > 0) hold -= 1
        state = stepLedge(state, { left: false, right: true, jump, run: true })
      }
      return state.won || state.level !== level
    }
    LEDGE_LEVELS.forEach((rows, level) => {
      expect(rows).toHaveLength(15)
      rows.forEach((row) => expect(row).toHaveLength(rows[0].length))
      expect(finish(level)).toBe(true)
    })
  })

  it('fires ahead and upward, and a shot drops a soldier', () => {
    const ahead = stepRaid(freshRaid(), { ...raidStill, fire: true })
    expect(ahead.bullets.some((bullet) => !bullet.foe && bullet.vx > 0)).toBe(true)
    const upward = stepRaid(freshRaid(), { ...raidStill, fire: true, aimUp: true })
    expect(upward.bullets.some((bullet) => !bullet.foe && bullet.vy < 0)).toBe(true)
    const jumped = stepRaid(freshRaid(), { ...raidStill, jump: true })
    expect(jumped.vy).toBeLessThan(0)
    const diagonal = stepRaid(freshRaid(), { ...raidStill, right: true, up: true, fire: true })
    const shot = diagonal.bullets.find((bullet) => !bullet.foe)!
    expect(shot.vx).toBeGreaterThan(0)
    expect(shot.vy).toBeLessThan(0)
    const prone = stepRaid(freshRaid(), { ...raidStill, down: true })
    expect(prone.prone).toBe(true)

    const start = stepRaid(freshRaid(), raidStill)
    const foe = start.foes.find((item) => item.kind === 'rifle')!
    expect(foe).toBeTruthy()
    const hit = stepRaid(
      { ...start, bullets: [{ x: foe.x + 6, y: foe.y + 8, vx: 0, vy: 0, foe: false, kind: 'n', life: 10 }] },
      raidStill,
    )
    expect(hit.score).toBe(200)
    expect(hit.foes.some((item) => item.id === foe.id)).toBe(false)

    const exposed = { ...start, hurt: 0 }
    const struck = stepRaid(
      { ...exposed, bullets: [{ x: exposed.x + 6, y: exposed.y + 12, vx: 0, vy: 0, foe: true, kind: 'e', life: 10 }] },
      raidStill,
    )
    expect(struck.dying).toBeGreaterThan(0)
  })

  it('breaks the gate and moves to the next stage', () => {
    let state = stepRaid(freshRaid(), raidStill)
    const core = state.boss.parts.find((part) => part.kind === 'core')!
    state = {
      ...state,
      cam: state.boss.x,
      boss: {
        ...state.boss,
        awake: true,
        parts: state.boss.parts.map((part) => ({ ...part, hp: part.kind === 'core' ? 1 : part.hp })),
      },
      bullets: [{ x: core.x + 4, y: core.y + 8, vx: 0, vy: 0, foe: false, kind: 'n', life: 10 }],
    }
    state = stepRaid(state, raidStill)
    expect(state.boss.dying).toBeGreaterThan(0)
    for (let i = 0; i < 400 && state.stage === 0; i += 1) state = stepRaid(state, raidStill)
    expect(state.stage).toBe(1)
  })

  it('waits for the countdown, runs wide in a bend, passes a rival, and knocks one out', () => {
    const start = freshRally()
    stepRally(start, { ...rallyStill, accel: true })
    expect(start.speed).toBe(0)
    start.count = 0
    stepRally(start, { ...rallyStill, accel: true })
    expect(start.speed).toBeGreaterThan(0)

    const bend = RALLY_TRACK.find((seg) => seg.curve > 3)!
    const wide = freshRally()
    Object.assign(wide, { count: 0, z: bend.index * SEG, speed: MAX_SPEED, x: 0 })
    stepRally(wide, { ...rallyStill, accel: true })
    expect(wide.x).toBeLessThan(0)

    const pass = freshRally()
    Object.assign(pass, { count: 0, speed: MAX_SPEED, x: -0.8 })
    Object.assign(pass.rivals[0], { z: pass.z + 20, x: 0.8, lane: 0.8 })
    stepRally(pass, { ...rallyStill, accel: true })
    expect(pass.events.some((event) => event.type === 'pass' && event.id === 1)).toBe(true)

    const fight = freshRally()
    fight.count = 0
    const rival = fight.rivals[0]
    for (let round = 0; round < 3; round += 1) {
      Object.assign(rival, { z: fight.z + 40, x: fight.x + 0.3, lane: fight.x + 0.3 })
      fight.cool = 0
      stepRally(fight, { ...rallyStill, attack: true })
      expect(fight.events.some((event) => event.type === 'hit' && event.id === 1)).toBe(true)
    }
    expect(rival.down).toBeGreaterThan(0)
    expect(fight.kos).toBe(1)
    expect(rallyScore(fight)).toBe(300)
  })

  it('lets a plain line win on easy but not every time on normal', () => {
    // Follows the bend ahead, brakes for the sharp ones, and swings at whoever is near.
    const ride = (level: 'easy' | 'normal', seed: number) => {
      const race = freshRally(level, seed * 37 + 1)
      for (let f = 0; !race.finished && f < 20000; f += 1) {
        const bend = curveAt(race.z + 1200)
        const want = bend * 0.12
        const brake = Math.abs(bend) > 4 && race.speed > MAX_SPEED * 0.8
        stepRally(race, {
          left: race.x > want + 0.05,
          right: race.x < want - 0.05,
          accel: !brake,
          brake,
          attack: f % 30 === 0,
        })
      }
      return race.place
    }
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8]
    expect(seeds.map((seed) => ride('easy', seed)).every((place) => place === 1)).toBe(true)
    const normal = seeds.map((seed) => ride('normal', seed))
    expect(normal.some((place) => place > 1)).toBe(true)
    expect(normal.every((place) => place <= 4)).toBe(true)
  })

  it('bites a brick strip, stops on steel, kills a tank, loses the beacon, and clears a stage', () => {
    TANK_MAPS.forEach((rows) => {
      expect(rows).toHaveLength(13)
      rows.forEach((row) => expect(row).toHaveLength(13))
    })
    const start = { ...freshTanks(), spawnClock: 9999 }
    const shell = (x: number, y: number, dir: 'up' | 'down' | 'left' | 'right', foe = false) => ({
      id: 900,
      x,
      y,
      dir,
      speed: foe ? 2 : 2.8,
      owner: foe ? 77 : 0,
      foe,
      power: false,
    })
    const run = (state: Tanks, frames: number) => {
      let next = state
      for (let i = 0; i < frames; i += 1) next = stepTanks(next, tankStill)
      return next
    }
    // The brick in cell (1, 2) loses only the strip facing the shell.
    expect(brickAt(start, 4, 10)).toBe(true)
    const bitten = run({ ...start, shells: [shell(6, 2 * TANK_CELL + 8, 'right')] }, 8)
    expect(bitten.shells).toHaveLength(0)
    expect(brickAt(bitten, 4, 10)).toBe(false)
    expect(brickAt(bitten, 5, 10)).toBe(true)
    // Steel in row 5 stops a shell and stays.
    const steel = run({ ...start, shells: [shell(5 * TANK_CELL + 8, 6 * TANK_CELL + 8, 'up')] }, 12)
    expect(steel.shells).toHaveLength(0)
    expect(groundAt(steel, 10, 11)).toBe('S')
    // A player shell destroys a basic tank and scores.
    const foe = { ...start.player, id: 5, kind: 'basic' as const, x: 40, y: 100, spawn: 0, shield: 0, hp: 1 }
    const shot = stepTanks({ ...start, foes: [foe], shells: [shell(48, 112, 'down')] }, tankStill)
    expect(shot.foes).toHaveLength(0)
    expect(shot.score).toBe(100)
    expect(shot.kills.basic).toBe(1)
    // Opposing shells cancel out.
    const cancel = stepTanks(
      { ...start, shells: [shell(40, 104, 'down'), { ...shell(40, 110, 'up', true) }] },
      tankStill,
    )
    expect(cancel.shells).toHaveLength(0)
    // An enemy shell on the beacon ends the run.
    const lost = stepTanks({ ...start, shells: [shell(BASE_AT.x + 8, BASE_AT.y + 4, 'down', true)] }, tankStill)
    expect(lost.base).toBe(false)
    expect(lost.dead).toBe(true)
    expect(lost.lost).toBe('base')
    // An empty reserve and field moves on to the next stage.
    const cleared = run({ ...start, reserve: [], foes: [] }, 205)
    expect(cleared.stage).toBe(1)
    expect(cleared.score).toBe(start.score)
  })

  const blastPlaying = () => {
    const state = freshBlast(3)
    for (let i = 0; i < 90; i += 1) stepBlast(state, blastStill)
    expect(state.mode).toBe('play')
    state.enemies = []
    state.rows = state.rows.map((row) => row.replace(/\+/g, ' '))
    state.hidden = {}
    return state
  }

  it('burns a brick, stops the fire there, and reveals what it hid', () => {
    const state = blastPlaying()
    state.rows[1] = state.rows[1].slice(0, 5) + '+' + state.rows[1].slice(6)
    state.hidden['5,1'] = 'range'
    state.x = 9
    state.y = 9
    state.bombs = [{ c: 3, r: 1, fuse: 1, range: 4, armed: true }]
    stepBlast(state, blastStill)
    expect(state.flames.some((f) => f.c === 4 && f.r === 1)).toBe(true)
    expect(state.flames.some((f) => f.c === 6 && f.r === 1)).toBe(false)
    for (let i = 0; i < 40; i += 1) stepBlast(state, blastStill)
    expect(state.rows[1][5]).toBe(' ')
    expect(state.items).toEqual([{ c: 5, r: 1, kind: 'range' }])
  })

  it('sets off a bomb caught in another blast', () => {
    const state = blastPlaying()
    state.x = 11
    state.y = 11
    state.bombs = [
      { c: 1, r: 3, fuse: 1, range: 2, armed: true },
      { c: 3, r: 3, fuse: 140, range: 2, armed: true },
    ]
    stepBlast(state, blastStill)
    expect(state.bombs).toHaveLength(1)
    for (let i = 0; i < 6; i += 1) stepBlast(state, blastStill)
    expect(state.bombs).toHaveLength(0)
    expect(state.flames.some((f) => f.c === 5 && f.r === 3)).toBe(true)
  })

  it('kills a crawler in the fire and opens the door once the floor is clear', () => {
    const state = blastPlaying()
    state.enemies = [{ c: 4, r: 1, dir: 1, kind: 'balloon', alive: true, dying: 0 }]
    state.flames = [{ c: 4, r: 1, life: 8, axis: 'h', end: false }]
    state.door = { c: 1, r: 3, seen: true }
    stepBlast(state, blastStill)
    expect(state.enemies.every((enemy) => !enemy.alive)).toBe(true)
    expect(state.events.some((event) => event.type === 'open')).toBe(true)
    expect(state.score).toBe(100)
    for (let i = 0; i < 80; i += 1) stepBlast(state, { dc: 0, dr: 1, bomb: false })
    expect(state.mode).toBe('clear')
    for (let i = 0; i < 150; i += 1) stepBlast(state, blastStill)
    expect(state.stage).toBe(2)
  })

  it('places one bomb at a time, walks off it, then cannot walk back through it', () => {
    const state = blastPlaying()
    stepBlast(state, { dc: 0, dr: 0, bomb: true })
    stepBlast(state, { dc: 0, dr: 0, bomb: true })
    expect(state.bombs).toHaveLength(1)
    for (let i = 0; i < 40; i += 1) stepBlast(state, { dc: 1, dr: 0, bomb: false })
    expect(state.x).toBeGreaterThan(1.9)
    expect(state.bombs[0].armed).toBe(true)
    for (let i = 0; i < 40; i += 1) stepBlast(state, { dc: -1, dr: 0, bomb: false })
    expect(state.x).toBeGreaterThan(1.85)
  })

  it('slides round a pillar corner when slightly off the lane', () => {
    const state = blastPlaying()
    state.x = 1.3
    state.y = 1
    for (let i = 0; i < 30; i += 1) stepBlast(state, { dc: 0, dr: 1, bomb: false })
    expect(state.x).toBe(1)
    expect(state.y).toBeGreaterThan(1.5)
  })

  it('loses a life in the fire and ends after the last one', () => {
    const state = blastPlaying()
    state.lives = 1
    state.flames = [{ c: 1, r: 1, life: 10, axis: 'c', end: false }]
    stepBlast(state, blastStill)
    expect(state.mode).toBe('dying')
    for (let i = 0; i < 100; i += 1) stepBlast(state, blastStill)
    expect(state.mode).toBe('over')
    expect(state.dead).toBe(true)
  })

  it('builds stages with a hidden door and more enemies later', () => {
    const one = buildStage(1, 9)
    const six = buildStage(6, 9)
    expect(Object.values(one.hidden)).toContain('door')
    expect(six.enemies.length).toBeGreaterThan(one.enemies.length)
    expect(one.rows[1][1]).toBe(' ')
    expect(one.rows[1][2]).toBe(' ')
    expect(one.rows[2][1]).toBe(' ')
  })

  it('lands a combo in front, misses behind, reads a wind-up, and walks into the next stage', () => {
    const play = (state: Brawl, frames: number, input: (frame: number) => Partial<BrawlInput> = () => ({})) => {
      let s = state
      for (let i = 0; i < frames; i += 1) s = stepBrawl(s, { ...brawlStill, ...input(i) })
      return s
    }
    const start = freshBrawl()
    const front = play({ ...start, foes: [makeFoe('thug', start.hero.x + 22)] }, 8, (i) => ({ punch: i === 0 }))
    expect(front.foes[0].hp).toBeLessThan(BRAWL_STATS.thug.hp)
    const behind = play({ ...start, foes: [makeFoe('thug', start.hero.x - 40)] }, 8, (i) => ({ punch: i === 0 }))
    expect(behind.foes[0].hp).toBe(BRAWL_STATS.thug.hp)

    // Three quick punches chain into an uppercut that floors the foe.
    let s: Brawl = { ...start, foes: [makeFoe('brute', start.hero.x + 22)] }
    let floored = false
    for (let i = 0; i < 60; i += 1) {
      s = stepBrawl(s, { ...brawlStill, punch: i % 6 === 0 && i < 40 })
      if (s.foes[0].state === 'down') floored = true
    }
    expect(floored).toBe(true)

    // Standing in reach gets you hit; stepping off the line during the wind-up does not.
    const close = { ...start, foes: [makeFoe('thug', start.hero.x + 22, start.hero.y)] }
    expect(play(close, 45).hero.hp).toBeLessThan(100)
    expect(play(close, 45, () => ({ down: true })).hero.hp).toBe(100)

    // With the last fight won, walking to the end loads the next stage.
    const end = play({ ...start, wave: 3, cam: 1000, hero: { ...start.hero, x: 1370 } }, 150, () => ({ right: true }))
    expect(end.stage).toBe(1)
    expect(end.score).toBe(start.score)
  })

  it('downs a plane for points, loses a life to a bullet but not mid-roll, powers up, and beats a boss', () => {
    const start = freshSquadron()
    const hit = stepSquadron(
      {
        ...start,
        foes: [makeBandit('fighter', 100, 80)],
        shots: [{ x: 100, y: 86, vx: 0, vy: -6.2, foe: false, r: 2, dmg: 1 }],
      },
      squadStill,
    )
    expect(hit.foes).toHaveLength(0)
    expect(hit.score).toBe(100)

    const bullet = { x: start.x, y: start.y, vx: 0, vy: 0, foe: true, r: 2.6, dmg: 1 }
    const shot = stepSquadron({ ...start, shots: [bullet] }, squadStill)
    expect(shot.lives).toBe(2)
    const rolling = stepSquadron({ ...start, roll: 30, shots: [bullet] }, squadStill)
    expect(rolling.lives).toBe(3)
    const ram = stepSquadron({ ...start, foes: [makeBandit('looper', start.x, start.y)] }, squadStill)
    expect(ram.lives).toBe(2)

    const powered = stepSquadron({ ...start, items: [{ x: start.x, y: start.y, kind: 'P', t: 0 }] }, squadStill)
    expect(powered.gun).toBe(1)
    const twin = stepSquadron({ ...powered, cool: 0 }, { ...squadStill, fire: true })
    expect(twin.shots.filter((s) => !s.foe)).toHaveLength(2)

    const boss = { ...makeBoss(0), y: 62, arrive: 1, hp: 1, parts: [] }
    let fight: Squad = {
      ...start,
      phase: 'boss',
      frame: 3000,
      next: 99,
      boss,
      shots: [{ x: boss.x, y: boss.y + 4, vx: 0, vy: 0, foe: false, r: 2, dmg: 1 }],
    }
    for (let i = 0; i < 600 && fight.stage === 0; i += 1) fight = stepSquadron(fight, squadStill)
    expect(fight.stage).toBe(1)
    expect(fight.score).toBeGreaterThanOrEqual(5000)
  })

  it('has a climbing stage that can be won and drums that roll to the fire', () => {
    let s = freshClimb()
    // Take the first whole ladder at each level, with the drums kept out of the way.
    for (let i = 0; i < 6000 && !s.clear; i += 1) {
      const ladder = CLIMB_LADDERS.find((l) => l.bottom === s.level && !l.broken)!
      const gap = ladder.x - 6 - s.x
      const there = Math.abs(gap) < 2 || s.ladder >= 0
      s = stepClimb(
        { ...s, barrels: [], flames: [] },
        { left: !there && gap < 0, right: !there && gap > 0, up: there, down: false },
      )
    }
    expect(s.clear).toBeGreaterThan(0)
    expect(s.lives).toBe(3)

    // Left alone long enough, a drum finds its way down every plank and lights a flame.
    let idle = { ...freshClimb(), hurt: 1e9 }
    let lowest = 9
    for (let i = 0; i < 4000 && lowest > 0; i += 1) {
      idle = stepClimb({ ...idle, dying: 0, hurt: 1e9 }, climbStill)
      for (const b of idle.barrels) lowest = Math.min(lowest, b.level)
    }
    expect(lowest).toBe(0)
  })

  it('jumps, climbs, loses a life to a barrel, smashes one with a hammer, and clears the stage', () => {
    const jumped = stepClimb(freshClimb(), { ...climbStill, jump: true })
    expect(jumped.vy).toBeLessThan(0)

    const foot = CLIMB_LADDERS.find((ladder) => ladder.bottom === 0 && !ladder.broken)!
    let climbing = stepClimb(
      { ...freshClimb(), x: foot.x - 6, y: surface(0, foot.x) - 16 },
      { ...climbStill, up: true },
    )
    expect(climbing.ladder).toBeGreaterThanOrEqual(0)
    for (let i = 0; i < 120 && climbing.ladder >= 0; i += 1) climbing = stepClimb(climbing, { ...climbStill, up: true })
    expect(climbing.level).toBe(1)

    const broken = CLIMB_LADDERS.find((ladder) => ladder.bottom === 0 && ladder.broken)!
    const stuck = stepClimb(
      { ...freshClimb(), x: broken.x - 6, y: surface(0, broken.x) - 16 },
      { ...climbStill, up: true },
    )
    expect(stuck.ladder).toBe(-1)

    const start = freshClimb()
    const keg = {
      id: 99,
      x: start.x + 6,
      y: start.y + 10,
      vx: 0,
      vy: 0,
      level: 0,
      mode: 'roll' as const,
      blue: false,
      jumped: false,
      spin: 0,
    }
    let crushed = stepClimb({ ...start, barrels: [keg] }, climbStill)
    expect(crushed.dying).toBeGreaterThan(0)
    for (let i = 0; i < 200 && crushed.dying; i += 1) crushed = stepClimb(crushed, climbStill)
    expect(crushed.lives).toBe(2)

    const smashed = stepClimb({ ...start, hammer: 300, barrels: [{ ...keg, x: start.x + 18 }] }, climbStill)
    expect(smashed.barrels).toHaveLength(0)
    expect(smashed.score).toBe(300)
    expect(smashed.dying).toBe(0)

    const top = CLIMB_LADDERS.find((ladder) => ladder.top === CLIMB_TOP)!
    let rescued = { ...freshClimb(), level: CLIMB_TOP - 1, x: top.x - 6, y: surface(CLIMB_TOP - 1, top.x) - 16 }
    for (let i = 0; i < 200 && !rescued.clear; i += 1) rescued = stepClimb(rescued, { ...climbStill, up: true })
    expect(rescued.clear).toBeGreaterThan(0)
    for (let i = 0; i < 300 && rescued.stage === 0; i += 1) rescued = stepClimb(rescued, climbStill)
    expect(rescued.stage).toBe(1)
    expect(rescued.score).toBeGreaterThanOrEqual(4000)
  })

  it('launches, drops the ball, kicks it off a bumper and a flipper, saves, and drains a ball', () => {
    const plunger = freshPins()
    for (let i = 0; i < 30; i += 1) stepPins(plunger, { ...pinsStill, plunge: true })
    expect(plunger.ready).toBe(true)
    stepPins(plunger, pinsStill)
    expect(plunger.ready).toBe(false)
    expect(plunger.vy).toBeLessThan(-10)

    const falling = stepPins({ ...freshPins(), ready: false, x: 160, y: 300, vx: 0, vy: 0 }, pinsStill)
    expect(falling.vy).toBeGreaterThan(0)

    const bumper = PINS_BUMPERS[0]
    const bumped = stepPins(
      { ...freshPins(), ready: false, x: bumper.x, y: bumper.y - bumper.r - BALL_R - 1, vx: 0, vy: 3 },
      pinsStill,
    )
    expect(bumped.score).toBeGreaterThanOrEqual(100)
    expect(bumped.vy).toBeLessThan(0)

    const resting = freshPins()
    const [ax, ay, bx, by] = flipperLine(resting.flippers[0])
    Object.assign(resting, { ready: false, x: (ax + bx) / 2, y: (ay + by) / 2 - 15, vx: 0, vy: 0 })
    for (let i = 0; i < 4; i += 1) stepPins(resting, { ...pinsStill, left: true })
    expect(resting.vy).toBeLessThan(-4)

    // A fast ball cannot pass through a wall.
    const fast = { ...freshPins(), ready: false, x: 120, y: 330, vx: -17, vy: 0 }
    for (let i = 0; i < 6; i += 1) stepPins(fast, pinsStill)
    expect(fast.x).toBeGreaterThan(12)

    const saved = stepPins({ ...freshPins(), ready: false, x: 165, y: PINS_H + 30, vx: 0, vy: 2, save: 60 }, pinsStill)
    expect(saved.balls).toBe(3)
    expect(saved.events.some((event) => event.type === 'save')).toBe(true)
    const drained = stepPins({ ...freshPins(), ready: false, x: 165, y: PINS_H + 30, vx: 0, vy: 2 }, pinsStill)
    expect(drained.balls).toBe(2)
    expect(drained.ready).toBe(true)
  })

  it('dodges a telegraphed blow, takes a hit, counters the opening, and moves on after a knockout', () => {
    const fight = { ...freshRing(), mode: 'fight' as const }
    const winding = (blow: 'jab' | 'hookL') => ({
      ...fight,
      opp: { ...fight.opp, pose: 'tell' as const, blow, timer: 1, tellMax: 30, queue: [] },
    })
    const dodged = stepRing(winding('hookL'), { ...ringStill, right: true })
    expect(dodged.player.hp).toBe(RING_HP)
    expect(dodged.opp.whiffed).toBe(true)
    const into = stepRing(winding('hookL'), { ...ringStill, left: true })
    expect(into.player.hp).toBeLessThan(RING_HP)
    const tagged = stepRing(winding('jab'), ringStill)
    expect(tagged.player.hp).toBeLessThan(RING_HP)
    expect(tagged.player.pose).toBe('hurt')

    // The opening after a whiffed last blow.
    let open = dodged
    for (let i = 0; i < 12 && open.opp.pose !== 'open'; i += 1) open = stepRing(open, ringStill)
    expect(open.opp.pose).toBe('open')
    let counter = stepRing(open, { ...ringStill, punchL: true })
    for (let i = 0; i < 20; i += 1) counter = stepRing(counter, ringStill)
    expect(counter.opp.hp).toBeLessThan(open.opp.hp)
    expect(counter.player.stars).toBe(1)

    // A punch into the raised guard is blocked and costs stamina.
    const guarded = { ...fight, opp: { ...fight.opp, pose: 'idle' as const, guard: 'high' as const, timer: 99 } }
    let blocked = stepRing(guarded, { ...ringStill, up: true, punchR: true })
    for (let i = 0; i < 6; i += 1) blocked = stepRing(blocked, ringStill)
    expect(blocked.opp.hp).toBe(guarded.opp.hp)
    expect(blocked.player.hearts).toBeLessThan(guarded.player.hearts)

    // A third knockdown in the round wins the bout and brings the next opponent.
    const finishing = { ...open, opp: { ...open.opp, hp: 1, roundKd: 2 } }
    let won = stepRing(finishing, { ...ringStill, punchL: true })
    for (let i = 0; i < 20; i += 1) won = stepRing(won, ringStill)
    expect(won.mode).toBe('result')
    expect(won.result).toBe('win')
    for (let i = 0; i < 260 && won.foe === 0; i += 1) won = stepRing(won, ringStill)
    expect(won.foe).toBe(1)
    expect(won.mode).toBe('intro')
    expect(won.score).toBeGreaterThan(open.score)
  })

  it('is findable by name and by genre', () => {
    expect(searchTools('platformer').some((tool) => tool.id === 'ledge')).toBe(true)
    expect(searchTools('run and gun').some((tool) => tool.id === 'raid')).toBe(true)
    expect(searchTools('motorbike').some((tool) => tool.id === 'rally')).toBe(true)
    expect(searchTools('tanks').some((tool) => tool.id === 'tanks')).toBe(true)
    expect(searchTools('bomb').some((tool) => tool.id === 'blast')).toBe(true)
    expect(searchTools('pinball').some((tool) => tool.id === 'pins')).toBe(true)
    expect(searchTools('barrels').some((tool) => tool.id === 'climb')).toBe(true)
  })
})
