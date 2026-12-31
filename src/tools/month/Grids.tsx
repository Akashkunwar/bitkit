import { toInput } from '../../lib/dates'
import { monthWeeks, weekNumbers, type Mark, type WeekStart } from '../../lib/month'

type Common = {
  year: number
  start: WeekStart
  /** Whether the numbers of the weeks are shown. */
  numbers: boolean
  words: { long: string[]; short: string[]; narrow: string[]; week: string; weekLong: string }
  today: string
}

const orderFrom = (start: WeekStart) => Array.from({ length: 7 }, (_, i) => (start + i) % 7)
const isWeekend = (weekday: number) => weekday === 0 || weekday === 6

/** One month with room for the names of its holidays. */
export function MonthGrid({
  year,
  month,
  start,
  numbers,
  words,
  today,
  marks,
}: Common & { month: number; marks: Mark[] }) {
  const order = orderFrom(start)
  const weeks = weekNumbers(year, month, start)
  const names = new Map(marks.map((mark) => [mark.day, mark.names]))
  return (
    <table className="month-cal" data-numbers={numbers}>
      <thead>
        <tr>
          {numbers ? (
            <th scope="col" className="month-week" abbr={words.weekLong}>
              {words.week}
            </th>
          ) : null}
          {order.map((weekday) => (
            <th key={weekday} scope="col" abbr={words.long[weekday]} data-weekend={isWeekend(weekday)}>
              {words.short[weekday]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {monthWeeks(year, month, start).map((week, row) => (
          <tr key={row}>
            {numbers ? (
              <th scope="row" className="month-week">
                {weeks[row]}
              </th>
            ) : null}
            {week.map((day, column) => (
              <td
                key={column}
                data-weekend={isWeekend(order[column])}
                data-marked={day !== null && names.has(day)}
                aria-current={day && toInput(new Date(year, month, day)) === today ? 'date' : undefined}
              >
                {day ? (
                  <span>
                    {day}
                    {names.has(day) ? <small dir="auto">{names.get(day)!.join(', ')}</small> : null}
                  </span>
                ) : null}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

type YearProps = Common & {
  marks: Mark[][]
  monthName: (month: number) => string
  openLabel: (month: number) => string
  onOpen: (month: number) => void
}

/** Twelve small months. The holidays are marked here and named in the list below. */
export function YearGrid({ year, start, numbers, words, today, marks, monthName, openLabel, onOpen }: YearProps) {
  const order = orderFrom(start)
  return (
    <div className="year-cal">
      {marks.map((days, month) => {
        const weeks = weekNumbers(year, month, start)
        const names = new Map(days.map((mark) => [mark.day, mark.names]))
        return (
          <div key={month} className="year-month">
            <h3>
              <button type="button" aria-label={openLabel(month)} onClick={() => onOpen(month)}>
                {monthName(month)}
              </button>
            </h3>
            <table aria-label={monthName(month)}>
              <thead>
                <tr>
                  {numbers ? (
                    <th scope="col" className="month-week">
                      <span className="visually-hidden">{words.weekLong}</span>
                    </th>
                  ) : null}
                  {order.map((weekday) => (
                    <th key={weekday} scope="col" abbr={words.long[weekday]}>
                      {words.narrow[weekday]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {monthWeeks(year, month, start).map((week, row) => (
                  <tr key={row}>
                    {numbers ? (
                      <th scope="row" className="month-week">
                        {weeks[row]}
                      </th>
                    ) : null}
                    {week.map((day, column) => (
                      <td
                        key={column}
                        data-weekend={isWeekend(order[column])}
                        data-marked={day !== null && names.has(day)}
                        title={day ? names.get(day)?.join(', ') : undefined}
                        aria-current={day && toInput(new Date(year, month, day)) === today ? 'date' : undefined}
                      >
                        {day ? <span>{day}</span> : null}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      })}
    </div>
  )
}
