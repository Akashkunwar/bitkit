import { useCallback, useState } from 'react'
import { Pause, Play, RotateCcw, X } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { cueAt, plainText, showClock, type Cue } from '../../lib/captions'
import { usePlayerValue, type Player } from '../../lib/usePlayer'
import type { Translate } from '../audio/messages'

export type MediaFile = { name: string; url: string; kind: 'video' | 'audio' }

type Props = {
  media: MediaFile | null
  cues: Cue[]
  player: Player
  onFile: (files: File[]) => void
  onRemove: () => void
  L: Translate
}

const isPlaying = (player: Player) => player.playing
const tenths = (player: Player) => Math.floor(player.now() * 10) / 10

/** The video with the lines over it, or a stopwatch when there is no video. */
export function MediaPanel({ media, cues, player, onFile, onRemove, L }: Props) {
  const [broken, setBroken] = useState<string | null>(null)
  const words = usePlayerValue(
    player,
    useCallback((p: Player) => plainText(cueAt(cues, p.now())), [cues]),
  )
  const playing = usePlayerValue(player, isPlaying)
  const time = usePlayerValue(player, tenths)

  if (media) {
    return (
      <section className="panel cap-media" data-kind={media.kind} aria-label={L('Player', 'प्लेयर')}>
        <div className="cap-stage" data-kind={media.kind}>
          {media.kind === 'video' ? (
            <video
              key={media.url}
              ref={player.attach}
              src={media.url}
              controls
              playsInline
              preload="metadata"
              aria-label={media.name}
              onError={() => setBroken(media.url)}
            />
          ) : (
            <audio
              key={media.url}
              ref={player.attach}
              src={media.url}
              controls
              preload="metadata"
              aria-label={media.name}
              onError={() => setBroken(media.url)}
            />
          )}
          <p className="cap-overlay">{words ? <span>{words}</span> : null}</p>
        </div>
        {broken === media.url ? (
          <p className="status-bad" role="alert">
            {L(
              'This browser cannot play this file. You can still edit the times by hand.',
              'यह ब्राउज़र यह फ़ाइल नहीं चला सकता। समय आप हाथ से बदल सकते हैं।',
            )}
          </p>
        ) : null}
        <div className="cap-media-foot">
          <span className="hint">{media.name}</span>
          <button
            type="button"
            className="icon-btn"
            aria-label={L(`Remove ${media.name}`, `${media.name} हटाएँ`)}
            onClick={onRemove}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="panel cap-media" aria-label={L('Player', 'प्लेयर')}>
      <DropZone
        compact
        sample={false}
        accept="video/*,audio/*,.mkv,.mov,.mp4,.webm,.m4a,.mp3"
        label={L('Add the video or sound', 'वीडियो या आवाज़ जोड़ें')}
        hint={L('It plays with the lines over it.', 'वह लाइनों के साथ चलेगा।')}
        buttonLabel={L('Choose', 'चुनें')}
        onFiles={onFile}
      />
      <div className="row cap-clock">
        <button type="button" className="btn" onClick={() => player.toggle()}>
          {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          {playing ? L('Pause', 'रोकें') : L('Play without a video', 'बिना वीडियो चलाएँ')}
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={L('Back to the start', 'शुरू पर जाएँ')}
          onClick={() => player.seek(0)}
        >
          <RotateCcw size={16} aria-hidden="true" />
        </button>
        <span className="cap-now">{showClock(time, 1)}</span>
      </div>
      {words ? <p className="cap-words-now">{words}</p> : null}
    </section>
  )
}
