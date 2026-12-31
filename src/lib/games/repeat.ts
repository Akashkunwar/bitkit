export type Repeat = {
  sequence: number[]
  pos: number
  failed: boolean
  seed: number
  /** Mistakes left before the run ends. Strict games have none to spare. */
  lives: number
  /** Set when a wrong press in a forgiving game means the sequence plays again. */
  replay: boolean
}

export const REPEAT_PADS = 4

export function freshRepeat(rand: () => number, lives = 0): Repeat {
  return { sequence: [Math.floor(rand() * REPEAT_PADS)], pos: 0, failed: false, seed: 1, lives, replay: false }
}

/** A wrong press ends a strict run; otherwise it costs a life and the same sequence plays again. */
export function missRepeat(state: Repeat): Repeat {
  if (state.failed) return state
  if (state.lives <= 0) return { ...state, failed: true, replay: false }
  return { ...state, pos: 0, lives: state.lives - 1, replay: true }
}

export function pressRepeat(state: Repeat, color: number, rand: () => number): Repeat {
  if (state.failed) return state
  if (state.sequence[state.pos] !== color) return missRepeat(state)
  if (state.pos + 1 < state.sequence.length) return { ...state, pos: state.pos + 1, replay: false }
  return { ...state, sequence: state.sequence.concat(Math.floor(rand() * REPEAT_PADS)), pos: 0, replay: false }
}

/** Sequences the player has fully repeated. */
export function repeatScore(state: Repeat): number {
  return state.sequence.length - 1
}

/** Milliseconds per note: the original speeds up after the 5th, 9th, and 13th step. */
export function repeatTempo(length: number, speed: 'relaxed' | 'classic' | 'fast' = 'classic'): number {
  const base = speed === 'relaxed' ? 720 : speed === 'fast' ? 460 : 600
  const steps = length > 13 ? 3 : length > 9 ? 2 : length > 5 ? 1 : 0
  return Math.round(base * (1 - steps * 0.14))
}
