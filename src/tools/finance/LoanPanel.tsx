import { Link } from 'react-router-dom'
import { emi } from '../../lib/finance'
import { useEmbed } from '../../lib/embedContext'
import { useI18n } from '../../lib/i18n'
import { offerCost } from '../../lib/loan'
import { attempt } from '../../lib/moneyError'
import { encodeSettingsToHash } from '../../lib/prefs'
import type { Money } from './money'
import { NumberBox } from './NumberBox'
import { Donut, Panels, Problem, Stat } from './parts'
import { ScheduleTable } from './ScheduleTable'
import { MOST_MONEY, type Settings, type Update } from './settings'
import { Tenure } from './Tenure'

export function LoanPanel({ s, update, money }: { s: Settings; update: Update; money: Money }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const embedded = useEmbed() !== null
  const months = Math.round(s.loanYears * 12)
  const result = attempt(() => ({
    loan: emi(s.loan, s.loanRate, months),
    cost: offerCost({ amount: s.loan, rate: s.loanRate, kind: 'reducing', months, fee: s.loanFee }),
  }))
  const { show, words } = money
  const share = s.loan > 0 ? (s.loanFee / s.loan) * 100 : 0

  return (
    <Panels
      inputs={
        <>
          <NumberBox
            label={L('Loan amount', 'लोन की रकम')}
            prefix={money.symbol}
            locale={money.locale}
            value={s.loan}
            onChange={(loan) => update({ loan })}
            max={MOST_MONEY}
            hint={words(s.loan)}
            slider={{ min: 10_000, max: 20_000_000, step: 10_000 }}
          />
          <NumberBox
            label={L('Interest rate (per year)', 'ब्याज दर (सालाना)')}
            suffix="%"
            value={s.loanRate}
            onChange={(loanRate) => update({ loanRate })}
            max={100}
            slider={{ max: 30, step: 0.05 }}
          />
          <Tenure
            label={L('Tenure', 'समय')}
            years={s.loanYears}
            unit={s.loanUnit}
            onChange={(loanYears) => update({ loanYears })}
            onUnit={(loanUnit) => update({ loanUnit })}
          />
          <NumberBox
            label={L('Processing fee', 'प्रोसेसिंग फ़ीस')}
            prefix={money.symbol}
            locale={money.locale}
            value={s.loanFee}
            onChange={(loanFee) => update({ loanFee })}
            max={MOST_MONEY}
            hint={
              s.loanFee > 0
                ? L(`${share.toFixed(2)}% of the loan, paid once`, `लोन का ${share.toFixed(2)}%, एक बार`)
                : L('Paid once at the start. Add the tax on it.', 'शुरू में एक बार लगती है। इस पर लगा टैक्स भी जोड़ें।')
            }
          />
        </>
      }
      results={
        result.value ? (
          <>
            <div className="stat-grid">
              <Stat label={L('Monthly EMI', 'मासिक EMI')} value={show(result.value.loan.emi)} tone="accent" peek />
              <Stat
                label={L('Total interest', 'कुल ब्याज')}
                value={show(result.value.loan.totalInterest)}
                sub={words(result.value.loan.totalInterest)}
              />
              <Stat
                label={s.loanFee > 0 ? L('Total with the fee', 'फ़ीस के साथ कुल') : L('Total payment', 'कुल भुगतान')}
                value={show(result.value.cost.paid)}
                sub={words(result.value.cost.paid)}
              />
              {s.loanFee > 0 && result.value.cost.trueRate !== null ? (
                <Stat
                  label={L('Rate with the fee', 'फ़ीस के साथ दर')}
                  value={`${result.value.cost.trueRate.toFixed(2)}%`}
                  sub={L('What the loan really costs a year', 'साल में लोन असल में इतना पड़ता है')}
                />
              ) : null}
            </div>
            <Donut
              a={s.loan}
              b={result.value.loan.totalInterest}
              labelA={L('Principal', 'मूलधन')}
              labelB={L('Interest', 'ब्याज')}
            />
            <ScheduleTable
              title={L('Year-by-year schedule', 'साल-दर-साल सूची')}
              fileName="emi-schedule"
              money={money}
              columns={[
                { label: L('Year', 'साल') },
                { label: L('Principal', 'मूलधन'), money: true },
                { label: L('Interest', 'ब्याज'), money: true },
                { label: L('Balance', 'बाकी'), money: true },
              ]}
              rows={result.value.loan.schedule.map((row) => [row.year, row.principal, row.interest, row.balance])}
            />
            {embedded ? null : (
              <p className="hint">
                <Link
                  to={{
                    pathname: '/mortgage-calculator',
                    hash: encodeSettingsToHash({
                      price: s.loan,
                      down: 0,
                      rate: s.loanRate,
                      years: s.loanYears,
                      unit: s.loanUnit,
                      tax: 0,
                      insurance: 0,
                      other: 0,
                    }),
                  }}
                >
                  {L(
                    'Every month, extra payments and the date it is paid off',
                    'हर महीने का हिसाब, अतिरिक्त भुगतान और लोन ख़त्म होने की तारीख़',
                  )}
                </Link>
              </p>
            )}
          </>
        ) : (
          <Problem problem={result.problem} />
        )
      }
    />
  )
}
