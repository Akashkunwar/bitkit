import { useSyncExternalStore } from 'react'

/**
 * Shortcuts of one bare key, such as "/" or "G", go off by accident for people
 * who dictate or whose hands shake, so Data & settings can switch them all off.
 * Ctrl K, Escape, Space, Enter and the arrows stay.
 */

export const SINGLE_KEYS_KEY = 'bitkit-single-keys'

const listeners = new Set<() => void>()

export function singleKeysOn(): boolean {
  try {
    return localStorage.getItem(SINGLE_KEYS_KEY) !== 'off'
  } catch {
    return true
  }
}

export function setSingleKeysOn(on: boolean): void {
  try {
    if (on) localStorage.removeItem(SINGLE_KEYS_KEY)
    else localStorage.setItem(SINGLE_KEYS_KEY, 'off')
  } catch {
    /* private mode */
  }
  for (const listener of listeners) listener()
}

export function useSingleKeys(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      window.addEventListener('storage', listener)
      return () => {
        listeners.delete(listener)
        window.removeEventListener('storage', listener)
      }
    },
    singleKeysOn,
    () => true,
  )
}

/** True for a letter, number or sign pressed alone while such shortcuts are off. */
export function isSwitchedOff(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>): boolean {
  const bare = [...event.key].length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey
  return bare && !singleKeysOn()
}
