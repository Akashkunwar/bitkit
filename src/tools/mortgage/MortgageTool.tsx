import { useState } from 'react'
import { DateField } from '../../components/DateField'
import { PresetBar } from '../../components/PresetBar'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { MONEY_CODES } from '../../lib/currency'
import { addMonthsClamped, parseDate, toInput } from '../../lib/dates'
import { useI18n } from '../../lib/i18n'
import { byYear, insuredMonths, loanPlan } from '../../lib/loan'
import { firstIn, instalmentBy, instalmentDate, usualFirstPayment } from '../../lib/loanDates'
import { attempt, MoneyError } from '../../lib/moneyError'
import { showDate } from '../../lib/numberStyle'
import { usableSettings, useToolSettings } from '../../lib/prefs'
import { useShareLink } from '../../lib/shareLink'
import { useMoneyMenu } from '../finance/money'
import { NumberBox } from '../finance/NumberBox'
import { CurrencyMenu, Panels, Problem, Stat } from '../finance/parts'
import { ScheduleTable } from '../finance/ScheduleTable'
import { MOST_MONEY } from '../finance/settings'
import { Tenure } from '../finance/Tenure'
import { termText } from '../finance/words'
import { BalanceChart } from './BalanceChart'
import { MORTGAGE_RULES, mortgageDefaults, type MortgageSettings } from './settings'
import './mortgage.css'

export default function MortgageTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [defaults] = useState(mortgageDefaults)
  const { settings: s, update, preview } = useToolSettings<MortgageSettings>('mortgage', defaults, MORTGAGE_RULES)
  const { currency, money } = useMoneyMenu()
  const { show, words } = money

  const start = s.start || usualFirstPayment()
  const first = parseDate(start) ?? new Date()
  const onceOn = s.extraOnceOn || toInput(addMonthsClamped(first, 12))
  const onceAt = instalmentBy(first, onceOn) ?? 1
  useShareLink({
    // The dates in full: "next month" is another month by the time the link is opened.
    settings: [{ ...s, start, extraOnceOn: onceOn } as MortgageSettings & Record<string, string | number>, preview],
    currency: [currency.code, currency.show, MONEY_CODES],
  })
  const principal = Math.max(0, s.price - s.down)
  const months = Math.round(s.years * 12)
  const hasExtra = s.extraMonthly > 0 || s.extraYearly > 0 || s.extraOnce > 0

  const result = attempt(() => {
    if (s.price > 0 && s.down >= s.price) {
      throw new MoneyError(
        'The down payment covers the whole price, so there is nothing to borrow.',
        'डाउन पेमेंट पूरी कीमत के बराबर है, इसलिए लोन की ज़रूरत नहीं।',
      )
    }
    const plan = loanPlan(
      principal,
      s.rate,
      months,
      {
        monthly: s.extraMonthly,
        yearly: s.extraYearly,
        yearlyFrom: firstIn(first, s.extraYearlyIn),
        once: s.extraOnce,
        onceAt,
      },
      s.effect,
    )
    return { plan, plain: hasExtra ? loanPlan(principal, s.rate, months) : null }
  })
  const plan = result.value?.plan
  const insured = plan && s.pmi > 0 ? insuredMonths(s.price, principal, plan.rows) : 0
  const pmiMonthly = insured ? (principal * s.pmi) / 1200 : 0
  const costs = (s.tax + s.insurance) / 12 + s.other
  const everyMonth = plan ? plan.payment + costs + pmiMonthly : 0

  const monthOf = (month: number) =>
    showDate(instalmentDate(first, month), { month: 'short', year: 'numeric' }, language)
  const ends = plan
    ? showDate(instalmentDate(first, plan.rows.length), { month: 'long', year: 'numeric' }, language)
    : ''
  const monthNames = Array.from({ length: 12 }, (_, i) => showDate(new Date(2026, i, 1), { month: 'long' }, language))
  const downShare = s.price > 0 ? (s.down / s.price) * 100 : 0
  const amount = { prefix: money.symbol, locale: money.locale, max: MOST_MONEY }

  const parts = [
    { label: L('Loan: principal and interest', 'लोन: मूलधन और ब्याज'), value: plan?.payment ?? 0 },
    { label: L('Property tax', 'संपत्ति कर'), value: s.tax / 12 },
    { label: L('Home insurance', 'घर का बीमा'), value: s.insurance / 12 },
    {
      label: insured
        ? L(`Mortgage insurance, until ${monthOf(insured)}`, `लोन बीमा (PMI), ${monthOf(insured)} तक`)
        : L('Mortgage insurance', 'लोन बीमा (PMI)'),
      value: pmiMonthly,
    },
    { label: L('Society or HOA fees', 'सोसाइटी का शुल्क'), value: s.other },
  ].filter((part) => part.value > 0)

  const byMonths = s.view === 'months'
  const rows = !plan
    ? []
    : byMonths
      ? plan.rows.map((row) => [
          row.month,
          monthOf(row.month),
          row.payment,
          row.interest,
          row.principal,
          ...(hasExtra ? [row.extra] : []),
          row.balance,
        ])
      : byYear(plan.rows).map((row) => [
          row.year,
          monthOf(Math.min(row.year * 12, plan.rows.length)),
          row.payment,
          row.interest,
          row.principal,
          ...(hasExtra ? [row.extra] : []),
          row.balance,
        ])

  return (
    <ToolLayout
      title="Mortgage calculator"
      lede="Monthly payment with tax and insurance, a schedule for every month, and what extra payments save."
    >
      <div className="toolbar finance-toolbar">
        <CurrencyMenu code={currency.code} onChange={currency.set} />
      </div>

      <Panels
        inputs={
          <>
            <NumberBox
              {...amount}
              label={L('Home price', 'घर की कीमत')}
              value={s.price}
              onChange={(price) => update({ price })}
              hint={words(s.price)}
              slider={{ min: 10_000, max: 50_000_000, step: 10_000 }}
            />
            <NumberBox
              {...amount}
              label={L('Down payment', 'डाउन पेमेंट')}
              value={s.down}
              onChange={(down) => update({ down })}
              hint={L(
                `${downShare.toFixed(1)}% of the price. You borrow ${show(principal)}.`,
                `कीमत का ${downShare.toFixed(1)}%। लोन ${show(principal)}।`,
              )}
              slider={{ max: Math.max(100, s.price), step: Math.max(1, Math.round(s.price / 100)) }}
            />
            <NumberBox
              label={L('Interest rate (per year)', 'ब्याज दर (सालाना)')}
              suffix="%"
              value={s.rate}
              onChange={(rate) => update({ rate })}
              max={100}
              slider={{ max: 20, step: 0.05 }}
            />
            <Tenure
              label={L('Loan term', 'लोन का समय')}
              years={s.years}
              unit={s.unit}
              onChange={(years) => update({ years })}
              onUnit={(unit) => update({ unit })}
            />
            <div className="field">
              <span id="mortgage-start">{L('First payment', 'पहली किस्त')}</span>
              <DateField labelId="mortgage-start" value={start} onChange={(next) => update({ start: next })} />
            </div>

            <h2 className="finance-sub">{L('Extra payments', 'अतिरिक्त भुगतान')}</h2>
            <NumberBox
              {...amount}
              label={L('Every month', 'हर महीने')}
              value={s.extraMonthly}
              onChange={(extraMonthly) => update({ extraMonthly })}
            />
            <div className="finance-pair">
              <NumberBox
                {...amount}
                label={L('Once a year', 'साल में एक बार')}
                value={s.extraYearly}
                onChange={(extraYearly) => update({ extraYearly })}
              />
              <label className="field">
                <span>{L('Every year in', 'हर साल इस महीने')}</span>
                <select
                  className="text-input"
                  value={s.extraYearlyIn}
                  onChange={(event) => update({ extraYearlyIn: Number(event.target.value) })}
                >
                  {monthNames.map((name, i) => (
                    <option key={name} value={i}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="finance-pair">
              <NumberBox
                {...amount}
                label={L('One time', 'एक बार')}
                value={s.extraOnce}
                onChange={(extraOnce) => update({ extraOnce })}
              />
              <div className="field">
                <span id="mortgage-once">{L('Paid on', 'कब दिया')}</span>
                <DateField labelId="mortgage-once" value={onceOn} onChange={(extraOnceOn) => update({ extraOnceOn })} />
              </div>
            </div>
            {plan && s.extraOnce > 0 && onceAt > plan.rows.length ? (
              <p className="hint" role="status">
                {L(
                  'The one-time payment comes after the loan has ended, so it is not counted.',
                  'एक बार वाला भुगतान लोन ख़त्म होने के बाद का है, इसलिए गिना नहीं गया।',
                )}
              </p>
            ) : null}
            <Segmented
              block
              label={L('What should they do?', 'इनसे क्या हो?')}
              value={s.effect}
              onChange={(effect) => update({ effect })}
              options={[
                { value: 'sooner', label: L('End the loan sooner', 'लोन जल्दी ख़त्म हो') },
                { value: 'smaller', label: L('Lower the payment', 'किस्त कम हो') },
              ]}
            />

            <details className="finance-more" open={s.tax > 0 || s.insurance > 0 || s.other > 0 || undefined}>
              <summary>{L('Tax, insurance and fees', 'टैक्स, बीमा और शुल्क')}</summary>
              <NumberBox
                {...amount}
                label={L('Property tax a year', 'सालाना संपत्ति कर')}
                value={s.tax}
                onChange={(tax) => update({ tax })}
              />
              <NumberBox
                {...amount}
                label={L('Home insurance a year', 'घर का सालाना बीमा')}
                value={s.insurance}
                onChange={(insurance) => update({ insurance })}
              />
              <NumberBox
                {...amount}
                label={L('Society or HOA fees a month', 'सोसाइटी का मासिक शुल्क')}
                value={s.other}
                onChange={(other) => update({ other })}
              />
              <NumberBox
                label={L('Mortgage insurance a year (PMI)', 'लोन बीमा सालाना (PMI)')}
                suffix="%"
                value={s.pmi}
                onChange={(pmi) => update({ pmi })}
                max={10}
                hint={L(
                  'A share of the loan. Usual in the US with less than 20% down. It is counted until you owe 80% of the price.',
                  'लोन का हिस्सा। अमेरिका में 20% से कम डाउन पेमेंट पर लगता है। जब तक कीमत के 80% से ज़्यादा बाकी है, तब तक गिना जाता है।',
                )}
              />
            </details>
          </>
        }
        results={
          plan ? (
            <>
              <div className="stat-grid">
                <Stat
                  label={L('Monthly payment', 'हर महीने देना है')}
                  value={show(everyMonth)}
                  sub={
                    s.extraMonthly > 0
                      ? L(`and ${show(s.extraMonthly)} extra`, `और ${show(s.extraMonthly)} अतिरिक्त`)
                      : undefined
                  }
                  tone="accent"
                  peek
                />
                <Stat label={L('Paid off in', 'लोन ख़त्म')} value={ends} sub={termText(plan.rows.length, L)} />
                <Stat
                  label={L('Total interest', 'कुल ब्याज')}
                  value={show(plan.totalInterest)}
                  sub={words(plan.totalInterest)}
                />
                {hasExtra ? (
                  <>
                    <Stat
                      label={L('Interest saved', 'ब्याज की बचत')}
                      value={show(plan.interestSaved)}
                      sub={words(plan.interestSaved)}
                    />
                    {s.effect === 'sooner' ? (
                      <Stat label={L('Sooner by', 'इतना पहले')} value={termText(plan.monthsSaved, L)} />
                    ) : (
                      <Stat
                        label={L('Last payment', 'आखिरी किस्त')}
                        value={show(plan.rows.at(-1)!.payment)}
                        sub={L(`${show(plan.payment)} at first`, `शुरू में ${show(plan.payment)}`)}
                      />
                    )}
                  </>
                ) : null}
              </div>

              {parts.length > 1 ? (
                <table className="finance-parts">
                  <caption>{L('What the monthly payment is made of', 'मासिक भुगतान में क्या-क्या है')}</caption>
                  <tbody>
                    {parts.map((part) => (
                      <tr key={part.label}>
                        <th scope="row">{part.label}</th>
                        <td>{show(part.value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}

              <BalanceChart plan={plan} plain={result.value?.plain ?? null} {...{ principal, money, L }} />

              <Segmented
                label={L('Schedule by', 'सूची कैसे दिखे')}
                value={s.view}
                onChange={(view) => update({ view })}
                options={[
                  { value: 'months', label: L('Month', 'महीना') },
                  { value: 'years', label: L('Year', 'साल') },
                ]}
              />
              <ScheduleTable
                key={s.view}
                open
                title={byMonths ? L('Month by month', 'महीने-दर-महीने') : L('Year by year', 'साल-दर-साल')}
                fileName={byMonths ? 'mortgage-by-month' : 'mortgage-by-year'}
                money={money}
                columns={[
                  { label: byMonths ? L('No.', 'क्र.') : L('Year', 'साल') },
                  { label: byMonths ? L('Date', 'तारीख़') : L('Until', 'कब तक') },
                  { label: L('Payment', 'किस्त'), money: true },
                  { label: L('Interest', 'ब्याज'), money: true },
                  { label: L('Principal', 'मूलधन'), money: true },
                  ...(hasExtra ? [{ label: L('Extra', 'अतिरिक्त'), money: true }] : []),
                  { label: L('Still owed', 'बाकी'), money: true },
                ]}
                rows={rows}
              />
              <p className="hint">
                {L(
                  'Interest is worked out every month on what is still owed, at one rate for the whole term. Tax, insurance and fees are not in the schedule.',
                  'ब्याज हर महीने बाकी रकम पर लगता है, और पूरे समय एक ही दर मानी गई है। टैक्स, बीमा और शुल्क सूची में नहीं हैं।',
                )}
              </p>
            </>
          ) : (
            <Problem problem={result.problem} />
          )
        }
      />

      <PresetBar
        toolId="mortgage"
        example={L('Flat with 20% down', '20% डाउन पेमेंट वाला फ़्लैट')}
        snapshot={{ ...s, currency: currency.code }}
        onApply={({ currency: code, ...value }) => {
          if (typeof code === 'string' && MONEY_CODES.includes(code)) currency.show(code)
          update(usableSettings(value, defaults, MORTGAGE_RULES))
        }}
      />
    </ToolLayout>
  )
}
