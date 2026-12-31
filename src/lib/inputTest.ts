/** Logic for the keyboard, mouse and touchscreen tests. Nothing here touches the page. */

// --- Keys and buttons that fire twice --------------------------------------

export type PressLog = {
  presses: number
  /** Presses that came too soon after the one before to be a person. */
  doubles: number
  /** Shortest time between the starts of two presses, in milliseconds. */
  fastest: number | null
  /** For doubled presses, the shortest time the switch was open in between. */
  worst: number | null
  /** The latest gap, for the readout. */
  gap: number | null
  downAt: number | null
  upAt: number | null
}

export const EMPTY_LOG: PressLog = {
  presses: 0,
  doubles: 0,
  fastest: null,
  worst: null,
  gap: null,
  downAt: null,
  upAt: null,
}

/**
 * A finger has to lift and come down again. That takes the fastest clickers
 * about 70 ms from press to press and 30 ms from release to press, so anything
 * quicker is the switch making contact twice.
 */
const HUMAN_PRESS_MS = 60
const HUMAN_LIFT_MS = 25

export function pressDown(log: PressLog, at: number): PressLog {
  const gap = log.downAt === null ? null : at - log.downAt
  const lift = log.upAt === null ? null : at - log.upAt
  const doubled = (gap !== null && gap < HUMAN_PRESS_MS) || (lift !== null && lift < HUMAN_LIFT_MS)
  const shorter = (known: number | null, next: number | null) => (next === null ? known : Math.min(next, known ?? next))
  return {
    presses: log.presses + 1,
    doubles: log.doubles + (doubled ? 1 : 0),
    fastest: shorter(log.fastest, gap),
    worst: doubled ? shorter(log.worst, lift ?? gap) : log.worst,
    gap,
    downAt: at,
    upAt: null,
  }
}

export function pressUp(log: PressLog, at: number): PressLog {
  return { ...log, upAt: at }
}

/** Which mouse buttons changed between two `event.buttons` values, as `event.button` numbers. */
export function buttonChanges(before: number, after: number): { down: number[]; up: number[] } {
  // The bits run left, right, middle, but the numbers run left, middle, right.
  const order = [0, 2, 1, 3, 4]
  const down: number[] = []
  const up: number[] = []
  order.forEach((button, bit) => {
    const was = (before >> bit) & 1
    const is = (after >> bit) & 1
    if (is && !was) down.push(button)
    if (was && !is) up.push(button)
  })
  return { down, up }
}

// --- Keys held together ----------------------------------------------------

/** Sets that games and fast typing use, and that cheap keyboards often drop a key from. */
export const KEY_COMBOS: readonly (readonly string[])[] = [
  ['KeyW', 'KeyA', 'Space'],
  ['KeyW', 'KeyD', 'ShiftLeft'],
  ['KeyW', 'ShiftLeft', 'Space'],
  ['KeyQ', 'KeyW', 'KeyE'],
  ['KeyA', 'KeyS', 'KeyD', 'Space'],
  ['KeyZ', 'KeyX', 'ArrowLeft'],
  ['ArrowUp', 'ArrowLeft', 'Space'],
  ['ArrowDown', 'ArrowRight', 'Space'],
]

export type ComboView = {
  /** 'partial' means two or more are down but not all, so the rest may not be getting through. */
  state: 'waiting' | 'partial' | 'pass'
  missing: string[]
  /** Keys that showed up without being asked for. */
  extra: string[]
}

export function viewCombo(combo: readonly string[], held: readonly string[]): ComboView {
  const missing = combo.filter((code) => !held.includes(code))
  const extra = held.filter((code) => !combo.includes(code))
  const down = combo.length - missing.length
  return { state: missing.length === 0 ? 'pass' : down >= 2 ? 'partial' : 'waiting', missing, extra }
}

/**
 * How many held keys to count, or 0 when the number cannot be trusted. A Mac
 * sends no release for keys let go while Command is down, and Caps Lock there
 * stays "down" for as long as its light is on.
 */
export function countableKeys(held: readonly string[], mac: boolean): string[] {
  if (mac && held.some((code) => code.startsWith('Meta'))) return []
  return held.filter((code) => code !== 'CapsLock')
}

// --- Touch grid ------------------------------------------------------------

export type Grid = { cols: number; rows: number }

/** Squares about the size of a fingertip, so one finger can reach each of them. */
const CELL = 44

export function touchGrid(width: number, height: number): Grid {
  return { cols: Math.max(1, Math.round(width / CELL)), rows: Math.max(1, Math.round(height / CELL)) }
}

export function cellAt(grid: Grid, width: number, height: number, x: number, y: number): number | null {
  if (x < 0 || y < 0 || x > width || y > height) return null
  // A touch on the last pixel can report exactly the width.
  const col = Math.min(grid.cols - 1, Math.floor((x / width) * grid.cols))
  const row = Math.min(grid.rows - 1, Math.floor((y / height) * grid.rows))
  return row * grid.cols + col
}

export function missedCells(grid: Grid, hit: ReadonlySet<number>): number[] {
  return Array.from({ length: grid.cols * grid.rows }, (_, cell) => cell).filter((cell) => !hit.has(cell))
}

export type Region =
  'top-left' | 'top' | 'top-right' | 'left' | 'middle' | 'right' | 'bottom-left' | 'bottom' | 'bottom-right'

const REGIONS: Region[][] = [
  ['top-left', 'top', 'top-right'],
  ['left', 'middle', 'right'],
  ['bottom-left', 'bottom', 'bottom-right'],
]

/** Where most of the missed squares are, worst first. */
export function missedRegions(grid: Grid, missed: readonly number[]): Region[] {
  const counts = new Map<Region, number>()
  const third = (index: number, size: number) => Math.min(2, Math.floor(((index + 0.5) / size) * 3))
  for (const cell of missed) {
    const region = REGIONS[third(Math.floor(cell / grid.cols), grid.rows)][third(cell % grid.cols, grid.cols)]
    counts.set(region, (counts.get(region) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([region]) => region)
}
