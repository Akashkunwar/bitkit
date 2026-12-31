import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import type { Beat, Caption, Size } from '../../lib/gifMaker'
import { useI18n } from '../../lib/i18n'
import { useMedia } from '../../lib/useMedia'
import { paintBeat, type Look, type Picture } from './paint'

/** The longest side of the preview. The small pictures of the list are about this large too. */
const EDGE = 420

type Props = { beats: Beat[]; pictures: Picture[]; size: Size; look: Look; captions: Caption[] }

/** Plays the animation at a small size, with a pause button and a way to go to any moment. */
export function GifPreview({ beats, pictures, size, look, captions }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const still = useMedia('(prefers-reduced-motion: reduce)')
  const [paused, setPaused] = useState<boolean | null>(null)
  const playing = !(paused ?? still) && beats.length > 1
  const [at, setAt] = useState(0)
  const now = Math.min(at, beats.length - 1)
  const canvas = useRef<HTMLCanvasElement>(null)
  const spare = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    const beat = beats[now]
    if (!el || !ctx || !beat) return
    const scale = Math.min(1, EDGE / Math.max(size.width, size.height))
    const view = {
      width: Math.max(1, Math.round(size.width * scale)),
      height: Math.max(1, Math.round(size.height * scale)),
    }
    if (el.width !== view.width || el.height !== view.height) {
      el.width = view.width
      el.height = view.height
    }
    spare.current ??= document.createElement('canvas')
    paintBeat(ctx, spare.current, view, look, captions, beat, [
      pictures[beat.at] ?? null,
      beat.mix ? (pictures[beat.to] ?? null) : null,
    ])
  }, [beats, now, pictures, size.width, size.height, look, captions])

  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(() => setAt((now + 1) % beats.length), Math.max(20, beats[now]?.ms ?? 100))
    return () => window.clearTimeout(timer)
  }, [playing, now, beats])

  const frame = (beats[now]?.at ?? 0) + 1
  return (
    <>
      <div className="preview-frame gifm-stage">
        <canvas ref={canvas} role="img" aria-label={L('Preview of the animation', 'एनिमेशन की झलक')} />
      </div>
      {beats.length > 1 ? (
        <div className="gifm-player">
          <button
            type="button"
            className="icon-btn"
            aria-label={playing ? L('Pause the preview', 'झलक रोकें') : L('Play the preview', 'झलक चलाएँ')}
            onClick={() => setPaused(playing)}
          >
            {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
          </button>
          <input
            type="range"
            min={0}
            max={beats.length - 1}
            value={now}
            aria-label={L('Moment in the animation', 'एनिमेशन का पल')}
            aria-valuetext={L(`Frame ${frame}`, `फ़्रेम ${frame}`)}
            onChange={(event) => {
              setPaused(true)
              setAt(Number(event.target.value))
            }}
          />
          <span className="muted gifm-now">{L(`Frame ${frame}`, `फ़्रेम ${frame}`)}</span>
        </div>
      ) : null}
    </>
  )
}
