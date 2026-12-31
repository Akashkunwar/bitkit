import { useEffect, useRef, useState } from 'react'
import { NumberSlider } from '../../components/NumberSlider'
import { useI18n } from '../../lib/i18n'
import { BINAURAL_PRESETS, binauralFrequencies } from '../../lib/beatTones'
import { hasWebAudio, useToneContext } from './useToneContext'

type Voice = {
  left: OscillatorNode
  right: OscillatorNode
  gain: GainNode
  merger: ChannelMergerNode
  endsAt: number
}

function clock(seconds: number) {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function BinauralPanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [base, setBase] = useState(200)
  const [beat, setBeat] = useState(10)
  const [minutes, setMinutes] = useState(15)
  const [volume, setVolume] = useState(10)
  const [remaining, setRemaining] = useState<number | null>(null)
  const getCtx = useToneContext()
  const voice = useRef<Voice | null>(null)
  const pair = binauralFrequencies(base, beat)

  const stop = () => {
    const v = voice.current
    voice.current = null
    if (v) {
      for (const osc of [v.left, v.right]) {
        try {
          osc.stop()
        } catch {
          // Already stopped.
        }
        osc.disconnect()
      }
      v.merger.disconnect()
      v.gain.disconnect()
    }
    setRemaining(null)
  }

  useEffect(() => () => stop(), [])

  // Retune and re-level live.
  useEffect(() => {
    const v = voice.current
    if (!v) return
    const t = v.gain.context.currentTime
    v.left.frequency.setTargetAtTime(pair.left, t, 0.05)
    v.right.frequency.setTargetAtTime(pair.right, t, 0.05)
    v.gain.gain.setTargetAtTime(volume / 100, t, 0.05)
  }, [pair.left, pair.right, volume])

  const playing = remaining !== null

  useEffect(() => {
    if (!playing) return
    const id = window.setInterval(() => {
      const v = voice.current
      if (!v) return
      const left = v.endsAt - v.gain.context.currentTime
      if (left <= 0) stop()
      else setRemaining(left)
    }, 250)
    return () => window.clearInterval(id)
  }, [playing])

  const start = () => {
    if (playing) {
      stop()
      return
    }
    const ctx = getCtx()
    if (!ctx) return
    const merger = ctx.createChannelMerger(2)
    const gain = ctx.createGain()
    const left = ctx.createOscillator()
    const right = ctx.createOscillator()
    left.frequency.value = pair.left
    right.frequency.value = pair.right
    left.connect(merger, 0, 0)
    right.connect(merger, 0, 1)
    merger.connect(gain)
    gain.connect(ctx.destination)
    const t0 = ctx.currentTime
    const T = Math.max(1, minutes * 60)
    const level = volume / 100
    gain.gain.setValueAtTime(0, t0)
    gain.gain.linearRampToValueAtTime(level, t0 + 2)
    gain.gain.setValueAtTime(level, t0 + T - 3)
    gain.gain.linearRampToValueAtTime(0, t0 + T)
    left.start(t0)
    right.start(t0)
    left.stop(t0 + T)
    right.stop(t0 + T)
    voice.current = { left, right, gain, merger, endsAt: t0 + T }
    setRemaining(T)
  }

  return (
    <section className="panel" aria-labelledby="beat-binaural">
      <h2 id="beat-binaural">{L('Binaural beats', 'बाइनॉरल बीट्स')}</h2>
      <p className="hint">
        {L(
          'Use headphones: each ear has to hear only its own tone. Keep the volume low, and stop if it is uncomfortable.',
          'हेडफ़ोन लगाएँ: हर कान को सिर्फ़ अपना सुर सुनना चाहिए। आवाज़ धीमी रखें, और अच्छा न लगे तो रोक दें।',
        )}
      </p>
      <div className="chip-row" role="group" aria-label={L('Ready-made beats', 'पहले से बनी बीट्स')}>
        {BINAURAL_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={beat === preset.beat ? 'chip chip-on' : 'chip'}
            aria-pressed={beat === preset.beat}
            onClick={() => setBeat(preset.beat)}
          >
            {preset.label} · {preset.note}
          </button>
        ))}
      </div>
      <div className="grid-2 beat-gap-top">
        <NumberSlider
          label={L('Base tone', 'मुख्य सुर')}
          suffix="Hz"
          value={base}
          min={60}
          max={1000}
          typedMax={1500}
          onChange={setBase}
        />
        <NumberSlider
          label={L('Beat', 'बीट')}
          suffix="Hz"
          value={beat}
          min={0.5}
          max={40}
          step={0.5}
          onChange={(v) => setBeat(Math.max(0, v))}
        />
      </div>
      <div className="grid-2 grid-fields">
        <NumberSlider
          label={L('Duration', 'समय')}
          suffix={L('min', 'मिनट')}
          value={minutes}
          min={1}
          max={120}
          onChange={(v) => setMinutes(Math.max(0.1, v))}
        />
        <NumberSlider label={L('Volume', 'आवाज़')} suffix="%" value={volume} min={0} max={60} onChange={setVolume} />
      </div>
      <p className="beat-readout">
        {L('Left', 'बायाँ')} {pair.left.toFixed(1)} Hz · {L('Right', 'दायाँ')} {pair.right.toFixed(1)} Hz
      </p>
      <div className="row">
        <button type="button" className="btn btn-primary" disabled={!hasWebAudio()} onClick={start}>
          {playing ? L('Stop', 'रोकें') : L('Start', 'शुरू करें')}
        </button>
        {playing ? (
          <span className="hint">{L(`${clock(remaining ?? 0)} left`, `${clock(remaining ?? 0)} बाकी`)}</span>
        ) : null}
      </div>
      <p className="hint">
        {L(
          'It fades in and out gently, and stops on its own when the time is up.',
          'यह धीरे-धीरे शुरू और बंद होता है, और समय पूरा होने पर खुद रुक जाता है।',
        )}
      </p>
    </section>
  )
}
