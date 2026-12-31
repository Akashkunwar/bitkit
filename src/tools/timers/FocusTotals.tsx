import { useEffect, useState } from 'react'
import { parseDate } from '../../lib/dates'
import { focusDays, LOG_KEY, readLog, type FocusTask } from '../../lib/focusLog'
import { useI18n } from '../../lib/i18n'
import { dateLocale } from '../../lib/numberStyle'
import { putBack } from '../../lib/savedList'
import { lengthText, MINUTE } from '../../lib/timers'
import { useCopied } from '../../lib/useCopied'
import { useUndo } from '../../lib/undo'
import { useSaved } from '../../lib/useSaved'
import { useToday } from '../../lib/useToday'

const WEEK = 7

/** How long was spent on focus, day by day. */
export function FocusTotals({ tasks }: { tasks: FocusTask[] }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { push } = useUndo()
  const { copied, copy } = useCopied()
  const saved = useSaved(LOG_KEY, readLog)
  const today = useToday()
  /** Weeks before this one. */
  const [back, setBack] = useState(0)
  useEffect(() => setBack(0), [today])

  const log = saved.value
  const end = parseDate(today) ?? new Date()
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate() - back * WEEK)
  const lastDay = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`
  const days = focusDays(log, lastDay, WEEK)
  const most = Math.max(...days.map(({ ms }) => ms), MINUTE)
  const total = days.reduce((sum, day) => sum + day.ms, 0)
  const now = focusDays(log, today, 1)[0]
  const time = (ms: number) => lengthText(Math.round(ms / MINUTE) * MINUTE, language)
  const locale = dateLocale(language)
  const write = (day: string, options: Intl.DateTimeFormatOptions) =>
    (parseDate(day) ?? new Date()).toLocaleDateString(locale, options)
  const range = `${write(days[0].day, { day: 'numeric', month: 'short' })} – ${write(lastDay, { day: 'numeric', month: 'short' })}`

  const byTask = new Map<string, number>()
  for (const entry of log)
    if (entry.day >= days[0].day && entry.day <= lastDay && entry.task)
      byTask.set(entry.task, (byTask.get(entry.task) ?? 0) + entry.ms)
  const named = [...byTask].flatMap(([id, ms]) => {
    const task = tasks.find((entry) => entry.id === id)
    return task ? [{ text: task.text, ms }] : []
  })

  if (!log.length)
    return (
      <p className="hint focus-empty">
        {L(
          'Your focus time for each day shows here after the first round.',
          'पहले राउंड के बाद हर दिन का फ़ोकस समय यहाँ दिखेगा।',
        )}
      </p>
    )

  const clear = () => {
    const ids = new Set(log.map(({ id }) => id))
    saved.change((list) => list.filter(({ id }) => !ids.has(id)))
    push({
      label: L('Focus history cleared', 'फ़ोकस का इतिहास साफ़ हुआ'),
      undo: () => saved.change((list) => putBack(list, log, ids)),
    })
  }

  return (
    <section className="panel focus-totals" aria-labelledby="focus-totals">
      <h2 id="focus-totals">{L('Focus time', 'फ़ोकस का समय')}</h2>
      <div className="stat-grid">
        <div className="stat" data-tone="accent">
          <span className="stat-label">{L('Today', 'आज')}</span>
          <span className="stat-value">{now.ms ? time(now.ms) : L('0 min', '0 मिनट')}</span>
        </div>
        <div className="stat">
          <span className="stat-label">{back ? range : L('Last 7 days', 'पिछले 7 दिन')}</span>
          <span className="stat-value">{total ? time(total) : L('0 min', '0 मिनट')}</span>
        </div>
      </div>
      <ol className="focus-days" aria-label={range}>
        {days.map(({ day, ms, rounds }) => (
          <li key={day} data-today={day === today}>
            <span className="focus-date">{write(day, { weekday: 'short', day: 'numeric' })}</span>
            <span className="focus-bar" aria-hidden="true">
              <i style={{ width: `${(ms / most) * 100}%` }} />
            </span>
            <span className="focus-sum">
              {ms ? time(ms) : '–'}
              {rounds ? (
                <small>{rounds === 1 ? L('1 round', '1 राउंड') : L(`${rounds} rounds`, `${rounds} राउंड`)}</small>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
      {named.length ? (
        <ul className="focus-by-task">
          {named
            .sort((a, b) => b.ms - a.ms)
            .map(({ text, ms }, i) => (
              <li key={i}>
                <span dir="auto">{text}</span>
                <strong>{time(ms)}</strong>
              </li>
            ))}
        </ul>
      ) : null}
      <div className="row">
        <button type="button" className="btn" onClick={() => setBack(back + 1)}>
          {L('Week before', 'उससे पहले का हफ़्ता')}
        </button>
        <button type="button" className="btn" disabled={!back} onClick={() => setBack(back - 1)}>
          {L('Week after', 'उसके बाद का हफ़्ता')}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() =>
            void copy(days.map(({ day, ms, rounds }) => `${day}\t${Math.round(ms / MINUTE)}\t${rounds}`).join('\n'))
          }
        >
          {copied ? L('Copied', 'कॉपी हो गया') : L('Copy the week', 'हफ़्ता कॉपी करें')}
        </button>
        <button type="button" className="btn-ghost" onClick={clear}>
          {L('Clear the history', 'इतिहास साफ़ करें')}
        </button>
      </div>
    </section>
  )
}
