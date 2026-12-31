import { mulberry32 } from './random'

export type Suit = 0 | 1 | 2 | 3
export type Card = { rank: number; suit: Suit; up: boolean }
/** Foundations are kept by suit: foundations[0] only ever holds hearts. */
export type Klondike = { stock: Card[]; waste: Card[]; foundations: Card[][]; tableau: Card[][] }

export function isRed(card: { suit: number }) {
  return card.suit < 2
}

function canSit(card: Card, onto: Card) {
  return isRed(card) !== isRed(onto) && card.rank + 1 === onto.rank
}

export function freshKlondike(seed = 1): Klondike {
  const rand = mulberry32(seed)
  const deck: Card[] = []
  for (let suit = 0; suit < 4; suit += 1) {
    for (let rank = 1; rank <= 13; rank += 1) deck.push({ rank, suit: suit as Suit, up: false })
  }
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  const tableau: Card[][] = [[], [], [], [], [], [], []]
  let n = 0
  for (let pile = 0; pile < 7; pile += 1) {
    for (let depth = 0; depth <= pile; depth += 1) {
      const card = deck[n]
      n += 1
      tableau[pile].push({ ...card, up: depth === pile })
    }
  }
  return { stock: deck.slice(n), waste: [], foundations: [[], [], [], []], tableau }
}

/**
 * Turns `count` cards (one or three) from the stock onto the waste, or turns
 * the whole waste back over into the stock when the stock is empty.
 */
export function drawKlondike(state: Klondike, count = 1): Klondike {
  if (state.stock.length) {
    const take = Math.min(Math.max(1, count), state.stock.length)
    const drawn = state.stock
      .slice(-take)
      .reverse()
      .map((card) => ({ ...card, up: true }))
    return { ...state, stock: state.stock.slice(0, -take), waste: state.waste.concat(drawn) }
  }
  return { ...state, stock: [...state.waste].reverse().map((card) => ({ ...card, up: false })), waste: [] }
}

export type Take =
  { kind: 'waste' } | { kind: 'tableau'; pile: number; index: number } | { kind: 'foundation'; suit: number }

/** The cards a move would pick up, or null when that is not a legal pick. */
export function taken(state: Klondike, from: Take): Card[] | null {
  if (from.kind === 'waste') return state.waste.length ? [state.waste[state.waste.length - 1]] : null
  if (from.kind === 'foundation') {
    const pile = state.foundations[from.suit]
    return pile?.length ? [pile[pile.length - 1]] : null
  }
  const pile = state.tableau[from.pile]
  if (!pile) return null
  const cards = pile.slice(from.index)
  if (!cards.length || cards.some((card) => !card.up)) return null
  for (let i = 0; i < cards.length - 1; i += 1) if (!canSit(cards[i + 1], cards[i])) return null
  return cards
}

function without(state: Klondike, from: Take): Klondike {
  const tableau = state.tableau.map((pile) => pile.slice())
  if (from.kind === 'waste') return { ...state, waste: state.waste.slice(0, -1), tableau }
  if (from.kind === 'foundation') {
    const foundations = state.foundations.map((pile, suit) => (suit === from.suit ? pile.slice(0, -1) : pile))
    return { ...state, foundations, tableau }
  }
  tableau[from.pile] = tableau[from.pile].slice(0, from.index)
  const top = tableau[from.pile][tableau[from.pile].length - 1]
  if (top && !top.up) tableau[from.pile][tableau[from.pile].length - 1] = { ...top, up: true }
  return { ...state, tableau }
}

export function toTableau(state: Klondike, from: Take, dest: number): Klondike | null {
  const cards = taken(state, from)
  if (!cards) return null
  if (from.kind === 'tableau' && from.pile === dest) return null
  const pile = state.tableau[dest]
  if (!pile) return null
  const top = pile[pile.length - 1]
  if (top && (!top.up || !canSit(cards[0], top))) return null
  if (!top && cards[0].rank !== 13) return null
  const next = without(state, from)
  next.tableau[dest] = next.tableau[dest].concat(cards)
  return next
}

export function toFoundation(state: Klondike, from: Take): Klondike | null {
  if (from.kind === 'foundation') return null
  const cards = taken(state, from)
  if (!cards || cards.length !== 1) return null
  const card = cards[0]
  const pile = state.foundations[card.suit]
  const top = pile[pile.length - 1]
  if (top && card.rank !== top.rank + 1) return null
  if (!top && card.rank !== 1) return null
  const next = without(state, from)
  next.foundations = next.foundations.map((foundation, suit) =>
    suit === card.suit ? foundation.concat({ ...card, up: true }) : foundation,
  )
  return next
}

export function klondikeWon(state: Klondike) {
  return state.foundations.every((pile) => pile.length === 13)
}

/**
 * Once every tableau card is face up the deal can always be finished by
 * playing to the foundations (cycling the stock when drawing one at a time).
 * With three-card draws the stock order can still block, so it must be empty.
 */
export function canAutoComplete(state: Klondike, drawCount = 1) {
  if (klondikeWon(state)) return false
  if (!state.tableau.every((pile) => pile.every((card) => card.up))) return false
  return drawCount === 1 || (state.stock.length === 0 && state.waste.length === 0)
}

/** One step of finishing a deal: the lowest card that can go up, else a draw. */
export function autoStep(state: Klondike): Klondike | null {
  if (klondikeWon(state)) return null
  const sources: Take[] = [{ kind: 'waste' }]
  state.tableau.forEach((pile, index) => {
    if (pile.length) sources.push({ kind: 'tableau', pile: index, index: pile.length - 1 })
  })
  let best: { next: Klondike; rank: number } | null = null
  for (const from of sources) {
    const next = toFoundation(state, from)
    const card = taken(state, from)?.[0]
    if (next && card && (!best || card.rank < best.rank)) best = { next, rank: card.rank }
  }
  if (best) return best.next
  if (state.stock.length || state.waste.length) return drawKlondike(state, 1)
  return null
}

export type Hint = { from: Take; to: { kind: 'foundation' } | { kind: 'tableau'; pile: number } } | { draw: true }

/**
 * A useful next move: something to a foundation, a move that turns over a
 * hidden card or empties a column for a king, the waste onto the tableau, and
 * otherwise a draw. Null when nothing at all is possible.
 */
export function findHint(state: Klondike): Hint | null {
  const tops: Take[] = [{ kind: 'waste' }]
  state.tableau.forEach((pile, index) => {
    if (pile.length) tops.push({ kind: 'tableau', pile: index, index: pile.length - 1 })
  })
  for (const from of tops) if (toFoundation(state, from)) return { from, to: { kind: 'foundation' } }
  const kingWaiting =
    state.waste[state.waste.length - 1]?.rank === 13 ||
    state.tableau.some((pile) => {
      const first = pile.findIndex((card) => card.up)
      return first > 0 && pile[first].rank === 13
    })
  for (let pile = 0; pile < 7; pile += 1) {
    const cards = state.tableau[pile]
    const first = cards.findIndex((card) => card.up)
    if (first < 0) continue
    const reveals = first > 0
    const empties = first === 0 && cards[0].rank !== 13 && kingWaiting
    if (!reveals && !empties) continue
    for (let dest = 0; dest < 7; dest += 1) {
      if (toTableau(state, { kind: 'tableau', pile, index: first }, dest)) {
        return { from: { kind: 'tableau', pile, index: first }, to: { kind: 'tableau', pile: dest } }
      }
    }
  }
  for (let dest = 0; dest < 7; dest += 1) {
    if (toTableau(state, { kind: 'waste' }, dest))
      return { from: { kind: 'waste' }, to: { kind: 'tableau', pile: dest } }
  }
  if (state.stock.length || state.waste.length) return { draw: true }
  return null
}
