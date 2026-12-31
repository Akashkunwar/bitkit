import { useSyncExternalStore } from 'react'

/** Choices that hold for every game: how loud, vibration, the touch buttons, and colours. */

export type PadSize = 'small' | 'normal' | 'large'

export type GamePrefs = {
  /** 0 to 100. Mute is separate, so turning sound back on finds the same volume. */
  volume: number
  /** Null until someone chooses; games then vibrate where the phone can. */
  vibrate: boolean | null
  /** Steering on the right and action buttons on the left. */
  padSwap: boolean
  padSize: PadSize
  /** 'safe' swaps colours that look alike to colour-blind players and adds marks. */
  colours: 'standard' | 'safe'
}

const KEY = 'bitkit.games.prefs'
const SIZES: PadSize[] = ['small', 'normal', 'large']

export const DEFAULT_PREFS: GamePrefs = {
  volume: 100,
  vibrate: null,
  padSwap: false,
  padSize: 'normal',
  colours: 'standard',
}

/** Reads what was stored, field by field: one bad value does not lose the rest. */
export function readGamePrefs(raw: string | null): GamePrefs {
  let from: Record<string, unknown> = {}
  try {
    const value: unknown = JSON.parse(raw ?? 'null')
    if (typeof value === 'object' && value !== null) from = value as Record<string, unknown>
  } catch {
    /* damaged: start from the usual choices */
  }
  const { volume, vibrate, padSwap, padSize, colours } = from
  return {
    volume:
      typeof volume === 'number' && Number.isFinite(volume) ? Math.min(100, Math.max(0, Math.round(volume))) : 100,
    vibrate: typeof vibrate === 'boolean' ? vibrate : null,
    padSwap: padSwap === true,
    padSize: SIZES.includes(padSize as PadSize) ? (padSize as PadSize) : 'normal',
    colours: colours === 'safe' ? 'safe' : 'standard',
  }
}

function stored(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

let prefs = readGamePrefs(stored())
const listeners = new Set<() => void>()

export const gamePrefs = (): GamePrefs => prefs

export function setGamePrefs(change: Partial<GamePrefs>) {
  prefs = { ...prefs, ...change }
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    /* kept for this visit only */
  }
  listeners.forEach((fn) => fn())
}

/** Reads the stored choices again, after a restore wrote them directly. */
export function reloadGamePrefs() {
  const next = readGamePrefs(stored())
  if (JSON.stringify(next) === JSON.stringify(prefs)) return
  prefs = next
  listeners.forEach((fn) => fn())
}

export function subscribeGamePrefs(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

// Changed in another tab, or by restoring a backup there.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY && event.key !== null) return
    prefs = readGamePrefs(event.key === null ? null : event.newValue)
    listeners.forEach((fn) => fn())
  })
}

export function useGamePrefs(): GamePrefs {
  return useSyncExternalStore(subscribeGamePrefs, gamePrefs, () => DEFAULT_PREFS)
}

/** True when the player asked for colours that do not rely on telling red from green. */
export const useSafeColours = (): boolean => useGamePrefs().colours === 'safe'

export const canVibrate = (): boolean =>
  typeof navigator !== 'undefined' && typeof (navigator as { vibrate?: unknown }).vibrate === 'function'
