import { useSyncExternalStore } from 'react'
import { offlineState, watchOfflineTools } from './offlineTools'

type Offline = {
  offline: boolean
  /** Ids of the tools that work now. Null while that is not known, so say nothing about single tools then. */
  ready: Set<string> | null
}

const ONLINE: Offline = { offline: false, ready: null }

let state: Offline = typeof navigator !== 'undefined' && !navigator.onLine ? { offline: true, ready: null } : ONLINE
const listeners = new Set<() => void>()

function set(next: Offline): void {
  state = next
  for (const listener of listeners) listener()
}

async function look(): Promise<void> {
  if (!state.offline) return
  const found = await offlineState().catch(() => null)
  if (state.offline) set({ offline: true, ready: found?.ready ?? null })
}

function start(): void {
  window.addEventListener('online', () => set(ONLINE))
  window.addEventListener('offline', () => {
    set({ offline: true, ready: null })
    void look()
  })
  watchOfflineTools(() => void look())
  void look()
}

let started = false

function subscribe(listener: () => void): () => void {
  if (!started) {
    started = true
    start()
  }
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Whether the device is offline, and which tools work regardless. One shared answer, however many cards ask. */
export function useOffline(): Offline {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => ONLINE,
  )
}
