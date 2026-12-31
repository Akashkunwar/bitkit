import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { DateField } from '../../components/DateField'
import { Peek, PeekArea, PeekBar } from '../../components/Peek'
import { dueDate } from '../../lib/body'
import { atMidnight, parseDate } from '../../lib/dates'
import type { Language } from '../../lib/i18n'
import type { Words } from './words'
import { dateLocale, showDate } from '../../lib/numberStyle'

/** 43 weeks: nobody is still pregnant by then, so the date must be wrong. */
const TOO_LONG_AGO = 301

export function DuePanel({ L, language }: { L: Words; language: Language }) {
  const labelId = useId()
  const [value, setValue] = useState('')
  const start = parseDate(value)
  const result = start ? dueDate(start, atMidnight(new Date())) : null
  const written = (date: Date) =>
    date.toLocaleDateString(dateLocale(language), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
  const span = (days: number) => {
    const weeks = Math.floor(days / 7)
    const rest = days % 7
    return L(
      `${weeks} ${weeks === 1 ? 'week' : 'weeks'} and ${rest} ${rest === 1 ? 'day' : 'days'}`,
      `${weeks} हफ़्ते और ${rest} दिन`,
    )
  }

  let problem = ''
  if (result && result.daysSoFar < 0) {
    problem = L(
      'That date has not come yet. Choose the first day of your last period.',
      'यह तारीख़ अभी आई नहीं है। पिछले पीरियड का पहला दिन चुनें।',
    )
  } else if (result && result.daysSoFar > TOO_LONG_AGO) {
    problem = L('That was more than 43 weeks ago. Check the date.', 'यह 43 हफ़्ते से भी पहले की तारीख़ है। इसे जाँचें।')
  }

  return (
    <PeekArea className="split daily-split" silent>
      <section className="panel">
        <PeekBar />
        <div className="field">
          <span id={labelId}>{L('First day of your last period', 'पिछले पीरियड का पहला दिन')}</span>
          <DateField labelId={labelId} value={value} onChange={setValue} />
        </div>
        <p className="hint">
          {L(
            'This counts 280 days from that day, for a 28-day cycle. Only about 1 baby in 20 comes on the exact date.',
            'इस दिन से 280 दिन गिने जाते हैं, 28 दिन के चक्र के लिए। ठीक उसी तारीख़ को 20 में से करीब 1 बच्चा ही होता है।',
          )}
        </p>
        <p className="hint">
          <Link to="/period">
            {L('Work out your next period or fertile days instead', 'इसके बजाय अगला पीरियड या उपजाऊ दिन निकालें')}
          </Link>
        </p>
      </section>
      <aside className="panel health-result" aria-live="polite" data-result>
        {!result ? (
          <p>{L('Choose the date to see when the baby is due.', 'डिलीवरी की तारीख़ देखने के लिए दिन चुनें।')}</p>
        ) : problem ? (
          <p className="status-bad" role="alert">
            {problem}
          </p>
        ) : (
          <>
            <span className="field-label">{L('Due date', 'डिलीवरी की अनुमानित तारीख़')}</span>
            <div className="big-answer">
              <strong>{written(result.due)}</strong>
            </div>
            <Peek label={L('Due date', 'डिलीवरी की तारीख़')}>
              {showDate(result.due, { day: 'numeric', month: 'short', year: 'numeric' }, language)}
            </Peek>
            <dl className="health-rows">
              <div>
                <dt>{L('Pregnant for', 'गर्भ को हुए')}</dt>
                <dd>{span(result.daysSoFar)}</dd>
              </div>
              <div>
                <dt>
                  {result.daysLeft >= 0 ? L('Time left', 'बाकी समय') : L('Past the due date by', 'तारीख़ के बाद बीते')}
                </dt>
                <dd>{span(Math.abs(result.daysLeft))}</dd>
              </div>
            </dl>
            <p className="hint">
              {L(
                'An early scan gives a better date. Go with what your doctor or midwife tells you.',
                'शुरुआती सोनोग्राफ़ी से बेहतर तारीख़ मिलती है। अपने डॉक्टर की बताई तारीख़ मानें।',
              )}
            </p>
          </>
        )}
      </aside>
    </PeekArea>
  )
}
