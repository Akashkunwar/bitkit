import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { stereoPan, type Ear } from '../../lib/diagnose'
import type { Words } from './words'

type Tone = {
  set: (ear: Ear, volume: number) => void
  stop: () => void
}

function startTone(ear: Ear, volume: number, sweep: boolean): Tone {
  const ctx = new AudioContext()
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'sine'
  gain.gain.value = volume
  const now = ctx.currentTime
  if (sweep) {
    osc.frequency.setValueAtTime(180, now)
    osc.frequency.exponentialRampToValueAtTime(3200, now + 3)
  } else {
    osc.frequency.value = 440
  }

  let pan: StereoPannerNode | null = null
  if (typeof ctx.createStereoPanner === 'function') {
    pan = ctx.createStereoPanner()
    pan.pan.value = stereoPan(ear)
    osc.connect(gain)
    gain.connect(pan)
    pan.connect(ctx.destination)
  } else {
    const merger = ctx.createChannelMerger(2)
    osc.connect(gain)
    if (ear !== 'right') gain.connect(merger, 0, 0)
    if (ear !== 'left') gain.connect(merger, 0, 1)
    merger.connect(ctx.destination)
  }

  osc.start()
  return {
    set(nextEar, nextVolume) {
      gain.gain.value = nextVolume
      if (pan) pan.pan.value = stereoPan(nextEar)
    },
    stop() {
      try {
        osc.stop()
      } catch {
        /* already stopped */
      }
      void ctx.close()
    },
  }
}

export function SoundCheck({ L }: { L: Words }) {
  const [ear, setEar] = useState<Ear>('both')
  const [volume, setVolume] = useState(0.25)
  const [playing, setPlaying] = useState<'tone' | 'sweep' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const tone = useRef<Tone | null>(null)

  const stop = () => {
    tone.current?.stop()
    tone.current = null
    setPlaying(null)
  }

  useEffect(() => {
    return () => {
      tone.current?.stop()
      tone.current = null
    }
  }, [])

  useEffect(() => {
    tone.current?.set(ear, volume)
  }, [ear, volume])

  const play = (kind: 'tone' | 'sweep') => {
    stop()
    setError(null)
    try {
      tone.current = startTone(ear, volume, kind === 'sweep')
      setPlaying(kind)
    } catch {
      setError(L('This browser could not play the test sound.', 'यह ब्राउज़र जाँच की आवाज़ नहीं चला सका।'))
    }
  }

  const ears: { value: Ear; label: string }[] = [
    { value: 'left', label: L('Left', 'बायाँ') },
    { value: 'both', label: L('Both', 'दोनों') },
    { value: 'right', label: L('Right', 'दायाँ') },
  ]
  const leftOn = playing !== null && ear !== 'right'
  const rightOn = playing !== null && ear !== 'left'

  return (
    <section className="panel" aria-labelledby="diag-sound-title">
      <h2 id="diag-sound-title">{L('Speakers', 'स्पीकर')}</h2>
      <p className="hint">
        {L(
          'Left means the speaker on your left as you face the screen. Headphones make a silent side easy to notice.',
          'बायाँ यानी स्क्रीन की ओर मुँह करने पर आपकी बाईं तरफ़ का स्पीकर। हेडफ़ोन से चुप पड़ी तरफ़ आसानी से पता चलती है।',
        )}
      </p>
      <div className="diag-ears" aria-hidden="true">
        <span data-on={leftOn ? '' : undefined}>L</span>
        <span data-on={rightOn ? '' : undefined}>R</span>
      </div>
      <Segmented label={L('Speaker', 'स्पीकर')} value={ear} options={ears} onChange={setEar} />
      <label className="field">
        {L('Volume', 'आवाज़')}
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          onChange={(event) => setVolume(Number(event.target.value))}
        />
      </label>
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={() => play('tone')}>
          {L('Play a tone', 'एक सुर बजाएँ')}
        </button>
        <button type="button" className="btn" onClick={() => play('sweep')}>
          {L('Play low to high', 'धीमे से ऊँचा सुर')}
        </button>
        <button type="button" className="btn" onClick={stop} disabled={playing === null}>
          {L('Stop', 'रोकें')}
        </button>
      </div>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <p className="diag-readout" role="status">
        {playing === 'tone'
          ? L('Playing a 440 Hz tone.', '440 Hz का सुर बज रहा है।')
          : playing === 'sweep'
            ? L('Rising from low to high.', 'नीचे से ऊँचा होता सुर बज रहा है।')
            : L('Silent.', 'शांत।')}
      </p>
      <p>
        <Link className="diag-link" to="/sensors?mode=mic">
          {L('Test the microphone instead', 'माइक्रोफ़ोन जाँचना है?')}
        </Link>
      </p>
    </section>
  )
}
