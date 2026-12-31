export const MASTER_ROWS = 10
export const MASTER_PEGS = 4

export type MasterGuess = { pegs: number[]; exact: number; color: number }
export type Master = {
  secret: number[]
  /** How many colours are in play. */
  colors: number
  rows: number
  guesses: MasterGuess[]
  solved: boolean
}

/** Right colour in the right place, then right colour elsewhere, each peg counted once. */
export function feedback(secret: number[], guess: number[]) {
  const left = secret.slice()
  const pegs = guess.slice()
  let exact = 0
  for (let i = 0; i < left.length; i += 1) {
    if (pegs[i] === left[i]) {
      exact += 1
      left[i] = -1
      pegs[i] = -2
    }
  }
  let color = 0
  pegs.forEach((peg) => {
    const at = left.indexOf(peg)
    if (peg >= 0 && at >= 0) {
      color += 1
      left[at] = -1
    }
  })
  return { exact, color }
}

export function freshMaster(
  rand: () => number,
  options: { colors?: number; duplicates?: boolean; rows?: number } = {},
): Master {
  const { colors = 6, duplicates = true, rows = MASTER_ROWS } = options
  let secret: number[]
  if (duplicates) secret = Array.from({ length: MASTER_PEGS }, () => Math.floor(rand() * colors))
  else {
    const pool = Array.from({ length: colors }, (_, index) => index)
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1))
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }
    secret = pool.slice(0, MASTER_PEGS)
  }
  return { secret, colors, rows, guesses: [], solved: false }
}

export function masterLost(state: Master) {
  return !state.solved && state.guesses.length >= state.rows
}

export function guessMaster(state: Master, pegs: number[]): Master {
  if (state.solved || masterLost(state) || pegs.length !== MASTER_PEGS) return state
  if (pegs.some((peg) => !Number.isInteger(peg) || peg < 0 || peg >= state.colors)) return state
  const mark = feedback(state.secret, pegs)
  return {
    ...state,
    guesses: state.guesses.concat({ pegs: pegs.slice(), ...mark }),
    solved: mark.exact === MASTER_PEGS,
  }
}
