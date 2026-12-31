/**
 * Taking the voice out of a song: a quick trick, or a model that has learned what voices sound like.
 *
 * Everything here is plain arithmetic on 44.1 kHz stereo; the model is passed in as a function, so this file can be
 * tested without it. Both ways find the voice. The music is what is left when the voice is taken away, so the two
 * always add up to the song.
 */

import { fft, hannWindow } from './audioDsp'

export const VOCAL_RATE = 44100

export type VocalWay = 'quick' | 'model'

/** Left and right, the same length. */
export type Stereo = [Float32Array, Float32Array]

const SIZE = 4096
const HOP = 1024
const HALF = SIZE / 2
/** Hann in and Hann out with four frames over every sample add up to this. */
const OVERLAP = 1.5

/** Real and imaginary halves (0 to HALF) of the left and the right channel. */
type Spectrum = { lr: Float32Array; li: Float32Array; rr: Float32Array; ri: Float32Array }

const spectrum = (): Spectrum => ({
  lr: new Float32Array(HALF + 1),
  li: new Float32Array(HALF + 1),
  rr: new Float32Array(HALF + 1),
  ri: new Float32Array(HALF + 1),
})

/** Turns sound into frames and back. Both channels share one transform, one as its real and one as its imaginary part. */
class Frames {
  readonly count: number
  private readonly window = hannWindow(SIZE)
  private readonly re = new Float64Array(SIZE)
  private readonly im = new Float64Array(SIZE)

  constructor(
    private readonly mix: Stereo,
    private readonly out: Stereo,
  ) {
    // The first frame starts before the sound, so that every sample is covered four times.
    this.count = Math.ceil((mix[0].length + SIZE - HOP) / HOP)
  }

  private start(frame: number): number {
    return frame * HOP - (SIZE - HOP)
  }

  read(frame: number, into: Spectrum): void {
    const { mix, window, re, im } = this
    const start = this.start(frame)
    for (let i = 0; i < SIZE; i += 1) {
      const at = start + i
      const inside = at >= 0 && at < mix[0].length
      re[i] = inside ? mix[0][at] * window[i] : 0
      im[i] = inside ? mix[1][at] * window[i] : 0
    }
    fft(re, im)
    for (let k = 0; k <= HALF; k += 1) {
      const m = (SIZE - k) % SIZE
      into.lr[k] = (re[k] + re[m]) / 2
      into.li[k] = (im[k] - im[m]) / 2
      into.rr[k] = (im[k] + im[m]) / 2
      into.ri[k] = (re[m] - re[k]) / 2
    }
  }

  add(frame: number, from: Spectrum): void {
    const { out, window, re, im } = this
    // The inverse is a forward transform of the mirrored numbers, so the signs of the imaginary parts change twice.
    for (let k = 0; k <= HALF; k += 1) {
      const m = (SIZE - k) % SIZE
      const { lr, li, rr, ri } = from
      re[k] = lr[k] - ri[k]
      im[k] = -(li[k] + rr[k])
      if (m !== k) {
        re[m] = lr[k] + ri[k]
        im[m] = -(rr[k] - li[k])
      }
    }
    fft(re, im)
    const start = this.start(frame)
    const scale = 1 / (SIZE * OVERLAP)
    const last = out[0].length
    for (let i = 0; i < SIZE; i += 1) {
      const at = start + i
      if (at < 0 || at >= last) continue
      out[0][at] += re[i] * window[i] * scale
      out[1][at] -= im[i] * window[i] * scale
    }
  }
}

const emptyLike = (mix: Stereo): Stereo => [new Float32Array(mix[0].length), new Float32Array(mix[1].length)]

/**
 * How different left and right are: 0 when both are the same, as in a mono recording, about 1 for unrelated sounds.
 * The quick way has nothing to go by when this is near 0.
 */
export function stereoWidth([left, right]: Stereo): number {
  let side = 0
  let all = 0
  for (let i = 0; i < left.length; i += 1) {
    side += (left[i] - right[i]) ** 2
    all += left[i] ** 2 + right[i] ** 2
  }
  return all > 0 ? side / all : 0
}

/** Below this, left and right are as good as the same. */
export const TOO_NARROW = 0.0005

/** The bass and the shimmer of cymbals are in the middle too, and are left with the music. */
const VOICE_FROM = 130
const VOICE_TO = 11_000

/**
 * The quick way: most songs put the voice in the middle, equally loud on both sides, and the instruments around it. For
 * each pitch this finds the part that left and right have in common. Yields how far along it is.
 */
export function* centreVoice(mix: Stereo): Generator<number, Stereo, void> {
  const out = emptyLike(mix)
  const frames = new Frames(mix, out)
  const now = spectrum()
  const from = Math.round((VOICE_FROM * SIZE) / VOCAL_RATE)
  const to = Math.round((VOICE_TO * SIZE) / VOCAL_RATE)
  for (let frame = 0; frame < frames.count; frame += 1) {
    frames.read(frame, now)
    const { lr, li, rr, ri } = now
    for (let k = 0; k <= HALF; k += 1) {
      let cr = 0
      let ci = 0
      if (k >= from && k <= to) {
        const left = Math.hypot(lr[k], li[k])
        const right = Math.hypot(rr[k], ri[k])
        if (left > 1e-9 && right > 1e-9) {
          // The middle points halfway between the two and is as long as leaves two sides at right angles to each other.
          const ur = lr[k] / left + rr[k] / right
          const ui = li[k] / left + ri[k] / right
          const a = ur * ur + ui * ui
          if (a > 1e-6) {
            const b = ur * (lr[k] + rr[k]) + ui * (li[k] + ri[k])
            const c = lr[k] * rr[k] + li[k] * ri[k]
            const length = (b - Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a)
            cr = ur * length
            ci = ui * length
          }
        }
      }
      lr[k] = cr
      li[k] = ci
      rr[k] = cr
      ri[k] = ci
    }
    frames.add(frame, now)
    if (frame % 64 === 63) yield frame / frames.count
  }
  return out
}

/* ---------- The model: Spleeter ---------- */

export const MASK_FRAMES = 512
export const MASK_BINS = 1024
/** Frames at each end of a window that the model sees but whose answer is not used, since it knows only one side. */
const MARGIN = 64

/** Loudness of 2 channels x 512 frames x 1024 pitches in, the same shape out for the voice and for the music. */
export type MaskModel = (loudness: Float32Array) => Promise<{ voice: Float32Array; music: Float32Array }>

/** The voice, by asking a model how loud voice and music are at each moment and pitch. */
export async function maskedVoice(
  mix: Stereo,
  model: MaskModel,
  onProgress: (fraction: number) => void = () => undefined,
): Promise<Stereo> {
  const out = emptyLike(mix)
  const frames = new Frames(mix, out)
  const keep = MASK_FRAMES - 2 * MARGIN
  const kept: Spectrum[] = Array.from({ length: MASK_FRAMES }, spectrum)
  const beyond = 256
  for (let first = 0; first < frames.count; first += keep) {
    const loudness = new Float32Array(2 * MASK_FRAMES * MASK_BINS)
    let sound = false
    for (let i = 0; i < MASK_FRAMES; i += 1) {
      const frame = first - MARGIN + i
      if (frame < 0 || frame >= frames.count) continue
      const now = kept[i]
      frames.read(frame, now)
      const left = i * MASK_BINS
      const right = left + MASK_FRAMES * MASK_BINS
      for (let k = 0; k < MASK_BINS; k += 1) {
        loudness[left + k] = Math.hypot(now.lr[k], now.li[k])
        loudness[right + k] = Math.hypot(now.rr[k], now.ri[k])
        if (loudness[left + k] > 1e-5 || loudness[right + k] > 1e-5) sound = true
      }
    }
    if (sound) {
      const { voice, music } = await model(loudness)
      for (let i = MARGIN; i < MARGIN + keep; i += 1) {
        const frame = first - MARGIN + i
        if (frame >= frames.count) break
        const now = kept[i]
        for (const [side, re, im] of [
          [0, now.lr, now.li],
          [1, now.rr, now.ri],
        ] as const) {
          const row = (side * MASK_FRAMES + i) * MASK_BINS
          let top = 0
          for (let k = 0; k <= HALF; k += 1) {
            let share: number
            if (k < MASK_BINS) {
              const v = voice[row + k] ** 2
              const m = music[row + k] ** 2
              share = (v + 5e-11) / (v + m + 1e-10)
              if (k >= MASK_BINS - beyond) top += share / beyond
              // The model only knows pitches up to 11 kHz. Above that, the share just below is carried on.
            } else share = top
            re[k] *= share
            im[k] *= share
          }
        }
        frames.add(frame, now)
      }
    }
    onProgress(Math.min(1, (first + keep) / frames.count))
  }
  return out
}

/** What is left of the song without the voice. */
export function withoutVoice(mix: Stereo, voice: Stereo): Stereo {
  return [0, 1].map((side) => mix[side].map((value, i) => value - voice[side][i])) as Stereo
}
