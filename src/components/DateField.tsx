import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as Key } from 'react'
import { createPortal } from 'react-dom'
import { calendarCells, dateAfterKey, parseDate, toInput } from '../lib/dates'
import { useI18n } from '../lib/i18n'
import { dateLocale } from '../lib/numberStyle'

type Props = {
  value: string
  onChange: (value: string) => void
  /** `YYYY-MM-DDTHH:mm`, for event start and end fields. */
  withTime?: boolean
  /** The id of the text that names the field. Not needed inside a `<label>`. */
  labelId?: string
  /** Names the field where there is no visible text to point at, as in a table. */
  label?: string
}

const monthNames = (locale: string | undefined) =>
  Array.from({ length: 12 }, (_, month) => new Date(2026, month, 1).toLocaleDateString(locale, { month: 'short' }))

function datePart(value: string): string {
  return parseDate(value.slice(0, 10)) ? value.slice(0, 10) : ''
}

function timePart(value: string): string {
  const time = value.slice(11, 16)
  return /^\d{2}:\d{2}$/.test(time) ? time : ''
}

function display(value: string, withTime: boolean, locale: string | undefined): string {
  const iso = datePart(value)
  const date = iso ? parseDate(iso) : null
  if (!date) return ''
  const written = date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
  const time = timePart(value)
  return withTime && time ? `${written}, ${time}` : written
}

/** The one date picker: a calendar that looks the same in every browser and speaks the visitor's language. */
export function DateField({ value, onChange, withTime = false, labelId, label }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const locale = dateLocale(language)
  const popId = useId()
  const valueId = useId()
  const anchor = useRef<HTMLDivElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [panel, setPanel] = useState<'days' | 'months'>('days')
  const [cursor, setCursor] = useState(() => parseDate(datePart(value)) ?? new Date())
  /** What is being typed in the year box, which is not a year until it is finished. */
  const [yearText, setYearText] = useState<string | null>(null)
  const [box, setBox] = useState({ top: 0, left: 0 })
  const valueRef = useRef(value)
  valueRef.current = value

  const selected = datePart(value)
  const time = timePart(value)
  const today = toInput(new Date())

  const focusDay = (iso: string) =>
    window.requestAnimationFrame(() => pop.current?.querySelector<HTMLElement>(`[data-iso="${iso}"]`)?.focus())

  // The calendar sits at the end of the page, so a keyboard has to be taken there and back.
  const close = () => {
    setOpen(false)
    trigger.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    const parsed = parseDate(datePart(valueRef.current))
    if (parsed) setCursor(parsed)
    setPanel('days')
    focusDay(datePart(valueRef.current) || toInput(new Date()))
  }, [open])

  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const rect = anchor.current?.getBoundingClientRect()
      const height = pop.current?.offsetHeight ?? 320
      if (!rect) return
      const width = pop.current?.offsetWidth ?? 280
      const below = window.innerHeight - rect.bottom
      const beside = below < height + 12 && rect.top > height + 12 ? rect.top - height - 6 : rect.bottom + 6
      // On a short screen there is room neither above nor below, so it covers the field instead of running off the edge.
      const top = Math.max(8, Math.min(beside, window.innerHeight - height - 8))
      const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8)
      setBox({ top, left })
    }
    place()
    const outside = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (anchor.current?.contains(target) || pop.current?.contains(target)) return
      setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        close()
      }
    }
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, panel])

  const commit = (iso: string, done: boolean) => {
    onChange(withTime ? `${iso}T${time || '09:00'}` : iso)
    const parsed = parseDate(iso)
    if (parsed) setCursor(parsed)
    if (done) close()
  }

  const shiftMonth = (amount: number) => {
    setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + amount, 1))
  }

  const onGridKey = (event: Key<HTMLDivElement>) => {
    const iso = (event.target as HTMLElement).dataset.iso
    const next = iso && dateAfterKey(iso, event.key)
    if (!next) return
    event.preventDefault()
    setCursor(parseDate(next)!)
    focusDay(next)
  }

  const cells = calendarCells(cursor.getFullYear(), cursor.getMonth())
  const heading =
    panel === 'days'
      ? cursor.toLocaleDateString(locale, { month: 'long', year: 'numeric' })
      : String(cursor.getFullYear())
  const written = display(value, withTime, locale)

  return (
    <div className="date-field" ref={anchor}>
      <button
        ref={trigger}
        type="button"
        className="text-input date-trigger"
        data-empty={!written || undefined}
        data-open={open || undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={popId}
        aria-label={label ? `${label}: ${written || L('no date', 'कोई तारीख़ नहीं')}` : undefined}
        aria-labelledby={labelId ? `${labelId} ${valueId}` : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        <span id={valueId}>
          {written ||
            (withTime ? L('Choose a date and time', 'तारीख़ और समय चुनें') : L('Choose a date', 'तारीख़ चुनें'))}
        </span>
        <CalendarIcon />
      </button>
      {open
        ? createPortal(
            <div
              ref={pop}
              id={popId}
              className="date-pop"
              role="dialog"
              aria-label={heading}
              style={{ top: box.top, left: box.left }}
            >
              <div className="date-head">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={panel === 'days' ? L('Previous month', 'पिछला महीना') : L('Previous year', 'पिछला साल')}
                  onClick={() =>
                    panel === 'days'
                      ? shiftMonth(-1)
                      : setCursor(new Date(cursor.getFullYear() - 1, cursor.getMonth(), 1))
                  }
                >
                  <Chevron />
                </button>
                {panel === 'days' ? (
                  <button
                    type="button"
                    className="date-title"
                    title={L('Choose the month and year', 'महीना और साल चुनें')}
                    onClick={() => setPanel('months')}
                  >
                    {heading}
                  </button>
                ) : (
                  <input
                    className="text-input date-year"
                    inputMode="numeric"
                    maxLength={4}
                    aria-label={L('Year', 'साल')}
                    value={yearText ?? String(cursor.getFullYear())}
                    onBlur={() => setYearText(null)}
                    onChange={(event) => {
                      setYearText(event.target.value)
                      const year = Number(event.target.value)
                      if (year >= 1000 && year <= 9999) setCursor(new Date(year, cursor.getMonth(), 1))
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter') return
                      event.preventDefault()
                      setYearText(null)
                      setPanel('days')
                      focusDay(toInput(cursor))
                    }}
                  />
                )}
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={panel === 'days' ? L('Next month', 'अगला महीना') : L('Next year', 'अगला साल')}
                  onClick={() =>
                    panel === 'days'
                      ? shiftMonth(1)
                      : setCursor(new Date(cursor.getFullYear() + 1, cursor.getMonth(), 1))
                  }
                >
                  <Chevron flip />
                </button>
              </div>
              {panel === 'months' ? (
                <div className="date-months">
                  {monthNames(locale).map((name, month) => (
                    <button
                      key={name}
                      type="button"
                      className="date-month"
                      aria-pressed={month === cursor.getMonth()}
                      onClick={() => {
                        setCursor(new Date(cursor.getFullYear(), month, 1))
                        setPanel('days')
                        focusDay(toInput(new Date(cursor.getFullYear(), month, 1)))
                      }}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="date-grid" role="group" aria-label={heading} onKeyDown={onGridKey}>
                  {cells.slice(0, 7).map((cell) => (
                    <span key={`dow-${cell.iso}`} className="date-dow" aria-hidden="true">
                      {parseDate(cell.iso)?.toLocaleDateString(locale, { weekday: 'narrow' })}
                    </span>
                  ))}
                  {cells.map((cell) => {
                    const day = Number(cell.iso.slice(8))
                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        className="date-day"
                        data-iso={cell.iso}
                        data-out={!cell.inMonth || undefined}
                        data-today={cell.iso === today || undefined}
                        aria-pressed={cell.iso === selected}
                        aria-label={parseDate(cell.iso)?.toLocaleDateString(locale, {
                          weekday: 'long',
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric',
                        })}
                        onClick={() => commit(cell.iso, !withTime)}
                      >
                        {day}
                      </button>
                    )
                  })}
                </div>
              )}
              {withTime ? (
                <label className="date-time">
                  <span>{L('Time', 'समय')}</span>
                  <input
                    className="text-input"
                    type="time"
                    value={time || '09:00'}
                    onChange={(event) => {
                      const iso = selected || today
                      onChange(`${iso}T${event.target.value}`)
                    }}
                  />
                </label>
              ) : null}
              <div className="date-foot">
                <button
                  type="button"
                  onClick={() => {
                    onChange('')
                    close()
                  }}
                >
                  {L('Clear', 'मिटाएँ')}
                </button>
                <button type="button" onClick={() => commit(today, !withTime)}>
                  {L('Today', 'आज')}
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

function Chevron({ flip = false }: { flip?: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      aria-hidden="true"
      style={flip ? { transform: 'scaleX(-1)' } : undefined}
    >
      <path
        d="M8.5 2.5 4 7l4.5 4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function CalendarIcon() {
  return (
    <svg className="date-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="1.5" y="2.5" width="13" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="M1.5 6.5h13M5 1.5v2.5M11 1.5v2.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  )
}
