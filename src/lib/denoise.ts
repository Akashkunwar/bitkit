/**
 * Background noise removal with RNNoise (Xiph.Org, BSD; the WebAssembly build is by Jitsi, Apache-2.0). It is a small
 * network trained to keep voices and drop fans, hiss, traffic and typing. It ships with BitKit, so nothing is fetched
 * from elsewhere.
 */

import type * as Loader from '@jitsi/rnnoise-wasm/dist/rnnoise.js'
import type { RnnoiseModule } from '@jitsi/rnnoise-wasm/dist/rnnoise.js'
import type { AudioData } from './audioDsp'
import { StreamResampler } from './resampleStream'

/** RNNoise only knows 48 kHz, in frames of 10 ms, with samples in the 16-bit range. */
const RATE = 48000
const FRAME = 480
const SCALE = 32768
/** How much later than it went in a sample comes out, measured with a click. */
const DELAY = 479

/** Called now and then with how far along the work is, 0 to 1. It may wait, and it may throw to stop the work. */
export type Breathe = (fraction: number) => Promise<void> | void

let engine: Promise<RnnoiseModule> | null = null

/** Its loader is a finished module of its own, so it is fetched as a file next to the engine instead of being bundled. */
async function loadEngine(): Promise<RnnoiseModule> {
  const [{ default: loader }, { default: wasm }] = await Promise.all([
    import('@jitsi/rnnoise-wasm/dist/rnnoise.js?url'),
    import('@jitsi/rnnoise-wasm/dist/rnnoise.wasm?url'),
  ])
  const [{ default: create }, response] = await Promise.all([
    import(/* @vite-ignore */ new URL(loader, self.location.href).href) as Promise<typeof Loader>,
    fetch(wasm),
  ])
  if (!response.ok) throw new Error('The noise remover could not be loaded.')
  return create({ wasmBinary: await response.arrayBuffer() })
}

/** Cleans one channel, a piece at a time. `write` gets pieces that line up exactly with the input. */
async function cleanChannel(
  rnnoise: RnnoiseModule,
  input: Float32Array,
  sampleRate: number,
  write: (piece: Float32Array, at: number) => void,
  breathe: Breathe,
): Promise<void> {
  const state = rnnoise._rnnoise_create()
  const memory = rnnoise._malloc(FRAME * 4)
  const up = new StreamResampler(sampleRate, RATE, 1)
  const down = new StreamResampler(RATE, sampleRate, 1)
  let waiting = new Float32Array(0)
  let skip = DELAY
  let written = 0
  let owed = 0
  const save = (pieces: Float32Array[]) => {
    const piece = pieces[0].subarray(0, Math.max(0, input.length - written))
    write(piece, written)
    written += piece.length
  }
  const feed = (samples: Float32Array) => {
    const all = new Float32Array(waiting.length + samples.length)
    all.set(waiting)
    all.set(samples, waiting.length)
    const frames = Math.floor(all.length / FRAME)
    const out = new Float32Array(frames * FRAME)
    for (let f = 0; f < frames; f += 1) {
      // Looked up each time: the engine's memory can move when it grows.
      const heap = rnnoise.HEAPF32.subarray(memory / 4, memory / 4 + FRAME)
      for (let i = 0; i < FRAME; i += 1) heap[i] = all[f * FRAME + i] * SCALE
      rnnoise._rnnoise_process_frame(state, memory, memory)
      for (let i = 0; i < FRAME; i += 1) out[f * FRAME + i] = heap[i] / SCALE
    }
    waiting = all.slice(frames * FRAME)
    const drop = Math.min(skip, out.length)
    skip -= drop
    const ready = out.subarray(drop, Math.min(out.length, drop + owed))
    owed -= ready.length
    if (ready.length) save(down.push([ready]))
  }
  try {
    const size = Math.round(sampleRate / 2)
    for (let at = 0; at < input.length; at += size) {
      const piece = up.push([input.subarray(at, at + size)])[0]
      owed += piece.length
      feed(piece)
      await breathe(at / input.length)
    }
    // A resampler that has nothing to do hands its input straight on and has no tail.
    const tail = sampleRate === RATE ? new Float32Array(0) : up.finish()[0]
    owed += tail.length
    feed(tail)
    feed(new Float32Array(DELAY + FRAME * 2))
    if (sampleRate !== RATE) save(down.finish())
  } finally {
    rnnoise._free(memory)
    rnnoise._rnnoise_destroy(state)
  }
}

/** `strength` 1 keeps only what the network calls voice; lower values leave some of the room in, which sounds natural. */
export async function removeNoise(
  audio: AudioData,
  strength: number,
  breathe: Breathe = () => undefined,
  load: () => Promise<RnnoiseModule> = loadEngine,
): Promise<AudioData> {
  engine ??= load()
  // A failed download must not be remembered.
  engine.catch(() => (engine = null))
  const rnnoise = await engine
  const wet = Math.max(0, Math.min(1, strength))
  const channels: Float32Array[] = []
  const total = audio.channels.length
  for (const [c, input] of audio.channels.entries()) {
    const twin = audio.channels.slice(0, c).findIndex((earlier) => earlier.every((v, i) => v === input[i]))
    if (twin >= 0) {
      // Mono sound saved as stereo needs the work only once.
      channels.push(channels[twin].slice())
      continue
    }
    const out = new Float32Array(input.length)
    await cleanChannel(
      rnnoise,
      input,
      audio.sampleRate,
      (piece, at) => {
        for (let i = 0; i < piece.length; i += 1) out[at + i] = piece[i] * wet + input[at + i] * (1 - wet)
      },
      (fraction) => breathe((c + fraction) / total),
    )
    channels.push(out)
  }
  return { sampleRate: audio.sampleRate, channels }
}
