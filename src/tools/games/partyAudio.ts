import { subscribeGamePrefs } from './engine/gamePrefs'
import { isMuted, loudness } from './engine/sound'

/**
 * Sustained musical tones for the party games (Echo Pads, the benchmark
 * squares, the chess clock). The engine's `sfx` covers short effects; these
 * hold for as long as a pad is lit. Mute and volume are shared with every other game.
 */

let ctx: AudioContext | null = null
let out: GainNode | null = null

const FULL_GAIN = 0.35
subscribeGamePrefs(() => {
  if (ctx && out) out.gain.setTargetAtTime(FULL_GAIN * loudness(), ctx.currentTime, 0.02)
})

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || isMuted()) return null
  const Ctor =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  if (!ctx) {
    try {
      ctx = new Ctor()
      out = ctx.createGain()
      out.gain.value = FULL_GAIN * loudness()
      out.connect(ctx.destination)
    } catch {
      ctx = null
      return null
    }
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
  return ctx
}

/** Starts a tone and returns a function that fades it out. */
export function holdTone(freq: number, wave: OscillatorType = 'triangle', volume = 0.5): () => void {
  const ac = audio()
  if (!ac || !out) return () => undefined
  const osc = ac.createOscillator()
  const gain = ac.createGain()
  osc.type = wave
  osc.frequency.value = freq
  const now = ac.currentTime
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015)
  osc.connect(gain).connect(out)
  osc.start(now)
  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    const end = ac.currentTime
    gain.gain.cancelScheduledValues(end)
    gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), end)
    gain.gain.exponentialRampToValueAtTime(0.0001, end + 0.08)
    osc.stop(end + 0.1)
  }
}

/** A tone of fixed length. */
export function tone(freq: number, ms: number, wave: OscillatorType = 'triangle', volume = 0.5) {
  const stop = holdTone(freq, wave, volume)
  window.setTimeout(stop, ms)
}
