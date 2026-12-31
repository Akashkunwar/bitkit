export const YACHT_CATS = [
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '3k',
  '4k',
  'full',
  'small',
  'large',
  'yacht',
  'chance',
] as const
export type YachtCat = (typeof YACHT_CATS)[number]
export const UPPER_CATS = YACHT_CATS.slice(0, 6)
export const LOWER_CATS = YACHT_CATS.slice(6)
export const UPPER_TARGET = 63
export const UPPER_BONUS = 35
export const YACHT_BONUS = 100

/**
 * Yacht Dice. Each turn starts unrolled with three rolls; dice 0 means not yet
 * rolled. `bonus` counts extra yachts worth 100 each.
 */
export type Yacht = {
  dice: number[]
  held: boolean[]
  rolls: number
  taken: Partial<Record<YachtCat, number>>
  bonus: number
  done: boolean
}

const BLANK = [0, 0, 0, 0, 0]
const LOOSE = [false, false, false, false, false]

export function freshYacht(): Yacht {
  return { dice: BLANK.slice(), held: LOOSE.slice(), rolls: 3, taken: {}, bonus: 0, done: false }
}

export function hasRolled(state: Yacht) {
  return state.rolls < 3 && !state.done
}

export function rollYacht(state: Yacht, rand: () => number): Yacht {
  if (state.rolls <= 0 || state.done) return state
  const first = state.rolls === 3
  return {
    ...state,
    dice: state.dice.map((die, index) => (!first && state.held[index] ? die : 1 + Math.floor(rand() * 6))),
    held: first ? LOOSE.slice() : state.held,
    rolls: state.rolls - 1,
  }
}

export function holdYacht(state: Yacht, index: number): Yacht {
  if (!hasRolled(state) || state.rolls === 0) return state
  return { ...state, held: state.held.map((held, at) => (at === index ? !held : held)) }
}

function counts(dice: number[]) {
  const tally = [0, 0, 0, 0, 0, 0, 0]
  dice.forEach((die) => {
    tally[die] += 1
  })
  return tally
}

export function isYacht(dice: number[]) {
  return dice[0] > 0 && dice.every((die) => die === dice[0])
}

/**
 * A Yacht Dice rolled after the Yacht Dice box is filled, with its upper box
 * filled too, counts as a joker: full house and straights score in full.
 */
function isJoker(dice: number[], taken: Yacht['taken']) {
  return isYacht(dice) && taken.yacht !== undefined && taken[String(dice[0]) as YachtCat] !== undefined
}

export function yachtScore(dice: number[], cat: YachtCat, taken: Yacht['taken'] = {}) {
  if (dice.some((die) => die < 1)) return 0
  const tally = counts(dice)
  const sum = dice.reduce((total, die) => total + die, 0)
  const face = Number(cat)
  if (face >= 1 && face <= 6) return tally[face] * face
  const joker = isJoker(dice, taken)
  if (cat === '3k') return tally.some((n) => n >= 3) ? sum : 0
  if (cat === '4k') return tally.some((n) => n >= 4) ? sum : 0
  if (cat === 'full') return joker || (tally.includes(3) && tally.includes(2)) ? 25 : 0
  const straight = (need: number) => {
    let run = 0
    for (let faceNo = 1; faceNo <= 6; faceNo += 1) {
      run = tally[faceNo] ? run + 1 : 0
      if (run >= need) return true
    }
    return false
  }
  if (cat === 'small') return joker || straight(4) ? 30 : 0
  if (cat === 'large') return joker || straight(5) ? 40 : 0
  if (cat === 'chance') return sum
  return tally.some((n) => n === 5) ? 50 : 0
}

/**
 * Boxes the current dice may be scored in. An extra Yacht Dice must go in its
 * matching upper box if that is open, else any open lower box, else any box
 * at all (the official forced-joker rule).
 */
export function allowedCats(state: Yacht): YachtCat[] {
  if (!hasRolled(state)) return []
  const open = YACHT_CATS.filter((cat) => state.taken[cat] === undefined)
  if (!isYacht(state.dice) || state.taken.yacht === undefined) return open
  const upper = String(state.dice[0]) as YachtCat
  if (open.includes(upper)) return [upper]
  const lower = open.filter((cat) => LOWER_CATS.includes(cat))
  return lower.length ? lower : open
}

export function takeYacht(state: Yacht, cat: YachtCat): Yacht {
  if (state.done || !allowedCats(state).includes(cat)) return state
  const taken = { ...state.taken, [cat]: yachtScore(state.dice, cat, state.taken) }
  const bonus = state.bonus + (isYacht(state.dice) && state.taken.yacht === 50 ? 1 : 0)
  const done = YACHT_CATS.every((name) => taken[name] !== undefined)
  return {
    dice: done ? state.dice : BLANK.slice(),
    held: LOOSE.slice(),
    rolls: 3,
    taken,
    bonus,
    done,
  }
}

export function upperSum(taken: Yacht['taken']) {
  return UPPER_CATS.reduce((total, cat) => total + (taken[cat] ?? 0), 0)
}

export function yachtTotal(taken: Yacht['taken'], bonus = 0) {
  const upper = upperSum(taken)
  const lower = LOWER_CATS.reduce((total, cat) => total + (taken[cat] ?? 0), 0)
  return upper + lower + (upper >= UPPER_TARGET ? UPPER_BONUS : 0) + bonus * YACHT_BONUS
}
