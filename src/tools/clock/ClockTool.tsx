import '../../gameStyles'
import { useEffect, useRef, useState } from 'react'
import { Flag, Maximize2, Minimize2, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { isSwitchedOff, useSingleKeys } from '../../lib/singleKeys'
import { useRemoval } from '../../lib/useRemoval'
import {
  delayLeft,
  formatClock,
  freshClock,
  pauseClock,
  pressClock,
  remaining,
  resumeClock,
  tickClock,
  type ClockConfig,
  type ClockMode,
  type ClockState,
  type Side,
} from '../../lib/chessClock'
import { buzz, sfx, unlockAudio, useMuted, useSetting } from '../games/engine'
import { tone } from '../games/partyAudio'

const PRESETS: { id: string; label: string; group: string; min: number; inc: number }[] = [
  { id: '1+0', label: '1 | 0', group: 'Bullet', min: 1, inc: 0 },
  { id: '2+1', label: '2 | 1', group: 'Bullet', min: 2, inc: 1 },
  { id: '3+0', label: '3 | 0', group: 'Blitz', min: 3, inc: 0 },
  { id: '3+2', label: '3 | 2', group: 'Blitz', min: 3, inc: 2 },
  { id: '5+0', label: '5 | 0', group: 'Blitz', min: 5, inc: 0 },
  { id: '5+3', label: '5 | 3', group: 'Blitz', min: 5, inc: 3 },
  { id: '10+0', label: '10 | 0', group: 'Rapid', min: 10, inc: 0 },
  { id: '10+5', label: '10 | 5', group: 'Rapid', min: 10, inc: 5 },
  { id: '15+10', label: '15 | 10', group: 'Rapid', min: 15, inc: 10 },
  { id: '30+0', label: '30 | 0', group: 'Classical', min: 30, inc: 0 },
  { id: '30+20', label: '30 | 20', group: 'Classical', min: 30, inc: 20 },
  { id: '90+30', label: '90 | 30', group: 'Classical', min: 90, inc: 30 },
]

type Custom = { white: number; black: number; inc: number; mode: ClockMode }
const NAMES = ['White', 'Black'] as const
const LEFT_KEYS = new Set(['KeyA', 'KeyZ', 'KeyQ', 'ShiftLeft', 'ControlLeft'])
const RIGHT_KEYS = new Set(['KeyL', 'KeyM', 'ShiftRight', 'ControlRight', 'Enter', 'NumpadEnter'])

function clampNum(value: string, min: number, max: number) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min
}

export default function ClockTool() {
  const singleKeys = useSingleKeys()
  const takeOut = useRemoval()
  const [preset, setPreset] = useSetting<string>('clock', 'preset', '5+3')
  const [custom, setCustom] = useSetting<Custom>('clock', 'custom', { white: 5, black: 5, inc: 3, mode: 'fischer' })
  const [incMode, setIncMode] = useSetting<ClockMode>('clock', 'mode', 'fischer')
  const [rotate, setRotate] = useSetting<'on' | 'off'>('clock', 'rotate', 'on')
  const [muted, setMuted] = useMuted()

  const config: ClockConfig = (() => {
    const found = PRESETS.find((item) => item.id === preset)
    if (found)
      return {
        base: [found.min * 60_000, found.min * 60_000],
        inc: found.inc * 1000,
        mode: found.inc ? incMode : 'sudden',
      }
    return {
      base: [custom.white * 60_000, custom.black * 60_000],
      inc: custom.inc * 1000,
      mode: custom.inc ? custom.mode : 'sudden',
    }
  })()

  const [clock, setClock] = useState<ClockState>(() => freshClock(config))
  const [now, setNow] = useState(0)
  const clockRef = useRef(clock)
  clockRef.current = clock
  const configRef = useRef(config)
  configRef.current = config
  const frame = useRef<HTMLDivElement>(null)
  const [full, setFull] = useState(false)
  const lastBeep = useRef(-1)

  const running = clock.active !== null
  const started = running || !!clock.paused || clock.moves[0] + clock.moves[1] > 0 || clock.flag !== null

  const resetByHand = () => {
    if (!started) return
    takeOut(clock, setClock, freshClock(config), { label: 'Clock reset' })
    lastBeep.current = -1
  }

  const resetRef = useRef(resetByHand)
  resetRef.current = resetByHand

  // Changing the time control resets an idle clock straight away.
  const key = `${config.base.join(',')}|${config.inc}|${config.mode}`
  const lastKey = useRef(key)
  useEffect(() => {
    if (lastKey.current === key) return
    lastKey.current = key
    if (!started) setClock(freshClock(configRef.current))
  }, [key, started])

  useEffect(() => {
    if (!running) return
    let raf = 0
    const loop = () => {
      const t = performance.now()
      setNow(t)
      const state = clockRef.current
      const ticked = tickClock(state, t, configRef.current)
      if (ticked !== state) {
        setClock(ticked)
        sfx('lose')
        buzz(400)
        return
      }
      if (state.active !== null) {
        const left = remaining(state, state.active, t, configRef.current)
        const secs = Math.ceil(left / 1000)
        if (left < 10_000 && secs !== lastBeep.current) {
          lastBeep.current = secs
          tone(secs <= 3 ? 1320 : 990, 60, 'square', 0.18)
        }
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [running])

  // Keep a phone awake while the clock runs.
  useEffect(() => {
    if (!running) return
    let lock: { release: () => Promise<void> } | null = null
    const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<typeof lock> } }
    nav.wakeLock
      ?.request('screen')
      .then((value) => (lock = value))
      .catch(() => undefined)
    return () => {
      void lock?.release().catch(() => undefined)
    }
  }, [running])

  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === frame.current && !!frame.current)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  const press = (side: Side) => {
    unlockAudio()
    const t = performance.now()
    const state = clockRef.current
    const next = pressClock(state, side, t, configRef.current)
    if (next === state) {
      if (state.paused) resume()
      return
    }
    lastBeep.current = -1
    setNow(t)
    setClock(next)
    if (next.flag !== null) {
      sfx('lose')
      buzz(400)
    } else {
      sfx('place', side === 0 ? 1 : 0.85)
      buzz(15)
    }
  }

  const pause = () => {
    const t = performance.now()
    setNow(t)
    setClock((state) => pauseClock(state, t))
    sfx('select')
  }
  const resume = () => {
    unlockAudio()
    const t = performance.now()
    setNow(t)
    setClock((state) => resumeClock(state, t))
    sfx('start')
  }

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || event.metaKey || event.altKey) return
      if (isSwitchedOff(event)) return
      const state = clockRef.current
      if (event.code === 'Space') {
        if (target?.closest('button')) return
        event.preventDefault()
        if (event.repeat) return
        if (state.paused) resume()
        else if (state.active !== null) press(state.active)
        else if (state.flag === null) press(1)
        return
      }
      if (event.repeat) return
      // Keys follow the layout: the left clock is Black's, the right one White's.
      if (LEFT_KEYS.has(event.code)) {
        event.preventDefault()
        press(1)
      } else if (RIGHT_KEYS.has(event.code)) {
        if (event.code.includes('Enter') && target?.closest('button')) return
        event.preventDefault()
        press(0)
      } else if (event.code === 'KeyP' || event.code === 'Escape') {
        if (state.active !== null) pause()
        else if (state.paused) resume()
      } else if (event.code === 'KeyR' && state.active === null) {
        resetRef.current()
      }
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  })

  const toggleFull = () => {
    const el = frame.current
    if (!el) return
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    else void el.requestFullscreen?.().catch(() => undefined)
  }

  const timeOf = (side: Side) => remaining(clock, side, running ? now : performance.now(), config)
  const delay = delayLeft(clock, now, config)
  const status =
    clock.flag !== null
      ? `${NAMES[clock.flag]} ran out of time. ${NAMES[clock.flag === 0 ? 1 : 0]} wins.`
      : clock.paused
        ? 'Paused'
        : running
          ? `${NAMES[clock.active ?? 0]} to move`
          : 'Black taps their clock to start White’s'

  const modeLabel =
    config.mode === 'fischer'
      ? `+${config.inc / 1000}s per move`
      : config.mode === 'bronstein'
        ? `Bronstein ${config.inc / 1000}s`
        : config.mode === 'delay'
          ? `${config.inc / 1000}s delay`
          : 'No increment'

  return (
    <ToolLayout
      title="Chess clock"
      lede="Two clocks for over-the-board games. Tap your own side when you finish a move. Increment, Bronstein, and delay timing, with presets for bullet to classical."
    >
      <div className="chess" ref={frame} data-full={full || undefined} data-live={started || undefined}>
        {!started ? (
          <section className="panel chess-setup">
            <div className="chess-presets" role="radiogroup" aria-label="Time control">
              {PRESETS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={preset === item.id}
                  className="chess-preset"
                  onClick={() => setPreset(item.id)}
                >
                  <strong>{item.label}</strong>
                  <span>{item.group}</span>
                </button>
              ))}
              <button
                type="button"
                role="radio"
                aria-checked={preset === 'custom'}
                className="chess-preset"
                onClick={() => setPreset('custom')}
              >
                <strong>Custom</strong>
                <span>Your own</span>
              </button>
            </div>
            {preset === 'custom' ? (
              <div className="chess-custom">
                <label className="field">
                  <span>White, minutes</span>
                  <input
                    className="text-input"
                    type="number"
                    min={0.25}
                    max={300}
                    step={0.25}
                    value={custom.white}
                    onChange={(e) => setCustom({ ...custom, white: clampNum(e.target.value, 0.25, 300) })}
                  />
                </label>
                <label className="field">
                  <span>Black, minutes</span>
                  <input
                    className="text-input"
                    type="number"
                    min={0.25}
                    max={300}
                    step={0.25}
                    value={custom.black}
                    onChange={(e) => setCustom({ ...custom, black: clampNum(e.target.value, 0.25, 300) })}
                  />
                </label>
                <label className="field">
                  <span>Extra seconds</span>
                  <input
                    className="text-input"
                    type="number"
                    min={0}
                    max={120}
                    value={custom.inc}
                    onChange={(e) => setCustom({ ...custom, inc: clampNum(e.target.value, 0, 120) })}
                  />
                </label>
              </div>
            ) : null}
            <div className="row chess-options">
              <Segmented
                label="Extra time"
                value={preset === 'custom' ? custom.mode : incMode}
                onChange={(value) => (preset === 'custom' ? setCustom({ ...custom, mode: value }) : setIncMode(value))}
                options={[
                  { value: 'fischer', label: 'Increment', title: 'Added after every move' },
                  { value: 'delay', label: 'Delay', title: 'The clock waits before it counts down' },
                  { value: 'bronstein', label: 'Bronstein', title: 'Time used is given back, up to the limit' },
                ]}
              />
              <Segmented
                label="Phone layout"
                value={rotate}
                onChange={setRotate}
                options={[
                  { value: 'on', label: 'Face to face' },
                  { value: 'off', label: 'Same way up' },
                ]}
              />
            </div>
          </section>
        ) : null}

        <div className="chess-faces" data-rotate={rotate === 'on' || undefined}>
          {([1, 0] as const).map((side) => {
            const left = timeOf(side)
            const active = clock.active === side
            const low = left < 20_000 && left < config.base[side] * 0.2
            return (
              <button
                key={side}
                type="button"
                className="chess-face"
                data-side={side === 0 ? 'white' : 'black'}
                data-active={active || undefined}
                data-waiting={clock.paused?.side === side || undefined}
                data-low={(low && clock.flag === null) || undefined}
                data-flag={clock.flag === side || undefined}
                aria-label={`${NAMES[side]}: ${formatClock(left)}${active ? ', running. Tap to end your move.' : ''}`}
                onPointerDown={(event) => {
                  if (event.button !== 0) return
                  event.preventDefault()
                  press(side)
                }}
                onClick={(event) => {
                  if (event.detail === 0) press(side)
                }}
                onContextMenu={(event) => event.preventDefault()}
              >
                <span className="chess-name">
                  {NAMES[side]}
                  {clock.flag === side ? <Flag size={16} aria-hidden="true" /> : null}
                </span>
                <span className="chess-time">{clock.flag === side ? '0.0' : formatClock(left)}</span>
                <span className="chess-meta">
                  {active && delay > 0
                    ? `Delay ${Math.ceil(delay / 1000)}s`
                    : `${clock.moves[side]} ${clock.moves[side] === 1 ? 'move' : 'moves'}`}
                </span>
                {!started && side === 1 ? <span className="chess-tap">Tap to start White’s clock</span> : null}
              </button>
            )
          })}
          <div className="chess-bar">
            <span className="chess-status" aria-live="polite">
              {status}
            </span>
            <span className="chess-mode">{modeLabel}</span>
            <div className="chess-actions">
              {running ? (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={pause}
                  aria-label="Pause"
                  title={singleKeys ? 'Pause (P)' : 'Pause (Esc)'}
                >
                  <Pause size={18} aria-hidden="true" />
                </button>
              ) : clock.paused ? (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={resume}
                  aria-label="Resume"
                  title={singleKeys ? 'Resume (P)' : 'Resume (Esc)'}
                >
                  <Play size={18} aria-hidden="true" />
                </button>
              ) : null}
              <button
                type="button"
                className="icon-btn"
                onClick={resetByHand}
                disabled={running || !started}
                aria-label="Reset"
                title={singleKeys ? 'Reset (R)' : 'Reset'}
              >
                <RotateCcw size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-pressed={!muted}
                aria-label={muted ? 'Sound off' : 'Sound on'}
                onClick={() => setMuted(!muted)}
              >
                {muted ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={toggleFull}
                aria-label={full ? 'Exit full screen' : 'Full screen'}
              >
                {full ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}
              </button>
            </div>
          </div>
        </div>
        <ul className="game-help chess-help" aria-label="Keyboard controls">
          <li>
            <kbd>Space</kbd> end the running side’s move
          </li>
          <li className="single-key">
            <kbd>A</kbd> / <kbd>L</kbd> left / right clock
          </li>
          <li className="single-key">
            <kbd>P</kbd> pause
          </li>
          <li className="single-key">
            <kbd>R</kbd> reset
          </li>
        </ul>
      </div>
    </ToolLayout>
  )
}
