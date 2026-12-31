import { useSyncExternalStore } from 'react'
import { canVibrate, gamePrefs, setGamePrefs, subscribeGamePrefs } from './gamePrefs'

/**
 * A tiny synthesiser for game feedback. Every sound is built from oscillators
 * and a noise buffer at play time, so there are no audio files to fetch and
 * nothing leaves the tab. Sound waits for the first user gesture, as browsers
 * require. The mute choice, the volume and vibration are remembered across games.
 */

export type Sfx =
  | 'blip'
  | 'select'
  | 'move'
  | 'place'
  | 'flip'
  | 'coin'
  | 'score'
  | 'hit'
  | 'bounce'
  | 'jump'
  | 'shoot'
  | 'boom'
  | 'hurt'
  | 'lose'
  | 'win'
  | 'level'
  | 'power'
  | 'tick'
  | 'error'
  | 'drop'
  | 'clear'
  | 'whoosh'
  | 'start'

type Tone = {
  wave?: OscillatorType | 'noise'
  from: number
  to?: number
  dur: number
  vol?: number
  at?: number
}

const PRESETS: Record<Sfx, Tone[]> = {
  blip: [{ wave: 'square', from: 660, dur: 0.05, vol: 0.18 }],
  select: [{ wave: 'triangle', from: 520, to: 780, dur: 0.07, vol: 0.3 }],
  move: [{ wave: 'triangle', from: 300, to: 260, dur: 0.04, vol: 0.22 }],
  place: [{ wave: 'triangle', from: 420, to: 220, dur: 0.09, vol: 0.4 }],
  flip: [
    { wave: 'noise', from: 3000, dur: 0.05, vol: 0.18 },
    { wave: 'triangle', from: 700, to: 900, dur: 0.05, vol: 0.12 },
  ],
  coin: [
    { wave: 'square', from: 988, dur: 0.06, vol: 0.16 },
    { wave: 'square', from: 1319, dur: 0.14, vol: 0.16, at: 0.06 },
  ],
  score: [
    { wave: 'triangle', from: 660, dur: 0.07, vol: 0.3 },
    { wave: 'triangle', from: 880, dur: 0.1, vol: 0.3, at: 0.07 },
  ],
  hit: [
    { wave: 'square', from: 220, to: 110, dur: 0.06, vol: 0.2 },
    { wave: 'noise', from: 1200, dur: 0.05, vol: 0.2 },
  ],
  bounce: [{ wave: 'sine', from: 440, to: 520, dur: 0.05, vol: 0.35 }],
  jump: [{ wave: 'square', from: 280, to: 620, dur: 0.12, vol: 0.14 }],
  shoot: [{ wave: 'square', from: 900, to: 220, dur: 0.09, vol: 0.12 }],
  boom: [
    { wave: 'noise', from: 600, dur: 0.35, vol: 0.45 },
    { wave: 'sine', from: 120, to: 40, dur: 0.3, vol: 0.4 },
  ],
  hurt: [{ wave: 'sawtooth', from: 300, to: 90, dur: 0.22, vol: 0.18 }],
  lose: [
    { wave: 'triangle', from: 440, to: 415, dur: 0.16, vol: 0.3 },
    { wave: 'triangle', from: 370, to: 349, dur: 0.16, vol: 0.3, at: 0.17 },
    { wave: 'triangle', from: 311, to: 220, dur: 0.42, vol: 0.3, at: 0.34 },
  ],
  win: [
    { wave: 'triangle', from: 523, dur: 0.1, vol: 0.3 },
    { wave: 'triangle', from: 659, dur: 0.1, vol: 0.3, at: 0.1 },
    { wave: 'triangle', from: 784, dur: 0.1, vol: 0.3, at: 0.2 },
    { wave: 'triangle', from: 1047, dur: 0.35, vol: 0.3, at: 0.3 },
  ],
  level: [
    { wave: 'square', from: 523, dur: 0.08, vol: 0.12 },
    { wave: 'square', from: 784, dur: 0.08, vol: 0.12, at: 0.08 },
    { wave: 'square', from: 1047, dur: 0.18, vol: 0.12, at: 0.16 },
  ],
  power: [{ wave: 'square', from: 300, to: 1200, dur: 0.3, vol: 0.12 }],
  tick: [{ wave: 'square', from: 1800, dur: 0.02, vol: 0.08 }],
  error: [
    { wave: 'square', from: 180, dur: 0.12, vol: 0.14 },
    { wave: 'square', from: 140, dur: 0.16, vol: 0.14, at: 0.1 },
  ],
  drop: [
    { wave: 'sine', from: 180, to: 60, dur: 0.12, vol: 0.5 },
    { wave: 'noise', from: 800, dur: 0.04, vol: 0.15 },
  ],
  clear: [
    { wave: 'square', from: 660, to: 990, dur: 0.12, vol: 0.14 },
    { wave: 'square', from: 990, to: 1320, dur: 0.16, vol: 0.14, at: 0.1 },
  ],
  whoosh: [{ wave: 'noise', from: 1800, dur: 0.18, vol: 0.18 }],
  start: [
    { wave: 'triangle', from: 392, dur: 0.08, vol: 0.28 },
    { wave: 'triangle', from: 587, dur: 0.14, vol: 0.28, at: 0.08 },
  ],
}

const KEY = 'bitkit.games.muted'
let muted = readMuted()
// Muting used to stop vibration too, so whoever had muted games keeps a still phone until they ask for it.
if (muted && gamePrefs().vibrate === null) setGamePrefs({ vibrate: false })
const listeners = new Set<() => void>()
let ctx: AudioContext | null = null
let noise: AudioBuffer | null = null
let master: GainNode | null = null

function readMuted(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/** Reads the stored choice again, after a restore wrote it directly. */
export function reloadMuted() {
  const next = readMuted()
  if (next === muted) return
  muted = next
  listeners.forEach((fn) => fn())
}

export function isMuted(): boolean {
  return muted
}

export function setMuted(next: boolean) {
  muted = next
  if (gamePrefs().vibrate === null) setGamePrefs({ vibrate: true })
  try {
    localStorage.setItem(KEY, next ? '1' : '0')
  } catch {
    /* storage can be unavailable in private modes */
  }
  listeners.forEach((fn) => fn())
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function useMuted(): [boolean, (next: boolean) => void] {
  const value = useSyncExternalStore(subscribe, isMuted, () => false)
  return [value, setMuted]
}

/** How loud games play, 0 to 1. Hearing is not even, so the slider is bent to feel even. */
export function loudness(): number {
  return (gamePrefs().volume / 100) ** 1.6
}

const FULL_GAIN = 0.5
subscribeGamePrefs(() => {
  if (ctx && master) master.gain.setTargetAtTime(FULL_GAIN * loudness(), ctx.currentTime, 0.02)
})

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  if (!ctx) {
    try {
      ctx = new Ctor()
      master = ctx.createGain()
      master.gain.value = FULL_GAIN * loudness()
      master.connect(ctx.destination)
      noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1
    } catch {
      ctx = null
      return null
    }
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
  return ctx
}

/** Call from a click or key handler so later sounds are allowed to play. */
export function unlockAudio() {
  if (!muted) audio()
}

let lastAt = new Map<Sfx, number>()

/** Plays one effect. Repeats of the same effect within 30ms are dropped. */
export function sfx(name: Sfx, pitch = 1) {
  if (muted) return
  const ac = audio()
  if (!ac || !master || ac.state !== 'running') return
  const now = ac.currentTime
  const prev = lastAt.get(name) ?? -1
  if (now - prev < 0.03) return
  if (lastAt.size > 64) lastAt = new Map()
  lastAt.set(name, now)
  for (const tone of PRESETS[name]) {
    const start = now + (tone.at ?? 0)
    const end = start + tone.dur
    const gain = ac.createGain()
    const vol = tone.vol ?? 0.2
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(vol, start + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, end)
    if (tone.wave === 'noise') {
      const src = ac.createBufferSource()
      src.buffer = noise
      const filter = ac.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = tone.from * pitch
      src.connect(filter).connect(gain).connect(master)
      src.start(start)
      src.stop(end + 0.02)
    } else {
      const osc = ac.createOscillator()
      osc.type = tone.wave ?? 'square'
      osc.frequency.setValueAtTime(tone.from * pitch, start)
      if (tone.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, tone.to * pitch), end)
      osc.connect(gain).connect(master)
      osc.start(start)
      osc.stop(end + 0.02)
    }
  }
}

/** A short vibration on phones that support it, unless it is switched off in Game settings. */
export function buzz(ms = 12) {
  if (gamePrefs().vibrate === false || !canVibrate()) return
  try {
    navigator.vibrate(ms)
  } catch {
    /* not supported */
  }
}
