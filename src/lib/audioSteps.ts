/**
 * The audio editor's list of steps. Each one takes the sound the step before it made, and also says where every moment
 * went, so markers and the before/after switch stay in the right place through cuts and speed changes.
 */

import {
  applyOp,
  dropRanges,
  durationOf,
  frameCount,
  resampleChannel,
  silentRanges,
  wsolaSteps,
  type AudioData,
  type AudioOp,
} from './audioDsp'
import {
  bleeped,
  changeTone,
  compressSteps,
  limitSteps,
  matchSteps,
  silenced,
  type Compression,
  type Tone,
} from './audioFx'
import { removeNoise, type Breathe } from './denoise'
import { sameTimes, withinPart, type TimeMap } from './timeMap'

export type Range = { start: number; end: number }

export type EditOp =
  | AudioOp
  | { kind: 'mute' }
  | { kind: 'bleep'; hz: number; db: number }
  | ({ kind: 'tone' } & Tone)
  | ({ kind: 'compress' } & Compression)
  | { kind: 'limit'; ceilingDb: number }
  | { kind: 'loudness'; target: number; ceilingDb: number }
  | { kind: 'denoise'; strength: number }

export type EditKind = EditOp['kind']

/** `range` is in seconds of the sound this step receives. Without one the step changes everything. */
export type EditStep = EditOp & { range?: Range }

/** Steps that make sense on one part only. Trim and cut carry their own range. */
const ON_A_PART: EditKind[] = [
  'gain',
  'normalize',
  'reverse',
  'silence',
  'speed',
  'tempo',
  'pitch',
  'mute',
  'bleep',
  'tone',
  'compress',
  'limit',
  'denoise',
]

export const canTakePart = (kind: EditKind) => ON_A_PART.includes(kind)

/** Seconds of sound to listen to before the part begins, so the effect has settled by then. */
const RUN_IN: Partial<Record<EditKind, number>> = { denoise: 1.5, compress: 0.5, limit: 0.2, tone: 0.1 }

/** Seconds over which a changed part blends into its surroundings, so its edges do not click. */
const EDGE = 0.008

const scaled = (from: number, to: number): TimeMap => [{ from: 0, to: from, at: 0, until: to }]

/** Runs long work with a breath at each of its stops. */
export async function paced<T>(work: Generator<number, T, void>, breathe: Breathe): Promise<T> {
  for (;;) {
    const { done, value } = work.next()
    if (done) return value
    await breathe(value)
  }
}

type Changed = { audio: AudioData; map: TimeMap }

async function whole(audio: AudioData, op: EditOp, breathe: Breathe): Promise<Changed> {
  const length = durationOf(audio)
  const same = (next: AudioData): Changed => ({ audio: next, map: sameTimes(length) })
  switch (op.kind) {
    case 'trim': {
      const next = applyOp(audio, op)
      const start = Math.max(0, Math.min(op.start, op.end))
      const kept = durationOf(next)
      return { audio: next, map: [{ from: start, to: start + kept, at: 0, until: kept }] }
    }
    case 'cut': {
      const start = Math.max(0, Math.min(op.start, op.end, length))
      const end = Math.min(length, Math.max(op.start, op.end, 0))
      return { audio: applyOp(audio, op), map: withinPart([], start, Math.max(start, end), 0, length) }
    }
    case 'silence': {
      const drop = silentRanges(audio, op)
      const map: TimeMap = []
      const rate = audio.sampleRate
      let read = 0
      let write = 0
      for (const [a, b] of [...drop, [frameCount(audio), 0]]) {
        if (a > read) map.push({ from: read / rate, to: a / rate, at: write / rate, until: (write + a - read) / rate })
        write += a - read
        read = b
      }
      return { audio: dropRanges(audio, drop), map }
    }
    case 'reverse':
      return { audio: applyOp(audio, op), map: [{ from: 0, to: length, at: length, until: 0 }] }
    case 'speed': {
      const next = applyOp(audio, op)
      return { audio: next, map: scaled(length, durationOf(next)) }
    }
    case 'tempo': {
      const channels = await paced(wsolaSteps(audio.channels, op.factor, audio.sampleRate), breathe)
      const next = { sampleRate: audio.sampleRate, channels }
      return { audio: next, map: scaled(length, durationOf(next)) }
    }
    case 'pitch': {
      if (!op.semitones) return same(audio)
      const ratio = 2 ** (op.semitones / 12)
      const longer = await paced(wsolaSteps(audio.channels, 1 / ratio, audio.sampleRate), (f) => breathe(f * 0.8))
      const channels: Float32Array[] = []
      for (const channel of longer) {
        channels.push(resampleChannel(channel, 1 / ratio, frameCount(audio)))
        await breathe(0.8 + (0.2 * channels.length) / longer.length)
      }
      return same({ sampleRate: audio.sampleRate, channels })
    }
    case 'mute':
      return same(silenced(audio))
    case 'bleep':
      return same(bleeped(audio, op.hz, op.db))
    case 'tone':
      return same(changeTone(audio, op))
    case 'compress':
      return same(await paced(compressSteps(audio, op), breathe))
    case 'limit':
      return same(await paced(limitSteps(audio, op.ceilingDb), breathe))
    case 'loudness':
      return same(await paced(matchSteps(audio, op.target, op.ceilingDb), breathe))
    case 'denoise':
      return same(await removeNoise(audio, op.strength, breathe))
    default:
      return same(applyOp(audio, op))
  }
}

/** Runs one step on the whole sound, or on its range with everything around it left exactly as it was. */
export async function runStep(audio: AudioData, step: EditStep, breathe: Breathe = () => undefined): Promise<Changed> {
  const { range, ...op } = step
  if (!range || !canTakePart(op.kind)) return whole(audio, op as EditOp, breathe)
  const rate = audio.sampleRate
  const total = frameCount(audio)
  const frame = (seconds: number) => Math.max(0, Math.min(total, Math.round(seconds * rate)))
  const start = frame(Math.min(range.start, range.end))
  const end = frame(Math.max(range.start, range.end))
  if (end <= start) return { audio, map: sameTimes(durationOf(audio)) }
  const lead = Math.min(start, Math.round((RUN_IN[op.kind] ?? 0) * rate))
  const part = { sampleRate: rate, channels: audio.channels.map((channel) => channel.subarray(start - lead, end)) }
  const changed = await whole(part, op as EditOp, breathe)
  const inner = changed.audio.channels.map((channel) => channel.subarray(lead))
  const size = inner[0].length
  const edge = Math.min(Math.round(EDGE * rate), Math.floor(size / 2), Math.floor((end - start) / 2))
  const channels = audio.channels.map((channel, c) => {
    const out = new Float32Array(total - (end - start) + size)
    out.set(channel.subarray(0, start))
    out.set(inner[c], start)
    out.set(channel.subarray(end), start + size)
    for (let i = 0; i < edge; i += 1) {
      const share = (i + 0.5) / edge
      out[start + i] = channel[start + i] * (1 - share) + inner[c][i] * share
      const back = size - 1 - i
      out[start + back] = channel[end - 1 - i] * (1 - share) + inner[c][back] * share
    }
    return out
  })
  return {
    audio: { sampleRate: rate, channels },
    // Only steps without a run-in can change the length, so the inner map needs no correction for it.
    map: withinPart(
      lead ? sameTimes((end - start) / rate) : changed.map,
      start / rate,
      end / rate,
      size / rate,
      total / rate,
    ),
  }
}
