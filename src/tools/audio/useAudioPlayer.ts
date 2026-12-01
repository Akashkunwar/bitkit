import { useCallback, useEffect, useRef, useState } from 'react'
import type { AudioData } from '../../lib/audioDsp'

type Ctor = typeof AudioContext

function audioContextCtor(): Ctor | null {
  const scope = window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor }
  return scope.AudioContext ?? scope.webkitAudioContext ?? null
}

export const canPlayAudio = () => typeof window !== 'undefined' && audioContextCtor() !== null

/**
 * Plays float channels through Web Audio. The context is made on the first
 * Play (a user gesture, so nothing autoplays) and closed on unmount.
 * `position()` reads the current time without re-rendering.
 */
export function useAudioPlayer() {
  const ctxRef = useRef<AudioContext | null>(null)
  const sourceRef = useRef<AudioBufferSourceNode | null>(null)
  const cache = useRef(new WeakMap<AudioData, AudioBuffer>())
  const clock = useRef({ startedAt: 0, from: 0, to: 0, idle: 0 })
  const [playing, setPlaying] = useState(false)

  const halt = useCallback(() => {
    const source = sourceRef.current
    sourceRef.current = null
    if (source) {
      source.onended = null
      try {
        source.stop()
      } catch {
        // Already stopped.
      }
      source.disconnect()
    }
  }, [])

  useEffect(
    () => () => {
      halt()
      void ctxRef.current?.close()
      ctxRef.current = null
    },
    [halt],
  )

  const position = useCallback((): number => {
    const ctx = ctxRef.current
    if (!sourceRef.current || !ctx) return clock.current.idle
    const { startedAt, from, to } = clock.current
    return Math.min(to, from + (ctx.currentTime - startedAt))
  }, [])

  const pause = useCallback(() => {
    clock.current.idle = position()
    halt()
    setPlaying(false)
  }, [halt, position])

  /** Plays `audio` from `from` to `to` seconds. */
  const play = useCallback(
    (audio: AudioData, from: number, to: number) => {
      const Ctor = audioContextCtor()
      if (!Ctor) return
      halt()
      let ctx = ctxRef.current
      if (!ctx || ctx.state === 'closed') {
        ctx = new Ctor()
        ctxRef.current = ctx
      }
      void ctx.resume()
      let buffer = cache.current.get(audio)
      if (!buffer) {
        const length = audio.channels[0]?.length ?? 0
        if (!length) return
        buffer = ctx.createBuffer(audio.channels.length, length, audio.sampleRate)
        audio.channels.forEach((channel, i) => buffer!.getChannelData(i).set(channel))
        cache.current.set(audio, buffer)
      }
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.connect(ctx.destination)
      const start = Math.max(0, Math.min(from, buffer.duration))
      const end = Math.max(start, Math.min(to, buffer.duration))
      source.start(0, start, Math.max(0.001, end - start))
      source.onended = () => {
        if (sourceRef.current !== source) return
        sourceRef.current = null
        clock.current.idle = end >= buffer!.duration - 0.01 ? 0 : start
        setPlaying(false)
      }
      sourceRef.current = source
      clock.current = { startedAt: ctx.currentTime, from: start, to: end, idle: start }
      setPlaying(true)
    },
    [halt],
  )

  const seek = useCallback((seconds: number) => {
    clock.current.idle = Math.max(0, seconds)
  }, [])

  const stop = useCallback(() => {
    halt()
    clock.current.idle = 0
    setPlaying(false)
  }, [halt])

  return { playing, play, pause, stop, seek, position }
}
