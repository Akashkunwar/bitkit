import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { useI18n } from '../../lib/i18n'
import { dateLocale } from '../../lib/numberStyle'
import { putBack } from '../../lib/savedList'
import { changeTimers, useTimers } from '../../lib/timerEngine'
import {
  alarmDue,
  dayOf,
  isTime,
  lengthText,
  MINUTE,
  MOST_ITEMS,
  NAME_LENGTH,
  nextAlarm,
  switchAlarm,
  type Alarm,
} from '../../lib/timers'
import { useUndo } from '../../lib/undo'
import { useWakeLock } from '../../lib/wakeLock'
import { useNow } from './useNow'

const WORKDAYS = [1, 2, 3, 4, 5]
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]

/** The next whole hour, which is nearer to what is wanted than midnight. */
function suggestedTime(): string {
  return `${String((new Date().getHours() + 1) % 24).padStart(2, '0')}:00`
}

const same = (a: number[], b: number[]) => a.length === b.length && a.every((day) => b.includes(day))

export function AlarmPanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { push } = useUndo()
  const { state } = useTimers()
  const { alarms } = state
  const now = useNow(true, 1000)
  const [time, setTime] = useState(suggestedTime)
  const [name, setName] = useState('')
  const [days, setDays] = useState<number[]>([])
  const [editing, setEditing] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const waiting = alarms.some((alarm) => alarm.on || alarm.snooze !== null)
  // Only here. Somebody who sets an alarm and goes on to other tools has the screen on anyway.
  useWakeLock(state.sound.awake && waiting)

  const locale = dateLocale(language)
  const clock = (at: number) => new Date(at).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })
  /** 1 February 2026 was a Sunday. */
  const dayName = (day: number, weekday: 'short' | 'long') =>
    new Date(2026, 1, 1 + day).toLocaleDateString(locale, { weekday })
  const daysText = (list: number[]) =>
    !list.length
      ? L('Once', 'एक बार')
      : list.length === 7
        ? L('Every day', 'हर दिन')
        : same(list, WORKDAYS)
          ? L('Monday to Friday', 'सोमवार से शुक्रवार')
          : list.map((day) => dayName(day, 'short')).join(', ')

  const clear = () => {
    setEditing(null)
    setTime(suggestedTime())
    setName('')
    setDays([])
    setProblem(null)
  }

  const save = () => {
    if (!isTime(time)) return setProblem(L('Choose a time for the alarm.', 'अलार्म का समय चुनें।'))
    if (!editing && alarms.length >= MOST_ITEMS)
      return setProblem(
        L(`You can keep ${MOST_ITEMS} alarms. Remove one first.`, `${MOST_ITEMS} अलार्म रख सकते हैं। पहले एक हटाएँ।`),
      )
    const alarm: Alarm = {
      id: editing ?? crypto.randomUUID(),
      name: name.trim(),
      time,
      days,
      on: true,
      setAt: Date.now(),
      snooze: null,
      ringing: null,
    }
    changeTimers((current) => ({
      ...current,
      alarms: current.alarms.some(({ id }) => id === alarm.id)
        ? current.alarms.map((entry) => (entry.id === alarm.id ? alarm : entry))
        : [...current.alarms, alarm],
    }))
    clear()
  }

  const edit = (alarm: Alarm) => {
    setEditing(alarm.id)
    setTime(alarm.time)
    setName(alarm.name)
    setDays(alarm.days)
    setProblem(null)
    document.getElementById('alarm-time')?.focus()
  }

  const remove = (alarm: Alarm) => {
    changeTimers((current) => ({ ...current, alarms: current.alarms.filter(({ id }) => id !== alarm.id) }))
    if (editing === alarm.id) clear()
    push({
      label: L('Alarm removed', 'अलार्म हटाया गया'),
      undo: () =>
        changeTimers((current) => ({ ...current, alarms: putBack(current.alarms, alarms, new Set([alarm.id])) })),
    })
  }

  /** "in 7 h 20 min", counted in whole minutes. */
  const ahead = (due: number) => {
    const text = lengthText(Math.max(MINUTE, Math.ceil((due - now) / MINUTE) * MINUTE), language)
    return L(`in ${text}`, `${text} में`)
  }

  const when = (alarm: Alarm) => {
    if (alarm.ringing !== null) return L('Ringing now', 'अभी बज रहा है')
    if (alarm.snooze !== null) return L(`Rings again at ${clock(alarm.snooze)}`, `${clock(alarm.snooze)} पर फिर बजेगा`)
    if (!alarm.on) return L('Off', 'बंद')
    const due = alarmDue(alarm)
    if (dayOf(due) === dayOf(now)) return L(`Today, ${ahead(due)}`, `आज, ${ahead(due)}`)
    const tomorrow = new Date(now)
    tomorrow.setDate(tomorrow.getDate() + 1)
    if (dayOf(due) === dayOf(tomorrow.getTime())) return L(`Tomorrow, ${ahead(due)}`, `कल, ${ahead(due)}`)
    return new Date(due).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })
  }

  const sorted = [...alarms].sort((a, b) => a.time.localeCompare(b.time))

  return (
    <>
      <p className="alarm-now">
        {L('It is now', 'अभी समय है')} <strong>{clock(now)}</strong>
      </p>
      <form
        className="panel alarm-form"
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
      >
        <div className="alarm-fields">
          <label className="field">
            <span>{L('Ring at', 'कब बजे')}</span>
            <input
              id="alarm-time"
              className="text-input alarm-time"
              type="time"
              value={time}
              onChange={(event) => setTime(event.target.value.slice(0, 5))}
            />
          </label>
          <label className="field">
            <span>{L('Name (optional)', 'नाम (ज़रूरी नहीं)')}</span>
            <input
              className="text-input"
              value={name}
              maxLength={NAME_LENGTH}
              placeholder={L('Wake up', 'उठने का समय')}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
        </div>
        <div className="field" role="group" aria-labelledby="alarm-days">
          <span id="alarm-days">{L('Repeat on', 'इन दिनों दोहराएँ')}</span>
          <div className="alarm-days">
            {EVERY_DAY.map((day) => (
              <button
                key={day}
                type="button"
                className="chip"
                aria-pressed={days.includes(day)}
                aria-label={dayName(day, 'long')}
                onClick={() =>
                  setDays((list) =>
                    list.includes(day) ? list.filter((entry) => entry !== day) : [...list, day].sort(),
                  )
                }
              >
                {dayName(day, 'short')}
              </button>
            ))}
          </div>
          <div className="row">
            <button type="button" className="btn-ghost" onClick={() => setDays(WORKDAYS)}>
              {L('Monday to Friday', 'सोमवार से शुक्रवार')}
            </button>
            <button type="button" className="btn-ghost" onClick={() => setDays(EVERY_DAY)}>
              {L('Every day', 'हर दिन')}
            </button>
            <button type="button" className="btn-ghost" onClick={() => setDays([])}>
              {L('Once', 'एक बार')}
            </button>
          </div>
        </div>
        <ErrorText>{problem}</ErrorText>
        <div className="row">
          <button type="submit" className="btn btn-primary btn-lg">
            {editing ? L('Save the alarm', 'अलार्म सेव करें') : L('Set the alarm', 'अलार्म लगाएँ')}
          </button>
          {editing ? (
            <button type="button" className="btn btn-lg" onClick={clear}>
              {L('Cancel', 'रद्द करें')}
            </button>
          ) : isTime(time) ? (
            <span className="hint">{ahead(nextAlarm(time, days, now))}</span>
          ) : null}
        </div>
      </form>

      {sorted.length ? (
        <ul className="alarm-list" aria-label={L('Your alarms', 'आपके अलार्म')}>
          {sorted.map((alarm) => {
            const [hour, minute] = alarm.time.split(':').map(Number)
            const at = clock(new Date(2026, 0, 1, hour, minute).getTime())
            const called = alarm.name ? `${at}, ${alarm.name}` : at
            const on = alarm.on || alarm.snooze !== null
            return (
              <li key={alarm.id} className="alarm-item" data-on={on}>
                <div className="alarm-what">
                  <strong>{at}</strong>
                  {alarm.name ? <span dir="auto">{alarm.name}</span> : null}
                  <small>
                    {daysText(alarm.days)} · {when(alarm)}
                  </small>
                </div>
                <div className="alarm-actions">
                  <button
                    type="button"
                    role="switch"
                    className="alarm-switch"
                    aria-checked={on}
                    aria-label={L(`Alarm ${called}`, `अलार्म ${called}`)}
                    onClick={() => changeTimers(switchAlarm(alarm.id, !on, Date.now()))}
                  >
                    <i aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={L(`Change ${called}`, `${called} बदलें`)}
                    onClick={() => edit(alarm)}
                  >
                    <Pencil size={17} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={L(`Remove ${called}`, `${called} हटाएँ`)}
                    onClick={() => remove(alarm)}
                  >
                    <Trash2 size={17} aria-hidden="true" />
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="empty">{L('No alarms yet.', 'अभी कोई अलार्म नहीं है।')}</p>
      )}
      <div className="banner">
        {L(
          'Keep BitKit open in a tab, on any page. It cannot ring when the tab is closed, or when the phone or computer is asleep. On a phone, leave this page on the screen and plug the phone in.',
          'BitKit को किसी टैब में खुला रखें, पेज कोई भी हो। टैब बंद होने पर, या फ़ोन या कंप्यूटर के सो जाने पर यह नहीं बज सकता। फ़ोन पर यही पेज स्क्रीन पर खुला छोड़ें और फ़ोन को चार्ज पर लगाएँ।',
        )}
      </div>
    </>
  )
}
