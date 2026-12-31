import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import { createNoiseEngine, NOISE_COLOURS, type NoiseColour, type NoiseEngine } from '../../lib/noise'
import { useToolSettings, type SettingRules } from '../../lib/prefs'

const SLEEP_PRESETS = [0, 15, 30, 45, 60, 90]

/** The right end of the Tone slider, where nothing is softened. It is kept as 0. */
const BRIGHT = 8100

const DEFAULTS = { colour: 'pink' as NoiseColour, volume: 0.4, tone: 0, sleepMinutes: 0 }

const RULES: SettingRules<typeof DEFAULTS> = {
  colour: NOISE_COLOURS.map((entry) => entry.value),
  volume: { min: 0, max: 1 },
  tone: { min: 0, max: 8000 },
  sleepMinutes: SLEEP_PRESETS,
}

function clock(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export default function NoiseTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { settings, update } = useToolSettings('noise', DEFAULTS, RULES)
  const { colour, volume, tone, sleepMinutes } = settings
  const [playing, setPlaying] = useState(false)
  const [remaining, setRemaining] = useState(0)
  const engineRef = useRef<NoiseEngine | null>(null)

  const engine = () => {
    if (!engineRef.current) engineRef.current = createNoiseEngine()
    return engineRef.current
  }

  useEffect(() => {
    return () => {
      engineRef.current?.close()
      engineRef.current = null
    }
  }, [])

  // Sleep timer: fade out over the last few seconds rather than cutting hard.
  useEffect(() => {
    if (!playing || !sleepMinutes) {
      setRemaining(0)
      return
    }
    const endsAt = Date.now() + sleepMinutes * 60_000
    setRemaining(sleepMinutes * 60)
    const id = window.setInterval(() => {
      const left = Math.max(0, Math.round((endsAt - Date.now()) / 1000))
      setRemaining(left)
      if (left <= 0) {
        window.clearInterval(id)
        engineRef.current?.fadeOut(8)
        setPlaying(false)
      }
    }, 500)
    return () => window.clearInterval(id)
  }, [playing, sleepMinutes])

  const toggle = () => {
    const e = engine()
    if (playing) {
      e.stop()
      setPlaying(false)
    } else {
      e.setVolume(volume)
      e.setTone(tone)
      e.start(colour)
      setPlaying(true)
    }
  }

  const active = NOISE_COLOURS.find((c) => c.value === colour)

  return (
    <ToolLayout
      title="Noise generator"
      lede="White, pink, and brown noise for focus or sleep. It is made on your device, so it also works offline."
    >
      <div className="panel noise-panel">
        <div className="field">
          <span>{L('Colour', 'रंग')}</span>
          <div className="chip-row">
            {NOISE_COLOURS.map((c) => (
              <button
                key={c.value}
                type="button"
                className={colour === c.value ? 'chip chip-on' : 'chip'}
                aria-pressed={colour === c.value}
                onClick={() => {
                  update({ colour: c.value })
                  if (playing) engine().setColour(c.value)
                }}
              >
                {c.label[language]}
              </button>
            ))}
          </div>
          {active ? <p className="hint noise-note">{active.note[language]}</p> : null}
        </div>

        <div className="noise-stage" data-playing={playing}>
          <button type="button" className="noise-toggle" onClick={toggle}>
            {playing ? <Pause size={26} aria-hidden="true" /> : <Play size={26} aria-hidden="true" />}
            <span>{playing ? L('Pause', 'रोकें') : L('Play', 'चलाएँ')}</span>
          </button>
          {playing && remaining > 0 ? (
            <span className="noise-countdown">
              {L(`Stops in ${clock(remaining)}`, `${clock(remaining)} में रुकेगा`)}
            </span>
          ) : null}
        </div>

        <div className="grid-2 grid-fields">
          <label className="field">
            <span>
              {L('Volume', 'आवाज़')} · {Math.round(volume * 100)}%
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={(e) => {
                const v = Number(e.target.value)
                update({ volume: v })
                engine().setVolume(v)
              }}
            />
          </label>

          <label className="field">
            <span>
              {L('Tone', 'सुर')} ·{' '}
              {tone ? L(`softer above ${tone} Hz`, `${tone} Hz से ऊपर हल्का`) : L('full brightness', 'पूरी तीखी आवाज़')}
            </span>
            <input
              type="range"
              min={200}
              max={BRIGHT}
              step={100}
              value={tone || BRIGHT}
              onChange={(e) => {
                const v = Number(e.target.value) === BRIGHT ? 0 : Number(e.target.value)
                update({ tone: v })
                engine().setTone(v)
              }}
            />
          </label>
        </div>

        <div className="field">
          <span>{L('Sleep timer', 'नींद टाइमर')}</span>
          <div className="chip-row">
            {SLEEP_PRESETS.map((m) => (
              <button
                key={m}
                type="button"
                className={sleepMinutes === m ? 'chip chip-on' : 'chip'}
                aria-pressed={sleepMinutes === m}
                onClick={() => update({ sleepMinutes: m })}
              >
                {m === 0 ? L('Off', 'बंद') : L(`${m} min`, `${m} मिनट`)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <p className="hint">
        {L(
          'Keep the volume low. If you have to raise your voice over it, it is too loud to sleep with.',
          'आवाज़ धीमी रखें। अगर इसके ऊपर बात करने के लिए ज़ोर से बोलना पड़े, तो यह सोने के लिए बहुत तेज़ है।',
        )}
      </p>
    </ToolLayout>
  )
}
