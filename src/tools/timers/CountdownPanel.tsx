import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import { MiniWindow } from '../../components/MiniWindow'
import { useI18n } from '../../lib/i18n'
import { dateLocale } from '../../lib/numberStyle'
import { putBack } from '../../lib/savedList'
import { useShareLink } from '../../lib/shareLink'
import { changeTimers, useTimers } from '../../lib/timerEngine'
import {
  addTime,
  clockText,
  dayOf,
  leftOf,
  lengthText,
  LONGEST,
  MINUTE,
  MOST_ITEMS,
  NAME_LENGTH,
  nameTimer,
  newCountdown,
  pauseTimer,
  resetTimer,
  setTimer,
  startTimer,
  stopRinging,
  type Countdown,
} from '../../lib/timers'
import { useUndo } from '../../lib/undo'
import { DurationFields } from './fields'
import { useNow } from './useNow'

const PRESETS = [1, 3, 5, 10, 15, 25, 45, 60]

function TimerCard({ timer, now, all }: { timer: Countdown; now: number; all: Countdown[] }) {
  const many = all.length > 1
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { push } = useUndo()
  const { id, name, ms, endsAt, left, doneAt, ringing } = timer
  const running = endsAt !== null
  const paused = !running && left !== null
  const rest = leftOf(timer, now)
  // Extra minutes can make it longer than it was set to.
  const progress = running || paused ? 1 - Math.min(1, rest / Math.max(1, ms)) : 0
  const called = name || L('Timer', 'टाइमर')
  // With several on the page, "Start" alone does not say which.
  const of = (words: string) => (many ? `${words}: ${called}` : undefined)

  const ended = (at: number) => {
    const day = dayOf(at) === dayOf(now) ? {} : ({ day: 'numeric', month: 'short' } as const)
    return new Date(at).toLocaleString(dateLocale(language), { ...day, hour: 'numeric', minute: '2-digit' })
  }

  const remove = () => {
    changeTimers((state) => ({ ...state, timers: state.timers.filter((entry) => entry.id !== id) }))
    push({
      label: L(`Removed ${called}`, `${called} हटाया गया`),
      undo: () => changeTimers((state) => ({ ...state, timers: putBack(state.timers, all, new Set([id])) })),
    })
  }

  return (
    <li className="timer-card" data-running={running}>
      {many || name ? (
        <p className="timer-card-name" dir="auto">
          {called}
        </p>
      ) : null}
      <div className="timer-face" data-done={ringing !== null}>
        <div className="timer-progress" style={{ width: `${progress * 100}%` }} aria-hidden="true" />
        <span className="timer-value" role="timer">
          {ringing !== null ? clockText(0) : clockText(rest)}
        </span>
      </div>
      <p className="timers-done" role="status">
        {doneAt !== null && !running ? (
          <span className="status-ok">
            {L(`Time is up. It ended at ${ended(doneAt)}.`, `समय पूरा हुआ। यह ${ended(doneAt)} पर खत्म हुआ।`)}
          </span>
        ) : null}
      </p>

      <div className="timers-controls">
        {ringing !== null ? (
          <button
            type="button"
            className="btn btn-primary btn-lg"
            aria-label={of(L('Stop', 'बंद करें'))}
            onClick={() => changeTimers(stopRinging({ kind: 'timer', id }))}
          >
            {L('Stop', 'बंद करें')}
          </button>
        ) : running ? (
          <button
            type="button"
            className="btn btn-primary btn-lg"
            aria-label={of(L('Pause', 'रोकें'))}
            onClick={() => changeTimers(pauseTimer(id, Date.now()))}
          >
            {L('Pause', 'रोकें')}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={rest <= 0}
            aria-label={of(paused ? L('Resume', 'जारी रखें') : L('Start', 'शुरू करें'))}
            onClick={() => changeTimers(startTimer(id, Date.now()))}
          >
            {paused
              ? L('Resume', 'जारी रखें')
              : doneAt !== null
                ? L('Start again', 'फिर शुरू करें')
                : L('Start', 'शुरू करें')}
          </button>
        )}
        {running || paused ? (
          <>
            <button
              type="button"
              className="btn btn-lg"
              aria-label={of(L('Add 1 minute', '1 मिनट जोड़ें'))}
              onClick={() => changeTimers(addTime(id, MINUTE, Date.now()))}
            >
              {L('+1 min', '+1 मिनट')}
            </button>
            <button
              type="button"
              className="btn btn-lg"
              aria-label={of(L('Reset', 'रीसेट करें'))}
              onClick={() => changeTimers(resetTimer(id))}
            >
              <RotateCcw size={16} aria-hidden="true" /> {L('Reset', 'रीसेट करें')}
            </button>
          </>
        ) : null}
        {many ? (
          <button
            type="button"
            className="icon-btn timer-remove"
            aria-label={L(`Remove ${called}`, `${called} हटाएँ`)}
            onClick={remove}
          >
            <Trash2 size={18} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {running || paused || ringing !== null ? null : (
        <div className="timer-set">
          <DurationFields
            label={L(`Length of ${called}`, `${called} की अवधि`)}
            ms={ms}
            onChange={(next) => changeTimers(setTimer(id, next))}
          />
          {ms <= 0 ? <p className="hint">{L('Set a time first.', 'पहले समय चुनें।')}</p> : null}
          <div className="chip-row timers-presets">
            {PRESETS.map((minutes) => (
              <button
                key={minutes}
                type="button"
                className="chip"
                aria-pressed={ms === minutes * MINUTE}
                onClick={() => changeTimers(setTimer(id, minutes * MINUTE))}
              >
                {lengthText(minutes * MINUTE, language)}
              </button>
            ))}
          </div>
          <label className="field timer-name">
            <span>{L('Name (optional)', 'नाम (ज़रूरी नहीं)')}</span>
            <input
              className="text-input"
              value={name}
              maxLength={NAME_LENGTH}
              placeholder={L('Rice', 'चावल')}
              onChange={(event) => changeTimers(nameTimer(id, event.target.value))}
            />
          </label>
        </div>
      )}
    </li>
  )
}

export function CountdownPanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { timers } = useTimers().state
  const now = useNow(timers.some((timer) => timer.endsAt !== null))

  useShareLink({
    timers: [
      timers.map(({ name, ms }) => [name, String(ms)]),
      (rows: string[][]) =>
        changeTimers((state) => ({
          ...state,
          // What is counting here goes on. The rest makes room for the timers from the link.
          timers: [
            ...state.timers.filter((timer) => timer.endsAt !== null || timer.left !== null),
            ...rows.map(([name, ms]) => newCountdown(Number(ms), name.slice(0, NAME_LENGTH))),
          ].slice(0, MOST_ITEMS),
        })),
      (rows: string[][]) =>
        rows.length > 0 &&
        rows.length <= MOST_ITEMS &&
        rows.every((row) => row.length === 2 && Number(row[1]) >= 0 && Number(row[1]) <= LONGEST),
    ],
  })

  const many = timers.length > 1
  return (
    <>
      <MiniWindow title={L('Timer', 'टाइमर')} width={340} height={many ? 460 : 270}>
        <ul className="timer-list" data-many={many}>
          {timers.map((timer) => (
            <TimerCard key={timer.id} timer={timer} now={now} all={timers} />
          ))}
        </ul>
      </MiniWindow>
      <div className="row">
        <button
          type="button"
          className="btn"
          disabled={timers.length >= MOST_ITEMS}
          onClick={() => changeTimers((state) => ({ ...state, timers: [...state.timers, newCountdown()] }))}
        >
          <Plus size={16} aria-hidden="true" /> {L('Add another timer', 'एक और टाइमर जोड़ें')}
        </button>
      </div>
    </>
  )
}
