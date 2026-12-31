import { MAX_HANDS, type Blackjack, type Hand } from '../blackjack'
import type { Higher } from '../higher'
import { feedback, MASTER_PEGS, type Master } from '../master'
import { isBool, isInt, isList, isNullOr, isOneOf, isShape, type Test } from '../saved'
import { YACHT_CATS, type Yacht } from '../yacht'

/** Unfinished card, dice and code games. */

const isCard = isInt(0, 51)

// ----- Blackjack: a hand that has been dealt and not settled -----

const isHand = isShape<Hand>({
  cards: isList(isCard, 1, 21),
  bet: isInt(1, 1e9),
  doubled: isBool,
  done: isBool,
  split: isBool,
})

export const isBlackjackKeep: Test<Blackjack> = (value): value is Blackjack =>
  isShape<Blackjack>({
    shoe: isList(isCard, 1, 312),
    seed: isInt(0),
    // Three to two on an odd bet leaves half a chip.
    bank: (bank): bank is number => typeof bank === 'number' && bank >= 0 && Number.isInteger(bank * 2),
    dealer: isList(isCard, 2, 12),
    hands: isList(isHand, 1, MAX_HANDS),
    active: isInt(0, MAX_HANDS - 1),
    phase: isOneOf('player', 'dealer') as Test<Blackjack['phase']>,
    revealed: isBool,
    outcomes: isList(isOneOf('blackjack', 'win', 'push', 'lose', 'bust'), 0, MAX_HANDS),
    payout: isInt(0),
    shuffled: isBool,
  })(value) && value.active < value.hands.length

// ----- Higher or Lower -----

export type HigherKeep = { game: Higher; trail: number[] }

export const isHigherKeep: Test<HigherKeep> = (value): value is HigherKeep =>
  isShape<HigherKeep>({
    game: isShape<Higher>({
      deck: isList(isCard, 1, 51),
      current: isCard,
      previous: isNullOr(isCard),
      streak: isInt(0, 51),
      over: isOneOf(false) as Test<boolean>,
      miss: isOneOf(false) as Test<boolean>,
    }),
    trail: isList(isCard, 0, 12),
  })(value) && new Set([value.game.current, ...value.game.deck]).size === value.game.deck.length + 1

// ----- Yacht dice -----

export const isYachtKeep: Test<Yacht> = (value): value is Yacht => {
  const shaped = isShape<Yacht>({
    dice: isList(isInt(0, 6), 5, 5),
    held: isList(isBool, 5, 5),
    rolls: isInt(0, 3),
    taken: (taken): taken is Yacht['taken'] =>
      typeof taken === 'object' &&
      taken !== null &&
      Object.entries(taken).every(
        ([cat, points]) => (YACHT_CATS as readonly string[]).includes(cat) && isInt(0, 50)(points),
      ),
    bonus: isInt(0, 1300),
    done: isOneOf(false) as Test<boolean>,
  })
  // Dice read 0 only before the first roll of a turn.
  return shaped(value) && Object.keys(value.taken).length < 13 && (value.rolls === 3 || value.dice.every(Boolean))
}

// ----- Code Breaker -----

export type MasterKeep = { game: Master; draft: (number | null)[] }

export const isMasterKeep =
  (colors: number): Test<MasterKeep> =>
  (value): value is MasterKeep => {
    const pegs = isList(isInt(0, colors - 1), MASTER_PEGS, MASTER_PEGS)
    const shaped = isShape<MasterKeep>({
      game: isShape<Master>({
        secret: pegs,
        colors: isOneOf(colors),
        rows: isInt(1, 20),
        guesses: isList(isShape({ pegs, exact: isInt(0, 4), color: isInt(0, 4) }), 0, 19),
        solved: isOneOf(false) as Test<boolean>,
      }),
      draft: isList(isNullOr(isInt(0, colors - 1)), MASTER_PEGS, MASTER_PEGS),
    })
    if (!shaped(value)) return false
    const { game } = value
    return (
      game.guesses.length < game.rows &&
      game.guesses.every((guess) => {
        const mark = feedback(game.secret, guess.pegs)
        return mark.exact === guess.exact && mark.color === guess.color && mark.exact < MASTER_PEGS
      })
    )
  }
