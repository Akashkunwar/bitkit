import { mulberry32 } from './random'

/**
 * Blackjack against a dealer who stands on every 17, from a six-deck shoe.
 * A natural pays 3:2, doubling and splitting (up to four hands) are allowed,
 * and the dealer peeks for blackjack before anyone plays.
 *
 * Cards are numbers 0..51 repeated per deck: rank = card % 13 + 1, suit = floor(card / 13) % 4.
 */

export const DECKS = 6
export const MAX_HANDS = 4

export type Hand = { cards: number[]; bet: number; doubled: boolean; done: boolean; split: boolean }
export type Outcome = 'blackjack' | 'win' | 'push' | 'lose' | 'bust'
export type Blackjack = {
  shoe: number[]
  seed: number
  bank: number
  dealer: number[]
  hands: Hand[]
  active: number
  phase: 'bet' | 'player' | 'dealer' | 'done'
  /** The dealer's hole card is face up. */
  revealed: boolean
  outcomes: Outcome[]
  /** Chips returned to the bank when the round settled, stakes included. */
  payout: number
  /** The shoe was reshuffled for this round. */
  shuffled: boolean
}

export function rankOf(card: number) {
  return (card % 13) + 1
}

export function suitOf(card: number) {
  return Math.floor(card / 13) % 4
}

/** Best total of a hand given as ranks (1 = ace, 11..13 = faces). */
export function handValue(ranks: number[]) {
  return handInfo(ranks).total
}

/** Total and whether an ace is still counted as 11 (a soft hand). */
export function handInfo(ranks: number[]): { total: number; soft: boolean } {
  let total = 0
  let aces = 0
  for (const rank of ranks) {
    if (rank === 1) {
      aces += 1
      total += 11
    } else total += Math.min(rank, 10)
  }
  while (total > 21 && aces > 0) {
    total -= 10
    aces -= 1
  }
  return { total, soft: aces > 0 }
}

export function cardsValue(cards: number[]) {
  return handInfo(cards.map(rankOf))
}

function isNatural(cards: number[]) {
  return cards.length === 2 && cardsValue(cards).total === 21
}

export function handIsBlackjack(hand: Hand, hands: Hand[]) {
  return hands.length === 1 && !hand.split && isNatural(hand.cards)
}

function shuffle(seed: number): { shoe: number[]; seed: number } {
  const rand = mulberry32(seed)
  const shoe: number[] = []
  for (let deck = 0; deck < DECKS; deck += 1) for (let card = 0; card < 52; card += 1) shoe.push(card)
  for (let i = shoe.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1))
    ;[shoe[i], shoe[j]] = [shoe[j], shoe[i]]
  }
  return { shoe, seed: Math.floor(rand() * 2 ** 31) }
}

export function freshBlackjack(seed = 1, bank = 1000): Blackjack {
  const mixed = shuffle(seed)
  return {
    shoe: mixed.shoe,
    seed: mixed.seed,
    bank,
    dealer: [],
    hands: [],
    active: 0,
    phase: 'bet',
    revealed: false,
    outcomes: [],
    payout: 0,
    shuffled: true,
  }
}

function take(shoe: number[]) {
  return { card: shoe[shoe.length - 1], shoe: shoe.slice(0, -1) }
}

/** Takes the bet and deals two cards each. Naturals end the round at once. */
export function dealBlackjack(state: Blackjack, bet: number): Blackjack {
  if (state.phase !== 'bet' && state.phase !== 'done') return state
  if (!(bet > 0) || bet > state.bank) return state
  let shoe = state.shoe
  let seed = state.seed
  let shuffled = false
  if (shoe.length < (52 * DECKS) / 4) {
    const mixed = shuffle(seed)
    shoe = mixed.shoe
    seed = mixed.seed
    shuffled = true
  }
  const dealt: number[] = []
  for (let i = 0; i < 4; i += 1) {
    const next = take(shoe)
    dealt.push(next.card)
    shoe = next.shoe
  }
  const hand: Hand = { cards: [dealt[0], dealt[2]], bet, doubled: false, done: false, split: false }
  const dealer = [dealt[1], dealt[3]]
  const natural = isNatural(hand.cards) || isNatural(dealer)
  return {
    ...state,
    shoe,
    seed,
    shuffled,
    bank: state.bank - bet,
    dealer,
    hands: [natural ? { ...hand, done: true } : hand],
    active: 0,
    phase: natural ? 'dealer' : 'player',
    revealed: false,
    outcomes: [],
    payout: 0,
  }
}

/** Moves play to the next unfinished hand, or over to the dealer. */
function advance(state: Blackjack): Blackjack {
  const next = state.hands.findIndex((hand) => !hand.done)
  if (next >= 0) return { ...state, active: next }
  return { ...state, phase: 'dealer', active: state.hands.length - 1 }
}

function withHand(state: Blackjack, hand: Hand): Blackjack {
  const total = cardsValue(hand.cards).total
  const finished = { ...hand, done: hand.done || total >= 21 }
  const hands = state.hands.map((item, index) => (index === state.active ? finished : item))
  return advance({ ...state, hands })
}

export function hitBlackjack(state: Blackjack): Blackjack {
  if (state.phase !== 'player') return state
  const hand = state.hands[state.active]
  if (!hand || hand.done) return state
  const next = take(state.shoe)
  return withHand({ ...state, shoe: next.shoe }, { ...hand, cards: hand.cards.concat(next.card) })
}

export function standBlackjack(state: Blackjack): Blackjack {
  if (state.phase !== 'player') return state
  const hand = state.hands[state.active]
  if (!hand) return state
  return withHand(state, { ...hand, done: true })
}

export function canDouble(state: Blackjack) {
  const hand = state.hands[state.active]
  return state.phase === 'player' && !!hand && !hand.done && hand.cards.length === 2 && state.bank >= hand.bet
}

export function doubleBlackjack(state: Blackjack): Blackjack {
  if (!canDouble(state)) return state
  const hand = state.hands[state.active]
  const next = take(state.shoe)
  return withHand(
    { ...state, shoe: next.shoe, bank: state.bank - hand.bet },
    { ...hand, cards: hand.cards.concat(next.card), bet: hand.bet * 2, doubled: true, done: true },
  )
}

export function canSplit(state: Blackjack) {
  const hand = state.hands[state.active]
  if (state.phase !== 'player' || !hand || hand.done || hand.cards.length !== 2) return false
  const [a, b] = hand.cards.map(rankOf)
  return Math.min(a, 10) === Math.min(b, 10) && state.hands.length < MAX_HANDS && state.bank >= hand.bet
}

/** Two hands from a pair. Split aces take one card each and stand. */
export function splitBlackjack(state: Blackjack): Blackjack {
  if (!canSplit(state)) return state
  const hand = state.hands[state.active]
  let shoe = state.shoe
  const first = take(shoe)
  shoe = first.shoe
  const second = take(shoe)
  shoe = second.shoe
  const aces = rankOf(hand.cards[0]) === 1
  const make = (card: number, extra: number): Hand => {
    const cards = [card, extra]
    return { cards, bet: hand.bet, doubled: false, done: aces || cardsValue(cards).total === 21, split: true }
  }
  const hands = state.hands.slice()
  hands.splice(state.active, 1, make(hand.cards[0], first.card), make(hand.cards[1], second.card))
  return advance({ ...state, shoe, bank: state.bank - hand.bet, hands })
}

function settle(state: Blackjack): Blackjack {
  const dealer = cardsValue(state.dealer).total
  const dealerNatural = isNatural(state.dealer)
  let payout = 0
  const outcomes = state.hands.map((hand): Outcome => {
    const total = cardsValue(hand.cards).total
    const natural = handIsBlackjack(hand, state.hands)
    if (total > 21) return 'bust'
    if (natural && dealerNatural) {
      payout += hand.bet
      return 'push'
    }
    if (natural) {
      payout += hand.bet * 2.5
      return 'blackjack'
    }
    if (dealerNatural) return 'lose'
    if (dealer > 21 || total > dealer) {
      payout += hand.bet * 2
      return 'win'
    }
    if (total === dealer) {
      payout += hand.bet
      return 'push'
    }
    return 'lose'
  })
  return { ...state, phase: 'done', revealed: true, outcomes, payout, bank: state.bank + payout }
}

/** Does the dealer still need to play their hand out? */
function dealerDraws(state: Blackjack) {
  const live = state.hands.some((hand) => cardsValue(hand.cards).total <= 21 && !handIsBlackjack(hand, state.hands))
  return live && !isNatural(state.dealer) && cardsValue(state.dealer).total < 17
}

/** The dealer's turn one beat at a time: reveal, draw while under 17, settle. */
export function dealerStep(state: Blackjack): Blackjack {
  if (state.phase !== 'dealer') return state
  if (!state.revealed) return { ...state, revealed: true }
  if (dealerDraws(state)) {
    const next = take(state.shoe)
    return { ...state, shoe: next.shoe, dealer: state.dealer.concat(next.card) }
  }
  return settle(state)
}

/** Runs the dealer's turn to the end. */
export function finishBlackjack(state: Blackjack): Blackjack {
  let current = state
  for (let guard = 0; current.phase === 'dealer' && guard < 40; guard += 1) current = dealerStep(current)
  return current
}
