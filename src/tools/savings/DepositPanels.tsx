import { DateField } from '../../components/DateField'
import { parseDate, toInput } from '../../lib/dates'
import { useI18n } from '../../lib/i18n'
import { attempt } from '../../lib/moneyError'
import { showDate } from '../../lib/numberStyle'
import { fixedDeposit, PAYOUTS, recurringDeposit, type Payout } from '../../lib/savings'
import type { Money } from '../finance/money'
import { NumberBox } from '../finance/NumberBox'
import { Donut, Panels, Problem, Stat, YearBars } from '../finance/parts'
import { ScheduleTable } from '../finance/ScheduleTable'
import { MOST_MONEY } from '../finance/settings'
import { termText } from '../finance/words'
import type { Settings, Update } from './settings'

type Props = { s: Settings; update: Update; money: Money }

const PAYOUT_WORDS: Record<Payout, [string, string]> = {
  maturity: ['All at the end (cumulative)', 'सब अंत में (संचयी)'],
  monthly: ['Every month', 'हर महीने'],
  quarterly: ['Every 3 months', 'हर 3 महीने'],
  'half-yearly': ['Every 6 months', 'हर 6 महीने'],
  yearly: ['Every year', 'हर साल'],
}

function useWords() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const day = (date: Date) => showDate(date, { day: 'numeric', month: 'short', year: 'numeric' }, language)
  return { L, day }
}

function OpenedOn({ s, update, label }: { s: Settings; update: Update; label: string }) {
  return (
    <div className="field">
      <span id="savings-start">{label}</span>
      <DateField
        labelId="savings-start"
        value={s.start || toInput(new Date())}
        onChange={(start) => update({ start })}
      />
    </div>
  )
}

const opened = (s: Settings) => parseDate(s.start || toInput(new Date())) ?? new Date(Number.NaN)

export function FixedPanel({ s, update, money }: Props) {
  const { L, day } = useWords()
  const { show, words } = money
  const result = attempt(() =>
    fixedDeposit(s.fdAmount, s.fdRate, opened(s), { years: s.fdYears, months: s.fdMonths, days: s.fdDays }, s.fdPayout),
  )
  const fd = result.value
  return (
    <Panels
      inputs={
        <>
          <NumberBox
            label={L('Amount you deposit', 'जमा की रकम')}
            prefix={money.symbol}
            locale={money.locale}
            value={s.fdAmount}
            onChange={(fdAmount) => update({ fdAmount })}
            max={MOST_MONEY}
            hint={words(s.fdAmount)}
            slider={{ min: 1000, max: 10_000_000, step: 1000 }}
          />
          <NumberBox
            label={L('Interest rate (per year)', 'ब्याज दर (सालाना)')}
            suffix="%"
            value={s.fdRate}
            onChange={(fdRate) => update({ fdRate })}
            max={100}
            slider={{ min: 2, max: 12, step: 0.05 }}
            hint={L(
              'Use the rate your bank gives you. Many pay more from the age of 60.',
              'अपने बैंक की दर भरें। 60 की उम्र से कई बैंक ज़्यादा देते हैं।',
            )}
          />
          <fieldset className="savings-term">
            <legend>{L('For how long', 'कितने समय के लिए')}</legend>
            <NumberBox
              label={L('Years', 'साल')}
              whole
              value={s.fdYears}
              onChange={(fdYears) => update({ fdYears })}
              max={100}
            />
            <NumberBox
              label={L('Months', 'महीने')}
              whole
              value={s.fdMonths}
              onChange={(fdMonths) => update({ fdMonths })}
              max={1200}
            />
            <NumberBox
              label={L('Days', 'दिन')}
              whole
              value={s.fdDays}
              onChange={(fdDays) => update({ fdDays })}
              max={36_500}
            />
          </fieldset>
          <OpenedOn {...{ s, update }} label={L('Deposited on', 'जमा की तारीख़')} />
          <label className="field">
            <span>{L('Interest is paid', 'ब्याज कब मिलेगा')}</span>
            <select
              className="text-input"
              value={s.fdPayout}
              onChange={(event) => update({ fdPayout: event.target.value as Payout })}
            >
              {(Object.keys(PAYOUTS) as Payout[]).map((kind) => (
                <option key={kind} value={kind}>
                  {L(...PAYOUT_WORDS[kind])}
                </option>
              ))}
            </select>
          </label>
        </>
      }
      results={
        fd ? (
          <>
            <div className="stat-grid">
              {fd.payout === null ? (
                <Stat
                  label={L('You get at the end', 'अंत में मिलेंगे')}
                  value={show(fd.value)}
                  sub={words(fd.value)}
                  tone="accent"
                  peek
                />
              ) : fd.payouts ? (
                <Stat
                  label={L(
                    `Interest ${PAYOUT_WORDS[s.fdPayout][0].toLowerCase()}`,
                    `${PAYOUT_WORDS[s.fdPayout][1]} ब्याज`,
                  )}
                  value={show(fd.payout)}
                  sub={fd.payouts === 1 ? L('paid once', '1 बार') : L(`${fd.payouts} times`, `${fd.payouts} बार`)}
                  tone="accent"
                  peek
                />
              ) : (
                <Stat
                  label={L('Interest at the end', 'अंत में ब्याज')}
                  value={show(fd.rest)}
                  sub={L('The deposit ends before the first payout.', 'पहले भुगतान से पहले ही जमा पूरी हो जाती है।')}
                  tone="accent"
                  peek
                />
              )}
              <Stat
                label={L('Ends on', 'पूरी होने की तारीख़')}
                value={day(fd.matures)}
                sub={L(`${fd.days} ${fd.days === 1 ? 'day' : 'days'}`, `${fd.days} दिन`)}
              />
              <Stat label={L('Total interest', 'कुल ब्याज')} value={show(fd.interest)} sub={words(fd.interest)} />
              {fd.payout === null ? null : (
                <Stat label={L('Back on the last day', 'आखिरी दिन वापस')} value={show(fd.value)} />
              )}
              {fd.yieldPct === null ? null : (
                <Stat
                  label={L('Real yearly return', 'असली सालाना कमाई')}
                  value={`${fd.yieldPct.toFixed(2)}%`}
                  sub={L('With interest on interest', 'ब्याज पर ब्याज के साथ')}
                />
              )}
            </div>
            <Donut a={s.fdAmount} b={fd.interest} labelA={L('Deposit', 'जमा')} labelB={L('Interest', 'ब्याज')} />
            <p className="hint">
              {fd.payout !== null
                ? L(
                    'Banks add interest every three months. When it is paid monthly you get a little less, because you get it earlier.',
                    'बैंक हर तीन महीने में ब्याज जोड़ते हैं। हर महीने लेने पर थोड़ा कम मिलता है, क्योंकि वह पहले मिल जाता है।',
                  )
                : fd.simple
                  ? L(
                      'Under six months banks pay plain interest for the days.',
                      'छह महीने से कम पर बैंक दिनों के हिसाब से साधारण ब्याज देते हैं।',
                    )
                  : L(
                      'Interest is added every three months, as most banks do. Days after the last full three months earn plain interest.',
                      'ब्याज हर तीन महीने में जुड़ता है, जैसा ज़्यादातर बैंक करते हैं। आखिरी पूरी तिमाही के बाद के दिनों पर साधारण ब्याज लगता है।',
                    )}{' '}
              {L('Tax on the interest is not taken off.', 'ब्याज पर लगने वाला टैक्स घटाया नहीं गया है।')}
            </p>
          </>
        ) : (
          <Problem problem={result.problem} />
        )
      }
    />
  )
}

export function RecurringPanel({ s, update, money }: Props) {
  const { L, day } = useWords()
  const { show, words } = money
  const result = attempt(() => recurringDeposit(s.rdMonthly, s.rdRate, s.rdMonths, opened(s)))
  const rd = result.value
  let paid = 0
  return (
    <Panels
      inputs={
        <>
          <NumberBox
            label={L('Deposit every month', 'हर महीने जमा')}
            prefix={money.symbol}
            locale={money.locale}
            value={s.rdMonthly}
            onChange={(rdMonthly) => update({ rdMonthly })}
            max={MOST_MONEY}
            slider={{ min: 100, max: 100_000, step: 100 }}
          />
          <NumberBox
            label={L('Interest rate (per year)', 'ब्याज दर (सालाना)')}
            suffix="%"
            value={s.rdRate}
            onChange={(rdRate) => update({ rdRate })}
            max={100}
            slider={{ min: 2, max: 12, step: 0.05 }}
            hint={L(
              'The Post Office paid 6.7% for a 5-year RD in October to December 2026.',
              'अक्टूबर से दिसंबर 2026 में डाकघर की 5 साल की RD पर 6.7% ब्याज था।',
            )}
          />
          <NumberBox
            label={L('For how long', 'कितने समय के लिए')}
            suffix={L('months', 'महीने')}
            whole
            value={s.rdMonths}
            onChange={(rdMonths) => update({ rdMonths })}
            max={1200}
            hint={termText(s.rdMonths, L)}
            slider={{ min: 6, max: 120, step: 1 }}
          />
          <OpenedOn {...{ s, update }} label={L('First deposit on', 'पहली किस्त की तारीख़')} />
        </>
      }
      results={
        rd ? (
          <>
            <div className="stat-grid">
              <Stat
                label={L('You get at the end', 'अंत में मिलेंगे')}
                value={show(rd.value)}
                sub={words(rd.value)}
                tone="accent"
                peek
              />
              <Stat label={L('Ends on', 'पूरी होने की तारीख़')} value={day(rd.matures)} />
              <Stat label={L('You pay in', 'आप जमा करेंगे')} value={show(rd.invested)} />
              <Stat label={L('Interest', 'ब्याज')} value={show(rd.interest)} />
            </div>
            <YearBars
              rows={rd.rows.map((row) => ({ year: row.year, base: (paid += row.paidIn), total: row.balance }))}
              money={money}
              base={L('Paid in', 'जमा')}
              rest={L('Interest', 'ब्याज')}
            />
            <ScheduleTable
              title={L('Year by year', 'साल-दर-साल')}
              fileName="recurring-deposit"
              money={money}
              columns={[
                { label: L('Year', 'साल') },
                { label: L('Paid in', 'जमा'), money: true },
                { label: L('Interest', 'ब्याज'), money: true },
                { label: L('Balance', 'बैलेंस'), money: true },
              ]}
              rows={rd.rows.map((row) => [row.year, row.paidIn, row.interest, row.balance])}
            />
            <p className="hint">
              {L(
                'Interest is added every three months, as at the Post Office and most banks. The numbers assume every deposit is on time.',
                'ब्याज हर तीन महीने में जुड़ता है, जैसा डाकघर और ज़्यादातर बैंकों में होता है। माना गया है कि हर किस्त समय पर जमा हुई।',
              )}
            </p>
          </>
        ) : (
          <Problem problem={result.problem} />
        )
      }
    />
  )
}
