import { describe, expect, it } from 'vitest'
import { mulberry32 } from '../lib/games/random'
import { freshAsteroids, makeRock, stepAsteroids } from '../lib/games/asteroids'
import { freshInvaders, stepInvaders } from '../lib/games/invaders'
import { freshLander, stepLander } from '../lib/games/lander'
import { freshFlap, stepFlap } from '../lib/games/flap'
import { freshRunner, RUN_GROUND, stepRunner } from '../lib/games/runner'
import { freshHopper, HOP_CELL, HOP_START, stepHopper } from '../lib/games/hopper'
import { CYC_W, freshCycles, stepCycles } from '../lib/games/cycles'
import { dropStack, freshStack } from '../lib/games/stack'
import { CATCH_RIM, freshCatch, stepCatch } from '../lib/games/catch'
import { freshMole, whack } from '../lib/games/mole'
import { freshMissile, launchMissile, stepMissile } from '../lib/games/missile'
import { dizzyFrames, freshMuncher, MUNCHER_MAP, stepMuncher } from '../lib/games/muncher'
import { dropConnect, freshConnect, lineWinner } from '../lib/games/connect4'
import { flips, freshReversi, playReversi } from '../lib/games/reversi'
import { draughtMoves, freshDraughts, playDraughts } from '../lib/games/draughts'
import { freshFive, playFive } from '../lib/games/five'
import { freshLights, lightsOut, toggleLight } from '../lib/games/lights'
import { fifteenSolved, freshFifteen, slideFifteen } from '../lib/games/fifteen'
import { freshRepeat, pressRepeat, repeatScore, repeatTempo } from '../lib/games/repeat'
import { feedback, freshMaster, guessMaster } from '../lib/games/master'
import { freshHangman, guessLetter, wonHangman } from '../lib/games/hangman'
import { cpuShoot, freshShips, shootThem } from '../lib/games/ships'
import {
  canSplit,
  cardsValue,
  dealBlackjack,
  doubleBlackjack,
  finishBlackjack,
  freshBlackjack,
  handInfo,
  handValue,
  splitBlackjack,
  standBlackjack,
} from '../lib/games/blackjack'
import { freshKlondike, klondikeWon, toFoundation, toTableau } from '../lib/games/klondike'
import { freshPush, LEVELS, PAR, solvePush, stepPush } from '../lib/games/push'
import { freshSudoku, sudokuSolved } from '../lib/games/sudoku'
import {
  GUESS_WORDS,
  dailyWord,
  dayNumber,
  freshGuess,
  guessFor,
  isGuessWord,
  letterStates,
  markGuess,
  submitGuess,
} from '../lib/games/guess'
import { freshBoxes, playBoxes } from '../lib/games/boxes'
import { freshTowers, moveTower, towersWon } from '../lib/games/towers'
import { allowedCats, freshYacht, takeYacht, yachtScore, yachtTotal } from '../lib/games/yacht'
import { callHigher, cardLabel, freshHigher, higherOdds } from '../lib/games/higher'
import { freshPegs, playPeg } from '../lib/games/pegs'
import { freshMaze, glide, MAZE_E, MAZE_N, MAZE_S, MAZE_SIZES, MAZE_W, mazePath, moveMaze } from '../lib/games/maze'

describe('more classic games', () => {
  it('splits an asteroid that a shot hits', () => {
    const rand = mulberry32(4)
    const state = {
      ...freshAsteroids(rand),
      rocks: [{ ...makeRock(100, 100, 3, 1, rand), vx: 0, vy: 0 }],
      bolts: [{ x: 100, y: 100, vx: 0, vy: 0, life: 4 }],
    }
    const next = stepAsteroids(state, { left: false, right: false, thrust: false, fire: false }, () => 0.25)
    expect(next.score).toBe(20)
    expect(next.rocks).toHaveLength(2)
    expect(next.rocks.every((rock) => rock.size === 2)).toBe(true)
  })

  it('removes an invader under a shot', () => {
    const state = freshInvaders()
    const alien = state.aliens[state.aliens.length - 1]
    state.shot = { x: alien.x + 12, y: alien.y + 18 }
    const next = stepInvaders(state, 0, false)
    expect(next.aliens[next.aliens.length - 1].alive).toBe(false)
    expect(next.score).toBe(10)
    expect(next.shot).toBeNull()
  })

  it('lands softly on the pad and crashes a hard fall', () => {
    const idle = { left: false, right: false, thrust: false }
    const base = freshLander(1, 3)
    const pad = base.pads[0]
    const mid = (pad.x1 + pad.x2) / 2
    const landed = stepLander({ ...base, x: mid, y: pad.y - 15.2, vx: 0.1, vy: 0.4, wind: 0 }, idle)
    expect(landed.landed).toBe(true)
    expect(landed.pad).toBe(pad)
    const crashed = stepLander({ ...base, x: mid, y: pad.y - 15.2, vx: 0, vy: 3, wind: 0 }, idle)
    expect(crashed.crashed).toBe(true)
    expect(crashed.reason).toMatch(/too fast/)
  })

  it('flaps upward and a runner jumps off the ground', () => {
    const flap = stepFlap(freshFlap(), true)
    expect(flap.vy).toBeLessThan(0)
    const runner = stepRunner(freshRunner(), true)
    expect(runner.y).toBeLessThan(RUN_GROUND)
  })

  it('hops along the safe row', () => {
    const start = freshHopper()
    let next = stepHopper(start, { dc: -1, dr: 0 })
    for (let i = 0; i < 10; i += 1) next = stepHopper(next, null)
    expect(next.frog.x).toBe(start.frog.x - HOP_CELL)
    expect(next.frog.row).toBe(HOP_START)
    expect(next.lanes[0].offset).not.toBe(start.lanes[0].offset)
  })

  it('moves both light cycles forward', () => {
    const next = stepCycles(freshCycles(2, 1), [])
    expect(next.bikes[0].x).toBe(9)
    expect(next.bikes[1].x).toBe(CYC_W - 10)
    expect(next.over).toBe(false)
  })

  it('keeps only the overlapping part of a dropped block', () => {
    const start = freshStack()
    const dropped = dropStack({ ...start, cur: { ...start.cur, x: start.blocks[0].x + 20 } })
    expect(dropped.blocks[1].w).toBe(80)
    expect(dropped.last?.cut?.w).toBe(20)
    expect(dropped.score).toBe(1)
  })

  it('scores a catch and a whack', () => {
    const caught = stepCatch(
      { ...freshCatch(), x: 60, items: [{ x: 50, y: CATCH_RIM - 12, vy: 3, kind: 'apple', spin: 0 }], tick: 1 },
      0,
    )
    expect(caught.score).toBe(10)
    expect(caught.combo).toBe(1)
    const mole = freshMole()
    mole.holes[2] = { kind: 'mole', t: 12, stay: 50, hit: -1 }
    expect(whack(mole, 2).score).toBe(10)
    expect(whack(mole, 3).combo).toBe(0)
  })

  it('blasts a missile that sits inside the burst', () => {
    const state = {
      ...freshMissile(),
      toSpawn: 0,
      booms: [{ x: 200, y: 100, t: 20, max: 34, enemy: false, chain: 0 }],
      incoming: [{ x0: 200, y0: 0, x: 205, y: 100, tx: 200, ty: 420, speed: 0.5, mirv: false }],
    }
    const next = stepMissile(state, () => 0.5)
    expect(next.score).toBe(25)
    expect(next.incoming).toHaveLength(0)
    expect(launchMissile(freshMissile(), 40, 20).counters).toHaveLength(1)
  })

  it('builds a closed hedge maze where every grain of pollen can be reached', () => {
    expect(MUNCHER_MAP).toHaveLength(25)
    expect(MUNCHER_MAP.every((row) => row.length === 23)).toBe(true)
    const state = freshMuncher()
    expect(state.dots.filter((dot) => dot === 2)).toHaveLength(5)
    expect(state.dotsLeft).toBe(214)
    const seen = new Set<string>()
    const stack = [[11, 19]]
    while (stack.length) {
      const [x, y] = stack.pop()!
      const col = (x + 23) % 23
      const ch = MUNCHER_MAP[y]?.[col]
      if (!ch || ch === '#' || ch === '-' || seen.has(`${col},${y}`)) continue
      seen.add(`${col},${y}`)
      stack.push([col + 1, y], [col - 1, y], [col, y + 1], [col, y - 1])
    }
    state.dots.forEach((dot, i) => {
      if (dot) expect(seen.has(`${i % 23},${Math.floor(i / 23)}`)).toBe(true)
    })
  })

  const playing = () => {
    const state = freshMuncher(5)
    for (let i = 0; i < 120; i += 1) stepMuncher(state)
    expect(state.stage).toBe('play')
    return state
  }

  it('gathers pollen and turns early at a corner', () => {
    const state = playing()
    for (let i = 0; i < 20; i += 1) stepMuncher(state)
    expect(state.score).toBeGreaterThanOrEqual(10)
    expect(state.dotsLeft).toBeLessThan(214)
    // Heading right along row 3, a press of up just before column 7 turns there.
    state.beetles = []
    Object.assign(state.bee, { x: 6.7, y: 3, dir: 3, moving: true })
    stepMuncher(state, 0)
    expect(state.bee.dir).toBe(0)
    for (let i = 0; i < 6; i += 1) stepMuncher(state)
    expect(state.bee.x).toBeCloseTo(7)
    expect(state.bee.y).toBeLessThan(3)
  })

  it('wraps through both gaps in the hedge', () => {
    const state = playing()
    state.beetles = []
    for (const y of [5, 17]) {
      Object.assign(state.bee, { x: 0.1, y, dir: 1, next: 1 })
      for (let i = 0; i < 10; i += 1) stepMuncher(state)
      expect(state.bee.x).toBeGreaterThan(21)
    }
  })

  it('makes beetles dizzy with a sunflower and doubles each one bumped', () => {
    const state = playing()
    Object.assign(state.bee, { x: 1, y: 9.45, dir: 0, next: 0 })
    stepMuncher(state)
    expect(state.dizzyFor).toBeGreaterThan(0)
    expect(state.beetles.find((g) => g.name === 'stag')!.dizzy).toBe(true)
    const before = state.score
    const [a, b] = state.beetles
    Object.assign(a, { x: state.bee.x, y: state.bee.y, mode: 'active', dizzy: true })
    stepMuncher(state)
    expect(state.score - before).toBe(200)
    expect(a.mode).toBe('home')
    for (let i = 0; i < 40; i += 1) stepMuncher(state)
    Object.assign(b, { x: state.bee.x, y: state.bee.y, mode: 'active', dizzy: true })
    const mid = state.score
    stepMuncher(state)
    expect(state.score - mid).toBeGreaterThanOrEqual(400)
  })

  it('loses a life to a beetle and ends the run on the last one', () => {
    const state = playing()
    const stag = state.beetles[0]
    Object.assign(stag, { x: state.bee.x, y: state.bee.y, mode: 'active', dizzy: false })
    stepMuncher(state)
    expect(state.stage).toBe('dying')
    for (let i = 0; i < 150; i += 1) stepMuncher(state)
    expect(state.lives).toBe(2)
    expect(state.stage).toBe('ready')
    state.lives = 1
    state.stage = 'dying'
    state.timer = 0
    for (let i = 0; i < 150; i += 1) stepMuncher(state)
    expect(state.stage).toBe('over')
  })

  it('clears a level and starts the next one faster', () => {
    const state = playing()
    state.beetles = []
    state.dots = state.dots.map(() => 0)
    Object.assign(state.bee, { x: 6, y: 3, dir: 3, next: 3 })
    state.dots[3 * 23 + 6] = 1
    state.dotsLeft = 1
    stepMuncher(state)
    expect(state.stage).toBe('clear')
    for (let i = 0; i < 150; i += 1) stepMuncher(state)
    expect(state.level).toBe(2)
    expect(state.dotsLeft).toBe(214)
    expect(dizzyFrames(2)).toBeLessThan(dizzyFrames(1))
  })

  it('sends every beetle out of the burrow in time', () => {
    const state = playing()
    Object.assign(state.bee, { x: 3, y: 23, dir: 3, next: 3 })
    let left = 0
    for (let i = 0; i < 60 * 12 && state.stage === 'play'; i += 1) {
      stepMuncher(state)
      left = Math.max(left, state.beetles.filter((g) => g.mode === 'active').length)
    }
    expect(left).toBeGreaterThanOrEqual(3)
  })

  it('drops a connect-four winner and blocks nothing on an empty board', () => {
    let state = freshConnect()
    for (let n = 0; n < 4; n += 1) state = dropConnect({ ...state, turn: 1 }, 0)
    expect(lineWinner(state.cells)).toBe(1)
  })

  it('flips a flanked reversi disk', () => {
    const cells = freshReversi().cells
    expect(flips(cells, 19, 1)).toContain(27)
    const next = playReversi(freshReversi(), 19)
    expect(next.cells[19]).toBe(1)
    expect(next.cells[27]).toBe(1)
  })

  it('jumps in draughts and crowns nothing on the first step', () => {
    const cells = Array(64).fill(0)
    cells[35] = 1
    cells[26] = -1
    const jumps = draughtMoves(cells, 1)
    expect(jumps.some((move) => move.capture === 26)).toBe(true)
    const next = playDraughts({ ...freshDraughts(), cells, turn: 1, chain: -1, over: 0 }, jumps[0])
    expect(next.cells[26]).toBe(0)
  })

  it('ends a draughts turn when a man is crowned', () => {
    const cells = Array(64).fill(0)
    cells[17] = 1
    cells[10] = -1
    cells[12] = -1
    const next = playDraughts(
      { ...freshDraughts(), cells, turn: 1, chain: -1, over: 0 },
      { from: 17, to: 3, capture: 10 },
    )
    expect(next.cells[3]).toBe(2)
    expect(next.turn).toBe(-1)
    expect(next.chain).toBe(-1)
    expect(next.cells[12]).toBe(-1)
  })

  it('wins five in a row', () => {
    let state = freshFive()
    for (let col = 0; col < 5; col += 1) state = playFive({ ...state, turn: 1 }, col)
    expect(state.winner).toBe(1)
  })

  it('turns a light back off', () => {
    const on = toggleLight(Array(25).fill(false), 12)
    expect(on.filter(Boolean)).toHaveLength(5)
    expect(lightsOut(toggleLight(on, 12))).toBe(true)
    let n = 0
    expect(freshLights(() => (n = (n + 1) % 9) / 10).some(Boolean)).toBe(true)
  })

  it('slides the fifteen blank only when the tile is beside it', () => {
    const tiles = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 0, 15]
    expect(slideFifteen(tiles, 15)[15]).toBe(0)
    expect(freshFifteen(() => 0.3)).toHaveLength(16)
    expect(fifteenSolved([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0])).toBe(true)
  })

  it('grows the repeat sequence and rejects a wrong press', () => {
    const start = freshRepeat(() => 0)
    const next = pressRepeat(start, start.sequence[0], () => 0.9)
    expect(next.sequence).toHaveLength(2)
    expect(pressRepeat(start, (start.sequence[0] + 1) % 4, () => 0).failed).toBe(true)
  })

  it('replays the repeat sequence after a forgiving miss and speeds up later', () => {
    const start = { ...freshRepeat(() => 0, 1), sequence: [0, 1, 2], pos: 1 }
    const missed = pressRepeat(start, 3, () => 0)
    expect(missed.failed).toBe(false)
    expect(missed.replay).toBe(true)
    expect(missed.pos).toBe(0)
    expect(missed.lives).toBe(0)
    expect(pressRepeat({ ...missed, pos: 1 }, 3, () => 0).failed).toBe(true)
    expect(repeatScore({ ...start, sequence: [0, 1, 2, 3] })).toBe(3)
    expect(repeatTempo(14)).toBeLessThan(repeatTempo(6))
    expect(repeatTempo(6)).toBeLessThan(repeatTempo(1))
  })

  it('marks a code peg and a hangman miss', () => {
    expect(feedback([0, 0, 1, 1], [0, 1, 0, 2])).toEqual({ exact: 1, color: 2 })
    const solved = guessMaster(
      freshMaster(() => 0),
      [0, 0, 0, 0],
    )
    expect(solved.guesses[0].exact).toBe(4)
    const missed = guessLetter(
      freshHangman(() => 0),
      'Z',
    )
    expect(missed.misses).toBe(1)
    expect(
      wonHangman(
        guessLetter(
          freshHangman(() => 0),
          'A',
        ),
      ),
    ).toBe(false)
  })

  it('fires at the enemy fleet and hands the turn over', () => {
    const state = freshShips(2)
    const target = state.them.findIndex((cell) => cell > 0)
    const next = shootThem(state, target)
    expect(next.yourShots[target]).toBe(2)
    expect(next.turn).toBe('them')
    expect(cpuShoot(next).theirShots.some((shot) => shot > 0)).toBe(true)
  })

  it('deals twenty-one and lets the dealer draw to 17', () => {
    const state = dealBlackjack(freshBlackjack(3), 10)
    expect(state.hands[0].cards).toHaveLength(2)
    expect(state.dealer).toHaveLength(2)
    expect(state.bank).toBe(990)
    expect(handValue([1, 13])).toBe(21)
    expect(handInfo([1, 6])).toEqual({ total: 17, soft: true })
    expect(handInfo([1, 6, 10])).toEqual({ total: 17, soft: false })
    // Ten of clubs and seven of clubs against five-five; the shoe deals from its end.
    const hand = { cards: [9, 6], bet: 10, doubled: false, done: false, split: false }
    const playing = { ...state, phase: 'player' as const, hands: [hand], dealer: [4, 4], shoe: [2, 1, 9] }
    const settled = finishBlackjack(standBlackjack(playing))
    expect(cardsValue(settled.dealer).total).toBeGreaterThanOrEqual(17)
    expect(settled.phase).toBe('done')
  })

  it('pays a natural 3:2 and splits a pair into two hands', () => {
    const base = freshBlackjack(5, 100)
    // Ace and king for the player, nine and seven for the dealer; the filler keeps the shoe from a reshuffle.
    const natural = dealBlackjack({ ...base, shoe: [...Array<number>(100).fill(1), 6, 12, 8, 0] }, 10)
    const paid = finishBlackjack(natural)
    expect(paid.outcomes).toEqual(['blackjack'])
    expect(paid.bank).toBe(100 - 10 + 25)
    const pair = { cards: [7, 20], bet: 10, doubled: false, done: false, split: false }
    const ready = { ...base, bank: 90, phase: 'player' as const, hands: [pair], dealer: [9, 6], shoe: [1, 2] }
    expect(canSplit(ready)).toBe(true)
    const split = splitBlackjack(ready)
    expect(split.hands).toHaveLength(2)
    expect(split.bank).toBe(80)
    expect(split.hands.every((item) => item.split && item.cards.length === 2)).toBe(true)
    const doubled = doubleBlackjack({ ...ready, hands: [{ ...pair, cards: [4, 5] }], shoe: [9] })
    expect(doubled.hands[0].bet).toBe(20)
    expect(doubled.hands[0].cards).toHaveLength(3)
    expect(doubled.phase).toBe('dealer')
  })

  it('builds a klondike foundation and a tableau stack', () => {
    const dealt = freshKlondike(1)
    expect(dealt.stock).toHaveLength(24)
    expect(dealt.tableau[6]).toHaveLength(7)
    const ace = toFoundation({ ...dealt, waste: [{ rank: 1, suit: 0, up: true }] }, { kind: 'waste' })
    expect(ace?.foundations[0]).toHaveLength(1)
    const king = toTableau(
      {
        ...dealt,
        waste: [{ rank: 13, suit: 3, up: true }],
        tableau: dealt.tableau.map((pile, index) => (index === 0 ? [] : pile)),
      },
      { kind: 'waste' },
      0,
    )
    expect(king?.tableau[0][0].rank).toBe(13)
    const source = {
      ...dealt,
      waste: [{ rank: 13, suit: 3 as const, up: true }],
      tableau: dealt.tableau.map((pile, index) => (index === 0 ? [] : pile)),
    }
    toTableau(source, { kind: 'waste' }, 0)
    expect(source.waste).toHaveLength(1)
    expect(source.tableau[0]).toHaveLength(0)
    expect(
      klondikeWon({
        ...dealt,
        foundations: [0, 1, 2, 3].map((suit) =>
          Array.from({ length: 13 }, (_, rank) => ({ rank: rank + 1, suit: suit as 0, up: true })),
        ),
      }),
    ).toBe(true)
  })

  it('pushes a box onto the goal', () => {
    const won = stepPush({ ...freshPush(0), rows: ['#####', '#@$.#', '#####'] }, 0, 1)
    expect(won.won).toBe(true)
    expect(won.rows[1]).toContain('*')
    expect(won.moves).toBe(1)
    expect(won.pushes).toBe(1)
  })

  it('will not push two boxes or a box into a wall', () => {
    const start = { ...freshPush(0), rows: ['######', '#@$$.#', '######'] }
    expect(stepPush(start, 0, 1).moved).toBe(false)
    expect(stepPush({ ...start, rows: ['####', '#@$#', '####'] }, 0, 1).moved).toBe(false)
  })

  it('has a par for every crate level', () => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(10)
    expect(PAR).toHaveLength(LEVELS.length)
  })

  it.each(LEVELS.map((rows, index) => [index + 1, rows, index] as const))(
    'solves crate level %i in its par moves',
    (_, rows, index) => {
      const boxes = rows
        .join('')
        .split('')
        .filter((ch) => ch === '$' || ch === '*').length
      const goals = rows
        .join('')
        .split('')
        .filter((ch) => ch === '.' || ch === '*' || ch === '+').length
      expect(boxes).toBe(goals)
      const solution = solvePush(rows)
      expect(solution?.length, `level ${index + 1}`).toBe(PAR[index])
      // Replaying the solution through the rules really finishes the level.
      let state = freshPush(index)
      const step: Record<string, [number, number]> = { u: [-1, 0], d: [1, 0], l: [0, -1], r: [0, 1] }
      for (const move of solution ?? '') state = stepPush(state, ...step[move])
      expect(state.won).toBe(true)
    },
  )

  it('builds a solvable sudoku grid and a marked guess', () => {
    const puzzle = freshSudoku(mulberry32(4))
    expect(sudokuSolved(puzzle.solution)).toBe(true)
    const holes = puzzle.puzzle.filter((cell) => cell === 0).length
    expect(holes).toBeGreaterThan(20)
    expect(holes).toBeLessThanOrEqual(46)
    expect(GUESS_WORDS.every((word) => word.length === 5)).toBe(true)
    expect(markGuess('LLAMA', 'ALLEY')).toEqual(['y', 'g', 'y', 'b', 'b'])
    expect(
      submitGuess(
        freshGuess(() => 0),
        GUESS_WORDS[0],
      ).guesses,
    ).toHaveLength(1)
  })

  it('scores repeated letters only as often as the answer holds them', () => {
    expect(markGuess('SPEED', 'ABIDE')).toEqual(['b', 'b', 'y', 'b', 'y'])
    expect(markGuess('EERIE', 'THEME')).toEqual(['y', 'b', 'b', 'b', 'g'])
    expect(markGuess('ROBOT', 'FLOOR')).toEqual(['y', 'y', 'b', 'g', 'b'])
    expect(letterStates(['EERIE', 'THEME'], 'THEME')).toMatchObject({ E: 'g', T: 'g', R: 'b' })
    const state = guessFor('CRANE')
    expect(submitGuess(state, 'CRA').note).toBe('Not enough letters')
    expect(submitGuess(state, 'QQQQQ').note).toBe('Not in the word list')
    expect(isGuessWord('crane')).toBe(true)
    const won = submitGuess(state, 'CRANE')
    expect(won.status).toBe('win')
    expect(dailyWord(10)).toBe(dailyWord(10))
    expect(GUESS_WORDS).toContain(dailyWord(400))
    expect(dayNumber(new Date(2026, 0, 2))).toBe(1)
  })

  it('claims a box, moves a tower disk, and scores a yacht', () => {
    let boxes = freshBoxes()
    boxes = playBoxes(boxes, 'h', 0)
    boxes = playBoxes(boxes, 'h', 4)
    boxes = playBoxes(boxes, 'v', 0)
    boxes = playBoxes(boxes, 'v', 1)
    expect(boxes.score[0] + boxes.score[1]).toBe(1)
    const moved = moveTower(freshTowers(5), 0)
    const placed = moveTower(moved, 1)
    expect(placed.pegs[1]).toEqual([1])
    expect(towersWon(freshTowers(5))).toBe(false)
    expect(yachtScore([5, 5, 5, 5, 5], 'yacht')).toBe(50)
    expect(yachtTotal({ '1': 3, '2': 6, '3': 9, '4': 12, '5': 15, '6': 18 })).toBe(63 + 35)
  })

  it('forces an extra yacht into its upper box, then plays it as a joker with a bonus', () => {
    const rolled = { ...freshYacht(), dice: [4, 4, 4, 4, 4], rolls: 2, taken: { yacht: 50 } }
    expect(allowedCats(rolled)).toEqual(['4'])
    const upper = takeYacht(rolled, '4')
    expect(upper.taken['4']).toBe(20)
    expect(upper.bonus).toBe(1)
    const joker = { ...rolled, taken: { yacht: 50, '4': 12 } }
    expect(allowedCats(joker)).not.toContain('1')
    expect(yachtScore(joker.dice, 'large', joker.taken)).toBe(40)
    expect(yachtScore([1, 2, 3, 4, 6], 'small')).toBe(30)
    expect(yachtScore([1, 2, 3, 5, 6], 'small')).toBe(0)
    expect(yachtTotal(takeYacht(joker, 'full').taken, 1)).toBe(50 + 12 + 25 + 100)
  })

  it('calls a higher card, jumps a peg, and walks an open maze passage', () => {
    const higher = freshHigher(1)
    const called = callHigher(higher, true)
    expect(called.current).not.toBe(higher.current)
    expect(cardLabel(0)).toBe('A♥')
    // Five, then a two: calling higher misses, a tie keeps the streak.
    const set = { ...higher, current: 4, deck: [1, 17, 33], streak: 3 }
    const miss = callHigher(set, true)
    expect(miss).toMatchObject({ over: true, miss: true, streak: 3 })
    const tie = callHigher({ ...set, deck: [17, 1] }, false)
    expect(tie).toMatchObject({ over: false, miss: false, streak: 3 })
    expect(higherOdds(set)).toEqual({ higher: 1, lower: 1, same: 1, total: 3 })
    const pegs = playPeg(freshPegs(), 22)
    const landed = playPeg(pegs, 24)
    expect(landed.cells[24]).toBe('*')
    expect(landed.cells[23]).toBe('O')
    const maze = freshMaze(1)
    const dir = [MAZE_N, MAZE_E, MAZE_S, MAZE_W].find((bit) => maze.open[0] & bit)
    expect(moveMaze(maze, dir ?? MAZE_E).pr + moveMaze(maze, dir ?? MAZE_E).pc).toBeGreaterThan(0)
  })

  it('carves a perfect maze at every size with a route to the exit', () => {
    for (const { w, h } of Object.values(MAZE_SIZES)) {
      const maze = freshMaze(7, w, h)
      // A perfect maze has exactly cells - 1 passages and every cell is reachable.
      const sides = maze.open.reduce((sum, mask) => sum + ((mask & MAZE_E ? 1 : 0) + (mask & MAZE_S ? 1 : 0)), 0)
      expect(sides).toBe(w * h - 1)
      const route = mazePath(maze)
      expect(route.at(-1)).toEqual({ r: h - 1, c: w - 1 })
      let walked = maze
      for (let i = 0; i < route.length; i += 1) {
        const from = i === 0 ? { r: 0, c: 0 } : route[i - 1]
        const to = route[i]
        const bit = to.r < from.r ? MAZE_N : to.r > from.r ? MAZE_S : to.c > from.c ? MAZE_E : MAZE_W
        walked = moveMaze(walked, bit)
      }
      expect(walked.won).toBe(true)
    }
  })

  it('glides along a corridor and stops at a junction', () => {
    const maze = freshMaze(3, 12, 8)
    const first = [MAZE_N, MAZE_E, MAZE_S, MAZE_W].find((bit) => maze.open[0] & bit)!
    const path = glide(maze, 0, 0, first)
    expect(path.length).toBeGreaterThan(0)
    const end = path.at(-1)!
    const isExit = end.r === maze.er && end.c === maze.ec
    const ways = [MAZE_N, MAZE_E, MAZE_S, MAZE_W].filter((bit) => maze.open[end.r * maze.w + end.c] & bit).length
    expect(isExit || ways !== 2).toBe(true)
  })
})
