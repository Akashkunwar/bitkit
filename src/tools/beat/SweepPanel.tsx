import { useEffect, useRef, useState } from 'react'
import { NumberSlider } from '../../components/NumberSlider'
import { useI18n } from '../../lib/i18n'
import { Segmented } from '../../components/Segmented'
import { downloadNamed } from '../../lib/download'
import { renderSweep, sweepFrequencyAt, type SweepOptions, type Wave } from '../../lib/beatTones'
import { wavBlob } from '../../lib/wav'
import { hasWebAudio, useToneContext } from './useToneContext'

const WAVES: { value: Wave; en: string; hi: string }[] = [
  { value: 'sine', en: 'Sine', hi: 'साइन' },
  { value: 'square', en: 'Square', hi: 'चौकोर' },
  { value: 'sawtooth', en: 'Saw', hi: 'आरी' },
  { value: 'triangle', en: 'Triangle', hi: 'तिकोनी' },
]

const RATE = 44100

export function SweepPanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [startHz, setStartHz] = useState(20)
  const [endHz, setEndHz] = useState(20000)
  const [duration, setDuration] = useState(10)
  const [curve, setCurve] = useState<SweepOptions['curve']>('log')
  const [wave, setWave] = useState<Wave>('sine')
  const [volume, setVolume] = useState(15)
  const [playing, setPlaying] = useState(false)
  const [now, setNow] = useState<number | null>(null)
  const getCtx = useToneContext()
  const node = useRef<{ osc: OscillatorNode; gain: GainNode; started: number; options: SweepOptions } | null>(null)

  const stop = () => {
    const current = node.current
    node.current = null
    if (current) {
      current.osc.onended = null
      try {
        current.osc.stop()
      } catch {
        // Already stopped.
      }
      current.osc.disconnect()
      current.gain.disconnect()
    }
    setPlaying(false)
    setNow(null)
  }

  useEffect(() => () => stop(), [])

  useEffect(() => {
    if (!playing) return
    let frame = 0
    const tick = () => {
      const current = node.current
      if (current) {
        const elapsed = current.osc.context.currentTime - current.started
        setNow(sweepFrequencyAt(elapsed, current.options))
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  const lo = Math.max(1, Math.min(startHz, 24000))
  const hi = Math.max(1, Math.min(endHz, 24000))
  const options: SweepOptions = { startHz: lo, endHz: hi, duration: Math.max(0.1, duration), curve }

  const play = () => {
    if (playing) {
      stop()
      return
    }
    const ctx = getCtx()
    if (!ctx) return
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const t0 = ctx.currentTime + 0.03
    const T = options.duration
    const level = volume / 100
    osc.type = wave
    osc.frequency.setValueAtTime(options.startHz, t0)
    if (options.curve === 'log') osc.frequency.exponentialRampToValueAtTime(options.endHz, t0 + T)
    else osc.frequency.linearRampToValueAtTime(options.endHz, t0 + T)
    gain.gain.setValueAtTime(0, t0)
    gain.gain.linearRampToValueAtTime(level, t0 + 0.01)
    gain.gain.setValueAtTime(level, t0 + T - 0.01)
    gain.gain.linearRampToValueAtTime(0, t0 + T)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(t0)
    osc.stop(t0 + T)
    osc.onended = () => {
      if (node.current?.osc === osc) stop()
    }
    node.current = { osc, gain, started: t0, options }
    setPlaying(true)
  }

  const download = async () => {
    const samples = renderSweep({ ...options, wave, volume: volume / 100 }, RATE)
    await downloadNamed(
      wavBlob([samples], RATE),
      `sweep-${Math.round(options.startHz)}-${Math.round(options.endHz)}hz-${curve}.wav`,
    )
  }

  return (
    <section className="panel" aria-labelledby="beat-sweep">
      <h2 id="beat-sweep">{L('Frequency sweep', 'चढ़ता या उतरता सुर')}</h2>
      <div className="grid-2 grid-fields">
        <NumberSlider
          label={L('Start', 'शुरू')}
          suffix="Hz"
          value={startHz}
          min={20}
          max={20000}
          typedMax={24000}
          onChange={setStartHz}
        />
        <NumberSlider
          label={L('End', 'अंत')}
          suffix="Hz"
          value={endHz}
          min={20}
          max={20000}
          typedMax={24000}
          onChange={setEndHz}
        />
      </div>
      <NumberSlider
        label={L('Duration', 'समय')}
        suffix={L('s', 'से.')}
        value={duration}
        min={1}
        max={60}
        step={0.5}
        typedMax={300}
        onChange={setDuration}
      />
      <div className="grid-2 grid-fields">
        <Segmented
          label={L('Change', 'बदलाव')}
          value={curve}
          onChange={setCurve}
          options={[
            { value: 'log', label: L('Even to the ear', 'कान को बराबर'), title: 'Log' },
            { value: 'linear', label: L('Steady in Hz', 'Hz में बराबर'), title: 'Linear' },
          ]}
        />
        <Segmented
          label={L('Waveform', 'लहर का रूप')}
          value={wave}
          onChange={setWave}
          options={WAVES.map((item) => ({ value: item.value, label: item[language] }))}
        />
      </div>
      <NumberSlider label={L('Volume', 'आवाज़')} suffix="%" value={volume} min={0} max={100} onChange={setVolume} />
      <div className="row">
        <button type="button" className="btn btn-primary" disabled={!hasWebAudio()} onClick={play}>
          {playing ? L('Stop', 'रोकें') : L('Play sweep', 'सुर चलाएँ')}
        </button>
        <button type="button" className="btn" onClick={() => void download()}>
          {L('Download WAV', 'WAV डाउनलोड करें')}
        </button>
        <span className="hint beat-readout" aria-live="off">
          {now !== null ? `${Math.round(now)} Hz` : ''}
        </span>
      </div>
      <p className="hint">
        {L(
          'Start quiet: high tones and square waves sound louder than their number suggests.',
          'धीमी आवाज़ से शुरू करें: ऊँचे सुर और चौकोर लहर ज़्यादा तेज़ सुनाई देते हैं।',
        )}
      </p>
    </section>
  )
}
