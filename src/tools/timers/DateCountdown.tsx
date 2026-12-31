import { useEffect, useRef, useState } from 'react'
import { DateField } from '../../components/DateField'
import { MiniWindow } from '../../components/MiniWindow'
import { getPref, setPref } from '../../lib/db'
import { countdownParts, parseClock, parseDate } from '../../lib/dateMath'
import { ErrorText } from '../../components/ErrorText'
import { useI18n } from '../../lib/i18n'
import { steadyInterval } from '../../lib/miniWindow'
import { showDate } from '../../lib/numberStyle'
import { useShareLink } from '../../lib/shareLink'
import { isTime } from '../../lib/timers'
import { useFullscreen } from '../games/engine/fullscreen'

type Target = { date: string; time: string; label: string }

const STORE_KEY = 'timers-date-target'
/** What the box starts with. A backup knows it by this name, so it is translated only when shown. */
const NEW_YEAR = 'New Year'

function nextNewYear(): Target {
  return { date: `${new Date().getFullYear() + 1}-01-01`, time: '00:00', label: NEW_YEAR }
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
  const [now, setNow] = useState(() => Date.now())
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const stage = useRef<HTMLDivElement>(null)
  const full = useFullscreen(stage)

  useShareLink({
    date: [target.date, (date) => setTarget((t) => ({ ...t, date })), (date) => targetMs({ ...target, date }) !== null],
    time: [target.time, (time) => setTarget((t) => ({ ...t, time })), isTime],
    label: [target.label, (label) => setTarget((t) => ({ ...t, label: label.slice(0, 80) }))],
  })

  // A date from a link is shown, and is kept as the visitor's own only once they change it.
  const linked = useRef(window.location.hash.startsWith('#share='))
  const own = useRef(false)
  useEffect(() => {
    if (linked.current) return
    void getPref<Partial<Target> | null>(STORE_KEY, null)
      .then((stored) => {
        // What was typed while this was loading is newer.
        if (own.current || !stored || typeof stored.date !== 'string') return
        setTarget({
          date: stored.date,
          time: typeof stored.time === 'string' ? stored.time : '00:00',
          label: typeof stored.label === 'string' ? stored.label : '',
        })
      })
      .catch(() => undefined)
  }, [])
  const edit = (change: Partial<Target>) => {
    own.current = true
    setTarget((current) => ({ ...current, ...change }))
  }
  useEffect(() => {
    if (own.current) void setPref(STORE_KEY, target).catch(() => undefined)
  }, [target])

  useEffect(() => {
    return steadyInterval(() => setNow(Date.now()), 250)
  }, [])

  const at = targetMs(target)
  const parts = at === null ? null : countdownParts(at, now)
  const pad = (n: number) => String(n).padStart(2, '0')

  const label = target.label === NEW_YEAR ? L(NEW_YEAR, 'नया साल') : target.label
  const long = at === null ? '' : showDate(new Date(at), { dateStyle: 'full' }, language)
  const called = label.trim() || long
  const name = L('Countdown', 'उलटी गिनती')

  return (
    <>
      <div className="tmd-fields">
        <div className="field">
          <span id="tmd-date">{L('Date', 'तारीख')}</span>
          <DateField labelId="tmd-date" value={target.date} onChange={(date) => edit({ date })} />
        </div>
        <label className="field">
          <span>{L('Time', 'समय')}</span>
          <input
            className="text-input"
            type="time"
            value={target.time}
            onChange={(e) => edit({ time: e.target.value })}
          />
        </label>
        <label className="field">
          <span>{L('Name (optional)', 'नाम (ज़रूरी नहीं)')}</span>
          <input
            className="text-input"
            value={label}
            maxLength={80}
            onChange={(e) => edit({ label: e.target.value })}
          />
        </label>
      </div>

      <MiniWindow title={name} width={420} height={215}>
        <div
          ref={stage}
          className="tmd-stage"
          data-full={full.active ? 'true' : undefined}
          data-pseudo={full.pseudo ? 'true' : undefined}
          data-past={parts?.past ? 'true' : undefined}
        >
          {parts ? (
            <>
              <p className="tmd-caption" dir="auto">
                {parts.past ? L(`Since ${called}`, `${called} के बाद से`) : L(`Until ${called}`, `${called} तक`)}
              </p>
              <div className="tmd-units" role="timer" aria-live="off">
                {[
                  { value: String(parts.days), unit: parts.days === 1 ? L('day', 'दिन') : L('days', 'दिन') },
                  { value: pad(parts.hours), unit: L('hours', 'घंटे') },
                  { value: pad(parts.minutes), unit: L('minutes', 'मिनट') },
                  { value: pad(parts.seconds), unit: L('seconds', 'सेकंड') },
                ].map((cell) => (
                  <div key={cell.unit} className="tmd-unit">
                    <span className="tmd-num">{cell.value}</span>
                    <span className="tmd-label">{cell.unit}</span>
                  </div>
                ))}
              </div>
              <p className="tmd-caption tmd-when">
                {long}, {target.time || '00:00'}
                {parts.past
                  ? L(
                      '. This has passed, so the time since then is shown.',
                      '। यह बीत चुका है, इसलिए तब से बीता समय दिख रहा है।',
                    )
                  : ''}
              </p>
            </>
          ) : (
            <ErrorText>{L('Choose a valid date and time.', 'सही तारीख और समय चुनें।')}</ErrorText>
          )}
          <button type="button" className="btn tmd-full-btn" onClick={full.toggle}>
            {full.active ? L('Exit full screen', 'पूरी स्क्रीन से बाहर') : L('Full screen', 'पूरी स्क्रीन')}
          </button>
        </div>
      </MiniWindow>
      <p className="hint">
        {L(
          'Uses this device’s clock and time zone. The date is remembered in this browser.',
          'इसी डिवाइस की घड़ी और टाइम ज़ोन के हिसाब से। तारीख इसी ब्राउज़र में याद रहती है।',
        )}
      </p>
    </>
  )
}
