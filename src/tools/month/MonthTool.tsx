import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, FileDown, Printer } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import type { CalendarPage } from '../../lib/calendarPdf'
import { downloadNamed } from '../../lib/download'
import { gapsIn, HOLIDAY_LISTS, holidayList } from '../../lib/holidayLists'
import { readHolidays } from '../../lib/holidays'
import { useI18n } from '../../lib/i18n'
import { FIRST_YEAR, LAST_YEAR, marksOf, usualStart, WEEK_STARTS, type WeekStart } from '../../lib/month'
import { showDate } from '../../lib/numberStyle'
import { deviceRegion } from '../../lib/region'
import { useShareLink, within } from '../../lib/shareLink'
import { useQueryMode } from '../../lib/useQueryMode'
import { useRemembered } from '../../lib/useRemembered'
import { useToday } from '../../lib/useToday'
import { CountField } from '../timers/fields'
import { MonthGrid, YearGrid } from './Grids'
import './month.css'

const VIEWS = ['month', 'year'] as const
const YEARS = (value: number) => Number.isInteger(value) && within(FIRST_YEAR, LAST_YEAR)(value)

/** The lists that say "England and Wales" and the like, with the visitor's own country first. */
const listsFor = (country: string | null) =>
  [...HOLIDAY_LISTS].sort((a, b) => Number(b.country === country) - Number(a.country === country))

export default function MonthTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const today = useToday()
  const [thisYear, thisMonth] = today.split('-').map(Number)
  const here = useMemo(() => deviceRegion() ?? null, [])
  const lists = useMemo(() => listsFor(here), [here])

  const [view, setView] = useQueryMode(VIEWS, 'month')
  const [year, setYear] = useState(thisYear)
  const [month, setMonth] = useState(thisMonth - 1)
  const [start, setStart] = useState<WeekStart>(() => usualStart(here))
  const [numbers, setNumbers] = useState(false)
  const [listId, setListId] = useState(() => (lists[0].country === here ? lists[0].id : ''))
  const [own, setOwn] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  // The month belongs to the link, not to the settings: next time the page opens on today.
  useShareLink({
    year: [year, setYear, YEARS],
    month: [month, setMonth, (value) => Number.isInteger(value) && within(0, 11)(value)],
  })
  useRemembered('month', {
    start: [start as number, (value) => setStart(value as WeekStart), WEEK_STARTS],
    numbers: [numbers, setNumbers],
    list: [listId, setListId, ['', ...HOLIDAY_LISTS.map(({ id }) => id)]],
    own: [own, setOwn, (text) => text.length <= 20_000],
  })

  const list = holidayList(listId)
  const typed = useMemo(() => readHolidays(own, here === 'US' ? 'mdy' : 'dmy'), [own, here])
  const marksIn = useMemo(
    () => (of: number) =>
      marksOf(of, list, typed.holidays, {
        nameOf: (name, moved) =>
          moved ? (language === 'hi' ? `${name.hi} (बदले की छुट्टी)` : `${name.en} (day off in lieu)`) : name[language],
        unnamed: language === 'hi' ? 'मेरा दिन' : 'My day',
      }),
    [list, typed, language],
  )
  const marks = useMemo(() => marksIn(year), [marksIn, year])

  const name = (options: Intl.DateTimeFormatOptions) => (date: Date) => showDate(date, options, language)
  const monthName = (of: number, at: number) => name({ month: 'long', year: 'numeric' })(new Date(of, at, 1))
  const monthOnly = (at: number) => name({ month: 'long' })(new Date(2026, at, 1))
  /** 1 February 2026 was a Sunday. */
  const weekdays = (weekday: 'long' | 'short' | 'narrow') =>
    Array.from({ length: 7 }, (_, day) => name({ weekday })(new Date(2026, 1, 1 + day)))
  const words = {
    long: weekdays('long'),
    short: weekdays('short'),
    narrow: weekdays('narrow'),
    week: L('Wk', 'सप्ताह'),
    weekLong: L('Week', 'सप्ताह'),
  }

  /** `months` may run past the end of the year. A Date would read the year 99 as 1999. */
  const goTo = (ofYear: number, months: number) => {
    const to = ofYear + Math.floor(months / 12)
    if (!YEARS(to)) return
    setYear(to)
    setMonth(((months % 12) + 12) % 12)
  }
  const step = (by: -1 | 1) => (view === 'year' ? goTo(year + by, month) : goTo(year, month + by))
  const atToday = year === thisYear && (view === 'year' || month === thisMonth - 1)
  const title = view === 'year' ? String(year) : monthName(year, month)
  const gaps = list ? gapsIn(list, year, year) : null
  const shown =
    view === 'year'
      ? marks.flatMap((days, at) => days.map((mark) => ({ ...mark, month: at })))
      : marks[month].map((mark) => ({ ...mark, month }))

  const savePdf = async (pages: CalendarPage[], file: string) => {
    setBusy(true)
    setFailed(false)
    try {
      const { calendarPdf } = await import('../../lib/calendarPdf')
      const bytes = await calendarPdf(
        pages,
        {
          start,
          weekNumbers: numbers,
          marks: marksIn,
          lang: language,
          monthName,
          shortMonth: monthOnly,
          weekdays: words.long,
          initials: words.narrow,
          week: words.week,
          listTitle: L('Holidays and other days', 'छुट्टियाँ और दूसरे दिन'),
          date: (of, at, day) => name({ day: 'numeric', month: 'short' })(new Date(of, at, day)),
        },
        file,
      )
      await downloadNamed(new Blob([bytes as BlobPart], { type: 'application/pdf' }), `${file}.pdf`)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const grid = { year, start, numbers, words, today }
  return (
    <ToolLayout
      title={L('Calendar', 'कैलेंडर')}
      lede={L(
        'Any month or year, with public holidays and week numbers. Print it, or save it as an A4 PDF.',
        'कोई भी महीना या साल, सार्वजनिक छुट्टियों और सप्ताह संख्या के साथ। छापें, या A4 PDF बनाएँ।',
      )}
    >
      <div className="month-tools no-print">
        <Segmented
          label={L('Show', 'दिखाएँ')}
          hideLabel
          value={view}
          options={[
            { value: 'month', label: L('Month', 'महीना') },
            { value: 'year', label: L('Year', 'साल') },
          ]}
          onChange={setView}
        />
        <div className="month-jump">
          {view === 'month' ? (
            <label className="field">
              <span>{L('Month', 'महीना')}</span>
              <select className="text-input" value={month} onChange={(event) => setMonth(Number(event.target.value))}>
                {Array.from({ length: 12 }, (_, at) => (
                  <option key={at} value={at}>
                    {monthOnly(at)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <CountField label={L('Year', 'साल')} value={year} low={FIRST_YEAR} high={LAST_YEAR} onChange={setYear} />
        </div>
      </div>

      <section className="panel month-panel print-root" data-view={view}>
        <div className="month-head">
          <h2 aria-live="polite">{title}</h2>
          <div className="row no-print">
            <button type="button" className="btn" disabled={atToday} onClick={() => goTo(thisYear, thisMonth - 1)}>
              {L('Today', 'आज')}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={view === 'year' ? L('Previous year', 'पिछला साल') : L('Previous month', 'पिछला महीना')}
              onClick={() => step(-1)}
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={view === 'year' ? L('Next year', 'अगला साल') : L('Next month', 'अगला महीना')}
              onClick={() => step(1)}
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
        {view === 'month' ? (
          <MonthGrid {...grid} month={month} marks={marks[month]} />
        ) : (
          <YearGrid
            {...grid}
            marks={marks}
            monthName={monthOnly}
            openLabel={(at) => L(`Open ${monthName(year, at)}`, `${monthName(year, at)} खोलें`)}
            onOpen={(at) => {
              setMonth(at)
              setView('month')
            }}
          />
        )}
        {shown.length ? (
          <ul className="month-days" aria-label={L('Holidays and other days', 'छुट्टियाँ और दूसरे दिन')}>
            {shown.map(({ month: at, day, names }) => (
              <li key={`${at}-${day}`}>
                <strong>{name({ weekday: 'short', day: 'numeric', month: 'short' })(new Date(year, at, day))}</strong>
                <span dir="auto">{names.join(', ')}</span>
              </li>
            ))}
          </ul>
        ) : list ? (
          <p className="hint no-print">
            {view === 'year'
              ? L('No holidays in this year.', 'इस साल कोई छुट्टी नहीं।')
              : L('No holidays in this month.', 'इस महीने कोई छुट्टी नहीं।')}
          </p>
        ) : null}
      </section>

      <div className="no-print">
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            <Printer size={17} aria-hidden="true" /> {L('Print', 'छापें')}
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() =>
              void savePdf(
                [{ year, month: view === 'year' ? null : month }],
                view === 'year' ? `calendar-${year}` : `calendar-${year}-${String(month + 1).padStart(2, '0')}`,
              )
            }
          >
            <FileDown size={17} aria-hidden="true" /> {L('Save as PDF', 'PDF बनाएँ')}
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() =>
              void savePdf(
                Array.from({ length: 12 }, (_, at) => ({ year, month: at })),
                `calendar-${year}-months`,
              )
            }
          >
            {L('PDF of all 12 months', 'सभी 12 महीनों की PDF')}
          </button>
        </div>
        <ErrorText>
          {failed
            ? L(
                'The PDF could not be made. Check your connection and try again.',
                'PDF नहीं बन सकी। इंटरनेट देखें और फिर कोशिश करें।',
              )
            : null}
        </ErrorText>
      </div>

      <section className="panel month-settings no-print" aria-label={L('Settings', 'सेटिंग')}>
        <div className="month-settings-row">
          <label className="field">
            <span>{L('Holidays of', 'छुट्टियाँ किसकी')}</span>
            <select className="text-input" value={listId} onChange={(event) => setListId(event.target.value)}>
              <option value="">{L('No holidays', 'छुट्टियाँ नहीं')}</option>
              {lists.map(({ id, name: words }) => (
                <option key={id} value={id}>
                  {words[language]}
                </option>
              ))}
            </select>
          </label>
          <Segmented
            label={L('The week starts on', 'सप्ताह की शुरुआत')}
            value={String(start)}
            options={WEEK_STARTS.map((day) => ({ value: String(day), label: words.long[day] }))}
            onChange={(value) => setStart(Number(value) as WeekStart)}
          />
        </div>
        {gaps?.after ? (
          <p className="month-gap" role="status">
            {L(
              `This list is complete up to ${list!.until}. For ${year} it has only the days that follow a rule.`,
              `यह सूची ${list!.until} तक पूरी है। ${year} के लिए इसमें सिर्फ़ वे दिन हैं जो किसी नियम से आते हैं।`,
            )}
          </p>
        ) : null}
        {gaps?.before ? (
          <p className="month-gap" role="status">
            {L(
              `This list starts in ${list!.since}. For ${year} some days may be missing or different.`,
              `यह सूची ${list!.since} से शुरू होती है। ${year} के कुछ दिन छूट सकते हैं या अलग हो सकते हैं।`,
            )}
          </p>
        ) : null}
        {list?.note ? <p className="hint">{list.note[language]}</p> : null}
        <label className="month-check">
          <input type="checkbox" checked={numbers} onChange={(event) => setNumbers(event.target.checked)} />
          <span>
            {L('Show week numbers', 'सप्ताह संख्या दिखाएँ')}
            <small>
              {start === 1
                ? L(
                    'By ISO 8601: week 1 has the first Thursday of the year.',
                    'ISO 8601 के अनुसार: सप्ताह 1 में साल का पहला गुरुवार होता है।',
                  )
                : L('Week 1 is the week of 1 January.', 'सप्ताह 1 वह है जिसमें 1 जनवरी है।')}
            </small>
          </span>
        </label>
        <label className="field">
          <span>{L('Your own days, one on each line', 'आपके अपने दिन, हर लाइन में एक')}</span>
          <textarea
            className="text-input"
            rows={3}
            spellCheck={false}
            aria-describedby="month-own"
            placeholder={L('14 Feb Anniversary\n20/03/2026 School exam', '14 फ़रवरी सालगिरह\n20/03/2026 स्कूल परीक्षा')}
            value={own}
            maxLength={20_000}
            onChange={(event) => setOwn(event.target.value)}
          />
        </label>
        <p className="hint" id="month-own">
          {L(
            'A day without a year comes back every year. Kept in this browser.',
            'बिना साल का दिन हर साल आता है। यह इसी ब्राउज़र में रहता है।',
          )}
        </p>
        <ErrorText report={false}>
          {typed.unread.length
            ? L(
                `No date found in: ${typed.unread[0].text.slice(0, 60)}. Write it like 25 Dec or 25/12/2026.`,
                `इसमें तारीख़ नहीं मिली: ${typed.unread[0].text.slice(0, 60)}। ऐसे लिखें: 25 दिसंबर या 25/12/2026।`,
              )
            : null}
        </ErrorText>
      </section>
    </ToolLayout>
  )
}
