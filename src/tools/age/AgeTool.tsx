import { useMemo, useState } from 'react'
import { DateField } from '../../components/DateField'
import { ToolLayout } from '../../components/ToolLayout'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { useCopied } from '../../lib/useCopied'
import { formatLong, nextAnniversary, parseDate, span, toInput, WEEKDAY_NAMES } from '../../lib/dates'
import { showNumber } from '../../lib/numberStyle'

export default function AgeTool() {
  const today = toInput(new Date())
  const [from, setFrom] = useState('2000-01-01')
  const [to, setTo] = useState(today)
  const { copied, copy } = useCopied()

  const result = useMemo(() => {
    const a = parseDate(from)
    const b = parseDate(to)
    if (!a || !b) return null
    return { a, b, span: span(a, b), anniversary: nextAnniversary(a, b) }
  }, [from, to])

  const summary = result
    ? `${result.span.parts.years} years, ${result.span.parts.months} months, ${result.span.parts.days} days ` +
      `(${showNumber(result.span.totalDays)} days) between ${from} and ${to}`
    : ''

  return (
    <ToolLayout
      title="Age & date difference"
      lede="Exact years, months, and days between two dates — plus every other way to say it."
    >
      <div>
        <div className="grid-2">
          <div className="field">
            <span id="age-from">From — birthday or start</span>
            <DateField labelId="age-from" value={from} onChange={setFrom} />
          </div>
          <div className="field">
            <span id="age-to">To</span>
            <DateField labelId="age-to" value={to} onChange={setTo} />
          </div>
        </div>
        <div className="row">
          <button type="button" className="btn" disabled={to === today} onClick={() => setTo(today)}>
            To today
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setFrom(to)
              setTo(from)
            }}
          >
            Swap dates
          </button>
        </div>
      </div>

      {!result ? (
        <ErrorText>Pick two valid dates.</ErrorText>
      ) : (
        <div className="age-result">
          <div className="big-answer" style={{ margin: 0 }}>
            <strong>{result.span.parts.years}</strong> <span>years</span> <strong>{result.span.parts.months}</strong>{' '}
            <span>months</span> <strong>{result.span.parts.days}</strong> <span>days</span>
          </div>

          <div className="stat-grid age-totals">
            {[
              ['Days', result.span.totalDays],
              ['Weeks', result.span.totalWeeks],
              ['Months', result.span.totalMonths],
              ['Hours', result.span.totalHours],
              ['Minutes', result.span.totalMinutes],
              ['Weekdays', result.span.weekdays],
              ['Weekend days', result.span.weekendDays],
            ].map(([label, value]) => (
              <div key={label} className="stat">
                <span className="stat-label">{label}</span>
                <span className="stat-value">{showNumber(Number(value))}</span>
              </div>
            ))}
          </div>

          <div className="panel">
            <p className="field-label">Details</p>
            <ul className="plain-list">
              <li>
                Start fell on a <strong>{WEEKDAY_NAMES[result.a.getDay()]}</strong> — {formatLong(result.a)}
              </li>
              <li>
                End falls on a <strong>{WEEKDAY_NAMES[result.b.getDay()]}</strong> — {formatLong(result.b)}
              </li>
              <li>
                Next anniversary is <strong>{formatLong(result.anniversary.date)}</strong>,{' '}
                {result.anniversary.daysAway === 0
                  ? 'today'
                  : `in ${result.anniversary.daysAway} day${result.anniversary.daysAway === 1 ? '' : 's'}`}
                {result.anniversary.turning > 0 ? ` — turning ${result.anniversary.turning}` : ''}
              </li>
            </ul>
          </div>

          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => void copy(summary, 'sum')}>
              {copied === 'sum' ? 'Copied' : 'Copy summary'}
            </button>
          </div>
        </div>
      )}

      <SendTo from="age" text={summary} />
    </ToolLayout>
  )
}
