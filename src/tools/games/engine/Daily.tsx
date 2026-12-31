import { useState } from 'react'
import { CalendarDays, Check, ChevronLeft, ChevronRight, Flame } from 'lucide-react'
import { useI18n } from '../../../lib/i18n'
import { dayParts, monthGrid } from '../../../lib/games/daily'
import { GameDialog } from './GameDialog'
import { formatTime } from './loop'
import { useDateText, type Daily } from './useDaily'

/** The toolbar button for the daily challenge, and the calendar behind it. */
export function DailyButton({
  daily,
  onPlay,
  note,
}: {
  daily: Daily
  /** Deals that day's board. Call `daily.play(day)` in it. */
  onPlay: (day: number) => void
  /** A line about a day, such as its level. */
  note?: (day: number) => string
}) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const text = useDateText()
  const [open, setOpen] = useState(false)
  const now = dayParts(daily.on ? daily.day : daily.today)
  const [view, setView] = useState({ year: now.year, month: now.month })
  const last = dayParts(daily.today)
  const atEnd = view.year > last.year || (view.year === last.year && view.month >= last.month)
  const atStart = view.year <= 2026 && view.month <= 0
  const turn = (by: number) => {
    const month = view.month + by
    setView({ year: view.year + Math.floor(month / 12), month: (month + 12) % 12 })
  }
  const doneToday = daily.log[daily.today] !== undefined
  const finished = Object.keys(daily.log).length
  const choose = (day: number) => {
    setOpen(false)
    onPlay(day)
  }

  return (
    <>
      <button
        type="button"
        className="btn btn-sm game-daily"
        aria-haspopup="dialog"
        aria-pressed={daily.on}
        onClick={() => {
          setView({ year: now.year, month: now.month })
          setOpen(true)
        }}
      >
        {doneToday ? <Check size={14} aria-hidden="true" /> : <CalendarDays size={14} aria-hidden="true" />}
        {daily.on ? `${L('Daily', 'रोज़ का')}, ${text.short(daily.day)}` : L('Daily', 'रोज़ का')}
      </button>
      {open ? (
        <GameDialog title={L('Daily challenge', 'रोज़ की चुनौती')} onClose={() => setOpen(false)} className="daily">
          <p className="daily-lede">
            {L(
              'One board a day, the same for everyone. Pick any past day to catch up.',
              'हर दिन एक बोर्ड, सबके लिए एक जैसा। छूटे हुए दिन भी खेल सकते हैं।',
            )}
          </p>
          <div className="daily-month">
            <button
              type="button"
              className="icon-btn"
              onClick={() => turn(-1)}
              disabled={atStart}
              aria-label={L('Earlier month', 'पिछला महीना')}
            >
              <ChevronLeft size={17} aria-hidden="true" />
            </button>
            <h3 aria-live="polite">{text.month(view.year, view.month)}</h3>
            <button
              type="button"
              className="icon-btn"
              onClick={() => turn(1)}
              disabled={atEnd}
              aria-label={L('Later month', 'अगला महीना')}
            >
              <ChevronRight size={17} aria-hidden="true" />
            </button>
          </div>
          <table className="daily-grid">
            <thead>
              <tr>
                {Array.from({ length: 7 }, (_, index) => (
                  <th key={index} scope="col">
                    <abbr title={text.weekday(index, 'long')}>{text.weekday(index, 'narrow')}</abbr>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {monthGrid(view.year, view.month).map((week, row) => (
                <tr key={row}>
                  {week.map((day, column) => {
                    if (day === null) return <td key={column} />
                    const time = daily.log[day]
                    const done = time !== undefined
                    const label = [
                      text.long(day),
                      note?.(day),
                      done ? `${L('finished in', 'पूरा हुआ, समय')} ${formatTime(time)}` : '',
                    ]
                    return (
                      <td key={column}>
                        <button
                          type="button"
                          className="daily-day"
                          disabled={day > daily.today || day < 0}
                          data-done={done || undefined}
                          aria-current={day === daily.today ? 'date' : undefined}
                          aria-label={label.filter(Boolean).join(', ')}
                          title={done ? formatTime(time) : undefined}
                          onClick={() => choose(day)}
                        >
                          {dayParts(day).date}
                          {done ? <Check size={11} strokeWidth={3} aria-hidden="true" /> : null}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="daily-foot">
            <p>
              <Flame size={15} aria-hidden="true" />
              {daily.streak
                ? L(`${daily.streak} ${daily.streak === 1 ? 'day' : 'days'} in a row`, `लगातार ${daily.streak} दिन`)
                : L('No streak yet', 'अभी सिलसिला शुरू नहीं हुआ')}
              {finished ? ` · ${L(`${finished} finished`, `कुल ${finished} पूरे`)}` : ''}
            </p>
            <button type="button" className="btn btn-primary" onClick={() => choose(daily.today)}>
              {doneToday ? L('Play today again', 'आज वाला फिर खेलें') : L('Play today', 'आज वाला खेलें')}
            </button>
          </div>
        </GameDialog>
      ) : null}
    </>
  )
}
