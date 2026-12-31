import { useMemo, useState } from 'react'
import { DateField } from '../../components/DateField'
import { ErrorText } from '../../components/ErrorText'
import { Peek, PeekArea, PeekBar } from '../../components/Peek'
import { PresetBar } from '../../components/PresetBar'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ToolLayout } from '../../components/ToolLayout'
import { addWorkingDays, countWorkingDays, parseDate, toInput, type HolidayHit } from '../../lib/dates'
import { plainDigits } from '../../lib/digits'
import { holidayList, listCalendar } from '../../lib/holidayLists'
import { joinCalendars, readHolidays, typedCalendar, type DateOrder } from '../../lib/holidays'
import { useI18n } from '../../lib/i18n'
import { dateLocale, showDate, showNumber, useNumberStyle } from '../../lib/numberStyle'
import { useToolSettings } from '../../lib/prefs'
import { useShareLink } from '../../lib/shareLink'
import { useUndo } from '../../lib/undo'
import { useCopied } from '../../lib/useCopied'
import { useQueryMode } from '../../lib/useQueryMode'
import { DEFAULTS, hasWork, MOST_DAYS, RULES, saturdaysOf, WEEKS, weekOf, type Calendar } from './calendar'
import { CountryHolidays, OwnHolidays } from './HolidayFields'
import './deadline.css'

const MODE_IDS = ['add', 'between'] as const
type Mode = (typeof MODE_IDS)[number]

/** Enough to check the answer by; a longer list is only counted. */
const HITS_SHOWN = 12

/** The order the visitor's own dates are written in. */
function usualOrder(locale: string): DateOrder {
  const parts = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts()
  return parts.findIndex(({ type }) => type === 'month') < parts.findIndex(({ type }) => type === 'day') ? 'mdy' : 'dmy'
}

/** A whole number as typed, or null while it is not one. */
function readCount(text: string): number | null {
  const plain = plainDigits(text)
    .trim()
    .replace(/^[−–]/, '-')
    .replace(/(?<=\d),(?=\d)/g, '')
  return /^[-+]?\d+$/.test(plain) ? Number(plain) : null
}

export default function DeadlineTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  useNumberStyle()
  const { push } = useUndo()
  const { copied, copy } = useCopied()
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'add')
  const [start, setStart] = useState(() => toInput(new Date()))
  const [end, setEnd] = useState(() => toInput(new Date()))
  const [count, setCount] = useState('10')
  const { settings: calendar, update, preview } = useToolSettings<Calendar>('deadline', DEFAULTS, RULES)
  const { week, saturdays, list, off, own, order } = calendar

  // The sums in dates.ts start at the year 1000.
  const isDate = (value: string) => (parseDate(value)?.getFullYear() ?? 0) >= 1000
  useShareLink({
    start: [start, setStart, isDate],
    end: [end, setEnd, isDate],
    count: [count, setCount, (value: string) => value.length <= 12],
    // Somebody else's calendar is tried out, not kept as the visitor's own.
    week: [week, (value: string) => preview({ week: value })],
    saturdays: [saturdays, (value: string) => preview({ saturdays: value })],
    list: [list, (value: string) => preview({ list: value })],
    off: [off, (value: string[]) => preview({ off: value })],
    own: [own, (value: string) => preview({ own: value })],
    order: [order as string, (value: string) => preview({ order: value as Calendar['order'] })],
  })

  const usual = usualOrder(dateLocale(language))
  const typed = useMemo(
    () => readHolidays(own, order === 'auto' ? usual : order, order !== 'auto'),
    [own, order, usual],
  )
  const holidays = useMemo(() => {
    const chosen = holidayList(list)
    const named = chosen
      ? listCalendar(chosen, off, ({ name, moved }) =>
          language === 'hi' ? `${name.hi}${moved ? ' (बदले में)' : ''}` : `${name.en}${moved ? ' (day instead)' : ''}`,
        )
      : null
    return joinCalendars([typedCalendar(typed.holidays), ...(named ? [named] : [])])
  }, [typed, list, off, language])

  const startDate = parseDate(start)
  const endDate = parseDate(end)
  const days = readCount(count)
  const works = hasWork(calendar)
  const problem = !works
    ? L('Pick at least one working day.', 'कम से कम एक काम का दिन चुनें।')
    : !startDate || (mode === 'between' && !endDate)
      ? L('Pick a date.', 'तारीख़ चुनें।')
      : mode === 'add' && days === null
        ? count.trim()
          ? L('Type a whole number of days, such as 10 or -5.', 'पूरे दिनों की संख्या लिखें, जैसे 10 या -5।')
          : L('Type how many working days to add.', 'लिखें कि कितने काम के दिन जोड़ने हैं।')
        : mode === 'add' && Math.abs(days!) > MOST_DAYS
          ? L(
              `That is too many days. Use up to ${showNumber(MOST_DAYS)}.`,
              `यह बहुत ज़्यादा दिन हैं। ${showNumber(MOST_DAYS)} तक लिखें।`,
            )
          : null

  const answer = useMemo(() => {
    const from = parseDate(start)
    const to = parseDate(end)
    if (problem || !from) return null
    const hits: HolidayHit[] = []
    let hitCount = 0
    const note = (hit: HolidayHit) => {
      hitCount += 1
      if (hits.length < HITS_SHOWN) hits.push(hit)
    }
    const args = [weekOf(week), holidays, saturdaysOf(saturdays), note] as const
    if (mode === 'add') return { date: addWorkingDays(from, days ?? 0, ...args), hits, hitCount, between: null }
    return to ? { date: to, hits, hitCount: 0, between: countWorkingDays(from, to, ...args) } : null
  }, [mode, start, end, days, week, saturdays, holidays, problem])

  const landed = !!answer && !Number.isNaN(answer.date.getTime())
  const year = startDate?.getFullYear() ?? new Date().getFullYear()
  const lastYear = landed ? answer.date.getFullYear() : year
  const years: [number, number] = [Math.min(year, lastYear), Math.max(year, lastYear)]
  const total = answer?.between ? answer.between.working + answer.between.off : 0
  const hitCount = answer?.between?.holidaysHit ?? answer?.hitCount ?? 0

  const long = (date: Date) =>
    showDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, language)
  const short = (date: Date) => showDate(date, { day: 'numeric', month: 'short', year: 'numeric' }, language)
  const workingDays = (n: number) =>
    L(`${showNumber(n)} working ${n === 1 ? 'day' : 'days'}`, `${showNumber(n)} काम ${n === 1 ? 'का दिन' : 'के दिन'}`)

  const offset =
    startDate && days !== null
      ? days >= 0
        ? L(`${workingDays(days)} after ${short(startDate)}`, `${short(startDate)} के ${workingDays(days)} बाद`)
        : L(`${workingDays(-days)} before ${short(startDate)}`, `${short(startDate)} से ${workingDays(-days)} पहले`)
      : ''
  const summary =
    !answer || !landed || !startDate
      ? ''
      : answer.between
        ? L(
            `${workingDays(answer.between.working)} from ${short(startDate)} to ${short(answer.date)}, both counted.`,
            `${short(startDate)} से ${short(answer.date)} तक ${workingDays(answer.between.working)}, दोनों तारीख़ें मिलाकर।`,
          )
        : L(`${offset} is ${long(answer.date)}.`, `${offset}: ${long(answer.date)}।`)

  const preset = WEEKS.find((item) => item.week === week && item.saturdays === saturdays)
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2026, 1, 1 + i)) // 1 February 2026 is a Sunday
  const nth = L('1st 2nd 3rd 4th 5th', 'पहला दूसरा तीसरा चौथा पाँचवाँ').split(' ')

  return (
    <ToolLayout
      title="Deadline calculator"
      lede={L(
        'Count in working days, skipping weekends and holidays.',
        'काम के दिनों में गिनें, सप्ताहांत और छुट्टियाँ छोड़कर।',
      )}
    >
      <Segmented
        label={L('What to work out', 'क्या निकालना है')}
        value={mode}
        options={[
          { value: 'add', label: L('Add working days', 'काम के दिन जोड़ें') },
          { value: 'between', label: L('Count between dates', 'दो तारीख़ों के बीच गिनें') },
        ]}
        onChange={setMode}
      />

      <PeekArea className="split daily-split deadline-split" silent>
        <PeekBar />
        <section className="panel">
          <div className="grid-2">
            <div className="field">
              <span id="deadline-start">{mode === 'add' ? L('Start date', 'शुरू की तारीख़') : L('From', 'कब से')}</span>
              <DateField labelId="deadline-start" value={start} onChange={setStart} />
            </div>
            {mode === 'add' ? (
              <label className="field">
                <span>{L('Working days', 'काम के दिन')}</span>
                <input
                  className="text-input"
                  value={count}
                  maxLength={12}
                  autoComplete="off"
                  aria-describedby="deadline-note"
                  onChange={(event) => setCount(event.target.value)}
                />
              </label>
            ) : (
              <div className="field">
                <span id="deadline-end">{L('To', 'कब तक')}</span>
                <DateField labelId="deadline-end" value={end} onChange={setEnd} />
              </div>
            )}
          </div>
          {mode === 'add' ? (
            <p className="hint deadline-note" id="deadline-note">
              {L(
                'Write -5 to count five days back from the start date.',
                'शुरू की तारीख़ से पाँच दिन पीछे गिनने के लिए -5 लिखें।',
              )}
            </p>
          ) : null}
        </section>

        <aside className="panel deadline-result" data-result>
          <h2 className="field-label">
            {mode === 'add' ? L('Deadline', 'आखिरी तारीख़') : L('Working days', 'काम के दिन')}
          </h2>
          {problem ? <ErrorText report={false}>{problem}</ErrorText> : null}
          {answer && !landed ? (
            <ErrorText report={false}>
              {L(
                'There is no such day before the year 10000. Check your working week and days off.',
                'साल 10000 से पहले ऐसा कोई दिन नहीं है। अपना काम का हफ़्ता और छुट्टियाँ जाँचें।',
              )}
            </ErrorText>
          ) : null}
          <div role="status">
            {answer && landed ? (
              <>
                {answer.between ? (
                  <>
                    <div className="big-answer">
                      <Peek label={L('Working days', 'काम के दिन')}>{showNumber(answer.between.working)}</Peek>
                      <strong>{showNumber(answer.between.working)}</strong>{' '}
                      <span>
                        {answer.between.working === 1
                          ? L('working day', 'काम का दिन')
                          : L('working days', 'काम के दिन')}
                      </span>
                    </div>
                    <div className="pill-row">
                      <span className="pill">
                        {answer.between.off === 1
                          ? L('1 day off', '1 दिन छुट्टी का')
                          : L(
                              `${showNumber(answer.between.off)} days off`,
                              `${showNumber(answer.between.off)} दिन छुट्टी के`,
                            )}
                      </span>
                      <span className="pill">
                        {total === 1
                          ? L('1 day in all', 'कुल 1 दिन')
                          : L(`${showNumber(total)} days in all`, `कुल ${showNumber(total)} दिन`)}
                      </span>
                    </div>
                    <p className="hint">
                      {L('Both the start and end dates are counted.', 'शुरू और आखिर, दोनों तारीख़ें गिनी गई हैं।')}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="big-answer">
                      <Peek label={L('Deadline', 'आखिरी तारीख़')}>
                        {showDate(
                          answer.date,
                          { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' },
                          language,
                        )}
                      </Peek>
                      <strong>{long(answer.date)}</strong>
                    </div>
                    <div className="pill-row">
                      <span className="pill">{toInput(answer.date)}</span>
                      <span className="pill">{offset}</span>
                    </div>
                  </>
                )}
                <p className="deadline-skipped">
                  {hitCount
                    ? hitCount === 1
                      ? L('1 holiday on a working day was skipped:', 'काम के दिन पड़ी 1 छुट्टी छोड़ी गई:')
                      : L(
                          `${showNumber(hitCount)} holidays on working days were skipped:`,
                          `काम के दिनों में पड़ी ${showNumber(hitCount)} छुट्टियाँ छोड़ी गईं:`,
                        )
                    : list || typed.holidays.length
                      ? L('No holiday falls on a working day here.', 'यहाँ कोई छुट्टी काम के दिन नहीं पड़ती।')
                      : L(
                          'No holidays are set, only days off in the week.',
                          'कोई छुट्टी नहीं चुनी, सिर्फ़ हफ़्ते के बंद दिन छोड़े गए।',
                        )}
                </p>
              </>
            ) : null}
          </div>
          {answer?.hits.length && landed ? (
            <ul className="deadline-hits">
              {answer.hits.map(({ date, name }) => (
                <li key={toInput(date)}>
                  <strong>
                    {showDate(
                      date,
                      {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                        ...(years[0] === years[1] ? {} : { year: 'numeric' }),
                      },
                      language,
                    )}
                  </strong>{' '}
                  {name || L('My day off', 'मेरी छुट्टी')}
                </li>
              ))}
              {hitCount > answer.hits.length ? (
                <li>
                  {L(
                    `and ${showNumber(hitCount - answer.hits.length)} more`,
                    `और ${showNumber(hitCount - answer.hits.length)}`,
                  )}
                </li>
              ) : null}
            </ul>
          ) : null}
          {typed.unread.length && answer ? (
            <p className="deadline-warning">
              {L(
                `${typed.unread.length === 1 ? '1 line' : `${typed.unread.length} lines`} in your days off could not be read, so this answer may be too early.`,
                `आपकी छुट्टियों की ${typed.unread.length} लाइन पढ़ी नहीं जा सकी, इसलिए यह जवाब बदल सकता है।`,
              )}
            </p>
          ) : null}

          {summary ? (
            <button
              type="button"
              className="btn btn-primary btn-block deadline-copy"
              onClick={() => void copy(summary, 'sum')}
            >
              {copied === 'sum' ? L('Copied', 'कॉपी हो गया') : L('Copy result', 'नतीजा कॉपी करें')}
            </button>
          ) : null}
        </aside>

        <section
          className="panel deadline-calendar"
          aria-label={L('Working week and holidays', 'काम का हफ़्ता और छुट्टियाँ')}
        >
          <div className="deadline-block">
            <label className="field">
              <span>{L('Working week', 'काम का हफ़्ता')}</span>
              <select
                className="text-input"
                value={preset?.id ?? 'own'}
                onChange={(event) => {
                  const next = WEEKS.find(({ id }) => id === event.target.value)
                  if (next) update({ week: next.week, saturdays: next.saturdays })
                }}
              >
                {WEEKS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {L(item.en, item.hi)}
                  </option>
                ))}
                {preset ? null : <option value="own">{L('My own week', 'मेरा अपना हफ़्ता')}</option>}
              </select>
            </label>
            <div className="deadline-week" role="group" aria-label={L('Days you work', 'जिन दिनों काम होता है')}>
              {weekdays.map((date, i) => (
                <button
                  key={i}
                  type="button"
                  className={week[i] === '1' ? 'chip chip-on' : 'chip'}
                  aria-pressed={week[i] === '1'}
                  aria-label={showDate(date, { weekday: 'long' }, language)}
                  onClick={() => update({ week: week.slice(0, i) + (week[i] === '1' ? '0' : '1') + week.slice(i + 1) })}
                >
                  {showDate(date, { weekday: 'short' }, language)}
                </button>
              ))}
            </div>
            {week[6] === '1' ? (
              <div className="deadline-saturdays">
                <span className="field-label" id="deadline-saturdays">
                  {L('Saturdays off in each month', 'हर महीने बंद रहने वाले शनिवार')}
                </span>
                <div className="deadline-week" role="group" aria-labelledby="deadline-saturdays">
                  {nth.map((name, i) => {
                    const free = saturdays.includes(String(i + 1))
                    return (
                      <button
                        key={name}
                        type="button"
                        className={free ? 'chip chip-on' : 'chip'}
                        aria-pressed={free}
                        onClick={() =>
                          update({
                            saturdays: [...'12345']
                              .filter((n) => (n === String(i + 1) ? !free : saturdays.includes(n)))
                              .join(''),
                          })
                        }
                      >
                        {name}
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : null}
          </div>

          <CountryHolidays calendar={calendar} update={update} years={years} />
          <OwnHolidays calendar={calendar} update={update} typed={typed} />

          <PresetBar
            toolId="deadline"
            title={L('My calendars', 'मेरे कैलेंडर')}
            example={L('Office, Pune', 'दफ़्तर, पुणे')}
            note={L(
              'Keeps the working week and the holidays, not the dates of the sum.',
              'काम का हफ़्ता और छुट्टियाँ सहेजता है, हिसाब की तारीख़ें नहीं।',
            )}
            fields={{
              week: [week, (value: string) => update({ week: value }), RULES.week],
              saturdays: [saturdays, (value: string) => update({ saturdays: value }), RULES.saturdays],
              list: [list, (value: string) => update({ list: value }), RULES.list],
              off: [off, (value: string[]) => update({ off: value }), RULES.off],
              own: [own, (value: string) => update({ own: value }), RULES.own],
              order: [
                order as string,
                (value: string) => update({ order: value as Calendar['order'] }),
                RULES.order as string[],
              ],
            }}
            onUse={(name) =>
              push({ label: L(`Using ${name}`, `${name} लागू हुआ`), undo: () => update({ ...calendar }) })
            }
          />
        </section>
      </PeekArea>

      <SendTo from="deadline" text={summary} />
    </ToolLayout>
  )
}
