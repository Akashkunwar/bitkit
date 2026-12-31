import { useSyncExternalStore } from 'react'
import { cueSamples, toneSamples } from './timerTones'
import {
  advance,
  isRunning,
  needsSound,
  nextDue,
  readTimers,
  ringingNow,
  type Cue,
  type FocusEntry,
  type TimerState,
} from './timers'

/**
 * Keeps the timers going on whatever page the visitor is, and makes the sound.
 *
 * What runs is in localStorage, where every open tab reads it. A press changes
 * the newest saved state, and the first tab to notice that something is over
 * saves that, so it happens once however many tabs are open. The sound comes
 * from one tab that the browser lets play, whichever tab noticed.
 */

export const TIMERS_KEY = 'bitkit-timers'

export type TimerView = {
  state: TimerState
  /** The browser holds the sound back until the page is pressed, as after a reload. */
  silent: boolean
  /** False when this browser refuses to store anything, so a refresh would lose the timers. */
  kept: boolean
}

let raw: string | null = null
let view: TimerView = { state: readTimers(null), silent: false, kept: true }
let started = false
const listeners = new Set<() => void>()

function show(change: Partial<TimerView>): void {
  view = { ...view, ...change }
  for (const listener of [...listeners]) listener()
}

function load(): TimerState {
  if (!view.kept) return view.state
  let stored: string | null
  try {
    stored = localStorage.getItem(TIMERS_KEY)
  } catch {
    return view.state
  }
  if (stored === raw) return view.state
  raw = stored
  let value: unknown = null
  try {
    value = stored === null ? null : JSON.parse(stored)
  } catch {
    /* damaged: start again */
  }
  const state = readTimers(value)
  view = { ...view, state }
  return state
}

function store(state: TimerState): void {
  let kept = true
  try {
    raw = JSON.stringify(state)
    localStorage.setItem(TIMERS_KEY, raw)
  } catch {
    kept = false
  }
  show({ state, kept })
}

function keepFocus(entry: FocusEntry | null): void {
  if (entry) void import('./focusLog').then(({ saveFocus }) => saveFocus(entry)).catch(() => undefined)
}

/* ---------- The clock ---------- */

let worker: Worker | null = null
let fallback: number | undefined
const beats = new Set<() => void>()

/** Runs about once a second while something counts, in a hidden tab as well. */
export function onBeat(run: () => void): () => void {
  beats.add(run)
  return () => void beats.delete(run)
}

function wait(state: TimerState): void {
  const due = nextDue(state)
  const at = Number.isFinite(due) ? due : null
  worker?.postMessage({ at, beat: isRunning(state) })
  // The page keeps a watch of its own, for a browser in which the worker does not start.
  window.clearTimeout(fallback)
  if (at !== null) fallback = window.setTimeout(check, Math.min(2 ** 31 - 1, Math.max(0, at - Date.now())))
}

/** Compares what is saved with the clock, and does what has come due. */
function check(): void {
  const before = view.state
  const loaded = load()
  const { state, focus } = advance(loaded, Date.now())
  if (state !== loaded) {
    store(state)
    keepFocus(focus)
  } else if (loaded !== before) show({})
  attend(view.state)
}

function startClock(): void {
  try {
    worker = new Worker(new URL('../workers/timerWorker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      if (data === 'due') check()
      else for (const beat of [...beats]) beat()
    }
    worker.onerror = () => {
      worker = null
    }
  } catch {
    worker = null
  }
}

/** Safe to call as often as anyone likes. Only the first call does something. */
export function startTimers(): void {
  if (started || typeof window === 'undefined') return
  started = true
  startClock()
  window.addEventListener('storage', (event) => {
    if (event.key === TIMERS_KEY || event.key === null) check()
  })
  // A phone or a computer that slept has missed the moment.
  document.addEventListener('visibilitychange', check)
  window.addEventListener('pageshow', check)
  window.addEventListener('focus', check)
  for (const press of ['pointerup', 'keydown'] as const) window.addEventListener(press, pressed, true)
  check()
  askForSound()
}

/** Changes what is saved now, so two open tabs do not undo each other. */
export function changeTimers(edit: (state: TimerState) => TimerState): void {
  startTimers()
  const { state, focus } = advance(load(), Date.now())
  keepFocus(focus)
  store(edit(state))
  // Called straight from a press, which is when a browser lets a page start playing.
  askForSound()
  attend(view.state)
}

export function useTimers(): TimerView {
  return useSyncExternalStore(
    (listener) => {
      startTimers()
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => view,
    () => view,
  )
}

/* ---------- The sound ---------- */

let context: AudioContext | null = null
/** The loop that is playing or waiting for its turn to play. */
let loop: { key: string; stop: () => void } | null = null
let lastCue = ''
let known = new Set<string>()

/** The context when the browser lets it play, or null. */
async function player(): Promise<AudioContext | null> {
  try {
    context ??= new AudioContext()
    if (context.state !== 'running') {
      // Without a press on the page this neither succeeds nor fails.
      await Promise.race([context.resume(), new Promise((resolve) => window.setTimeout(resolve, 400))])
    }
    return context.state === 'running' ? context : null
  } catch {
    return null
  }
}

/** Finds out, before anything is due, whether this page may play. After a reload it has to be pressed first. */
function askForSound(): void {
  if (!needsSound(view.state)) {
    if (view.silent) show({ silent: false })
    return
  }
  void player().then((ctx) => {
    const silent = !ctx && needsSound(view.state)
    if (silent === view.silent) return
    show({ silent })
    if (!silent) attend(view.state)
  })
}

function pressed(): void {
  if (view.silent || context?.state !== 'running') askForSound()
}

function sound(
  ctx: AudioContext,
  samples: Float32Array<ArrayBuffer>,
  volume: number,
  repeat: boolean,
): AudioBufferSourceNode {
  const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate)
  buffer.copyToChannel(samples, 0)
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = repeat
  const gain = ctx.createGain()
  // The ear hears loudness as a curve, so half on the slider sounds like half.
  gain.gain.value = (volume / 100) ** 2
  source.connect(gain).connect(ctx.destination)
  source.start()
  return source
}

const ended = (source: AudioBufferSourceNode) =>
  new Promise<void>((resolve) => {
    source.onended = () => resolve()
  })

/** Runs in one tab at a time. The others wait for their turn, or leave it be. */
async function alone(name: string, waitForIt: boolean, signal: AbortSignal | undefined, run: () => Promise<void>) {
  const locks = navigator.locks as LockManager | undefined
  if (!locks) return run()
  const options = waitForIt ? { signal } : { ifAvailable: true }
  await locks.request(name, options, (lock) => (lock ? run() : undefined)).catch(() => undefined)
}

function startLoop(state: TimerState, key: string): void {
  const { tone, volume } = state.sound
  const stopped = new AbortController()
  loop = { key, stop: () => stopped.abort() }
  void player().then((ctx) => {
    if (stopped.signal.aborted) return
    if (!ctx) {
      loop = null
      if (!view.silent) show({ silent: true })
      return
    }
    void alone('bitkit-timer-ring', true, stopped.signal, async () => {
      const samples = toneSamples(tone, ctx.sampleRate)
      if (!samples || stopped.signal.aborted) return
      const source = sound(ctx, samples, volume, true)
      stopped.signal.addEventListener('abort', () => source.stop())
      await ended(source)
    })
  })
}

async function playOnce(id: string, samplesFor: (rate: number) => Float32Array<ArrayBuffer> | null, volume: number) {
  const ctx = await player()
  if (!ctx) return
  await alone(`bitkit-timer-${id}`, false, undefined, async () => {
    const samples = samplesFor(ctx.sampleRate)
    if (samples) await ended(sound(ctx, samples, volume, false))
  })
}

const fresh = (cue: Cue | null): cue is Cue => !!cue && cue.id !== lastCue && Date.now() - cue.at < 2000

/** Makes the sound fit the state, and waits for what comes next. */
function attend(state: TimerState): void {
  const { tone, volume, repeat } = state.sound
  const rings = ringingNow(state)
  const keys = rings.map(({ kind, id, at }) => `${kind}-${id}-${at}`)
  const arrived = rings[keys.findIndex((key) => !known.has(key))]
  known = new Set(keys)

  const wanted = rings.length && repeat && tone !== 'none' && volume ? `${tone} ${volume}` : ''
  if (loop && loop.key !== wanted) {
    loop.stop()
    loop = null
  }
  if (wanted && !loop) startLoop(state, wanted)
  if (arrived && !repeat) void playOnce(`${arrived.kind}-${arrived.id}`, (rate) => toneSamples(tone, rate), volume)

  const { cue } = state
  if (fresh(cue)) {
    lastCue = cue.id
    if (tone !== 'none' && volume) void playOnce(cue.id, (rate) => cueSamples(cue.kind, rate), volume)
  }
  if (!needsSound(state)) rest()
  wait(state)
}

let resting: number | undefined
/** Left on, it would keep a phone's sound system awake for nothing. The last signal is let out first. */
function rest(): void {
  window.clearTimeout(resting)
  resting = window.setTimeout(() => {
    if (!needsSound(view.state) && !testing && context?.state === 'running')
      void context.suspend().catch(() => undefined)
  }, 4000)
}

let testing: AudioBufferSourceNode | null = null

/** Plays one turn of the chosen sound, for the button beside the choice. False when the browser does not play it. */
export async function hearTone(): Promise<boolean> {
  const { tone, volume } = view.state.sound
  const ctx = await player()
  if (!ctx) return false
  testing?.stop()
  const samples = toneSamples(tone, ctx.sampleRate)
  if (!samples) return true
  const source = sound(ctx, samples, volume, false)
  testing = source
  void ended(source).then(() => {
    if (testing === source) testing = null
    rest()
  })
  return true
}
