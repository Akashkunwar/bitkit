import type { Slice } from './randomize'

/** The turn of the wheel, for CSS and for the clicks alike. */
export const SPIN_CURVE = [0.15, 0.85, 0.2, 1] as const
export const SPIN_SECONDS = 3.3

/** Closer together than this, clicks run into a buzz. */
const NEAREST = 0.035

const [X1, Y1, X2, Y2] = SPIN_CURVE
const bezier = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3

/** When the turn has come this far, both from 0 to 1. */
export function timeAt(progress: number): number {
  let low = 0
  let high = 1
  for (let i = 0; i < 30; i += 1) {
    const middle = (low + high) / 2
    if (bezier(Y1, Y2, middle) < progress) low = middle
    else high = middle
  }
  return bezier(X1, X2, (low + high) / 2)
}

/** The seconds at which an edge between two slices passes the pointer, which stands at the top. */
export function tickTimes(slices: Pick<Slice, 'start'>[], from: number, to: number): number[] {
  if (slices.length < 2 || to <= from) return []
  const angles: number[] = []
  for (const { start } of slices) {
    const edge = 270 - (start * 180) / Math.PI
    for (let turn = Math.ceil((from - edge) / 360); edge + turn * 360 < to; turn += 1) angles.push(edge + turn * 360)
  }
  const times = angles
    .map((angle) => timeAt((angle - from) / (to - from)) * SPIN_SECONDS)
    .filter((time) => time > 0)
    .sort((a, b) => a - b)
  const kept: number[] = []
  for (const time of times) if (!kept.length || time - kept[kept.length - 1] >= NEAREST) kept.push(time)
  return kept
}

let context: AudioContext | null = null
let click: AudioBuffer | null = null
let cheer: AudioBuffer | null = null

function filled(ctx: AudioContext, seconds: number, fill: (out: Float32Array, rate: number) => void): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.round(seconds * ctx.sampleRate), ctx.sampleRate)
  fill(buffer.getChannelData(0), ctx.sampleRate)
  return buffer
}

const makeClick = (ctx: AudioContext) =>
  filled(ctx, 0.04, (out, rate) => {
    for (let i = 0; i < out.length; i += 1) {
      const t = i / rate
      out[i] = Math.exp(-t / 0.005) * (0.6 * Math.sin(2 * Math.PI * 1900 * t) + 0.4 * (Math.random() * 2 - 1))
    }
  })

/** Four rising notes, and a small crowd clapping. */
const makeCheer = (ctx: AudioContext) =>
  filled(ctx, 2.2, (out, rate) => {
    ;[523.3, 659.3, 784, 1046.5].forEach((hz, n) => {
      const start = Math.round(n * 0.11 * rate)
      for (let i = start; i < out.length; i += 1) {
        const t = (i - start) / rate
        const level = 0.2 * Math.min(1, t / 0.005) * Math.exp(-t / (n === 3 ? 0.45 : 0.14))
        out[i] += level * (Math.sin(2 * Math.PI * hz * t) + 0.3 * Math.sin(4 * Math.PI * hz * t))
      }
    })
    for (let n = 0; n < 170; n += 1) {
      const at = 0.15 + Math.random() ** 1.5 * 1.8
      const start = Math.round(at * rate)
      const level = 0.35 * (1 - at / 2.2) * (0.4 + Math.random() * 0.6)
      let soft = 0
      for (let i = start; i < Math.min(out.length, start + rate * 0.03); i += 1) {
        soft += 0.45 * (Math.random() * 2 - 1 - soft)
        out[i] += level * soft * Math.exp((start - i) / rate / 0.007)
      }
    }
    for (let i = 0; i < out.length; i += 1) out[i] = Math.tanh(out[i])
  })

/** Has to be called from a press: browsers keep sound off until then. */
function ready(): AudioContext | null {
  try {
    context ??= new AudioContext()
    if (context.state !== 'running') void context.resume().catch(() => undefined)
    return context
  } catch {
    return null
  }
}

function play(ctx: AudioContext, buffer: AudioBuffer, at: number, volume: number): AudioBufferSourceNode {
  const source = ctx.createBufferSource()
  const gain = ctx.createGain()
  source.buffer = buffer
  gain.gain.value = volume
  source.connect(gain).connect(ctx.destination)
  source.start(at)
  return source
}

/** Clicks for one turn, planned ahead so that they stay in step. Gives back a way to stop them. */
export function playTicks(times: number[]): () => void {
  const ctx = ready()
  if (!ctx) return () => undefined
  const buffer = (click ??= makeClick(ctx))
  const now = ctx.currentTime
  const sources = times.map((time) => play(ctx, buffer, now + time, 0.35))
  return () => sources.forEach((source) => source.stop())
}

export function playCheer(): void {
  const ctx = ready()
  if (ctx) play(ctx, (cheer ??= makeCheer(ctx)), 0, 0.6)
}
