import { useRef, useState, type KeyboardEvent } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { addMonthsClamped, calendarCells, dateAfterKey, parseDate, toInput } from '../../lib/dates'
import { doneInMonth, type Habit } from '../../lib/habits'
import { useI18n } from '../../lib/i18n'
import { showDate } from '../../lib/numberStyle'

type Props = { habit: Habit; today: string; onDay: (day: string, done: boolean) => void }

/** One month of a habit. Press a day to tick it; the arrow keys walk through the days. */
export function HabitMonth({ habit, today, onDay }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const grid = useRef<HTMLDivElement>(null)
  /** The day the keyboard is on. The month on show is the one it is in. */
  const [day, setDay] = useState(today)
  const month = day.slice(0, 7)
  const first = parseDate(`${month}-01`)!
  const cells = calendarCells(first.getFullYear(), first.getMonth())
  const weeks = cells.slice(35).some((cell) => cell.inMonth) ? cells : cells.slice(0, 35)
  const done = new Set(habit.days)

  const turn = (by: number) => {
    const next = toInput(addMonthsClamped(parseDate(day)!, by))
    setDay(next > today ? today : next)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const next = dateAfterKey(day, event.key)
    if (!next) return
    event.preventDefault()
    if (next > today) return
    setDay(next)
    requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus())
  }
  const count = doneInMonth(habit, month)

  return (
    <div className="habit-month">
      <div className="habit-month-head">
        <button type="button" aria-label={L('Month before', 'पिछला महीना')} onClick={() => turn(-1)}>
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <p role="status">
          <strong>{showDate(first, { month: 'long', year: 'numeric' }, language)}</strong>{' '}
          <span className="muted">{L(`${count} ${count === 1 ? 'day' : 'days'}`, `${count} दिन`)}</span>
        </p>
        <button
          type="button"
          aria-label={L('Next month', 'अगला महीना')}
          disabled={month >= today.slice(0, 7)}
          onClick={() => turn(1)}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="habit-days" aria-hidden="true">
        {cells.slice(0, 7).map(({ iso }) => (
          <span key={iso}>{showDate(parseDate(iso)!, { weekday: 'narrow' }, language)}</span>
        ))}
      </div>
      <div ref={grid} className="habit-days" role="group" aria-label={habit.name} onKeyDown={onKeyDown}>
        {weeks.map(({ iso, inMonth }) =>
          inMonth ? (
            <button
              key={iso}
              type="button"
              data-day={iso}
              data-today={iso === today || undefined}
              aria-pressed={done.has(iso)}
              aria-label={showDate(parseDate(iso)!, { dateStyle: 'full' }, language)}
              tabIndex={iso === day ? 0 : -1}
              disabled={iso > today}
              onClick={() => {
                setDay(iso)
                onDay(iso, !done.has(iso))
              }}
            >
              {Number(iso.slice(8))}
            </button>
          ) : (
            <span key={iso} />
          ),
        )}
      </div>
    </div>
  )
}
