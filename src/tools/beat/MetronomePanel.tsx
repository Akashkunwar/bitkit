import { useCallback, useEffect, useRef, useState } from 'react'
import { Play, Square } from 'lucide-react'
import { NumberSlider } from '../../components/NumberSlider'
import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import {
  BARS,
  CLICK_SOUND,
  clickAt,
  FASTEST,
  secondsPerClick,
  SIGNATURES,
  SLOWEST,
  tapTempo,
  usableBpm,
  type Click,
  type Signature,
} from '../../lib/metronome'
import { steadyInterval } from '../../lib/miniWindow'
import { useToolSettings, type SettingRules } from '../../lib/prefs'
import { useWakeLock } from '../../lib/wakeLock'
import { hasWebAudio, useToneContext } from './useToneContext'
import './beat.css'

const DEFAULTS = { bpm: 100, signature: '4/4' as Signature, parts: 1, accent: true, volume: 60 }

const RULES: SettingRules<typeof DEFAULTS> = {
  bpm: { min: SLOWEST, max: FASTEST },
  signature: SIGNATURES,
  parts: [1, 2, 3, 4],
  volume: { min: 0, max: 100 },
}

/** Sound is planned this far ahead, in seconds, so that a busy page does not delay a click. */
const AHEAD = 0.25

/** Seconds a light stays on. */
const FLASH = 0.11

function playClick(ctx: AudioContext, at: number, strength: Click['strength'], volume: number) {
  const { hz, level } = CLICK_SOUND[strength]
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.frequency.value = hz
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, (level * volume) / 200), at + 0.003)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.06)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(at)
  osc.stop(at + 0.07)
}

export function MetronomePanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { settings, update } = useToolSettings('beat', DEFAULTS, RULES)
  const [playing, setPlaying] = useState(false)
  const [now, setNow] = useState<{ click: Click; lit: boolean } | null>(null)
  const getCtx = useToneContext()
  const context = useRef<AudioContext | null>(null)
  const taps = useRef<number[]>([])
  const latest = useRef(settings)
  latest.current = settings
  /** Clicks that are planned but not heard yet. */
  const planned = useRef<{ at: number; click: Click }[]>([])
  const count = useRef(0)
  useWakeLock(playing)

  const { bpm, signature, parts, accent, volume } = settings
  const { beats } = BARS[signature]

  // A new kind of bar starts from its first beat.
  useEffect(() => {
    count.current = 0
  }, [signature, parts])

  useEffect(() => {
    const ctx = context.current
    if (!playing || !ctx) return undefined
    planned.current = []
    count.current = 0
    let next = ctx.currentTime + 0.05
    const plan = () => {
      if (ctx.state === 'closed') return
      if (ctx.state === 'suspended') void ctx.resume()
      const { bpm, signature, parts, accent, volume } = latest.current
      const step = secondsPerClick(bpm, parts)
      // A page in the background can leave the plan behind. Clicks that were missed are skipped, not played at once.
      while (next < ctx.currentTime) {
        next += step
        count.current += 1
      }
      while (next < ctx.currentTime + AHEAD) {
        const click = clickAt(count.current, signature, parts, accent)
        if (volume > 0) playClick(ctx, next, click.strength, volume)
        planned.current.push({ at: next, click })
        next += step
        count.current += 1
      }
    }
    plan()
    const stop = steadyInterval(plan, 40)
    let frame = 0
    let lit = 0
    const show = () => {
      const heard = ctx.currentTime - (ctx.outputLatency || 0)
      while (planned.current.length && planned.current[0].at <= heard) {
        const { at, click } = planned.current.shift()!
        lit = at
        setNow({ click, lit: true })
      }
      // Off again soon, or a bar of one beat would never blink.
      if (lit && heard - lit > FLASH) {
        lit = 0
        setNow((shown) => shown && { ...shown, lit: false })
      }
      frame = requestAnimationFrame(show)
    }
    frame = requestAnimationFrame(show)
    return () => {
      stop()
      cancelAnimationFrame(frame)
      setNow(null)
    }
  }, [playing])

  const toggle = useCallback(() => {
    if (playing) {
      setPlaying(false)
      return
    }
    context.current = getCtx()
    if (context.current) setPlaying(true)
  }, [playing, getCtx])

  const tap = () => {
    const result = tapTempo(taps.current, performance.now())
    taps.current = result.taps
    if (result.bpm) update({ bpm: result.bpm })
  }

  const signatureName = (value: Signature) => (value === 'none' ? L('No bar', 'बिना ताल') : value)

  return (
    <section className="panel" aria-labelledby="beat-metronome">
      <h2 id="beat-metronome">{L('Metronome', 'मेट्रोनोम')}</h2>
      <div className="beat-lights" aria-hidden="true" data-playing={playing || undefined}>
        {Array.from({ length: beats }, (_, beat) => (
          <div key={beat} className="beat-light" data-first={(accent && beats > 1 && beat === 0) || undefined}>
            <span
              className="beat-dot"
              data-on={(now?.lit && now.click.beat === beat && now.click.part === 0) || undefined}
              data-here={now?.click.beat === beat || undefined}
            >
              {beat + 1}
            </span>
            {parts > 1 ? (
              <span className="beat-parts">
                {Array.from({ length: parts }, (_, part) => (
                  <i
                    key={part}
                    data-on={(now?.lit && now.click.beat === beat && now.click.part === part) || undefined}
                  />
                ))}
              </span>
            ) : null}
          </div>
        ))}
      </div>
      <NumberSlider
        label={L('Tempo', 'रफ़्तार')}
        suffix="BPM"
        value={bpm}
        min={30}
        max={240}
        typedMax={FASTEST}
        onChange={(value) => update({ bpm: Math.max(0, value) })}
      />
      {bpm === usableBpm(bpm) ? null : (
        <p className="hint">{L(`The slowest tempo is ${SLOWEST} BPM.`, `सबसे धीमी रफ़्तार ${SLOWEST} BPM है।`)}</p>
      )}
      <div className="row beat-buttons">
        <button type="button" className="btn btn-primary btn-lg" disabled={!hasWebAudio()} onClick={toggle}>
          {playing ? <Square size={16} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
          {playing ? L('Stop', 'रोकें') : L('Start', 'शुरू करें')}
        </button>
        <button type="button" className="btn btn-lg" onClick={tap}>
          {L('Tap the tempo', 'थपकी देकर रफ़्तार बताएँ')}
        </button>
      </div>
      <div className="grid-2 grid-fields">
        <label className="field">
          <span>{L('Time signature', 'ताल')}</span>
          <select
            value={signature}
            onChange={(event) => {
              const next = event.target.value as Signature
              // Moving to or from 6/8 and the like also moves to its usual clicks.
              const usual = BARS[next].parts
              update({ signature: next, ...(usual === BARS[signature].parts ? {} : { parts: usual }) })
            }}
          >
            {SIGNATURES.map((value) => (
              <option key={value} value={value}>
                {signatureName(value)}
              </option>
            ))}
          </select>
        </label>
        <Segmented
          label={L('Clicks in each beat', 'हर बीट में कितनी टिक')}
          value={String(parts)}
          onChange={(value) => update({ parts: Number(value) })}
          options={['1', '2', '3', '4'].map((value) => ({ value, label: value }))}
        />
      </div>
      {BARS[signature].parts === 3 ? (
        <p className="hint">
          {L(
            `In ${signature} one beat is three eighth notes, so 3 clicks in a beat plays them all.`,
            `${signature} में एक बीट में तीन आठवें स्वर होते हैं, इसलिए हर बीट में 3 टिक से सब सुनाई देते हैं।`,
          )}
        </p>
      ) : null}
      {signature === '7/8' ? (
        <p className="hint">
          {L(
            'In 7/8 the tempo counts eighth notes, in groups of 2, 2 and 3.',
            '7/8 में रफ़्तार आठवें स्वर गिनती है, 2, 2 और 3 के समूह में।',
          )}
        </p>
      ) : null}
      <label className="switch">
        <input
          type="checkbox"
          checked={accent}
          disabled={beats === 1}
          onChange={(event) => update({ accent: event.target.checked })}
        />
        {L('Make the first beat stand out', 'पहली बीट को अलग सुनाएँ')}
      </label>
      <NumberSlider
        label={L('Volume', 'आवाज़')}
        suffix="%"
        value={volume}
        min={0}
        max={100}
        onChange={(value) => update({ volume: Math.max(0, value) })}
      />
    </section>
  )
}
