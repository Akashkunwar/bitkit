import { useCallback, useEffect, useState } from 'react'
import { surroundToStereo } from '../../lib/audioDsp'
import type { Which } from '../../lib/editorEngine'

type Ctor = typeof AudioContext

export type Playable = { which: Which; sampleRate: number; frames: number }

/** Seconds of sound handed to the browser at a time, and how much is kept ready ahead of the playhead. */
const PIECE = 4
const AHEAD = 9

function contextFor(sampleRate: number): AudioContext | null {
  const scope = window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor }
  const Make = scope.AudioContext ?? scope.webkitAudioContext
  if (!Make) return null
  try {
    // At the sound's own rate the pieces join without a trace.
    return new Make({ sampleRate })
  } catch {
    return new Make()
  }
}

/**
 * Plays sound that lives in a worker, fetching it a few seconds at a time, so an hour of audio is never copied onto the
 * page. `now()` reads the playhead without drawing anything again.
 */
export class SoundPlayer {
  playing = false
  which: Which = 'result'
  private context: AudioContext | null = null
  private sources = new Set<AudioBufferSourceNode>()
  private listeners = new Set<() => void>()
  private run = 0
  private idle = 0
  private from = 0
  private to = 0
  private startedAt = 0

  constructor(private readonly read: (which: Which, from: number, count: number) => Promise<Float32Array[]>) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private tell(): void {
    for (const listener of this.listeners) listener()
  }

  now(): number {
    if (!this.playing || !this.context) return this.idle
    return Math.max(this.from, Math.min(this.to, this.from + this.context.currentTime - this.startedAt))
  }

  private halt(): void {
    this.run += 1
    for (const source of this.sources) {
      source.onended = null
      try {
        source.stop()
      } catch {
        // It had not started yet.
      }
      source.disconnect()
    }
    this.sources.clear()
  }

  /** Plays from one moment to another, in seconds. When it gets there the playhead goes back to `from`. */
  async play(sound: Playable, from: number, to: number): Promise<void> {
    this.halt()
    const run = this.run
    const { sampleRate } = sound
    if (!this.context || this.context.state === 'closed' || this.context.sampleRate !== sampleRate) {
      void this.context?.close().catch(() => undefined)
      this.context = contextFor(sampleRate)
    }
    const context = this.context
    if (!context) return
    // Must happen inside the tap itself, before anything is waited for.
    void context.resume()
    const last = Math.min(sound.frames, Math.round(to * sampleRate))
    let next = Math.max(0, Math.min(last, Math.round(from * sampleRate)))
    if (next >= last) {
      this.idle = from
      this.playing = false
      this.tell()
      return
    }
    this.which = sound.which
    this.from = next / sampleRate
    this.to = last / sampleRate
    this.idle = this.from
    const firstFrame = next
    const load = async () => {
      const count = Math.min(Math.round(PIECE * sampleRate), last - next)
      const at = next
      next += count
      const read = await this.read(sound.which, at, count)
      if (this.run !== run || !read[0]?.length) return null
      const planes = read.length > 2 ? surroundToStereo(read) : read
      const buffer = context.createBuffer(planes.length, planes[0].length, sampleRate)
      for (let c = 0; c < buffer.numberOfChannels; c += 1)
        buffer.copyToChannel(planes[c] as Float32Array<ArrayBuffer>, c)
      return { buffer, at }
    }
    const schedule = ({ buffer, at }: { buffer: AudioBuffer; at: number }) => {
      const source = context.createBufferSource()
      source.buffer = buffer
      source.connect(context.destination)
      const when = this.startedAt + (at - firstFrame) / sampleRate
      const late = context.currentTime - when
      // The worker was busy and this piece came late: skip what should have been heard already.
      if (late > 0) source.start(0, Math.min(late, buffer.duration))
      else source.start(when)
      this.sources.add(source)
      const ends = at + buffer.length >= last
      source.onended = () => {
        this.sources.delete(source)
        if (!ends || this.run !== run) return
        this.playing = false
        this.idle = this.to >= sound.frames / sampleRate - 0.01 && firstFrame === 0 ? 0 : this.from
        this.tell()
      }
    }
    const first = await load()
    if (!first || this.run !== run) return
    this.startedAt = context.currentTime + 0.03
    this.playing = true
    schedule(first)
    this.tell()
    while (next < last) {
      const ready = next / sampleRate - this.now()
      if (ready > AHEAD) await new Promise((resolve) => setTimeout(resolve, 500))
      if (this.run !== run) return
      if (ready > AHEAD) continue
      const piece = await load()
      if (!piece || this.run !== run) return
      schedule(piece)
    }
  }

  pause(): void {
    this.idle = this.now()
    this.halt()
    this.playing = false
    this.tell()
  }

  /** Moves the playhead without playing. */
  seek(seconds: number): void {
    this.halt()
    this.playing = false
    this.idle = Math.max(0, seconds)
    this.tell()
  }

  close(): void {
    this.halt()
    this.playing = false
    void this.context?.close().catch(() => undefined)
    this.context = null
  }
}

export const canPlaySound = () =>
  typeof window !== 'undefined' && ('AudioContext' in window || 'webkitAudioContext' in window)

export function useSoundPlayer(read: (which: Which, from: number, count: number) => Promise<Float32Array[]>) {
  const [player] = useState(() => new SoundPlayer(read))
  const [playing, setPlaying] = useState(false)
  useEffect(() => player.subscribe(() => setPlaying(player.playing)), [player])
  useEffect(() => () => player.close(), [player])
  const now = useCallback(() => player.now(), [player])
  return { player, playing, now }
}
