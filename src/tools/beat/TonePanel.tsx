import { useEffect, useRef, useState } from 'react'
import { Play, Square } from 'lucide-react'
import { NumberSlider } from '../../components/NumberSlider'
import { useI18n } from '../../lib/i18n'
import { useToolSettings, type SettingRules } from '../../lib/prefs'
import { hasWebAudio, useToneContext } from './useToneContext'

const DEFAULTS = { hz: 440, volume: 10 }
const LOWEST = 20
const HIGHEST = 20_000
const RULES: SettingRules<typeof DEFAULTS> = { hz: { min: LOWEST, max: HIGHEST }, volume: { min: 0, max: 100 } }

const usable = (hz: number) => Math.min(HIGHEST, Math.max(LOWEST, hz || 0))

export function TonePanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { settings, update } = useToolSettings('beat-tone', DEFAULTS, RULES)
  const [playing, setPlaying] = useState(false)
  const getCtx = useToneContext()
  const node = useRef<{ osc: OscillatorNode; gain: GainNode } | null>(null)
  const { hz, volume } = settings

  useEffect(() => {
    const current = node.current
    if (!current) return
    const now = current.osc.context.currentTime
    current.osc.frequency.setTargetAtTime(usable(hz), now, 0.01)
    current.gain.gain.setTargetAtTime(volume / 200, now, 0.02)
  }, [hz, volume])

  const toggle = () => {
    const current = node.current
    if (current) {
      const now = current.osc.context.currentTime
      node.current = null
      current.gain.gain.setTargetAtTime(0, now, 0.01)
      current.osc.stop(now + 0.08)
      setPlaying(false)
      return
    }
    const ctx = getCtx()
    if (!ctx) return
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.value = usable(hz)
    gain.gain.setValueAtTime(0, ctx.currentTime)
    gain.gain.setTargetAtTime(volume / 200, ctx.currentTime, 0.02)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    node.current = { osc, gain }
    setPlaying(true)
  }

  return (
    <section className="panel" aria-labelledby="beat-tone">
      <h2 id="beat-tone">{L('Steady tone', 'लगातार सुर')}</h2>
      <NumberSlider
        label={L('Frequency', 'आवृत्ति')}
        suffix="Hz"
        value={hz}
        min={80}
        max={2000}
        typedMax={HIGHEST}
        onChange={(value) => update({ hz: Math.max(0, value) })}
      />
      {hz === usable(hz) ? null : (
        <p className="hint">{L(`The lowest tone is ${LOWEST} Hz.`, `सबसे नीचा सुर ${LOWEST} Hz है।`)}</p>
      )}
      <NumberSlider
        label={L('Volume', 'आवाज़')}
        suffix="%"
        value={volume}
        min={0}
        max={100}
        onChange={(value) => update({ volume: Math.max(0, value) })}
      />
      <button type="button" className="btn" disabled={!hasWebAudio()} onClick={toggle}>
        {playing ? <Square size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
        {playing ? L('Stop tone', 'सुर रोकें') : L('Play tone', 'सुर चलाएँ')}
      </button>
    </section>
  )
}
