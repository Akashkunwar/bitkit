import { useEffect, useRef, useState } from 'react'
import { getPref, setPref } from '../../lib/db'
import { countdownParts, formatLongDate, parseClock, parseDate } from '../../lib/dateMath'

type Target = { date: string; time: string; label: string }

const STORE_KEY = 'timers-date-target'

function nextNewYear(): Target {
  return { date: `${new Date().getFullYear() + 1}-01-01`, time: '00:00', label: 'New Year' }
}

function targetMs(target: Target): number | null {
  try {
    const date = parseDate(target.date)
    const clock = parseClock(target.time)
    date.setHours(clock.h, clock.m, clock.s, 0)
    return date.getTime()
  } catch {
    return null
  }
}

/** A live countdown to a chosen date and time that turns into time-since once it passes. */
export function DateCountdown() {
  const [target, setTarget] = useState<Target>(() => nextNewYear())
  const [loaded, setLoaded] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [full, setFull] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const canFullscreen = typeof document !== 'undefined' && Boolean(document.fullscreenEnabled)

  useEffect(() => {
    void getPref<Target | null>(STORE_KEY, null)
      .then((stored) => {
        if (stored && typeof stored.date === 'string') setTarget({ ...nextNewYear(), ...stored })
      })
      .finally(() => setLoaded(true))
  }, [])

  useEffect(() => {
    if (loaded) void setPref(STORE_KEY, target)
  }, [loaded, target])

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === stage.current && stage.current !== null)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const at = targetMs(target)
  const parts = at === null ? null : countdownParts(at, now)
  const pad = (n: number) => String(n).padStart(2, '0')

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void stage.current?.requestFullscreen().catch(() => undefined)
  }

  return (
    <>
      <div className="tmd-fields">
        <label className="field">
          <span>Date</span>
          <input
            className="text-input"
            type="date"
            value={target.date}
            onChange={(e) => setTarget((t) => ({ ...t, date: e.target.value }))}
          />
        </label>
        <label className="field">
          <span>Time</span>
          <input
            className="text-input"
            type="time"
            value={target.time}
            onChange={(e) => setTarget((t) => ({ ...t, time: e.target.value }))}
          />
        </label>
        <label className="field">
          <span>Label (optional)</span>
          <input
            className="text-input"
            value={target.label}
            maxLength={80}
            onChange={(e) => setTarget((t) => ({ ...t, label: e.target.value }))}
          />
        </label>
      </div>

      <div
        ref={stage}
        className="tmd-stage"
        data-full={full ? 'true' : undefined}
        data-past={parts?.past ? 'true' : undefined}
      >
        {parts ? (
          <>
            <p className="tmd-caption">
              {parts.past ? 'Since' : 'Until'} {target.label.trim() || formatLongDate(new Date(at ?? 0))}
            </p>
            <div className="tmd-units" role="timer" aria-live="off">
              {[
                { value: String(parts.days), unit: parts.days === 1 ? 'day' : 'days' },
                { value: pad(parts.hours), unit: 'hours' },
                { value: pad(parts.minutes), unit: 'minutes' },
                { value: pad(parts.seconds), unit: 'seconds' },
              ].map((cell) => (
                <div key={cell.unit} className="tmd-unit">
                  <span className="tmd-num">{cell.value}</span>
                  <span className="tmd-label">{cell.unit}</span>
                </div>
              ))}
            </div>
            <p className="tmd-caption tmd-when">
              {formatLongDate(new Date(at ?? 0))}, {target.time || '00:00'}
              {parts.past ? ' — this has passed, so the time since is shown.' : ''}
            </p>
          </>
        ) : (
          <p className="status-bad" role="alert">
            Choose a valid date and time.
          </p>
        )}
        {canFullscreen ? (
          <button type="button" className="btn tmd-full-btn" onClick={toggleFull}>
            {full ? 'Exit full screen' : 'Full screen'}
          </button>
        ) : null}
      </div>
      <p className="hint">Uses this device’s clock and time zone. The target is remembered in this browser.</p>
    </>
  )
}
