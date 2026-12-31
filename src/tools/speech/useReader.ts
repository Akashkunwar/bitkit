import { useCallback, useEffect, useRef, useState } from 'react'
import { isAbort } from '../../lib/audioJobs'
import { closeVoice, speakPiece, VOICE_RATE } from '../../lib/naturalSpeech/client'
import type { VoiceStep } from '../../lib/naturalSpeech/engine'
import { speechPieces, wordAt, type SpeechPiece } from '../../lib/speech'
import { wavBlob } from '../../lib/wav'

export type ReaderStatus = 'idle' | 'preparing' | 'speaking' | 'paused'

export type ReaderVoice =
  | { engine: 'natural'; id: string; rate: number; volume: number }
  | { engine: 'device'; voice: SpeechSynthesisVoice; rate: number; pitch: number; volume: number }

/** `silent`: the voice found nothing in the text that it can say. */
export type ReaderProblem = { kind: 'natural'; error: unknown } | { kind: 'device' } | { kind: 'silent' }

type Range = { start: number; end: number }

/** Letters in a piece. Device voices are cut shorter, because some stop after about 15 seconds. */
export const NATURAL_PIECE = 280
const DEVICE_PIECE = 220

/** Unlocks audio playback during the click, before the model download yields. */
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA='

/** The pieces from `at` onwards. The first one starts at that very word. */
function piecesFrom(text: string, at: number, max: number): SpeechPiece[] {
  const pieces = speechPieces(text, max).filter((piece) => piece.end > at)
  const first = pieces[0]
  if (first && first.start < at) {
    pieces[0] = { ...first, start: at, text: first.text.slice(at - first.start) }
  }
  return pieces
}

type Events = {
  /** The reading has come to this letter. Called for every piece. */
  onPlace: (at: number) => void
  /** The text is finished. */
  onDone: () => void
  onStep: (step: VoiceStep | null) => void
  onProblem: (problem: ReaderProblem) => void
}

/** Reads a text aloud, with the natural voice or one of the device's own, from any place in it. */
export function useReader(events: Events) {
  const [status, setStatus] = useState<ReaderStatus>('idle')
  const [spoken, setSpoken] = useState<Range | null>(null)
  const latest = useRef(events)
  latest.current = events
  const element = useRef<HTMLAudioElement | null>(null)
  const clip = useRef<string | null>(null)
  const run = useRef<AbortController | null>(null)
  /** There while paused. Pause can fall between two pieces, and the next one must then wait. */
  const hold = useRef<{ over: Promise<void>; end: () => void } | null>(null)
  /** Letters into the text: the word being said, for picking up again. */
  const place = useRef(0)
  /** Held here because Chrome drops an utterance that nobody holds, and then never says it has ended. */
  const utterance = useRef<SpeechSynthesisUtterance | null>(null)

  const silence = useCallback(() => {
    run.current?.abort()
    run.current = null
    hold.current?.end()
    hold.current = null
    utterance.current = null
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    const audio = element.current
    if (audio) {
      audio.onended = audio.ontimeupdate = audio.onerror = null
      audio.pause()
      audio.removeAttribute('src')
    }
    if (clip.current) URL.revokeObjectURL(clip.current)
    clip.current = null
  }, [])

  useEffect(
    () => () => {
      silence()
      closeVoice()
    },
    [silence],
  )

  const stop = useCallback(() => {
    silence()
    setStatus('idle')
    setSpoken(null)
    latest.current.onStep(null)
  }, [silence])

  const finish = useCallback(() => {
    stop()
    place.current = 0
    latest.current.onDone()
  }, [stop])

  const fail = useCallback(
    (problem: ReaderProblem) => {
      stop()
      latest.current.onProblem(problem)
    },
    [stop],
  )

  const reach = useCallback((piece: SpeechPiece) => {
    place.current = piece.start
    latest.current.onPlace(piece.start)
  }, [])

  const playDevice = useCallback(
    (text: string, at: number, voice: ReaderVoice & { engine: 'device' }, signal: AbortSignal) => {
      const pieces = piecesFrom(text, at, DEVICE_PIECE)
      const say = (index: number) => {
        if (signal.aborted) return
        const piece = pieces[index]
        if (!piece) return finish()
        const speech = new SpeechSynthesisUtterance(piece.text)
        utterance.current = speech
        speech.voice = voice.voice
        speech.lang = voice.voice.lang
        speech.rate = voice.rate
        speech.pitch = voice.pitch
        speech.volume = voice.volume
        reach(piece)
        setSpoken(null)
        speech.onboundary = (event) => {
          if (signal.aborted || event.name === 'sentence') return
          const word = wordAt(piece.text, event.charIndex)
          const range = {
            start: piece.start + event.charIndex,
            end: piece.start + (event.charLength ? event.charIndex + event.charLength : word.end),
          }
          place.current = range.start
          setSpoken(range)
        }
        speech.onend = () => say(index + 1)
        speech.onerror = (event) => {
          if (signal.aborted || event.error === 'interrupted' || event.error === 'canceled') return
          fail({ kind: 'device' })
        }
        window.speechSynthesis.speak(speech)
      }
      setStatus('speaking')
      say(0)
    },
    [fail, finish, reach],
  )

  const playNatural = useCallback(
    async (text: string, at: number, voice: ReaderVoice & { engine: 'natural' }, signal: AbortSignal) => {
      const audio = (element.current ??= new Audio())
      audio.volume = voice.volume
      audio.src = SILENT_WAV
      // A later play() reports it if the browser still says no.
      await audio.play().then(
        () => audio.pause(),
        () => undefined,
      )
      if (signal.aborted) return
      setStatus('preparing')
      const pieces = piecesFrom(text, at, NATURAL_PIECE)
      const make = (piece: SpeechPiece) =>
        speakPiece(piece.text, voice.id, voice.rate, signal, (step) => {
          if (!signal.aborted) latest.current.onStep(step)
        })
      let heard = false
      try {
        for (const [index, piece] of pieces.entries()) {
          const sound = await make(piece)
          await hold.current?.over
          // The next piece is made while this one plays. Its own turn reports what goes wrong with it.
          if (pieces[index + 1]) make(pieces[index + 1]).catch(() => undefined)
          if (signal.aborted) return
          if (!sound.length) continue
          heard = true
          reach(piece)
          setSpoken(null)
          if (clip.current) URL.revokeObjectURL(clip.current)
          clip.current = URL.createObjectURL(
            wavBlob([Float32Array.from(sound, (value) => value / 32768)], VOICE_RATE, 'pcm16'),
          )
          audio.src = clip.current
          audio.ontimeupdate = () => {
            if (!Number.isFinite(audio.duration) || !audio.duration) return
            const letter = Math.floor((audio.currentTime / audio.duration) * piece.text.length)
            const word = wordAt(piece.text, Math.min(piece.text.length - 1, letter))
            setSpoken({ start: piece.start + word.start, end: piece.start + word.end })
          }
          latest.current.onStep(null)
          setStatus('speaking')
          await new Promise<void>((resolve, reject) => {
            signal.addEventListener('abort', () => resolve(), { once: true })
            audio.onended = () => resolve()
            audio.onerror = () => reject(new Error('The sound could not be played.'))
            audio.play().catch((error: unknown) => {
              // Pressing Pause at this very moment also ends up here.
              if (!signal.aborted && !isAbort(error)) reject(error)
            })
          })
          if (signal.aborted) return
        }
        if (heard) finish()
        else fail({ kind: 'silent' })
      } catch (error) {
        if (!signal.aborted) fail({ kind: 'natural', error })
      }
    },
    [fail, finish, reach],
  )

  /** Reads `text` from the letter at `at`. */
  const play = useCallback(
    (text: string, at: number, voice: ReaderVoice) => {
      silence()
      const controller = new AbortController()
      run.current = controller
      place.current = at
      if (voice.engine === 'natural') void playNatural(text, at, voice, controller.signal)
      else playDevice(text, at, voice, controller.signal)
    },
    [playDevice, playNatural, silence],
  )

  /**
   * The natural voice holds its breath. A device voice is stopped and starts again at the same word, because pausing
   * one does nothing on Android and leaves Chrome stuck.
   */
  const pause = useCallback(
    (voice: ReaderVoice) => {
      if (voice.engine === 'natural') {
        let end = () => undefined as void
        const over = new Promise<void>((resolve) => {
          end = resolve
        })
        hold.current = { over, end }
        element.current?.pause()
      } else silence()
      setStatus('paused')
    },
    [silence],
  )

  /** False when there is nothing on hold, so that the caller plays from the place instead. */
  const resume = useCallback(() => {
    const audio = element.current
    if (!run.current || !hold.current || !audio) return false
    hold.current.end()
    hold.current = null
    // Between two pieces there is nothing to go on with; the next one starts by itself.
    if (!audio.ended) audio.play().catch((error: unknown) => fail({ kind: 'natural', error }))
    setStatus('speaking')
    return true
  }, [fail])

  const setVolume = useCallback((volume: number) => {
    if (element.current) element.current.volume = volume
  }, [])

  return { status, spoken, play, pause, resume, stop, setVolume, place }
}
