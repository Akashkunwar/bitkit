import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, X } from 'lucide-react'
import { NumberSlider } from '../../components/NumberSlider'
import { durationOf, trimAudio, waveformPeaks, type AudioData } from '../../lib/audioDsp'
import { formatClock } from '../../lib/media'
import type { Translate } from '../audio/messages'
import { canPlayAudio, type useAudioPlayer } from '../audio/useAudioPlayer'
import { Waveform } from '../audio/Waveform'
import { MAX_VOLUME, SHORTEST, type Clip } from './clips'

type Props = {
  clip: Clip
  onChange: (patch: Partial<Pick<Clip, 'start' | 'end' | 'volume'>>) => void
  onClose: () => void
  player: ReturnType<typeof useAudioPlayer>
  /** Called before this clip plays, so that the joined sound stops. */
  onPlay: () => void
  L: Translate
}

/** The clip as it will go into the join: the part that is kept, at its own volume. */
function heard(clip: Clip): AudioData {
  const kept = trimAudio(clip.audio, clip.start, clip.end)
  if (clip.volume === 100) return kept
  return { ...kept, channels: kept.channels.map((channel) => channel.map((value) => (value * clip.volume) / 100)) }
}

type TimeProps = { label: string; suffix: string; value: number; duration: number; onChange: (value: number) => void }

/** A time that keeps what is being typed. On the way to 12.5 there is a 1, which may lie before the start. */
function TimeField({ label, suffix, value, duration, onChange }: TimeProps) {
  const [typed, setTyped] = useState<number | null>(null)
  const typing = useRef(false)
  return (
    <div
      onFocus={(event) => {
        typing.current = (event.target as HTMLInputElement).type === 'number'
      }}
      onBlur={() => setTyped(null)}
    >
      <NumberSlider
        label={label}
        suffix={suffix}
        value={typed ?? Number(value.toFixed(2))}
        min={0}
        max={Number(duration.toFixed(2))}
        step={0.01}
        onChange={(next) => {
          if (typing.current) setTyped(next)
          onChange(next)
        }}
      />
    </div>
  )
}

export function ClipEditor({ clip, onChange, onClose, player, onPlay, L }: Props) {
  const { audio, start, end } = clip
  const duration = durationOf(audio)
  const peaksFor = useCallback((columns: number) => waveformPeaks(audio.channels, columns), [audio])
  const selection = useMemo(() => ({ start, end }), [start, end])
  const place = player.position
  // The part on its own is what plays, so its clock starts at 0.
  const position = useCallback(() => start + place(), [place, start])
  const whole = start <= 0 && end >= duration

  // With many clips the editor opens below the screen, and the press would seem to do nothing.
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    const element = panel.current
    if (element && element.getBoundingClientRect().bottom > window.innerHeight) element.scrollIntoView()
  }, [])

  return (
    <section ref={panel} className="panel join-editor" aria-labelledby="join-edit">
      <div className="panel-title">
        <h2 id="join-edit">{L(`Edit ${clip.name}`, `${clip.name} बदलें`)}</h2>
        <button type="button" className="icon-btn" aria-label={L('Close', 'बंद करें')} onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <Waveform
        duration={duration}
        peaksFor={peaksFor}
        selection={selection}
        onSelect={(range) => {
          if (range && range.end - range.start >= SHORTEST) onChange(range)
        }}
        onSeek={(seconds) => player.seek(Math.max(0, Math.min(end, seconds) - start))}
        position={position}
        playing={player.playing}
        label={L(`${clip.name}, the shaded part is kept`, `${clip.name}, रंगा हिस्सा रखा जाएगा`)}
      />
      <p className="hint">
        {L('Drag across the picture to choose the part to keep.', 'जो हिस्सा रखना है, तस्वीर पर उतना खींचें।')}{' '}
        {L(
          `Keeping ${formatClock(end - start)} of ${formatClock(duration)}.`,
          `${formatClock(duration)} में से ${formatClock(end - start)} रखा जाएगा।`,
        )}
      </p>
      <div className="join-fields">
        <TimeField
          label={L('Starts at', 'शुरुआत')}
          suffix={L('s', 'से.')}
          value={start}
          duration={duration}
          onChange={(value) => onChange({ start: Math.max(0, Math.min(value, end - SHORTEST)) })}
        />
        <TimeField
          label={L('Ends at', 'अंत')}
          suffix={L('s', 'से.')}
          value={end}
          duration={duration}
          onChange={(value) => onChange({ end: Math.min(duration, Math.max(value, start + SHORTEST)) })}
        />
        <NumberSlider
          label={L('Volume', 'आवाज़')}
          suffix="%"
          value={clip.volume}
          min={0}
          max={200}
          typedMax={MAX_VOLUME}
          step={5}
          onChange={(value) => onChange({ volume: Math.max(0, value) })}
        />
      </div>
      <div className="row">
        <button
          type="button"
          className="btn"
          disabled={!canPlayAudio()}
          onClick={() => {
            if (player.playing) return player.pause()
            onPlay()
            const sound = heard(clip)
            const length = durationOf(sound)
            const from = player.position()
            player.play(sound, from >= length - 0.01 ? 0 : from, length)
          }}
        >
          {player.playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          {player.playing ? L('Pause', 'रोकें') : L('Play this clip', 'यह क्लिप चलाएँ')}
        </button>
        <button
          type="button"
          className="btn"
          disabled={whole && clip.volume === 100}
          onClick={() => onChange({ start: 0, end: duration, volume: 100 })}
        >
          {L('Back to the whole clip', 'पूरी क्लिप वापस लाएँ')}
        </button>
      </div>
    </section>
  )
}
