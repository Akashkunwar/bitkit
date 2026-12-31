import { describe, expect, it } from 'vitest'
import { mergeGameValue } from '../lib/gameMerge'
import { judge, losingMove, type Turn } from '../lib/games/boardReview'
import {
  keepMatch,
  linkHash,
  packMoves,
  readLink,
  readMatches,
  receive,
  seatFor,
  unpackMoves,
  type Match,
} from '../lib/games/boardLink'
import {
  BOXES_SPEC,
  CONNECT_SPEC,
  DRAUGHTS_SPEC,
  FIVE_SPEC,
  replay,
  REVERSI_SPEC,
  TIC_SPEC,
  type BoardSpec,
} from '../lib/games/boardSpecs'
import { mulberry32 } from '../lib/games/random'

const SPECS: [BoardSpec<unknown>, string][] = [
  [DRAUGHTS_SPEC as BoardSpec<unknown>, '1'],
  [CONNECT_SPEC as BoardSpec<unknown>, '1'],
  [REVERSI_SPEC as BoardSpec<unknown>, '1'],
  [FIVE_SPEC as BoardSpec<unknown>, '1'],
  [BOXES_SPEC as BoardSpec<unknown>, '61'],
  [TIC_SPEC as BoardSpec<unknown>, '1'],
]

/** Plays random legal moves to the end. */
function randomGame(spec: BoardSpec<unknown>, opts: string, seed: number) {
  const rand = mulberry32(seed)
  let state = spec.start(opts)!
  const moves: number[] = []
  for (let guard = 0; guard < 600 && spec.end(state) === null; guard += 1) {
    const start = Math.floor(rand() * spec.size)
    for (let k = 0; k < spec.size; k += 1) {
      const move = (start + k) % spec.size
      const next = spec.play(state, move)
      if (next) {
        state = next
        moves.push(move)
        break
      }
    }
  }
  return { state, moves }
}

describe('a game in a link', () => {
  it.each(SPECS)('carries a whole game of %o and replays to the same board', (spec, opts) => {
    for (let seed = 1; seed <= 5; seed += 1) {
      const { state, moves } = randomGame(spec, opts, seed)
      expect(spec.end(state)).not.toBeNull()
      const hash = linkHash(spec, { match: 'Ab3dEf', opts, moves })
      // Only characters that no messenger or browser changes.
      expect(hash).toMatch(/^play=[A-Za-z0-9._-]+$/)
      const read = readLink(spec, `https://example.test/x?mode=link#${hash}`)
      expect(read).toEqual({ ok: true, game: { match: 'Ab3dEf', opts, moves } })
      expect(replay(spec, opts, moves)!.at(-1)).toEqual(state)
    }
  })

  it('refuses damaged links, moves against the rules, and links of another game', () => {
    expect(readLink(CONNECT_SPEC, 'https://example.test/connect')).toEqual({ ok: false, why: 'none' })
    expect(readLink(CONNECT_SPEC, '#play=')).toEqual({ ok: false, why: 'broken' })
    expect(readLink(CONNECT_SPEC, '#play=five.1.Ab3dEf.1.AA')).toEqual({ ok: false, why: 'other' })
    // Seven discs do not fit in a column of six, and there is no column 9.
    expect(readLink(CONNECT_SPEC, '#play=connect.1.Ab3dEf.1.DDDDDDD')).toEqual({ ok: false, why: 'broken' })
    expect(readLink(CONNECT_SPEC, '#play=connect.1.Ab3dEf.1.J')).toEqual({ ok: false, why: 'broken' })
    expect(readLink(BOXES_SPEC, '#play=boxes.1.Ab3dEf.91.AA')).toEqual({ ok: false, why: 'broken' })
    expect(readLink(CONNECT_SPEC, '#play=connect.2.Ab3dEf.1.D')).toEqual({ ok: false, why: 'broken' })
  })

  it('packs moves in one or two letters', () => {
    expect(packMoves([0, 63], 64)).toBe('A_')
    expect(unpackMoves(packMoves([0, 63, 64, 4095], 4096), 4096)).toEqual([0, 63, 64, 4095])
    expect(unpackMoves('A', 4096)).toBeNull()
    expect(unpackMoves('!', 64)).toBeNull()
  })

  it('gives a new opener the side to move, and the loser after the last move', () => {
    expect(seatFor(CONNECT_SPEC, { match: 'm', opts: '1', moves: [3] })).toBe(1)
    expect(seatFor(CONNECT_SPEC, { match: 'm', opts: '1', moves: [] })).toBe(0)
    // Side 0 finishes four in column 1.
    expect(seatFor(CONNECT_SPEC, { match: 'm', opts: '1', moves: [0, 1, 0, 1, 0, 1, 0] })).toBe(1)
  })

  it('takes the next move, ignores an older link, and never overwrites a game that differs', () => {
    const mine: Match = { match: 'm', opts: '1', moves: [3, 3], seat: 1, base: 1, sent: true, at: 1 }
    const link = (moves: number[]) => ({ match: 'm', opts: '1', moves })
    expect(receive(CONNECT_SPEC, mine, link([3, 3, 4]), 9)).toEqual({
      kind: 'moved',
      match: { ...mine, moves: [3, 3, 4], base: 3, sent: false, at: 9, filed: undefined },
    })
    expect(receive(CONNECT_SPEC, mine, link([3, 3]), 9).kind).toBe('same')
    expect(receive(CONNECT_SPEC, mine, link([3]), 9)).toEqual({ kind: 'old', match: mine })
    expect(receive(CONNECT_SPEC, mine, link([3, 2, 2]), 9)).toEqual({ kind: 'clash', match: mine })
    expect(receive(CONNECT_SPEC, mine, link([3, 2, 2]), 9, true).match).toMatchObject({ moves: [3, 2, 2], seat: 1 })
    expect(receive(CONNECT_SPEC, undefined, link([3]), 9)).toMatchObject({ kind: 'new', match: { seat: 1, base: 1 } })
  })

  it('keeps the newest twenty matches and drops damaged ones', () => {
    let list: Match[] = []
    for (let n = 0; n < 25; n += 1) {
      list = keepMatch(list, { match: `m${n}`, opts: '1', moves: [], seat: 0, base: 0, sent: false, at: n })
    }
    expect(list).toHaveLength(20)
    expect(list[0].match).toBe('m24')
    const stored = JSON.parse(
      JSON.stringify([...list.slice(0, 2), null, 4, { match: 'x' }, { ...list[0], moves: [99] }]),
    )
    expect(readMatches(CONNECT_SPEC, stored).map((item) => item.match)).toEqual(['m24', 'm23'])
    expect(readMatches(CONNECT_SPEC, 'x')).toEqual([])
  })
})

it('joins the games by link of two devices, keeping the further one of each', () => {
  const game = (match: string, moves: number[], at: number) => ({
    match,
    opts: '1',
    moves,
    seat: 0,
    base: 0,
    sent: false,
    at,
  })
  const mine = [game('aaaa', [1, 2], 5), game('bbbb', [1], 1)]
  const theirs = [game('aaaa', [1, 2, 3], 4), game('cccc', [], 9)]
  expect(mergeGameValue('bitkit.game.connect.matches', mine, theirs)).toEqual([theirs[1], theirs[0], mine[1]])
})

/** Rates every position of a game the way the review does. */
function review<S>(spec: BoardSpec<S>, opts: string, moves: number[]) {
  const positions = replay(spec, opts, moves)!
  const turns: Turn[] = moves.map((move, index) => ({
    by: spec.turn(positions[index]),
    move,
    rated: spec.rate!(positions[index], move),
  }))
  const end = spec.end(positions[positions.length - 1])
  const judged = judge(turns, end)
  return { judged, end, at: losingMove(judged, end) }
}

describe('looking back at a game', () => {
  it('finds the move that let the winner through in Four in a Row', () => {
    // Side 0 has three on the floor with both ends open after move 5; side 1 looked away on move 4.
    const { at, judged, end } = review(CONNECT_SPEC, '1', [3, 0, 2, 0, 4, 0, 1])
    expect(end).toBe(0)
    expect(at).toBe(3)
    expect(judged[at].by).toBe(1)
    expect([1, 4]).toContain(judged[at].better)
    expect(judged[at].verdict).toBe('mistake')
  })

  it('finds the missed block in Gomoku', () => {
    const p = (x: number, y: number) => y * 15 + x
    // Black builds an open three in row 7; White plays far away instead of blocking.
    const moves = [p(5, 7), p(0, 0), p(6, 7), p(14, 0), p(7, 7), p(0, 14), p(8, 7), p(14, 14), p(9, 7)]
    const { at, end, judged } = review(FIVE_SPEC, '1', moves)
    expect(end).toBe(0)
    expect(judged[at].by).toBe(1)
    expect([1, 3, 5]).toContain(at)
    expect(judged[at].better).not.toBeNull()
  })

  it('blames nobody in a draw and never the winner', () => {
    for (const [spec, opts] of SPECS.filter(([item]) => item.rate && item.id !== 'five')) {
      const { moves } = randomGame(spec, opts, 3)
      const { at, end, judged } = review(spec, opts, moves)
      if (end === 2) expect(at).toBe(-1)
      else if (at >= 0) expect(judged[at].by).not.toBe(end)
      judged.forEach((item) => expect(item.lost).toBeGreaterThanOrEqual(0))
    }
  }, 30000)

  it('suggests only moves the rules allow', () => {
    for (const [spec, opts] of SPECS) {
      const { moves } = randomGame(spec, opts, 7)
      const positions = replay(spec, opts, moves)!
      for (const state of positions.slice(0, 12)) {
        if (spec.end(state) !== null) continue
        expect(spec.play(state, spec.best(state))).not.toBeNull()
      }
    }
  }, 30000)

  it('takes the later of two equal mistakes as the losing one', () => {
    const turn = (by: 0 | 1, own: number, best: number): Turn => ({
      by,
      move: 1,
      rated: [
        { move: 1, chance: own },
        { move: 2, chance: best },
      ],
    })
    const judged = judge([turn(0, 0.5, 0.5), turn(1, 0, 0.5), turn(0, 0.5, 0.5), turn(1, 0, 0.5), turn(0, 1, 1)], 0)
    expect(losingMove(judged, 0)).toBe(3)
    expect(losingMove(judged, 2)).toBe(-1)
  })
})
