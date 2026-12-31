import { mulberry32 } from './random'

/** Cards are 0..51: face = card % 13 (0 = ace), suit = floor(card / 13). Aces are high. */
export type Higher = {
  deck: number[]
  current: number
  previous: number | null
  streak: number
  over: boolean
  /** The run ended on a wrong call rather than an empty deck. */
  miss: boolean
}

export function higherRank(card: number) {
  const face = (card % 13) + 1
  return face === 1 ? 14 : face
}

export function freshHigher(seed = 1): Higher {
  const rand = mulberry32(seed)
  const deck = Array.from({ length: 52 }, (_, index) => index)
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return { deck: deck.slice(1), current: deck[0], previous: null, streak: 0, over: false, miss: false }
}

/** A right call adds one to the streak; a tie keeps it and play goes on. */
export function callHigher(state: Higher, higher: boolean): Higher {
  if (state.over || !state.deck.length) return { ...state, over: true }
  const next = state.deck[0]
  const deck = state.deck.slice(1)
  const up = higherRank(next) > higherRank(state.current)
  const same = higherRank(next) === higherRank(state.current)
  if (!same && up !== higher) {
    return { deck, current: next, previous: state.current, streak: state.streak, over: true, miss: true }
  }
  return {
    deck,
    current: next,
    previous: state.current,
    streak: state.streak + (same ? 0 : 1),
    over: deck.length === 0,
    miss: false,
  }
}

/** How many unseen cards beat, undercut, or tie the current one. */
export function higherOdds(state: Higher) {
  const rank = higherRank(state.current)
  let higher = 0
  let lower = 0
  let same = 0
  for (const card of state.deck) {
    const other = higherRank(card)
    if (other > rank) higher += 1
    else if (other < rank) lower += 1
    else same += 1
  }
  return { higher, lower, same, total: state.deck.length }
}

export function cardLabel(card: number) {
  const faces = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
  const suits = ['♥', '♦', '♣', '♠']
  return `${faces[card % 13]}${suits[Math.floor(card / 13)]}`
}
