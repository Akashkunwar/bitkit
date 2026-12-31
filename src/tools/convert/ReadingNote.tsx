import { showDate } from '../../lib/numberStyle'
import { useI18n } from '../../lib/i18n'
import { UNIX_UNITS, type DateOrder, type Instant, type Reading, type UnixUnit } from '../../lib/time'

type Props = {
  instant: Instant
  reading: Reading
  /** The zone a date without one was read in. */
  zoneName: string
  onUnit: (unit: UnixUnit) => void
  onOrder: (order: DateOrder) => void
  onDate: (date: string) => void
}

/** Says what the typed text was taken to mean, and offers the other meaning it could have. */
export function ReadingNote({ instant, reading, zoneName, onUnit, onOrder, onDate }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  if (reading.kind === 'now') return null

  const day = (date: Date, timeZone: string) =>
    showDate(date, { day: 'numeric', month: 'long', year: 'numeric', timeZone }, language)

  if (reading.kind === 'unix') {
    const names: Record<UnixUnit, string> = {
      s: L('Seconds', 'सेकंड'),
      ms: L('Milliseconds', 'मिलीसेकंड'),
      us: L('Microseconds', 'माइक्रोसेकंड'),
      ns: L('Nanoseconds', 'नैनोसेकंड'),
    }
    const { meant } = reading
    const meantDay = meant ? day(new Date(`${meant}T00:00:00Z`), 'UTC') : ''
    return (
      <div className="conv-reading">
        <p role="status">
          {L(
            `Read as Unix time in ${names[reading.unit].toLowerCase()} since 1 January 1970, UTC.`,
            `इसे 1 जनवरी 1970 (UTC) से गिने ${names[reading.unit]} माना गया है।`,
          )}
        </p>
        <div className="chip-row" role="group" aria-label={L('What the number counts', 'संख्या किसकी गिनती है')}>
          {UNIX_UNITS.map((unit) => (
            <button
              key={unit}
              type="button"
              className="btn btn-sm"
              aria-pressed={unit === reading.unit}
              onClick={() => onUnit(unit)}
            >
              {names[unit]}
            </button>
          ))}
        </div>
        {meant ? (
          <button type="button" className="btn btn-sm" onClick={() => onDate(meant)}>
            {L(`Read it as ${meantDay} instead`, `इसे ${meantDay} मानें`)}
          </button>
        ) : null}
      </div>
    )
  }

  const other: DateOrder = reading.order === 'mdy' ? 'dmy' : 'mdy'
  return (
    <div className="conv-reading">
      <p role="status">
        {reading.unsure
          ? reading.order === 'dmy'
            ? L('Read with the day first: ', 'पहले दिन मानकर पढ़ा गया: ')
            : L('Read with the month first: ', 'पहले महीना मानकर पढ़ा गया: ')
          : L('Read as ', 'इसे पढ़ा गया: ')}
        <strong>{day(instant.date, reading.zone ?? 'UTC')}</strong>
        {reading.zone
          ? L(
              `, ${zoneName} time, as no time zone was given.`,
              `, ${zoneName} के समय में, क्योंकि समय क्षेत्र नहीं लिखा था।`,
            )
          : L(' in UTC.', ', UTC में।')}
      </p>
      {reading.unsure ? (
        <button type="button" className="btn btn-sm" onClick={() => onOrder(other)}>
          {other === 'mdy' ? L('Read the month first', 'पहले महीना पढ़ें') : L('Read the day first', 'पहले दिन पढ़ें')}
        </button>
      ) : null}
    </div>
  )
}
