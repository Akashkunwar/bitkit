import type { CueKind, Tone } from './timers'

/**
 * The sounds of the timers, worked out as samples instead of shipped as files.
 * A tone is one turn of a loop, so it can go on until somebody presses Stop.
 */

type Note = {
  /** Seconds from the start of the turn. */
  at: number
  hz: number
  /** Seconds it takes to die away. */
  fade: number
  level: number
  /** How loud the 1st, 2nd, 3rd... overtone is next to the note itself. */
  partials?: number[]
  /** Holds its level for this long before it fades. */
  hold?: number
}

type Sound = { seconds: number; notes: Note[] }

/** A small brass bell: overtones that are not whole multiples are what makes it one. */
const BELL = [1, 0.6, 0.35, 0.2]
const BELL_RATIOS = [1, 2.76, 5.4, 8.93]
const WARM = [1, 0.25, 0.08]
const SHARP = [1, 0, 0.35, 0, 0.18]

const ring = (from: number): Note[] =>
  Array.from({ length: 12 }, (_, i) => ({
    at: from + i * 0.055,
    hz: i % 2 ? 1480 : 1245,
    fade: 0.09,
    level: 0.8,
    partials: SHARP,
  }))

const TONE_SOUNDS: Record<Exclude<Tone, 'none'>, Sound> = {
  bell: {
    seconds: 2.4,
    notes: [
      { at: 0, hz: 784, fade: 1.1, level: 1, partials: BELL },
      { at: 0.6, hz: 784, fade: 1.1, level: 0.9, partials: BELL },
    ],
  },
  beeps: {
    seconds: 1.4,
    notes: [0, 0.18, 0.36, 0.54].map((at) => ({ at, hz: 1760, fade: 0.02, hold: 0.09, level: 0.7, partials: SHARP })),
  },
  chime: {
    seconds: 2.8,
    notes: [659.3, 523.3, 587.3, 392].map((hz, i) => ({ at: i * 0.42, hz, fade: 0.8, level: 0.9, partials: WARM })),
  },
  soft: {
    seconds: 3.6,
    notes: [392, 493.9, 587.3].map((hz, i) => ({ at: i * 0.6, hz, fade: 1.2, level: 0.55 + i * 0.15, partials: WARM })),
  },
  ring: { seconds: 3, notes: [...ring(0), ...ring(0.95)] },
}

const CUE_SOUNDS: Record<CueKind, Sound> = {
  focus: TONE_SOUNDS.chime,
  break: TONE_SOUNDS.soft,
  ready: {
    seconds: 2.4,
    notes: [0, 1, 2].map((at) => ({ at, hz: 880, fade: 0.03, hold: 0.09, level: 0.6, partials: WARM })),
  },
  work: { seconds: 0.9, notes: [{ at: 0, hz: 1318.5, fade: 0.12, hold: 0.4, level: 0.9, partials: SHARP }] },
  rest: { seconds: 0.9, notes: [{ at: 0, hz: 523.3, fade: 0.15, hold: 0.4, level: 1, partials: WARM }] },
  finish: {
    seconds: 2.4,
    notes: [523.3, 659.3, 784, 1046.5].map((hz, i) => ({
      at: i * 0.18,
      hz,
      fade: i === 3 ? 0.7 : 0.15,
      hold: 0.1,
      level: 0.9,
      partials: SHARP,
    })),
  },
}

/** Loud enough for a room, with room left so that nothing is cut off. */
const PEAK = 0.9

function render({ seconds, notes }: Sound, rate: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.round(seconds * rate))
  for (const { at, hz, fade, level, partials = [1], hold = 0 } of notes) {
    const start = Math.round(at * rate)
    const ratios = partials === BELL ? BELL_RATIOS : null
    for (let i = start; i < out.length; i += 1) {
      const t = (i - start) / rate
      const gain = level * Math.min(1, t / 0.004) * (t <= hold ? 1 : Math.exp(-(t - hold) / fade))
      if (t > hold && gain < 0.0005) break
      let value = 0
      for (let n = 0; n < partials.length; n += 1) {
        if (!partials[n]) continue
        const pitch = hz * (ratios?.[n] ?? n + 1)
        // Overtones above what the device can play would come back as noise.
        if (pitch < rate / 2)
          value += partials[n] * Math.sin(2 * Math.PI * pitch * t) * (ratios ? Math.exp(-n * t * 2) : 1)
      }
      out[i] += gain * value
    }
  }
  // The end meets the beginning without a click.
  const edge = Math.min(out.length, Math.round(rate * 0.03))
  for (let i = 0; i < edge; i += 1) out[out.length - 1 - i] *= i / edge
  let peak = 0
  for (const value of out) peak = Math.max(peak, Math.abs(value))
  if (peak) for (let i = 0; i < out.length; i += 1) out[i] *= PEAK / peak
  return out
}

/** One turn of an alarm tone, or null for no sound. */
export const toneSamples = (tone: Tone, rate: number): Float32Array<ArrayBuffer> | null =>
  tone === 'none' ? null : render(TONE_SOUNDS[tone], rate)

export const cueSamples = (kind: CueKind, rate: number): Float32Array<ArrayBuffer> => render(CUE_SOUNDS[kind], rate)
