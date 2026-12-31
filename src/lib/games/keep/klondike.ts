import type { Card, Klondike, Suit } from '../klondike'
import { isInt, isList, isShape, isText, type Test } from '../saved'

/**
 * An unfinished Solitaire deal. Undo keeps many whole tables, so each is
 * written as text: two characters a card, a dot between piles.
 */

export type KlondikeKeep = {
  seed: number
  game: string
  moves: number
  /** Earlier tables with their move count, oldest first. */
  history: [string, number][]
  seconds: number
}

export const KLONDIKE_UNDO_KEPT = 120

const code = (card: Card) => (card.suit * 26 + (card.rank - 1) * 2 + (card.up ? 1 : 0)).toString(36).padStart(2, '0')

export function packKlondike(game: Klondike): string {
  return [game.stock, game.waste, ...game.foundations, ...game.tableau].map((pile) => pile.map(code).join('')).join('.')
}

/** The table a packed text stands for, or null when it is not all 52 cards once each. */
export function unpackKlondike(text: string): Klondike | null {
  const piles = text.split('.')
  if (piles.length !== 13 || !/^[0-9a-z.]*$/.test(text)) return null
  const seen = new Set<number>()
  const cards: Card[][] = []
  for (const pile of piles) {
    if (pile.length % 2) return null
    const out: Card[] = []
    for (let at = 0; at < pile.length; at += 2) {
      const value = parseInt(pile.slice(at, at + 2), 36)
      if (value >= 104 || seen.has(value >> 1)) return null
      seen.add(value >> 1)
      out.push({ rank: ((value % 26) >> 1) + 1, suit: Math.floor(value / 26) as Suit, up: value % 2 === 1 })
    }
    cards.push(out)
  }
  if (seen.size !== 52) return null
  const foundations = cards.slice(2, 6)
  // Each foundation is one suit from the ace up.
  if (!foundations.every((pile, suit) => pile.every((card, at) => card.suit === suit && card.rank === at + 1)))
    return null
  return { stock: cards[0], waste: cards[1], foundations, tableau: cards.slice(6) }
}

const isTable: Test<string> = (value): value is string => isText(140)(value) && unpackKlondike(value) !== null

export const isKlondikeKeep: Test<KlondikeKeep> = isShape<KlondikeKeep>({
  seed: isInt(0),
  game: isTable,
  moves: isInt(0, 1e6),
  history: isList(
    (entry): entry is [string, number] =>
      Array.isArray(entry) && entry.length === 2 && isTable(entry[0]) && isInt(0, 1e6)(entry[1]),
    0,
    KLONDIKE_UNDO_KEPT,
  ),
  seconds: isInt(0, 1e7),
})
