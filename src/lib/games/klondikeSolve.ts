import { dailySeed } from './daily'
import { freshKlondike, type Klondike } from './klondike'

/**
 * Looks for a way to win a one-card Solitaire deal, seeing every card. With
 * one card at a time and no limit on passes, any card in the stock can be
 * reached whenever it is wanted, so stock and waste are treated as one hand.
 *
 * It gives up after `limit` positions, so false means "not found", not "cannot
 * be won". The count is in positions rather than time so that every device
 * gives the same answer.
 */

/** Where a card goes: a pile 0 to 6, or home. */
export type SolveStep = { card: number; from: number | 'stock'; count: number; to: number | 'home' }

type Table = {
  /** Cards per pile, bottom first, as suit * 13 + rank - 1. */
  piles: number[][]
  /** How many cards at the bottom of each pile are face down. */
  down: number[]
  hand: number[]
  /** Highest rank home for each suit, 0 for none. */
  home: number[]
}

const rankOf = (card: number) => (card % 13) + 1
const suitOf = (card: number) => Math.floor(card / 13)
const redOf = (card: number) => card < 26
const sits = (card: number, onto: number) => redOf(card) !== redOf(onto) && rankOf(card) + 1 === rankOf(onto)

function read(game: Klondike): Table {
  const id = (card: { rank: number; suit: number }) => card.suit * 13 + card.rank - 1
  return {
    piles: game.tableau.map((pile) => pile.map(id)),
    down: game.tableau.map((pile) => pile.filter((card) => !card.up).length),
    hand: [...game.stock, ...game.waste].map(id),
    home: game.foundations.map((pile) => pile.length),
  }
}

function keyOf({ piles, down, home }: Table): string {
  // Which pile is which does not matter, and the hand follows from the rest.
  return (
    piles
      .map((pile, at) => String.fromCharCode(48 + down[at], ...pile.map((card) => 65 + card)))
      .sort()
      .join('|') + home.join()
  )
}

function apply(table: Table, step: SolveStep): Table {
  const piles = table.piles.slice()
  const down = table.down.slice()
  let hand = table.hand
  let home = table.home
  let moved: number[]
  if (step.from === 'stock') {
    moved = [step.card]
    hand = hand.filter((card) => card !== step.card)
  } else {
    const pile = piles[step.from]
    moved = pile.slice(pile.length - step.count)
    piles[step.from] = pile.slice(0, pile.length - step.count)
    // A face-down card left on top turns over.
    down[step.from] = Math.min(down[step.from], Math.max(0, piles[step.from].length - 1))
  }
  if (step.to === 'home') {
    home = home.slice()
    home[suitOf(step.card)] += 1
  } else piles[step.to] = piles[step.to].concat(moved)
  return { piles, down, hand, home }
}

/** Useful moves, the most promising first. */
function steps(table: Table): SolveStep[] {
  const { piles, down, hand, home } = table
  const goesHome = (card: number) => rankOf(card) === home[suitOf(card)] + 1
  // Nothing on the table can still need this card once both cards that could sit on it are home.
  const safe = (card: number) => {
    const others = redOf(card) ? [2, 3] : [0, 1]
    return others.every((suit) => home[suit] >= rankOf(card) - 1)
  }
  const found: { step: SolveStep; value: number }[] = []
  for (let from = 0; from < 7; from += 1) {
    const pile = piles[from]
    if (!pile.length) continue
    const top = pile[pile.length - 1]
    if (goesHome(top)) {
      const step: SolveStep = { card: top, from, count: 1, to: 'home' }
      if (safe(top)) return [step]
      found.push({ step, value: down[from] > 0 && down[from] === pile.length - 1 ? 95 : 60 })
    }
  }
  for (const card of hand) {
    if (!goesHome(card)) continue
    const step: SolveStep = { card, from: 'stock', count: 1, to: 'home' }
    if (safe(card)) return [step]
    found.push({ step, value: 55 })
  }

  const kingWaits =
    hand.some((card) => rankOf(card) === 13) || piles.some((pile, at) => down[at] > 0 && rankOf(pile[down[at]]) === 13)
  const empty = piles.findIndex((pile) => !pile.length)
  for (let from = 0; from < 7; from += 1) {
    const pile = piles[from]
    for (let start = down[from]; start < pile.length; start += 1) {
      const card = pile[start]
      const whole = start === down[from]
      const count = pile.length - start
      for (let to = 0; to < 7; to += 1) {
        if (to === from) continue
        const under = piles[to][piles[to].length - 1]
        if (under === undefined) {
          // A king already at the bottom of a pile gains nothing by moving.
          if (rankOf(card) !== 13 || start === 0 || to !== empty) continue
        } else if (!sits(card, under)) continue
        let value: number
        if (whole && start > 0) value = 80 + down[from]
        else if (whole) value = kingWaits ? 50 : 0
        // Part of a run moves only to free the card it leaves for home.
        else value = goesHome(pile[start - 1]) ? 70 : 0
        if (value) found.push({ step: { card, from, count, to }, value })
      }
    }
  }
  for (const card of hand) {
    for (let to = 0; to < 7; to += 1) {
      const under = piles[to][piles[to].length - 1]
      if (under === undefined ? rankOf(card) !== 13 || to !== empty : !sits(card, under)) continue
      // Best when something face up can go on it straight away.
      const helps = piles.some((pile, at) => down[at] > 0 && pile.length > down[at] && sits(pile[down[at]], card))
      found.push({ step: { card, from: 'stock', count: 1, to }, value: helps ? 58 : 20 + rankOf(card) / 2 })
    }
  }
  return found.sort((a, b) => b.value - a.value).map((entry) => entry.step)
}

/** The moves of a win, or null when none turned up within `limit` positions. */
export function solveKlondike(game: Klondike, limit = 1500): SolveStep[] | null {
  const seen = new Set<string>()
  const start = read(game)
  const stack: { table: Table; next: SolveStep[]; at: number }[] = [{ table: start, next: steps(start), at: 0 }]
  let looked = 0
  while (stack.length) {
    const top = stack[stack.length - 1]
    // With nothing face down, the rest always goes home.
    if (top.table.down.every((count) => count === 0)) {
      const path = stack.slice(0, -1).map((entry) => entry.next[entry.at - 1])
      return path
    }
    if (top.at >= top.next.length) {
      stack.pop()
      continue
    }
    const table = apply(top.table, top.next[top.at])
    top.at += 1
    const key = keyOf(table)
    if (seen.has(key)) continue
    seen.add(key)
    looked += 1
    if (looked > limit) return null
    stack.push({ table, next: steps(table), at: 0 })
  }
  return null
}

/** The seed of one day's deal: the first of that day's deals with a known way to win, drawing one card. */
export function dailyKlondike(day: number): number {
  for (let turn = 0; ; turn += 1) {
    const seed = dailySeed('klondike', day, turn) % 2 ** 31
    if (turn >= 60 || solveKlondike(freshKlondike(seed), 500)) return seed
  }
}
