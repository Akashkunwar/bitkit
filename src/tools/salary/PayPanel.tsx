import { useState } from 'react'
import { useI18n } from '../../lib/i18n'
import { attempt } from '../../lib/moneyError'
import { convertPay, overtime, PAY_UNITS, type PayUnit } from '../../lib/salary'
import { numberIn, type ShowMoney } from './numbers'
import { Field, Problem, Stat } from './parts'

const PER: Record<PayUnit, [string, string]> = {
  hourly: ['Hour', 'घंटा'],
  daily: ['Day', 'दिन'],
  weekly: ['Week', 'हफ़्ता'],
  monthly: ['Month', 'महीना'],
  yearly: ['Year', 'साल'],
}
const EACH: Record<PayUnit, [string, string]> = {
  hourly: ['Hourly', 'हर घंटे'],
  daily: ['Daily', 'हर दिन'],
  weekly: ['Weekly', 'हर हफ़्ते'],
  monthly: ['Monthly', 'हर महीने'],
  yearly: ['Yearly', 'सालाना'],
}

/** One wage in every unit, and what overtime adds. */
export function PayPanel({ money }: { money: ShowMoney }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [pay, setPay] = useState({ amount: '1200000', hoursPerDay: '8', daysPerWeek: '5', weeksPerYear: '52' })
  const [unit, setUnit] = useState<PayUnit>('yearly')
  const [ot, setOt] = useState({ multiplier: '1.5', hours: '0' })

  const weeksPerYear = numberIn(pay.weeksPerYear)
  const converted = attempt(() =>
    convertPay(numberIn(pay.amount), unit, {
      hoursPerDay: numberIn(pay.hoursPerDay),
      daysPerWeek: numberIn(pay.daysPerWeek),
      weeksPerYear,
    }),
  )
  const table = converted.value
  const extra = attempt(() =>
    table ? overtime(table.hourly, numberIn(ot.multiplier), numberIn(ot.hours), weeksPerYear) : null,
  )

  return (
    <>
      <div className="sal-fields">
        <Field label={L('Amount', 'रकम')} value={pay.amount} onChange={(amount) => setPay({ ...pay, amount })} />
        <label className="field">
          <span>{L('Per', 'प्रति')}</span>
          <select className="text-input" value={unit} onChange={(e) => setUnit(e.target.value as PayUnit)}>
            {PAY_UNITS.map((item) => (
              <option key={item.value} value={item.value}>
                {L(...PER[item.value])}
              </option>
            ))}
          </select>
        </label>
        <Field
          label={L('Hours per day', 'दिन में घंटे')}
          value={pay.hoursPerDay}
          onChange={(hoursPerDay) => setPay({ ...pay, hoursPerDay })}
        />
        <Field
          label={L('Days per week', 'हफ़्ते में दिन')}
          value={pay.daysPerWeek}
          onChange={(daysPerWeek) => setPay({ ...pay, daysPerWeek })}
        />
        <Field
          label={L('Paid weeks per year', 'साल में वेतन वाले हफ़्ते')}
          value={pay.weeksPerYear}
          onChange={(next) => setPay({ ...pay, weeksPerYear: next })}
        />
      </div>
      <Problem problem={converted.problem} />
      {table ? (
        <div className="stat-grid sal-stats" role="status">
          {PAY_UNITS.map((item) => (
            <Stat
              key={item.value}
              label={L(...EACH[item.value])}
              value={money(table[item.value], item.value === 'hourly' ? 2 : undefined)}
              accent={item.value === unit}
            />
          ))}
        </div>
      ) : null}
      <p className="hint">
        {L(
          'A month is a twelfth of the year. Paid weeks include paid leave.',
          'महीना यानी साल का बारहवाँ हिस्सा। वेतन वाले हफ़्तों में सवेतन छुट्टियाँ भी गिनी जाती हैं।',
        )}
      </p>

      <h2 className="sal-h">{L('Overtime', 'ओवरटाइम')}</h2>
      <div className="sal-fields">
        <Field
          label={L('Overtime multiplier', 'ओवरटाइम कितने गुना')}
          value={ot.multiplier}
          onChange={(multiplier) => setOt({ ...ot, multiplier })}
        />
        <Field
          label={L('Overtime hours per week', 'हफ़्ते में ओवरटाइम के घंटे')}
          value={ot.hours}
          onChange={(hours) => setOt({ ...ot, hours })}
        />
      </div>
      <Problem problem={extra.problem} />
      {extra.value && table ? (
        <div className="stat-grid sal-stats" role="status">
          <Stat label={L('Overtime hourly', 'ओवरटाइम, हर घंटे')} value={money(extra.value.otHourly, 2)} />
          <Stat label={L('Overtime per week', 'ओवरटाइम, हर हफ़्ते')} value={money(extra.value.weekly)} />
          <Stat label={L('Overtime per month', 'ओवरटाइम, हर महीने')} value={money(extra.value.monthly)} />
          <Stat
            label={L('Year with overtime', 'ओवरटाइम के साथ साल भर')}
            value={money(table.yearly + extra.value.yearly)}
            accent
          />
        </div>
      ) : null}
    </>
  )
}
