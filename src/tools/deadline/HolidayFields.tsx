import { useId } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { countryOfZone } from '../../lib/zones'
import { gapsIn, HOLIDAY_LISTS, holidayList, holidaysIn } from '../../lib/holidayLists'
import type { TypedDay, TypedHolidays } from '../../lib/holidays'
import { useI18n } from '../../lib/i18n'
import { localZone } from '../../lib/meeting'
import { showDate } from '../../lib/numberStyle'
import type { Calendar } from './calendar'

type Props = {
  calendar: Calendar
  update: (patch: Partial<Calendar>) => void
  typed: TypedHolidays
  /** The first and last year of the sum. */
  years: [number, number]
}

/** Which country's holidays to skip, and which of them the visitor works on. */
export function CountryHolidays({ calendar, update, years }: Omit<Props, 'typed'>) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const here = countryOfZone(localZone())
  const list = holidayList(calendar.list)
  const lists = [...HOLIDAY_LISTS].sort((a, b) => Number(b.country === here) - Number(a.country === here))
  const shown = [...new Set(years)]
  const days = list ? shown.flatMap((year) => holidaysIn(list, year)) : []
  const gaps = list && gapsIn(list, ...years)
  const names = list?.rules.filter((rule) => !rule.movedFrom && days.some((day) => day.id === rule.id)) ?? []
  const left = names.filter((rule) => calendar.off.includes(rule.id)).length

  return (
    <div className="deadline-block">
      <label className="field">
        <span>{L('Public holidays of', 'सार्वजनिक छुट्टियाँ')}</span>
        <select
          className="text-input"
          value={calendar.list}
          onChange={(event) => update({ list: event.target.value, off: [] })}
        >
          <option value="">{L('No country', 'कोई देश नहीं')}</option>
          {lists.map(({ id, name }) => (
            <option key={id} value={id}>
              {name[language === 'hi' ? 'hi' : 'en']}
            </option>
          ))}
        </select>
      </label>
      {list?.note ? <p className="hint">{list.note[language === 'hi' ? 'hi' : 'en']}</p> : null}
      {list && gaps?.after ? (
        <p className="deadline-warning" role="status">
          {L(
            `This list is complete up to ${list.until}. After that only the days with a fixed date are skipped, so add the others below.`,
            `यह सूची ${list.until} तक पूरी है। उसके बाद सिर्फ़ तय तारीख़ वाली छुट्टियाँ छोड़ी जाती हैं, बाकी नीचे लिखें।`,
          )}
        </p>
      ) : null}
      {list && gaps?.before ? (
        <p className="deadline-warning" role="status">
          {L(
            `This list starts in ${list.since}. Before that some days may be missing or different.`,
            `यह सूची ${list.since} से शुरू होती है। उससे पहले के कुछ दिन छूट सकते हैं या अलग हो सकते हैं।`,
          )}
        </p>
      ) : null}
      {names.length ? (
        <details className="deadline-days">
          <summary>
            {L(`See the ${names.length} holidays`, `${names.length} छुट्टियाँ देखें`)}
            {left ? L(`, ${left} left out`, `, ${left} छोड़ी गईं`) : ''}
          </summary>
          <p className="hint">{L('Untick the days you work on.', 'जिन दिनों आप काम करते हैं, उनसे निशान हटाएँ।')}</p>
          <ul>
            {names.map(({ id, name }) => (
              <li key={id}>
                <label>
                  <input
                    type="checkbox"
                    checked={!calendar.off.includes(id)}
                    onChange={(event) =>
                      update({
                        off: event.target.checked ? calendar.off.filter((item) => item !== id) : [...calendar.off, id],
                      })
                    }
                  />
                  <span>
                    {name[language === 'hi' ? 'hi' : 'en']}
                    <small>
                      {days
                        .filter((day) => day.id === id)
                        .map(({ date, moved }) =>
                          [
                            showDate(
                              date,
                              { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' },
                              language,
                            ),
                            moved ? L('(instead)', '(बदले में)') : '',
                          ]
                            .filter(Boolean)
                            .join(' '),
                        )
                        .join(' · ')}
                    </small>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  )
}

/** The visitor's own days off, with what was made of them. */
export function OwnHolidays({ calendar, update, typed }: Omit<Props, 'years'>) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const hintId = useId()
  const { holidays, unread, order, unsure } = typed
  const write = ({ year, month, day }: TypedDay) =>
    showDate(
      new Date(year ?? 2028, month, day),
      { day: 'numeric', month: 'short', ...(year === null ? {} : { year: 'numeric' }) },
      language,
    )
  const examples = L(
    '26/01/2027 Republic Day\n24 Dec to 1 Jan 2027\n15 Aug',
    '26/01/2027 गणतंत्र दिवस\n24 दिसंबर से 1 जनवरी 2027\n15 अगस्त',
  )

  return (
    <div className="deadline-block">
      <label className="field">
        <span>{L('My own days off, one on each line', 'मेरी अपनी छुट्टियाँ, हर लाइन में एक')}</span>
        <textarea
          className="text-input"
          rows={4}
          spellCheck={false}
          aria-describedby={hintId}
          placeholder={examples}
          value={calendar.own}
          onChange={(event) => update({ own: event.target.value })}
        />
      </label>
      <p className="hint" id={hintId}>
        {L(
          'A day without a year is off every year. Kept in this browser for next time.',
          'बिना साल की तारीख़ हर साल छुट्टी मानी जाती है। अगली बार के लिए इसी ब्राउज़र में रहती है।',
        )}
      </p>
      {unread.length ? (
        <ErrorText as="div" report={false}>
          {L(
            unread.length === 1
              ? 'This line has no date BitKit can read, so it is not counted:'
              : `These ${unread.length} lines have no date BitKit can read, so they are not counted:`,
            unread.length === 1
              ? 'इस लाइन की तारीख़ समझ नहीं आई, इसलिए यह गिनी नहीं गई:'
              : `इन ${unread.length} लाइनों की तारीख़ समझ नहीं आई, इसलिए ये गिनी नहीं गईं:`,
          )}
          <ul className="deadline-unread">
            {unread.slice(0, 5).map(({ line, text }) => (
              <li key={line}>
                {L(`Line ${line}: `, `लाइन ${line}: `)}
                <strong>{text.length > 60 ? `${text.slice(0, 60)}…` : text}</strong>
              </li>
            ))}
            {unread.length > 5 ? <li>{L(`and ${unread.length - 5} more`, `और ${unread.length - 5}`)}</li> : null}
          </ul>
          {L('Write it like 25/12/2026 or 25 Dec 2026.', 'ऐसे लिखें: 25/12/2026 या 25 दिसंबर 2026।')}
        </ErrorText>
      ) : null}
      {unsure ? (
        <Segmented
          label={L('05/03/2027 means', '05/03/2027 का मतलब')}
          value={order}
          options={[
            { value: 'dmy', label: L('5 March', '5 मार्च') },
            { value: 'mdy', label: L('May 3', '3 मई') },
          ]}
          onChange={(value) => update({ order: value })}
        />
      ) : null}
      {holidays.length ? (
        <details className="deadline-days">
          <summary>
            {holidays.length === 1
              ? L('1 day off read', '1 छुट्टी पढ़ी गई')
              : L(`${holidays.length} days off read`, `${holidays.length} छुट्टियाँ पढ़ी गईं`)}
          </summary>
          <ul className="deadline-read">
            {holidays.slice(0, 200).map(({ name, from, to }, i) => (
              <li key={i}>
                <strong>
                  {write(from)}
                  {to ? L(` to ${write(to)}`, ` से ${write(to)}`) : ''}
                </strong>
                {from.year === null ? L(' (every year)', ' (हर साल)') : ''} {name}
              </li>
            ))}
            {holidays.length > 200 ? (
              <li>{L(`and ${holidays.length - 200} more`, `और ${holidays.length - 200}`)}</li>
            ) : null}
          </ul>
        </details>
      ) : null}
    </div>
  )
}
