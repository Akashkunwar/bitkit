import { describe, expect, it } from 'vitest'
import { mulberry32 } from '../lib/games/random'
import { chord, emptyMask, minesCleared, placeMines, reveal } from '../lib/games/mines'
import { moveGrid, slideTiles, tilesToGrid, gridToTiles, type Dir } from '../lib/games/slide'
import { arrowTarget, fifteenSolvable, fifteenSolved, freshFifteen, slideFifteen } from '../lib/games/fifteen'
import { lightsLevel, lightsOut, solveLights, toggleLight } from '../lib/games/lights'
import { freshPegs, pegRating, pegsStuck, pegTargets } from '../lib/games/pegs'
import { canMoveDisc, freshTowers, moveTower, towersWon } from '../lib/games/towers'
import { countSolutions, freshSudoku, solvesWithSingles, sudokuConflicts, sudokuSolved } from '../lib/games/sudoku'

describe('puzzle games', () => {
  it('keeps the first mines click and its neighbours clear, even on expert', () => {
    for (let seed = 1; seed < 20; seed += 1) {
      const mines = placeMines(30, 16, 99, 4, 7, seed)
      expect(mines.flat().filter(Boolean)).toHaveLength(99)
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) expect(mines[7 + dy][4 + dx]).toBe(false)
    }
  })

  it('chords an open number once its flags are placed, and a wrong flag sets off a mine', () => {
    // One mine at (0, 0); the 1 at (1, 1) touches it.
    const mines = emptyMask(3, 3, false)
    mines[0][0] = true
    let opened = emptyMask(3, 3, false)
    opened[1][1] = true
    const flags = emptyMask(3, 3, false)
    expect(chord(mines, opened, flags, 1, 1).changed).toBe(false)
    flags[0][0] = true
    const done = chord(mines, opened, flags, 1, 1)
    expect(done.hit).toBe(false)
    expect(minesCleared(mines, done.opened)).toBe(true)
    const wrong = emptyMask(3, 3, false)
    wrong[0][1] = true
    opened = emptyMask(3, 3, false)
    opened[1][1] = true
    const boom = chord(mines, opened, wrong, 1, 1)
    expect(boom.hit).toBe(true)
    expect(boom.boom).toEqual({ x: 0, y: 0 })
  })

  it('stops a flood fill at a flag', () => {
    const mines = emptyMask(4, 1, false)
    const flags = emptyMask(4, 1, false)
    flags[0][2] = true
    const result = reveal(mines, emptyMask(4, 1, false), 0, 0, flags)
    expect(result.opened[0]).toEqual([true, true, false, false])
  })

  it('slides tracked 2048 tiles to the same grid as moveGrid', () => {
    const rand = mulberry32(9)
    for (let trial = 0; trial < 200; trial += 1) {
      const grid = Array.from({ length: 4 }, () =>
        Array.from({ length: 4 }, () => [0, 0, 2, 4, 8][Math.floor(rand() * 5)]),
      )
      const dir = (['left', 'right', 'up', 'down'] as Dir[])[trial % 4]
      const expected = moveGrid(grid, dir)
      const slid = slideTiles(gridToTiles(grid), dir, 100)
      expect(tilesToGrid(slid.tiles)).toEqual(expected.grid)
      expect(slid.score).toBe(expected.score)
      expect(slid.moved).toBe(expected.moved)
    }
  })

  it('merges a 2048 pair once and marks the sources gone', () => {
    const slid = slideTiles(
      gridToTiles([
        [2, 2, 2, 2],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ]),
      'left',
      50,
    )
    expect(tilesToGrid(slid.tiles)[0]).toEqual([4, 4, 0, 0])
    expect(slid.tiles.filter((tile) => tile.kind === 'gone')).toHaveLength(4)
    expect(slid.tiles.filter((tile) => tile.kind === 'merged')).toHaveLength(2)
  })

  it('deals only solvable, unsolved sliding puzzles of every size', () => {
    for (const size of [3, 4, 5]) {
      for (let seed = 1; seed < 30; seed += 1) {
        const tiles = freshFifteen(mulberry32(seed), size)
        expect(tiles).toHaveLength(size * size)
        expect(fifteenSolvable(tiles)).toBe(true)
        expect(fifteenSolved(tiles)).toBe(false)
      }
    }
    // Two tiles swapped can never be solved.
    expect(fifteenSolvable([2, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0])).toBe(false)
  })

  it('slides a whole row of fifteen tiles toward the gap', () => {
    const tiles = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 0, 13, 14, 15]
    expect(slideFifteen(tiles, 15)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0])
    expect(slideFifteen(tiles, 0)).toEqual([0, 2, 3, 4, 1, 6, 7, 8, 5, 10, 11, 12, 9, 13, 14, 15])
    expect(arrowTarget(tiles, 'left')).toBe(13)
    expect(arrowTarget(tiles, 'right')).toBe(-1)
  })

  it('finds the shortest Switch Off answer and every level is solvable', () => {
    const board = toggleLight(toggleLight(Array(25).fill(false), 6), 18)
    expect(solveLights(board)?.sort((a, b) => a - b)).toEqual([6, 18])
    for (let level = 1; level <= 20; level += 1) {
      const start = lightsLevel(level)
      expect(lightsOut(start)).toBe(false)
      const plan = solveLights(start)
      expect(plan).not.toBeNull()
      expect(lightsOut((plan ?? []).reduce((acc, press) => toggleLight(acc, press), start))).toBe(true)
    }
    expect(lightsLevel(3)).toEqual(lightsLevel(3))
  })

  it('lists legal peg jumps and rates the finish', () => {
    const start = freshPegs().cells
    expect(pegTargets(start, 10)).toEqual([24])
    expect(pegTargets(start, 22).sort()).toEqual([24])
    expect(pegTargets(start, 0)).toEqual([])
    expect(pegsStuck(start)).toBe(false)
    const centre = start.map((cell) => (cell === '.' ? '.' : 'O'))
    centre[24] = '*'
    expect(pegRating(centre)).toMatch(/centre/)
  })

  it('wins Tower of Hanoi with any disc count and refuses a big disc on a small one', () => {
    expect(towersWon({ pegs: [[], [], [3, 2, 1]], selected: -1 })).toBe(true)
    expect(towersWon({ pegs: [[], [], [7, 6, 5, 4, 3, 2, 1]], selected: -1 })).toBe(true)
    expect(towersWon({ pegs: [[3], [], [2, 1]], selected: -1 })).toBe(false)
    const state = moveTower(moveTower(freshTowers(3), 0), 2)
    expect(canMoveDisc(state.pegs, 0, 2)).toBe(false)
    expect(moveTower(moveTower(state, 0), 2).pegs).toEqual(state.pegs)
  })

  it('makes unique sudoku puzzles at each difficulty', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const made = freshSudoku(mulberry32(level.length * 101), level)
      expect(sudokuSolved(made.solution)).toBe(true)
      expect(countSolutions(made.puzzle)).toBe(1)
      made.puzzle.forEach((value, index) => value && expect(value).toBe(made.solution[index]))
      const holes = made.puzzle.filter((cell) => !cell).length
      if (level === 'easy') expect(holes).toBeLessThanOrEqual(46)
      if (level === 'hard') expect(holes).toBeGreaterThan(48)
      if (level !== 'hard') expect(solvesWithSingles(made.puzzle)).toBe(true)
    }
  })

  it('marks sudoku cells that clash with a peer', () => {
    const grid = Array(81).fill(0)
    grid[0] = 5
    grid[8] = 5
    grid[40] = 5
    const conflicts = sudokuConflicts(grid)
    expect(conflicts[0]).toBe(true)
    expect(conflicts[8]).toBe(true)
    expect(conflicts[40]).toBe(false)
  })
})
