import { useState } from 'react'
import { Pause, Play, Plus, RotateCcw } from 'lucide-react'
import { buzz, sfx } from '../games/engine'
import { countdownLabel } from '../../lib/playroom'
import { clampCount } from './shared'
import { ModeShell, Ring } from './shell'
import { useCountdown } from './hooks'

const PRESETS = [1, 2, 3, 5, 10, 15, 20, 30]

export function ClassroomCountdown() {
  const [total, setTotal] = useState(5 * 60_000)
  const [minutes, setMinutes] = useState('5')
  const [seconds, setSeconds] = useState('0')
  const timer = useCountdown(total, () => {
    sfx('win')
    buzz(300)
  })
  const done = !timer.running && timer.left <= 0
  const set = (ms: number) => {
    setTotal(ms)
    timer.reset(ms)
  }

  return (
    <ModeShell
      title="Countdown"
      controls={
        <>
          <div className="field">
            <span>Quick set</span>
            <div className="room-presets is-grid">
              {PRESETS.map((m) => (
                <button
                  key={m}
                  type="button"
                  className="btn btn-sm"
                  aria-pressed={total === m * 60_000}
                  onClick={() => {
                    setMinutes(String(m))
                    setSeconds('0')
                    set(m * 60_000)
                  }}
                >
                  {m} min
                </button>
              ))}
            </div>
          </div>
          <div className="room-pair">
            <label className="field">
              <span>Minutes</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={600}
                value={minutes}
                onChange={(event) => {
                  setMinutes(event.target.value)
                  set((clampCount(event.target.value, 600) * 60 + clampCount(seconds, 59)) * 1000)
                }}
              />
            </label>
            <label className="field">
              <span>Seconds</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={59}
                value={seconds}
                onChange={(event) => {
                  setSeconds(event.target.value)
                  set((clampCount(minutes, 600) * 60 + clampCount(event.target.value, 59)) * 1000)
                }}
              />
            </label>
          </div>
        </>
      }
      result={
        <div className="room-center" data-alarm={done || undefined}>
          <Ring value={total ? timer.left / total : 0} tone={done ? 'done' : timer.left < 10_000 ? 'low' : undefined}>
            <span className="room-clock" aria-live="off">
              {countdownLabel(Math.ceil(timer.left / 1000))}
            </span>
            <span className="room-note" aria-live="polite">
              {done ? 'Time’s up' : timer.running ? 'Running' : timer.left < total ? 'Paused' : 'Ready'}
            </span>
          </Ring>
          <div className="room-actions">
            {timer.running ? (
              <button type="button" className="btn btn-primary btn-lg" onClick={timer.pause}>
                <Pause size={18} aria-hidden="true" /> Pause
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-lg"
                disabled={!total}
                onClick={() => {
                  sfx('start')
                  timer.start(done ? total : undefined)
                }}
              >
                <Play size={18} aria-hidden="true" /> {timer.left < total && !done ? 'Resume' : 'Start'}
              </button>
            )}
            <button type="button" className="btn btn-lg" onClick={() => timer.add(60_000)} disabled={done}>
              <Plus size={18} aria-hidden="true" /> 1 min
            </button>
            <button type="button" className="btn btn-lg" onClick={() => timer.reset()} aria-label="Reset">
              <RotateCcw size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      }
    />
  )
}
