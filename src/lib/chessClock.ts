/**
 * A two-sided game clock. Times are milliseconds and every function takes
 * `now` so the rules stay pure and testable.
 *
 * - fischer: the increment is added after each move.
 * - bronstein: after each move, the time used is given back, up to the increment.
 * - delay: the clock waits `inc` before it starts counting down each turn.
 * - sudden: no extra time.
 */
export type ClockMode = 'fischer' | 'bronstein' | 'delay' | 'sudden'
export type Side = 0 | 1
export type ClockConfig = { base: [number, number]; inc: number; mode: ClockMode }

export type ClockState = {
  /** Time banked for each side at the start of its current turn. */
  left: [number, number]
  active: Side | null
  startedAt: number
  paused: { side: Side; elapsed: number } | null
  moves: [number, number]
  flag: Side | null
}

export const other = (side: Side): Side => (side === 0 ? 1 : 0)

export function freshClock(config: ClockConfig): ClockState {
  return { left: [config.base[0], config.base[1]], active: null, startedAt: 0, paused: null, moves: [0, 0], flag: null }
}

function turnElapsed(state: ClockState, now: number): number {
  if (state.active !== null) return Math.max(0, now - state.startedAt)
  return state.paused?.elapsed ?? 0
}

/** Time on a side's display right now. */
export function remaining(state: ClockState, side: Side, now: number, config: ClockConfig): number {
  const turnSide = state.active ?? state.paused?.side ?? null
  if (turnSide !== side) return state.left[side]
  const used = turnElapsed(state, now)
  const counted = config.mode === 'delay' ? Math.max(0, used - config.inc) : used
  return Math.max(0, state.left[side] - counted)
}

/** Delay left before the running clock starts to count, in delay mode. */
export function delayLeft(state: ClockState, now: number, config: ClockConfig): number {
  if (config.mode !== 'delay' || state.active === null) return 0
  return Math.max(0, config.inc - turnElapsed(state, now))
}

/** `side` hits their button: it ends their turn and starts the other clock. */
export function pressClock(state: ClockState, side: Side, now: number, config: ClockConfig): ClockState {
  if (state.flag !== null || state.paused) return state
  if (state.active === null) return { ...state, active: other(side), startedAt: now }
  if (state.active !== side) return state
  const used = now - state.startedAt
  const rest = remaining(state, side, now, config)
  if (rest <= 0) return flagClock(state, side)
  const bonus = config.mode === 'fischer' ? config.inc : config.mode === 'bronstein' ? Math.min(used, config.inc) : 0
  const left: [number, number] = [...state.left]
  left[side] = rest + bonus
  const moves: [number, number] = [...state.moves]
  moves[side] += 1
  return { ...state, left, moves, active: other(side), startedAt: now }
}

function flagClock(state: ClockState, side: Side): ClockState {
  const left: [number, number] = [...state.left]
  left[side] = 0
  return { ...state, left, active: null, paused: null, flag: side }
}

/** Marks a flag once the running side reaches zero. */
export function tickClock(state: ClockState, now: number, config: ClockConfig): ClockState {
  if (state.active === null) return state
  return remaining(state, state.active, now, config) <= 0 ? flagClock(state, state.active) : state
}

export function pauseClock(state: ClockState, now: number): ClockState {
  if (state.active === null) return state
  return { ...state, active: null, paused: { side: state.active, elapsed: now - state.startedAt } }
}

export function resumeClock(state: ClockState, now: number): ClockState {
  if (!state.paused) return state
  return { ...state, active: state.paused.side, startedAt: now - state.paused.elapsed, paused: null }
}

/** `5:00`, `0:42`, and tenths in the last ten seconds: `9.4`. Long games show hours. */
export function formatClock(ms: number): string {
  const safe = Math.max(0, ms)
  if (safe < 10_000) return (Math.floor(safe / 100) / 10).toFixed(1)
  const total = Math.ceil(safe / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}
