import type { CSSProperties } from 'react'
import { useI18n } from '../../lib/i18n'
import {
  dayWords,
  formatTime,
  overlapShare,
  type Overlap,
  type Share,
  type ZoneHour,
  type ZoneRow,
} from '../../lib/meeting'
import { useMedia } from '../../lib/useMedia'

type Props = {
  rows: ZoneRow[]
  /** The hours of the zone everything is measured by, one for each step of the grid. */
  columns: ZoneHour[]
  best: Overlap | undefined
  /** The chosen meeting, in hours from the start of the day. */
  meeting: { from: number; to: number }
  onPick: (index: number) => void
  referenceName: string
}

const percent = (share: Share | null, side: 'from' | 'to') => `${(share?.[side] ?? 0) * 100}%`

/** 'true' for a whole hour, 'part' for some of it, 'false' for none. */
const coverage = (share: Share | null) => (!share ? 'false' : share.from === 0 && share.to === 1 ? 'true' : 'part')

/**
 * The day, hour by hour. Wide screens get a row for each person; a phone gets a
 * row for each hour, so the whole day is read by scrolling down and not sideways.
 */
export function HourGrid({ rows, columns, best, meeting, onPick, referenceName }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const wide = useMedia('(min-width: 1200px)')

  const inMeeting = (index: number) => meeting.from < index + 1 && meeting.to > index
  const clock = (hour: { hour: number; minute: number }) => formatTime(hour.hour, hour.minute)
  const dayMark = (shift: number) =>
    shift ? (
      <sup aria-label={dayWords(shift, language)}>
        {shift > 0 ? '+' : '−'}
        {Math.abs(shift)}
      </sup>
    ) : null

  const cell = (row: ZoneRow, index: number, key: number) => {
    const hour = row.hours[index]
    const shared = best ? overlapShare(best, index) : null
    const works = coverage(hour.work)
    return (
      <td
        key={key}
        className="zone-hour"
        data-ok={works}
        data-best={coverage(shared)}
        style={
          {
            '--from': percent(hour.work, 'from'),
            '--to': percent(hour.work, 'to'),
            '--best-from': percent(shared, 'from'),
            '--best-to': percent(shared, 'to'),
          } as CSSProperties
        }
      >
        {wide ? hour.hour : clock(hour)}
        {wide && hour.minute ? <span className="zone-minute">:{String(hour.minute).padStart(2, '0')}</span> : null}
        {dayMark(hour.dayShift)}
        <span className="visually-hidden">
          {works === 'true'
            ? L(', at work', ', काम का समय')
            : works === 'part'
              ? L(', partly at work', ', कुछ समय काम का')
              : null}
        </span>
      </td>
    )
  }

  const pickButton = (index: number) => {
    const text = clock(columns[index])
    return (
      <button
        type="button"
        className="hour-pick"
        aria-pressed={inMeeting(index)}
        aria-label={L(`Meet at ${text}`, `${text} बजे मिलें`)}
        onClick={() => onPick(index)}
      >
        {wide && !columns[index].minute ? String(columns[index].hour).padStart(2, '0') : text}
      </button>
    )
  }

  const caption = (
    <caption className="visually-hidden">
      {L(`Every hour of the day in ${referenceName}`, `${referenceName} के दिन का हर घंटा`)}
    </caption>
  )

  if (!wide) {
    return (
      <div className="table-wrap hour-list-wrap" data-fits={rows.length <= 4 || undefined}>
        <table
          className="data-table hour-list"
          data-narrow={rows.length > 3 || undefined}
          style={{ '--people': rows.length } as CSSProperties}
        >
          {caption}
          <thead>
            <tr>
              <th scope="col">{L('Time', 'समय')}</th>
              {rows.map((row, index) => (
                <th key={index} scope="col">
                  {row.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {columns.map((_, index) => (
              <tr key={index} data-meeting={inMeeting(index) || undefined}>
                <th scope="row">{pickButton(index)}</th>
                {rows.map((row, at) => cell(row, index, at))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <div className="table-wrap" style={{ maxHeight: 'none' }}>
      <table className="data-table zone-grid">
        {caption}
        <thead>
          <tr>
            <th scope="col" className="zone-grid-place">
              {L('Place', 'जगह')}
            </th>
            {columns.map((_, index) => (
              <th key={index} scope="col" className="zone-hour-head" data-meeting={inMeeting(index) || undefined}>
                {pickButton(index)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, at) => (
            <tr key={at}>
              <th scope="row" className="zone-grid-place">
                <strong>{row.label}</strong>
                <div className="hint">{row.offsetLabel}</div>
              </th>
              {columns.map((_, index) => cell(row, index, index))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
