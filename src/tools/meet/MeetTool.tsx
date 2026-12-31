import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarPlus, Check, Copy, Link2, X } from 'lucide-react'
import { DateField } from '../../components/DateField'
import { ErrorText } from '../../components/ErrorText'
import { SendTo } from '../../components/SendTo'
import { ToolLayout } from '../../components/ToolLayout'
import { parseDate, toInput } from '../../lib/dates'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { icsEvent } from '../../lib/links'
import {
  buildGrid,
  dayIn,
  dayTimes,
  dayWords,
  DEFAULT_WINDOW,
  findOverlaps,
  fitOf,
  formatTime,
  isPerson,
  localZone,
  MOST_PEOPLE,
  overlapIn,
  peopleFromRows,
  peopleToRows,
  suggestTimes,
  type Fit,
  type Person,
} from '../../lib/meeting'
import { placeForZone, type Place } from '../../lib/places'
import { useToolSettings, type SettingRules } from '../../lib/prefs'
import { dismissShareArrival, sharedValues, shareLinkFor, useShareArrival, useShareLink } from '../../lib/shareLink'
import { useCopied } from '../../lib/useCopied'
import { useRemoval } from '../../lib/useRemoval'
import { usableZone } from '../../lib/zones'
import { HourGrid } from './HourGrid'
import { PlacePicker } from './PlacePicker'
import { dateLocale } from '../../lib/numberStyle'
import './meet.css'

const HOUR_MS = 3_600_000
const LENGTHS = [15, 30, 45, 60, 90, 120, 180]
/** Working hours in half-hour steps. */
const STARTS = Array.from({ length: 48 }, (_, i) => i / 2)
const ENDS = Array.from({ length: 48 }, (_, i) => (i + 1) / 2)

type Settings = { people: Person[]; reference: string; minutes: number }
/** What a link brought along. The visitor's own list is left alone until they say otherwise. */
type Guest = { people: Person[]; reference: string }

const RULES: SettingRules<Settings> = {
  people: (people) => people.length > 0 && people.length <= MOST_PEOPLE && people.every(isPerson),
  reference: (zone) => usableZone(zone) !== null,
  minutes: LENGTHS,
}

const today = () => toInput(new Date())
const hourText = (hour: number) => formatTime(Math.floor(hour), (hour % 1) * 60)

function firstPeople(): Person[] {
  const zones = [...new Set([localZone(), 'Europe/London', 'America/New_York'])]
  return zones.map((zone) => ({ name: '', zone, ...DEFAULT_WINDOW }))
}

export default function MeetTool() {
  const takeOut = useRemoval()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const locale = dateLocale(language)
  const { copied, copy } = useCopied(1600)

  const [defaults] = useState<Settings>(() => ({ people: firstPeople(), reference: localZone(), minutes: 60 }))
  const { settings, update, preview } = useToolSettings<Settings>('meet', defaults, RULES)
  const [guest, setGuest] = useState<Guest | null>(null)
  const { people, reference: wanted } = guest ?? settings
  const { minutes } = settings
  const [day, setDay] = useState(today)
  const [title, setTitle] = useState('')
  /** A time on the reference clock, or empty to go with the best one. */
  const [picked, setPicked] = useState('')
  const [failed, setFailed] = useState(false)
  const [link, setLink] = useState('')

  const change = (patch: Partial<Guest>) => (guest ? setGuest({ ...guest, ...patch }) : update(patch))
  // An Undo comes some presses later and has to start from the list as it is by then.
  const latest = useRef({ people, change })
  latest.current = { people, change }
  const setPeople = (next: (current: Person[]) => Person[]) =>
    latest.current.change({ people: next(latest.current.people) })

  const home = localZone()
  const zones = useMemo(() => [...new Set([...people.map((person) => person.zone), home])], [people, home])
  const reference = zones.includes(wanted) ? wanted : zones[0]
  const nameOf = (person: Person) => person.name.trim() || placeForZone(person.zone, language)

  const date = useMemo(() => parseDate(day) ?? new Date(), [day])
  const rows = useMemo(
    () =>
      buildGrid(
        people.map((person) => ({ ...person, name: person.name.trim() || placeForZone(person.zone, language) })),
        reference,
        date,
      ),
    [people, reference, date, language],
  )
  const columns = useMemo(() => buildGrid([reference], reference, date)[0].hours, [reference, date])
  const times = useMemo(() => dayTimes(reference, date), [reference, date])
  const best = useMemo(() => findOverlaps(rows)[0], [rows])
  const suggestions = useMemo(() => suggestTimes(rows, minutes), [rows, minutes])

  const start = times.find((time) => time.key === picked)?.start ?? suggestions[0]?.start ?? times[0].start
  const chosen = times.find((time) => time.start === start) ?? times[0]
  const meeting = { start, end: start + minutes * 60_000 }
  const fits = rows.map((row) => fitOf(start, minutes, row))
  const outside = fits.filter((fit) => fit.outside > 0).length

  useShareLink({
    people: [
      peopleToRows(people),
      (found) => {
        const usable = peopleFromRows(found)
        if (usable) setGuest((now) => ({ reference: now?.reference ?? usable[0].zone, people: usable }))
      },
      (found) => peopleFromRows(found) !== null,
    ],
    reference: [
      reference,
      (zone) => setGuest((now) => ({ people: now?.people ?? settings.people, reference: zone })),
      (zone) => usableZone(zone) !== null,
    ],
    day: [day, setDay, (value) => parseDate(value) !== null],
    start: [chosen.key, setPicked],
    minutes: [minutes, (value) => preview({ minutes: value }), LENGTHS],
    title: [title, setTitle, (value) => value.length <= 120],
  })

  // The note above the plan says more than the usual one about links.
  const arrival = useShareArrival()
  useEffect(() => {
    if (guest && arrival?.state === 'opened') dismissShareArrival()
  }, [guest, arrival])

  // Made ahead of the press, because Safari only copies what is ready at that moment.
  const shared = JSON.stringify([people, reference, day, chosen.key, minutes, title])
  useEffect(() => {
    let live = true
    void shareLinkFor(sharedValues(), window.location.href).then((made) => live && setLink(made))
    return () => {
      live = false
    }
  }, [shared])

  const duration = (value: number) => {
    const hours = Math.floor(value / 60)
    const rest = value % 60
    return [
      hours ? L(`${hours} hour${hours === 1 ? '' : 's'}`, `${hours} ${hours === 1 ? 'घंटा' : 'घंटे'}`) : '',
      rest ? L(`${rest} minutes`, `${rest} मिनट`) : '',
    ]
      .filter(Boolean)
      .join(' ')
  }
  const weekday = (zone: string) => {
    const [y, m, d] = dayIn(start, zone).split('-').map(Number)
    return new Date(y, m - 1, d).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })
  }
  const dayNote = (shift: number) => (shift ? ` (${dayWords(shift, language)})` : '')
  const fitText = ({ outside: off, side }: Fit) =>
    !side
      ? L('Within working hours', 'काम के समय में')
      : side === 'before'
        ? L(`Starts ${duration(off)} before work`, `काम से ${duration(off)} पहले शुरू`)
        : L(`Ends ${duration(off)} after work`, `काम के ${duration(off)} बाद ख़त्म`)

  const longDay = date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const referenceName = placeForZone(reference, language)
  const span = overlapIn(meeting, reference, reference).text

  const nearest = suggestions[0] ? overlapIn(suggestions[0], reference, reference).text : span
  // Everyone can be at work together for less time than the meeting takes.
  const fitting = suggestions.filter((option) => option.fits.every((fit) => !fit.outside)).length
  const headline = !best
    ? L(
        `No hour is inside everyone’s working hours. The closest is ${nearest} in ${referenceName}.`,
        `ऐसा कोई समय नहीं जो सबके काम के घंटों में हो। सबसे पास ${referenceName} का ${nearest} है।`,
      )
    : !fitting
      ? L(
          `Everyone is at work together only ${overlapIn(best, reference, reference).text} in ${referenceName}. That is too short for ${duration(minutes)}, so the closest is ${nearest}.`,
          `${referenceName} के ${overlapIn(best, reference, reference).text} में ही सब साथ काम पर हैं। ${duration(minutes)} के लिए यह कम है, इसलिए सबसे पास ${nearest} है।`,
        )
      : L(
          `Everyone is at work ${overlapIn(best, reference, reference).text} in ${referenceName}, ${duration(best.minutes)} in all.`,
          `${referenceName} के ${overlapIn(best, reference, reference).text} में सब काम पर हैं, कुल ${duration(best.minutes)}।`,
        )

  const lines = rows.map((row, index) => {
    const local = overlapIn(meeting, row.zone, reference)
    const note = fits[index].side ? L(`, outside working hours`, `, काम के घंटों से बाहर`) : ''
    return `${row.label}: ${local.text}${dayNote(local.dayShift)}${note}`
  })
  const summary = `${title.trim() || L('Meeting', 'मीटिंग')}\n${longDay}, ${span} (${referenceName}, ${duration(minutes)})\n${lines.join('\n')}`

  const put = (text: string, key: string) => {
    setFailed(false)
    void copy(text, key).then((ok) => setFailed(!ok))
  }

  const saveCalendar = () => {
    const event = icsEvent({
      title: title.trim() || L('Meeting', 'मीटिंग'),
      start: new Date(meeting.start).toISOString(),
      end: new Date(meeting.end).toISOString(),
      description: lines.join('\n'),
    })
    void downloadNamed(new Blob([event], { type: 'text/calendar' }), `meeting-${day}.ics`)
  }

  const changeReference = (zone: string) => {
    // The same moment on another clock can be on another date.
    const nextDay = dayIn(start, zone)
    if (picked) {
      const same = dayTimes(zone, parseDate(nextDay) ?? date).find((time) => time.start === start)
      setPicked(same?.key ?? '')
      setDay(nextDay)
    }
    change({ reference: zone })
  }

  const add = (place: Place) => {
    // A city that gives its name to the zone needs none of its own, and then follows the language.
    const name = place.name === placeForZone(place.zone, language) ? '' : place.name
    setPeople((now) => [...now, { name, zone: place.zone, ...DEFAULT_WINDOW }])
  }
  const edit = (index: number, patch: Partial<Person>) =>
    setPeople((now) => now.map((person, at) => (at === index ? { ...person, ...patch } : person)))
  const setHours = (index: number, patch: { start?: number; end?: number }) => {
    const { start: from, end: to } = { ...people[index], ...patch }
    // Equal hours would mean no working day at all, so the other end moves along.
    if (from !== to) return edit(index, patch)
    edit(index, patch.start === undefined ? { end: to, start: to - 0.5 } : { start: from, end: from + 0.5 })
  }

  const backToOwn = () => {
    setGuest(null)
    setPicked('')
    setTitle('')
  }

  const mark = (key: string, icon: typeof Copy) => {
    const Icon = copied === key ? Check : icon
    return <Icon size={16} aria-hidden="true" />
  }

  return (
    <ToolLayout
      title="Meeting planner"
      lede="Find a time that suits people in different cities, then send a link or add it to your calendar."
    >
      {guest ? (
        <div className="banner meet-guest">
          <p>
            {L(
              'These places came with a link. Your own list is kept as it was.',
              'ये जगहें लिंक के साथ आई हैं। आपकी अपनी सूची वैसी ही है।',
            )}
          </p>
          <div className="row">
            <button
              type="button"
              className="btn"
              onClick={() => {
                update(guest)
                setGuest(null)
              }}
            >
              {L('Save these as my list', 'इन्हें मेरी सूची बनाएँ')}
            </button>
            <button type="button" className="btn" onClick={backToOwn}>
              {L('Back to my list', 'मेरी सूची पर लौटें')}
            </button>
          </div>
        </div>
      ) : null}

      <div className="split meet-split">
        <section className="panel" aria-labelledby="meet-answer">
          <h2 id="meet-answer" className="meet-heading">
            {L('Meeting time', 'मीटिंग का समय')}
          </h2>
          <p role="status" className={fitting ? 'status-ok' : 'meet-near'}>
            {headline}
          </p>

          <p className="meet-time">
            <strong>{span}</strong>
            <span>
              {longDay}, {referenceName}
            </span>
          </p>
          {people.some((person) => person.zone === home) ? null : (
            <p>
              {L('For you', 'आपके लिए')} ({placeForZone(home, language)}):{' '}
              <strong>{overlapIn(meeting, home, reference).text}</strong>
              {dayNote(overlapIn(meeting, home, reference).dayShift)}
            </p>
          )}
          <ul className="meet-local">
            {rows.map((row, index) => (
              <li key={index}>
                <span className="meet-who">{row.label}</span>
                <span className="meet-when">
                  {overlapIn(meeting, row.zone, reference).text}
                  {dayIn(start, row.zone) === day ? null : <small>{weekday(row.zone)}</small>}
                </span>
                <span className="meet-fit" data-out={!!fits[index].side || undefined}>
                  {fitText(fits[index])}
                </span>
              </li>
            ))}
          </ul>

          {suggestions.length > 1 ? (
            <div className="field">
              <span id="meet-others">
                {fitting === suggestions.length
                  ? L('Times that work', 'ठीक रहने वाले समय')
                  : fitting
                    ? L('Best times', 'सबसे अच्छे समय')
                    : L('Closest times', 'सबसे पास के समय')}
              </span>
              <div className="row" role="group" aria-labelledby="meet-others">
                {suggestions.map((option) => {
                  const key = times.find((time) => time.start === option.start)?.key ?? ''
                  const late = option.fits.filter((fit) => fit.outside > 0).length
                  return (
                    <button
                      key={option.start}
                      type="button"
                      className="btn meet-option"
                      aria-pressed={option.start === start}
                      onClick={() => setPicked(key)}
                    >
                      {overlapIn(option, reference, reference).text}
                      <small>
                        {late
                          ? L(
                              `${late} ${late === 1 ? 'person' : 'people'} off work`,
                              `${late} ${late === 1 ? 'व्यक्ति' : 'लोग'} काम पर नहीं`,
                            )
                          : L('suits everyone', 'सबके लिए ठीक')}
                      </small>
                    </button>
                  )
                })}
              </div>
            </div>
          ) : null}

          <div className="meet-fields">
            <div className="field">
              <span id="meet-date">{L('Date', 'तारीख')}</span>
              {/* Zones need a date to work out clock changes, so clearing it goes back to today. */}
              <DateField labelId="meet-date" value={day} onChange={(value) => setDay(value || today())} />
            </div>
            <label className="field">
              <span>{L('Starts at', 'शुरू')}</span>
              <select className="text-input" value={chosen.key} onChange={(event) => setPicked(event.target.value)}>
                {times
                  .filter((time) => time.minute % 30 === 0 || time.key === chosen.key)
                  .map((time) => (
                    <option key={time.key} value={time.key}>
                      {formatTime(time.hour, time.minute)}
                      {time.again ? L(' (after the clocks go back)', ' (घड़ी पीछे होने के बाद)') : ''}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              <span>{L('Length', 'अवधि')}</span>
              <select
                className="text-input"
                value={minutes}
                onChange={(event) => update({ minutes: Number(event.target.value) })}
              >
                {LENGTHS.map((value) => (
                  <option key={value} value={value}>
                    {duration(value)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{L('Show times in', 'समय किसके हिसाब से')}</span>
              <select
                className="text-input"
                value={reference}
                onChange={(event) => changeReference(event.target.value)}
              >
                {zones.map((zone) => (
                  <option key={zone} value={zone}>
                    {placeForZone(zone, language)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            <span>{L('Name of the meeting (optional)', 'मीटिंग का नाम (चाहें तो)')}</span>
            <input
              className="text-input"
              value={title}
              maxLength={120}
              placeholder={L('Weekly call', 'साप्ताहिक कॉल')}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>

          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => put(summary, 'sum')}>
              {mark('sum', Copy)}
              {copied === 'sum' ? L('Copied', 'कॉपी हो गया') : L('Copy times', 'समय कॉपी करें')}
            </button>
            <button type="button" className="btn" disabled={!link} onClick={() => put(link, 'link')}>
              {mark('link', Link2)}
              {copied === 'link' ? L('Copied', 'कॉपी हो गया') : L('Copy link', 'लिंक कॉपी करें')}
            </button>
            <button type="button" className="btn" onClick={saveCalendar}>
              <CalendarPlus size={16} aria-hidden="true" />
              {L('Calendar file (.ics)', 'कैलेंडर फ़ाइल (.ics)')}
            </button>
          </div>
          <ErrorText>
            {failed ? L('This browser did not allow copying.', 'इस ब्राउज़र ने कॉपी नहीं करने दिया।') : null}
          </ErrorText>
          <p className="hint">
            {L(
              'The link opens the same places, date and time. The names in it can be read by anyone who has it.',
              'लिंक से यही जगहें, तारीख और समय खुलेंगे। जिसके पास लिंक हो, वह इसमें लिखे नाम पढ़ सकता है।',
            )}
          </p>
          <SendTo from="meet" text={summary} />
        </section>

        <section className="panel" aria-labelledby="meet-people">
          <h2 id="meet-people" className="meet-heading">
            {L('Who is joining', 'कौन जुड़ रहा है')}
          </h2>
          <ul className="meet-people">
            {people.map((person, index) => {
              const name = nameOf(person)
              const place = placeForZone(person.zone, language)
              return (
                <li key={index}>
                  <input
                    className="text-input"
                    value={person.name}
                    maxLength={60}
                    placeholder={place}
                    aria-label={L(`Name for ${name}`, `${name} के लिए नाम`)}
                    onChange={(event) => edit(index, { name: event.target.value })}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={people.length === 1}
                    aria-label={L(`Remove ${name}`, `${name} को हटाएँ`)}
                    title={L(`Remove ${name}`, `${name} को हटाएँ`)}
                    onClick={() =>
                      takeOut(
                        people,
                        setPeople,
                        people.filter((_, at) => at !== index),
                        { name },
                      )
                    }
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                  <div className="meet-hours">
                    <span className="hint">
                      {place}, {rows[index].offsetLabel}
                      {person.end <= person.start ? L(', overnight', ', रात भर') : ''}
                    </span>
                    <select
                      className="text-input"
                      value={person.start}
                      aria-label={L(`${name}: work starts`, `${name}: काम शुरू`)}
                      onChange={(event) => setHours(index, { start: Number(event.target.value) })}
                    >
                      {STARTS.map((hour) => (
                        <option key={hour} value={hour}>
                          {hourText(hour)}
                        </option>
                      ))}
                    </select>
                    <span aria-hidden="true">–</span>
                    <select
                      className="text-input"
                      value={person.end}
                      aria-label={L(`${name}: work ends`, `${name}: काम ख़त्म`)}
                      onChange={(event) => setHours(index, { end: Number(event.target.value) })}
                    >
                      {ENDS.map((hour) => (
                        <option key={hour} value={hour}>
                          {hourText(hour)}
                        </option>
                      ))}
                    </select>
                  </div>
                </li>
              )
            })}
          </ul>
          {people.length < MOST_PEOPLE ? (
            <PlacePicker day={date} onPick={add} />
          ) : (
            <p className="hint">{L(`${MOST_PEOPLE} is the most.`, `ज़्यादा से ज़्यादा ${MOST_PEOPLE}।`)}</p>
          )}
          <p className="hint">
            {guest
              ? L('Changes here are not saved.', 'यहाँ के बदलाव सहेजे नहीं जाते।')
              : L(
                  'Your list and hours are kept in this browser for next time.',
                  'आपकी सूची और घंटे अगली बार के लिए इसी ब्राउज़र में रहते हैं।',
                )}
          </p>
        </section>
      </div>

      <section className="meet-day" aria-labelledby="meet-day">
        <h2 id="meet-day" className="meet-heading">
          {L('The whole day', 'पूरा दिन')}
        </h2>
        <p className="hint">
          {L(
            `Hours in ${referenceName}. Press an hour to meet then. Shaded means at work, and the strongest colour is when everyone is. +1 and −1 mark the next or previous day.`,
            `${referenceName} के घंटे। मिलने का समय चुनने के लिए घंटे पर दबाएँ। रंगा हुआ मतलब काम का समय, और सबसे गहरा रंग जब सब काम पर हों। +1 और −1 अगला या पिछला दिन बताते हैं।`,
          )}
        </p>
        <HourGrid
          rows={rows}
          columns={columns}
          best={best}
          meeting={{
            from: (meeting.start - times[0].start) / HOUR_MS,
            to: (meeting.end - times[0].start) / HOUR_MS,
          }}
          onPick={(index) => {
            const at = times[0].start + index * HOUR_MS
            setPicked(times.find((time) => time.start === at)?.key ?? '')
          }}
          referenceName={referenceName}
        />
      </section>
      <p className="visually-hidden" role="status">
        {L(
          `${span}. ${outside ? `${outside} outside working hours` : 'Suits everyone'}.`,
          `${span}। ${outside ? `${outside} के काम के घंटों से बाहर` : 'सबके लिए ठीक'}।`,
        )}
      </p>
    </ToolLayout>
  )
}
