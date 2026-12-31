import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { NumberSlider } from '../../components/NumberSlider'
import { useI18n } from '../../lib/i18n'
import { downloadNamed } from '../../lib/download'
import { DTMF_KEYS, dtmfFrequencies, dtmfTokens, renderDtmf } from '../../lib/beatTones'
import { wavBlob } from '../../lib/wav'
import { useRemoval } from '../../lib/useRemoval'
import { hasWebAudio, playSamples, useToneContext } from './useToneContext'

const RATE = 8000 * 4

type Held = { key: string; oscs: OscillatorNode[]; gain: GainNode }

export function DtmfPanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const [sequence, setSequence] = useState('')
  const [toneMs, setToneMs] = useState(100)
  const [gapMs, setGapMs] = useState(80)
  const [volume, setVolume] = useState(25)
  const [active, setActive] = useState<string | null>(null)
  const [seqPlaying, setSeqPlaying] = useState(false)
  const getCtx = useToneContext()
  const held = useRef<Held | null>(null)
  const seqSource = useRef<AudioBufferSourceNode | null>(null)

  const release = () => {
    const h = held.current
    held.current = null
    setActive(null)
    if (!h) return
    const t = h.gain.context.currentTime
    h.gain.gain.cancelScheduledValues(t)
    h.gain.gain.setValueAtTime(h.gain.gain.value, t)
    h.gain.gain.linearRampToValueAtTime(0, t + 0.01)
    for (const osc of h.oscs) {
      osc.stop(t + 0.02)
      osc.onended = () => osc.disconnect()
    }
  }

  const stopSequence = () => {
    const source = seqSource.current
    seqSource.current = null
    if (source) {
      source.onended = null
      try {
        source.stop()
      } catch {
        // Already stopped.
      }
      source.disconnect()
    }
    setSeqPlaying(false)
  }

  useEffect(
    () => () => {
      release()
      stopSequence()
    },
    [],
  )

  const press = (key: string) => {
    release()
    const pair = dtmfFrequencies(key)
    const ctx = getCtx()
    if (!pair || !ctx) return
    const gain = ctx.createGain()
    const t = ctx.currentTime
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume / 200, t + 0.005)
    gain.connect(ctx.destination)
    const oscs = pair.map((freq) => {
      const osc = ctx.createOscillator()
      osc.frequency.value = freq
      osc.connect(gain)
      osc.start(t)
      return osc
    })
    held.current = { key, oscs, gain }
    setActive(key)
    setSequence((s) => (s.length < 200 ? s + key : s))
  }

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, key: string) => {
    if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
      event.preventDefault()
      press(key)
    }
  }

  const onKeyUp = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      release()
    }
  }

  const options = { toneMs: Math.max(20, toneMs), gapMs: Math.max(0, gapMs), volume: volume / 100 }
  const tokens = dtmfTokens(sequence)

  const playSequence = () => {
    if (seqPlaying) {
      stopSequence()
      return
    }
    const ctx = getCtx()
    if (!ctx || !tokens.length) return
    const source = playSamples(ctx, renderDtmf(sequence, options, RATE), RATE)
    source.onended = () => {
      if (seqSource.current === source) stopSequence()
    }
    seqSource.current = source
    setSeqPlaying(true)
  }

  const download = async () => {
    if (!tokens.length) return
    const samples = renderDtmf(sequence, options, RATE)
    const name =
      tokens
        .join('')
        .replace(/[^0-9A-D]/g, '')
        .slice(0, 20) || 'tones'
    await downloadNamed(wavBlob([samples], RATE), `dtmf-${name}.wav`)
  }

  return (
    <section className="panel" aria-labelledby="beat-dtmf">
      <h2 id="beat-dtmf">{L('Phone keypad tones (DTMF)', 'फ़ोन कीपैड की टोन (DTMF)')}</h2>
      <div className="beat-keypad" role="group" aria-label={L('Keypad', 'कीपैड')}>
        {DTMF_KEYS.map((key) => {
          const pair = dtmfFrequencies(key)!
          return (
            <button
              key={key}
              type="button"
              className="btn beat-key"
              data-active={active === key}
              aria-label={L(`${key}, ${pair[0]} and ${pair[1]} hertz`, `${key}, ${pair[0]} और ${pair[1]} हर्ट्ज़`)}
              disabled={!hasWebAudio()}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId)
                press(key)
              }}
              onPointerUp={release}
              onPointerCancel={release}
              onLostPointerCapture={release}
              onKeyDown={(event) => onKeyDown(event, key)}
              onKeyUp={onKeyUp}
              onBlur={release}
            >
              <span className="beat-key-label">{key}</span>
              <span className="beat-key-hz" aria-hidden="true">
                {pair[0]}/{pair[1]}
              </span>
            </button>
          )
        })}
      </div>
      <p className="hint">
        {L(
          'Each key plays its two tones while you hold it, and is added to the sequence below.',
          'हर बटन दबाए रखने तक अपने दो सुर बजाता है, और नीचे की कतार में जुड़ जाता है।',
        )}
      </p>
      <label className="field">
        <span>{L('Sequence', 'कतार')}</span>
        <input
          className="text-input"
          value={sequence}
          inputMode="tel"
          placeholder={L('0123456789*#ABCD, a comma is a pause', '0123456789*#ABCD, कॉमा यानी थोड़ी चुप्पी')}
          onChange={(e) => setSequence(e.target.value)}
        />
      </label>
      <div className="grid-3">
        <NumberSlider
          label={L('Tone', 'सुर')}
          suffix="ms"
          value={toneMs}
          min={40}
          max={500}
          step={10}
          onChange={setToneMs}
        />
        <NumberSlider
          label={L('Gap', 'चुप्पी')}
          suffix="ms"
          value={gapMs}
          min={0}
          max={500}
          step={10}
          onChange={setGapMs}
        />
        <NumberSlider label={L('Volume', 'आवाज़')} suffix="%" value={volume} min={0} max={100} onChange={setVolume} />
      </div>
      <div className="row">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!hasWebAudio() || !tokens.length}
          onClick={playSequence}
        >
          {seqPlaying ? L('Stop', 'रोकें') : L('Play sequence', 'कतार चलाएँ')}
        </button>
        <button type="button" className="btn" disabled={!tokens.length} onClick={() => void download()}>
          {L('Download WAV', 'WAV डाउनलोड करें')}
        </button>
        <button type="button" className="btn" disabled={!sequence} onClick={() => takeOut(sequence, setSequence, '')}>
          {L('Clear', 'साफ़ करें')}
        </button>
        <span className="hint">
          {tokens.length} {tokens.length === 1 ? L('key', 'बटन') : L('keys', 'बटन')} ·{' '}
          {((tokens.length * (options.toneMs + options.gapMs)) / 1000).toFixed(2)} {L('s', 'से.')}
        </span>
      </div>
    </section>
  )
}
