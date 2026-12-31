import { useState } from 'react'
import { useI18n } from '../../lib/i18n'
import { attempt } from '../../lib/moneyError'
import { freelanceRate } from '../../lib/salary'
import { numberIn, plain, type ShowMoney } from './numbers'
import { Field, Problem, Stat } from './parts'

const START = {
  takeHome: '1200000',
  expenses: '200000',
  taxPct: '20',
  vacationWeeks: '4',
  holidayDays: '10',
  sickDays: '5',
  hoursPerDay: '8',
  daysPerWeek: '5',
  billablePct: '70',
}
type Name = keyof typeof START
const NAMES = Object.keys(START) as Name[]

/** What to charge so that the wanted income is left after tax, costs and time off. */
export function FreelancePanel({ money }: { money: ShowMoney }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [fields, setFields] = useState(START)
  const labels: Record<Name, string> = {
    takeHome: L('Take-home wanted per year', 'साल में हाथ में चाहिए'),
    expenses: L('Business expenses per year', 'साल का काम का ख़र्च'),
    taxPct: L('Tax on profit %', 'मुनाफ़े पर टैक्स %'),
    vacationWeeks: L('Vacation weeks', 'छुट्टी के हफ़्ते'),
    holidayDays: L('Public holidays (days)', 'सार्वजनिक छुट्टियाँ (दिन)'),
    sickDays: L('Sick days', 'बीमारी के दिन'),
    hoursPerDay: L('Hours per day', 'दिन में घंटे'),
    daysPerWeek: L('Days per week', 'हफ़्ते में दिन'),
    billablePct: L('Billable share of time %', 'बिल होने वाला समय %'),
  }
  const numbers = Object.fromEntries(NAMES.map((name) => [name, numberIn(fields[name])])) as Record<Name, number>
  const { value: rate, problem } = attempt(() => freelanceRate(numbers))

  return (
    <>
      <div className="sal-fields">
        {NAMES.map((name) => (
          <Field
            key={name}
            label={labels[name]}
            value={fields[name]}
            onChange={(value) => setFields({ ...fields, [name]: value })}
          />
        ))}
      </div>
      <Problem problem={problem} />
      {rate ? (
        <>
          <div className="stat-grid sal-stats" role="status">
            <Stat label={L('Hourly rate', 'एक घंटे की दर')} value={money(rate.hourly)} accent />
            <Stat label={L('Day rate', 'एक दिन की दर')} value={money(rate.daily)} />
            <Stat label={L('The same per month', 'यही, हर महीने')} value={money(rate.monthlyRetainer)} />
          </div>
          <div className="table-wrap sal-table">
            <table className="data-table">
              <caption className="visually-hidden">{L('How the rate is built', 'दर कैसे बनी')}</caption>
              <tbody>
                <tr>
                  <td>{L('Take-home', 'हाथ में')}</td>
                  <td className="mono-val">{money(numbers.takeHome)}</td>
                </tr>
                <tr>
                  <td>{L(`Tax at ${plain(numbers.taxPct)}%`, `टैक्स ${plain(numbers.taxPct)}%`)}</td>
                  <td className="mono-val">+ {money(rate.tax)}</td>
                </tr>
                <tr>
                  <td>{L('Business expenses', 'काम का ख़र्च')}</td>
                  <td className="mono-val">+ {money(numbers.expenses)}</td>
                </tr>
                <tr>
                  <td>
                    <strong>{L('Clients must pay per year', 'ग्राहकों से साल में चाहिए')}</strong>
                  </td>
                  <td className="mono-val">
                    <strong>{money(rate.revenue)}</strong>
                  </td>
                </tr>
                <tr>
                  <td>{L('Working days after time off', 'छुट्टियों के बाद काम के दिन')}</td>
                  <td className="mono-val">{plain(rate.workingDays, 1)}</td>
                </tr>
                <tr>
                  <td>{L('Billable days', 'बिल होने वाले दिन')}</td>
                  <td className="mono-val">{plain(rate.billableDays, 1)}</td>
                </tr>
                <tr>
                  <td>{L('Billable hours', 'बिल होने वाले घंटे')}</td>
                  <td className="mono-val">{plain(rate.billableHours, 0)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      ) : null}
      <p className="hint">
        {L(
          'Tax is a flat share of profit here. Real tax uses slabs, so treat the result as a starting point.',
          'यहाँ टैक्स मुनाफ़े का एक तय हिस्सा माना गया है। असली टैक्स स्लैब से लगता है, इसलिए इसे शुरुआती अंदाज़ा मानें।',
        )}
      </p>
    </>
  )
}
