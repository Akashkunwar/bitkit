import { Check, ChevronLeft, ChevronRight, Copy, Trash2 } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { DateField } from '../../components/DateField'
import { ToolLayout } from '../../components/ToolLayout'
import {
  calendarMarks,
  cleanStarts,
  CYCLE_LIMITS,
  LOST_TRACK,
  PERIOD_LIMITS,
  planCycle,
  startProblem,
  STARTS_KEY,
  type CyclePlan,
  type DayKind,
  type StartProblem,
} from '../../lib/cycle'
import { atMidnight, calendarCells, parseDate, toInput } from '../../lib/dates'
import { db, updatePref, watchPref } from '../../lib/db'
import { parseDecimal } from '../../lib/health'
import { useI18n } from '../../lib/i18n'
import { clearSettings, readSettings, writeSettings } from '../../lib/prefs'
import { useUndo } from '../../lib/undo'
import { useCopied } from '../../lib/useCopied'
import { dateLocale } from '../../lib/numberStyle'
import './cycle.css'

type Settings = { cycleDays: string; periodDays: string; remember: boolean }

const DEFAULTS: Settings = { cycleDays: '28', periodDays: '5', remember: false }

/** How far ahead the calendar can go. */
const CYCLES_AHEAD = 13

function readDays(text: string, limits: { min: number; max: number }): number | null {
  const value = parseDecimal(text)
  return value !== null && Number.isInteger(value) && value >= limits.min && value <= limits.max ? value : null
}

export default function CycleTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { push } = useUndo()
  const { copied, copy } = useCopied()
  const dateId = useId()
  const cycleId = useId()
  const periodId = useId()

  const today = useToday()
  const [starts, setStarts] = useState<string[]>([])
  const [settings, setSettings] = useState<Settings>(DEFAULTS)
  const [picked, setPicked] = useState('')
  const [problem, setProblem] = useState<StartProblem | null>(null)
  const [storeError, setStoreError] = useState(false)
  /** What the box shows while the browser is still saving or deleting. */
  const [ticked, setTicked] = useState<boolean | null>(null)
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))
  const { remember } = settings
  const keep = useRef(remember)
  keep.current = remember

  useEffect(() => {
    let live = true
    void readSettings('cycle', DEFAULTS)
      .then((stored) => live && setSettings(stored))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (!remember) return
    const stopDates = watchPref<unknown>(STARTS_KEY, [], (value) => {
      if (keep.current) setStarts(cleanStarts(value))
    })
    // Unticked in another tab: stop here too, or this tab would go on saving dates that no page shows.
    const stopSettings = watchPref<Settings | null>('tool-settings:cycle', null, (saved) => {
      if (!saved?.remember) setSettings((now) => ({ ...now, remember: false }))
    })
    return () => {
      stopDates()
      stopSettings()
    }
  }, [remember])

  /** Changes the list on screen, and the saved one too when the visitor asked to keep it. */
  const change = (edit: (list: string[]) => string[]) => {
    setStoreError(false)
    if (!keep.current) {
      setStarts((list) => cleanStarts(edit(list)))
      return
    }
    updatePref<unknown>(STARTS_KEY, [], (list) => cleanStarts(edit(cleanStarts(list)))).catch(() => setStoreError(true))
  }

  const add = (iso: string) => {
    setPicked(iso)
    // The Clear button of the date box sends an empty date, which is not a mistake.
    const found = iso ? startProblem(iso, starts, today) : null
    setProblem(found)
    if (found || !iso) return
    change((list) => [...list, iso])
    setPicked('')
  }

  const remove = (iso: string) => {
    change((list) => list.filter((item) => item !== iso))
    push({
      label: L(`Removed ${shortDate(iso)}`, `${shortDate(iso)} हटाई`),
      undo: () => change((list) => [...list, iso]),
    })
  }

  const set = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch }
    setSettings(next)
    if (next.remember) void writeSettings('cycle', next).catch(() => setStoreError(true))
  }

  const setRemember = async (on: boolean) => {
    setStoreError(false)
    setTicked(on)
    try {
      if (on) {
        const next = { ...settings, remember: true }
        await updatePref<unknown>(STARTS_KEY, [], (list) => cleanStarts([...cleanStarts(list), ...starts]))
        await writeSettings('cycle', next)
        setSettings(next)
      } else {
        // Stop following the saved list first, or emptying it would empty the screen too.
        setSettings({ ...settings, remember: false })
        await db.prefs.delete(STARTS_KEY)
        await clearSettings('cycle')
      }
    } catch {
      setStoreError(true)
    }
    setTicked(null)
  }

  const removeAll = () => {
    const before = starts
    change(() => [])
    push({
      label: L('Removed every date', 'सभी तारीख़ें हटाईं'),
      undo: () => change((list) => [...list, ...before]),
    })
  }

  const cycleDays = readDays(settings.cycleDays, CYCLE_LIMITS)
  const periodDays = readDays(settings.periodDays, PERIOD_LIMITS)
  const enoughDates = useMemo(() => (planCycle(starts, 28, 5, today)?.length.from ?? 0) > 0, [starts, today])
  const usable = periodDays !== null && (cycleDays !== null || enoughDates)
  const plan = useMemo(
    () => (usable ? planCycle(starts, cycleDays ?? 28, periodDays ?? 5, today, CYCLES_AHEAD) : null),
    [usable, starts, cycleDays, periodDays, today],
  )
  const marks = useMemo(() => calendarMarks(starts, plan, periodDays ?? 5), [starts, plan, periodDays])

  const locale = dateLocale(language)
  const short = (date: Date) => date.toLocaleDateString(locale, { day: 'numeric', month: 'short' })
  const long = (date: Date) =>
    date.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
  const shortDate = (iso: string) => {
    const date = parseDate(iso)
    return date ? date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) : iso
  }
  const days = (count: number) => L(`${count} ${count === 1 ? 'day' : 'days'}`, `${count} दिन`)

  const PROBLEMS: Record<StartProblem, string> = {
    invalid: L('Choose a date from the calendar.', 'कैलेंडर से तारीख़ चुनें।'),
    future: L(
      'That date has not come yet. Choose today or an earlier day.',
      'यह तारीख़ अभी आई नहीं है। आज या पहले का दिन चुनें।',
    ),
    old: L(
      'That is more than five years ago. Recent dates give a better estimate.',
      'यह पाँच साल से भी पुरानी है। हाल की तारीख़ों से बेहतर अनुमान मिलता है।',
    ),
    same: L('That date is already in the list.', 'यह तारीख़ सूची में पहले से है।'),
    close: L(
      'That is within 10 days of another date in the list. Add only the first day of each period.',
      'यह सूची की किसी और तारीख़ के 10 दिन के भीतर है। हर पीरियड का सिर्फ़ पहला दिन जोड़ें।',
    ),
  }

  const summary = (current: CyclePlan) =>
    [
      L('Estimated dates, not birth control', 'अनुमानित तारीख़ें, गर्भनिरोध के लिए नहीं'),
      ...current.cycles
        .slice(0, 6)
        .map((cycle) =>
          L(
            `Period ${long(cycle.start)} · fertile ${short(cycle.fertileFrom)} to ${short(cycle.ovulation)} · ovulation ${short(cycle.ovulation)}`,
            `पीरियड ${long(cycle.start)} · उपजाऊ ${short(cycle.fertileFrom)} से ${short(cycle.ovulation)} · ओव्यूलेशन ${short(cycle.ovulation)}`,
          ),
        ),
    ].join('\n')

  return (
    <ToolLayout
      title="Period calculator"
      lede="See when your next period, ovulation and fertile days are likely. An estimate, not birth control."
    >
      <div className="cycle-tool">
        <div className="split daily-split">
          <section className="panel">
            <div className="field">
              <span id={dateId}>
                {starts.length
                  ? L('Add the first day of another period', 'एक और पीरियड का पहला दिन जोड़ें')
                  : L('First day of your last period', 'पिछले पीरियड का पहला दिन')}
              </span>
              <DateField labelId={dateId} value={picked} onChange={add} />
              {problem ? (
                <span className="cycle-error" role="alert">
                  {PROBLEMS[problem]}
                </span>
              ) : (
                <span className="hint">
                  {L(
                    'Add earlier ones too if you know them. With two or more, your own average is used.',
                    'पुरानी तारीख़ें याद हों तो वे भी जोड़ें। दो या ज़्यादा होने पर आपका अपना औसत लिया जाता है।',
                  )}
                </span>
              )}
            </div>

            {starts.length ? (
              <div className="cycle-log">
                <div className="cycle-log-head">
                  <h2>{L('Your dates', 'आपकी तारीख़ें')}</h2>
                  {starts.length > 1 ? (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={removeAll}>
                      {L('Remove all', 'सब हटाएँ')}
                    </button>
                  ) : null}
                </div>
                <ul>
                  {[...starts].reverse().map((iso) => (
                    <li key={iso}>
                      <span>{shortDate(iso)}</span>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={L(`Remove ${shortDate(iso)}`, `${shortDate(iso)} हटाएँ`)}
                        onClick={() => remove(iso)}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="cycle-lengths">
              {enoughDates ? null : (
                <div className="field">
                  <label className="field-label" htmlFor={cycleId}>
                    {L('Days from one period to the next', 'एक पीरियड से अगले तक के दिन')}
                  </label>
                  <input
                    id={cycleId}
                    className="text-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={settings.cycleDays}
                    aria-invalid={cycleDays === null || undefined}
                    aria-describedby={`${cycleId}-note`}
                    onChange={(event) => set({ cycleDays: event.target.value })}
                  />
                  <span className={cycleDays === null ? 'cycle-error' : 'hint'} id={`${cycleId}-note`}>
                    {cycleDays === null
                      ? L('Enter a whole number from 20 to 60.', '20 से 60 के बीच पूरा अंक भरें।')
                      : L(
                          'Count from first day to first day. 28 is common.',
                          'पहले दिन से अगले पहले दिन तक गिनें। 28 आम है।',
                        )}
                  </span>
                </div>
              )}
              <div className="field">
                <label className="field-label" htmlFor={periodId}>
                  {L('Days your period lasts', 'पीरियड कितने दिन चलता है')}
                </label>
                <input
                  id={periodId}
                  className="text-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={settings.periodDays}
                  aria-invalid={periodDays === null || undefined}
                  aria-describedby={periodDays === null ? `${periodId}-note` : undefined}
                  onChange={(event) => set({ periodDays: event.target.value })}
                />
                {periodDays === null ? (
                  <span className="cycle-error" id={`${periodId}-note`} role="alert">
                    {L('Enter a whole number from 1 to 10.', '1 से 10 के बीच पूरा अंक भरें।')}
                  </span>
                ) : null}
              </div>
            </div>

            <label className="cycle-keep">
              <input
                type="checkbox"
                checked={ticked ?? remember}
                onChange={(event) => void setRemember(event.target.checked)}
              />
              <span>
                <strong>{L('Remember my dates in this browser', 'मेरी तारीख़ें इस ब्राउज़र में याद रखें')}</strong>
                <span className="hint">
                  {remember
                    ? L(
                        'Kept on this device only. Anyone who uses this browser can open them. A backup file holds them only if you give it a password or choose to put them in. Untick to delete them.',
                        'सिर्फ़ इसी डिवाइस पर रखी हैं। इस ब्राउज़र को चलाने वाला इन्हें देख सकता है। बैकअप फ़ाइल में ये तभी जाती हैं जब आप उस पर पासवर्ड लगाएँ या इन्हें रखना चुनें। मिटाने के लिए टिक हटाएँ।',
                      )
                    : L(
                        'Your dates go when you close this page, unless you tick this. Leave it off on a shared device.',
                        'टिक न करने पर पेज बंद करते ही तारीख़ें मिट जाती हैं। साझा डिवाइस पर इसे बंद रखें।',
                      )}
                </span>
              </span>
            </label>
            {storeError ? (
              <p className="status-bad" role="alert">
                {L(
                  'This browser would not save the change. Private windows and full storage can cause that.',
                  'यह ब्राउज़र बदलाव सहेज नहीं पाया। प्राइवेट विंडो या भरी स्टोरेज से ऐसा हो सकता है।',
                )}
              </p>
            ) : null}
          </section>

          <section className="panel cycle-answer" aria-live="polite">
            {plan ? (
              <Answer plan={plan} today={today} L={L} long={long} short={short} days={days} />
            ) : (
              <p className="cycle-empty">
                {starts.length
                  ? L('Correct the marked box to see your dates.', 'तारीख़ें देखने के लिए निशान वाला खाना ठीक करें।')
                  : L(
                      'Choose the first day of your last period to see your next dates.',
                      'अगली तारीख़ें देखने के लिए पिछले पीरियड का पहला दिन चुनें।',
                    )}
              </p>
            )}
            <p className="cycle-caution">
              <strong>{L('This is an estimate, not birth control.', 'यह अनुमान है, गर्भनिरोध नहीं।')}</strong>{' '}
              {L(
                'You can get pregnant on days it does not mark. Stress, illness, breastfeeding, some medicines and hormonal birth control all move these dates.',
                'जिन दिनों पर निशान नहीं है उनमें भी गर्भ ठहर सकता है। तनाव, बीमारी, स्तनपान, कुछ दवाएँ और हार्मोन वाली गोलियाँ इन तारीख़ों को बदल देती हैं।',
              )}
            </p>
          </section>
        </div>

        {plan ? (
          <div className="cycle-lower">
            <Calendar month={month} onMonth={setMonth} marks={marks} plan={plan} today={today} locale={locale} L={L} />
            <section className="panel">
              <div className="cycle-log-head">
                <h2>{L('Next six cycles', 'अगले छह चक्र')}</h2>
                <button type="button" className="btn btn-sm" onClick={() => void copy(summary(plan))}>
                  {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                  {copied ? L('Copied', 'कॉपी हो गया') : L('Copy the dates', 'तारीख़ें कॉपी करें')}
                </button>
              </div>
              <table className="cycle-table">
                <thead>
                  <tr>
                    <th scope="col">{L('Fertile days', 'उपजाऊ दिन')}</th>
                    <th scope="col">{L('Ovulation', 'ओव्यूलेशन')}</th>
                    <th scope="col">{L('Period', 'पीरियड')}</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.cycles.slice(0, 6).map((cycle) => (
                    <tr key={toInput(cycle.start)}>
                      <td data-past={cycle.ovulation < today || undefined}>
                        {short(cycle.fertileFrom)} – {short(cycle.ovulation)}
                      </td>
                      <td data-past={cycle.ovulation < today || undefined}>{short(cycle.ovulation)}</td>
                      <td data-past={cycle.end < today || undefined}>
                        {short(cycle.start)} – {short(cycle.end)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="hint">
                {L(
                  'Ovulation is taken as 14 days before the next period, and the fertile days as the five before it and the day itself. Dates further ahead are less sure.',
                  'ओव्यूलेशन अगले पीरियड से 14 दिन पहले माना गया है, और उपजाऊ दिन उससे पहले के पाँच दिन और वह दिन। आगे की तारीख़ें कम पक्की होती हैं।',
                )}
              </p>
            </section>
          </div>
        ) : null}

        <p className="hint">
          {L(
            'See a doctor if your periods come less than 21 or more than 35 days apart, last over 7 days, stop, or are very heavy or painful.',
            'पीरियड 21 दिन से कम या 35 दिन से ज़्यादा अंतर पर आएँ, 7 दिन से ज़्यादा चलें, रुक जाएँ, या बहुत ज़्यादा या दर्दनाक हों तो डॉक्टर से मिलें।',
          )}{' '}
          <Link to="/health?mode=due">
            {L('Pregnant? Work out your due date.', 'गर्भवती हैं? डिलीवरी की तारीख़ निकालें।')}
          </Link>
        </p>
      </div>
    </ToolLayout>
  )
}

/** Today at midnight, moving on by itself when a page stays open overnight. */
function useToday(): Date {
  const [today, setToday] = useState(() => atMidnight(new Date()))
  const shown = useRef(today)
  useEffect(() => {
    const check = () => {
      const now = atMidnight(new Date())
      if (now.getTime() === shown.current.getTime()) return
      shown.current = now
      setToday(now)
    }
    const timer = window.setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return today
}

type Words = (en: string, hi: string) => string

type AnswerProps = {
  plan: CyclePlan
  today: Date
  L: Words
  long: (date: Date) => string
  short: (date: Date) => string
  days: (count: number) => string
}

function Answer({ plan, today, L, long, short, days }: AnswerProps) {
  const { late, length, range } = plan
  const [cycle] = plan.cycles
  const fertile = plan.cycles.find((item) => item.ovulation >= today) ?? cycle
  const fertileNow = today >= fertile.fertileFrom && today <= fertile.ovulation
  const lost = late > LOST_TRACK

  return (
    <>
      <span className="field-label">
        {late > 0 && !lost ? L('Period expected', 'पीरियड की संभावना') : L('Next period', 'अगला पीरियड')}
      </span>
      <div className="big-answer">
        <strong>{long(cycle.start)}</strong>
      </div>
      <p>
        {lost
          ? L(
              `Your last date is ${days(plan.day - 1)} ago, so this is a rough guess. Add any periods since then for a better one.`,
              `आपकी आखिरी तारीख़ ${days(plan.day - 1)} पहले की है, इसलिए यह मोटा अंदाज़ा है। उसके बाद के पीरियड जोड़ें।`,
            )
          : late > 0
            ? L(
                `That was ${days(late)} ago. Periods often move by a few days. Add it when it starts and the dates below will move too. If you could be pregnant, a home test can tell you.`,
                `यह ${days(late)} पहले था। पीरियड में कुछ दिन का फ़र्क आम है। शुरू होने पर जोड़ें, तो नीचे की तारीख़ें भी बदल जाएँगी। गर्भ ठहरने की संभावना हो तो घर पर जाँच कर सकती हैं।`,
              )
            : late === 0
              ? L('That is today.', 'यह आज है।')
              : L(
                  `In ${days(-late)}. Today is day ${plan.day} of your cycle.`,
                  `${days(-late)} बाद। आज चक्र का ${plan.day}वाँ दिन है।`,
                )}
      </p>
      {range && late < 0 ? (
        <p>
          {L(
            `Your cycles vary, so it could come any time from ${short(range.from)} to ${short(range.to)}.`,
            `आपके चक्र बदलते रहते हैं, इसलिए यह ${short(range.from)} से ${short(range.to)} के बीच कभी भी आ सकता है।`,
          )}
        </p>
      ) : null}
      <dl className="cycle-facts">
        <div>
          <dt>{L('Fertile days', 'उपजाऊ दिन')}</dt>
          <dd>
            {short(fertile.fertileFrom)} – {short(fertile.ovulation)}
            {fertileNow ? <em>{L('now', 'अभी')}</em> : null}
          </dd>
        </div>
        <div>
          <dt>{L('Ovulation', 'ओव्यूलेशन')}</dt>
          <dd>{short(fertile.ovulation)}</dd>
        </div>
        <div>
          <dt>{L('Cycle length', 'चक्र की लंबाई')}</dt>
          <dd>
            {days(length.days)}
            {length.from > 1 && length.longest > length.shortest ? (
              <small>
                {length.shortest}–{length.longest}
              </small>
            ) : null}
          </dd>
        </div>
      </dl>
      {length.from ? (
        <p className="hint">
          {L(
            `Average of your last ${length.from === 1 ? 'cycle' : `${length.from} cycles`}.`,
            `आपके पिछले ${length.from} चक्र का औसत।`,
          )}
          {length.skipped
            ? ` ${L('Gaps over 60 days were left out, because a period was probably not written down.', '60 दिन से लंबे अंतर छोड़ दिए गए, क्योंकि शायद कोई पीरियड लिखा नहीं गया।')}`
            : ''}
        </p>
      ) : null}
    </>
  )
}

type CalendarProps = {
  month: Date
  onMonth: (month: Date) => void
  marks: Map<string, DayKind>
  plan: CyclePlan
  today: Date
  locale: string | undefined
  L: Words
}

function Calendar({ month, onMonth, marks, plan, today, locale, L }: CalendarProps) {
  const titleId = useId()
  const names: Record<DayKind, string> = {
    logged: L('Your period', 'आपका पीरियड'),
    period: L('Period expected', 'पीरियड की संभावना'),
    fertile: L('Fertile day', 'उपजाऊ दिन'),
    ovulation: L('Ovulation expected', 'ओव्यूलेशन की संभावना'),
  }
  const cells = calendarCells(month.getFullYear(), month.getMonth())
  const weeks = Array.from({ length: 6 }, (_, week) => cells.slice(week * 7, week * 7 + 7)).filter((week) =>
    week.some((cell) => cell.inMonth),
  )
  const last = plan.cycles[plan.cycles.length - 1].start
  const move = (by: number) => onMonth(new Date(month.getFullYear(), month.getMonth() + by, 1))
  const atEnd = month.getFullYear() === last.getFullYear() && month.getMonth() >= last.getMonth()
  const iso = toInput(today)

  return (
    <section className="panel cycle-calendar" aria-labelledby={titleId}>
      <div className="cycle-month">
        <button
          type="button"
          className="icon-btn"
          aria-label={L('Previous month', 'पिछला महीना')}
          onClick={() => move(-1)}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <h2 id={titleId} aria-live="polite">
          {month.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}
        </h2>
        <button
          type="button"
          className="icon-btn"
          aria-label={L('Next month', 'अगला महीना')}
          disabled={atEnd}
          onClick={() => move(1)}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
      <table className="cycle-days" aria-labelledby={titleId}>
        <thead>
          <tr>
            {weeks[0].map((cell) => {
              const day = parseDate(cell.iso)!
              return (
                <th key={cell.iso} scope="col" abbr={day.toLocaleDateString(locale, { weekday: 'long' })}>
                  {day.toLocaleDateString(locale, { weekday: 'narrow' })}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0].iso}>
              {week.map((cell) => {
                const kind = cell.inMonth ? marks.get(cell.iso) : undefined
                return (
                  <td key={cell.iso}>
                    {cell.inMonth ? (
                      <span className="cycle-day" data-kind={kind} aria-current={cell.iso === iso ? 'date' : undefined}>
                        {Number(cell.iso.slice(8))}
                        {kind ? <span className="visually-hidden">, {names[kind]}</span> : null}
                      </span>
                    ) : null}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="cycle-key" aria-label={L('What the marks mean', 'निशानों का मतलब')}>
        {(Object.keys(names) as DayKind[]).map((kind) => (
          <li key={kind}>
            <span className="cycle-day" data-kind={kind} aria-hidden="true" />
            {names[kind]}
          </li>
        ))}
      </ul>
    </section>
  )
}
