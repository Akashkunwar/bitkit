import { useCallback, useEffect, useRef } from 'react'

type Ctor = typeof AudioContext

function ctor(): Ctor | null {
  if (typeof window === 'undefined') return null
  const scope = window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor }
  return scope.AudioContext ?? scope.webkitAudioContext ?? null
}

export const hasWebAudio = () => ctor() !== null

/**
 * One AudioContext per panel, made on the first click (never on mount, so
 * nothing autoplays) and closed when the panel unmounts.
 */
export function useToneContext() {
  const ref = useRef<AudioContext | null>(null)
  useEffect(
    () => () => {
      void ref.current?.close()
      ref.current = null
    },
    [],
  )
  return useCallback((): AudioContext | null => {
    const Ctor = ctor()
    if (!Ctor) return null
    if (!ref.current || ref.current.state === 'closed') ref.current = new Ctor()
    void ref.current.resume()
    return ref.current
  }, [])
}

/** Plays rendered mono samples once. Returns the source so it can be stopped. */
export function playSamples(ctx: AudioContext, samples: Float32Array, sampleRate: number): AudioBufferSourceNode {
  const buffer = ctx.createBuffer(1, Math.max(1, samples.length), sampleRate)
  buffer.getChannelData(0).set(samples)
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.connect(ctx.destination)
  source.start()
  return source
}
