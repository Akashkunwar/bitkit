import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import { goalPlan, lumpsum, monthlyRate, RATE_WAYS, stepUpSip, withdrawPlan, type RateWay } from '../../lib/invest'
import { attempt } from '../../lib/moneyError'
import { useQueryMode } from '../../lib/useQueryMode'
import type { Money } from './money'
import { NumberBox } from './NumberBox'
import { Panels, Problem, Stat, YearBars } from './parts'
import { ScheduleTable } from './ScheduleTable'
import { MOST_MONEY, MOST_YEARS, type Settings, type Update } from './settings'
import { termText, timesText, type Words } from './words'

const PLANS = ['monthly', 'once', 'withdraw', 'goal'] as const

type Props = { s: Settings; update: Update; money: Money }
type PlanProps = Props & { L: Words }

/** Money going in every month or once, money coming out, and what a target needs. */
export function InvestPanel(props: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [plan, setPlan] = useQueryMode(PLANS, 'monthly', 'plan')
  const Plan = { monthly: MonthlyPlan, once: OncePlan, withdraw: WithdrawPlan, goal: GoalPlan }[plan]
  return (
    <>
      <Segmented
        className="finance-plan"
        label={L('What do you want to work out?', 'क्या निकालना है?')}
        value={plan}
        onChange={setPlan}
        options={[
          { value: 'monthly', label: L('Every month', 'हर महीने') },
          { value: 'once', label: L('One time', 'एक बार') },
          { value: 'withdraw', label: L('Withdraw monthly', 'हर महीने निकालें') },
          { value: 'goal', label: L('Reach a goal', 'लक्ष्य पाएँ') },
        ]}
      />
      <Plan {...props} L={L} />
    </>
  )
}

function ReturnAndYears({ s, update, L }: PlanProps) {
  return (
    <>
      <NumberBox
        label={L('Expected return (per year)', 'अनुमानित रिटर्न (सालाना)')}
        suffix="%"
        value={s.sipRate}
        onChange={(sipRate) => update({ sipRate })}
        max={100}
        slider={{ min: 1, max: 30, step: 0.5 }}
      />
      <NumberBox
        label={L('Time period', 'समय')}
        suffix={L('years', 'साल')}
        value={s.sipYears}
        onChange={(sipYears) => update({ sipYears })}
        max={MOST_YEARS}
        slider={{ min: 1, max: 40, step: 1 }}
      />
      <p className="hint">
        {L(
          'The return is a guess, not a promise. Investments in the market go down as well as up.',
          'रिटर्न सिर्फ़ अनुमान है, वादा नहीं। बाज़ार में लगाया पैसा घट भी सकता है।',
        )}
      </p>
    </>
  )
}

const percentText = (value: number, digits: number) => `${Number(value.toFixed(digits))}%`

/** One yearly return, two monthly ones. The visitor picks the one their fund house or other site uses. */
function RateChoice({ s, update, L }: PlanProps) {
  const monthly = percentText(monthlyRate(s.sipRate, s.sipWay) * 100, 3)
  const yearly = percentText(((1 + s.sipRate / 1200) ** 12 - 1) * 100, 2)
  return (
    <>
      <Segmented
        block
        label={L(`What ${s.sipRate}% a year means`, `साल का ${s.sipRate}% यानी`)}
        value={s.sipWay}
        onChange={(sipWay) => update({ sipWay })}
        options={[
          { value: 'twelfth', label: L('A twelfth each month', 'हर महीने बारहवाँ हिस्सा') },
          { value: 'exact', label: L(`Exactly ${s.sipRate}% in a year`, `साल में ठीक ${s.sipRate}%`) },
        ]}
      />
      <p className="hint">
        {s.sipWay === 'twelfth'
          ? L(
              `${monthly} a month, which comes to ${yearly} after a year. Most SIP calculators in India do this.`,
              `हर महीने ${monthly}, जो साल भर में ${yearly} हो जाता है। भारत के ज़्यादातर SIP कैलकुलेटर ऐसा ही करते हैं।`,
            )
          : L(
              `${monthly} a month, so that a full year comes to ${s.sipRate}%. This is how a fund’s own yearly return is measured.`,
              `हर महीने ${monthly}, ताकि पूरे साल में ${s.sipRate}% बने। फ़ंड का अपना सालाना रिटर्न ऐसे ही नापा जाता है।`,
            )}
      </p>
    </>
  )
}

/** The same SIP the other ways it is counted elsewhere, so a different number is not a mystery. */
function OtherSites({ s, money, L }: PlanProps) {
  const value = (way: RateWay) => stepUpSip(s.sipMonthly, s.sipStep, s.sipRate, s.sipYears, way).value
  const names: Record<RateWay, string> = {
    twelfth: L(`${s.sipRate}% ÷ 12 each month`, `हर महीने ${s.sipRate}% ÷ 12`),
    exact: L(`Exactly ${s.sipRate}% in a year`, `साल में ठीक ${s.sipRate}%`),
  }
  const rows = RATE_WAYS.flatMap((way) => [
    { key: way, name: names[way], value: value(way), used: way === s.sipWay },
    {
      key: `${way}-end`,
      name: L(`${names[way]}, paid at the end of the month`, `${names[way]}, किस्त महीने के अंत में`),
      value: value(way) / (1 + monthlyRate(s.sipRate, way)),
      used: false,
    },
  ])
  return (
    <details className="finance-more finance-others">
      <summary>{L('Why does another site show a different value?', 'दूसरी साइट अलग रकम क्यों दिखाती है?')}</summary>
      <p>
        {L(
          'Because there are two ways to turn a yearly return into a monthly one, and payments can be counted from the start or the end of a month. With your numbers:',
          'क्योंकि सालाना रिटर्न को महीने में बदलने के दो तरीके हैं, और किस्त महीने की शुरुआत या अंत से गिनी जा सकती है। आपके अंकों के साथ:',
        )}
      </p>
      <table className="finance-parts">
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} data-strong={row.used || undefined}>
              <th scope="row">
                {row.name} {row.used ? <strong>{L('(used here)', '(यहाँ यही है)')}</strong> : null}
              </th>
              <td>{money.show(row.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}

const yearColumns = (L: Words) => [
  { label: L('Year', 'साल') },
  { label: L('You put in, so far', 'अब तक लगाया'), money: true },
  { label: L('Value', 'कुल रकम'), money: true },
]

function MonthlyPlan({ s, update, money, L }: PlanProps) {
  const result = attempt(() => stepUpSip(s.sipMonthly, s.sipStep, s.sipRate, s.sipYears, s.sipWay))
  const level = s.sipStep > 0 ? attempt(() => stepUpSip(s.sipMonthly, 0, s.sipRate, s.sipYears, s.sipWay)).value : null
  const { show, words } = money
  const lastMonthly = s.sipMonthly * (1 + s.sipStep / 100) ** (Math.ceil(Math.max(1, s.sipYears)) - 1)
  return (
    <Panels
      inputs={
        <>
          <NumberBox
            label={L('Monthly investment', 'हर महीने निवेश')}
            prefix={money.symbol}
            locale={money.locale}
            value={s.sipMonthly}
            onChange={(sipMonthly) => update({ sipMonthly })}
            max={MOST_MONEY}
            hint={words(s.sipMonthly)}
            slider={{ min: 500, max: 200_000, step: 500 }}
          />
          <NumberBox
            label={L('Increase every year', 'हर साल बढ़ोतरी')}
            suffix="%"
            value={s.sipStep}
            onChange={(sipStep) => update({ sipStep })}
            max={100}
            slider={{ max: 25, step: 1 }}
            hint={
              s.sipStep > 0
                ? L(`${show(lastMonthly)} a month in the last year`, `आखिरी साल में ${show(lastMonthly)} महीना`)
                : L('For a step-up SIP, which grows with your pay.', 'स्टेप-अप SIP के लिए, जो वेतन के साथ बढ़ती है।')
            }
          />
          <ReturnAndYears {...{ s, update, money, L }} />
          <RateChoice {...{ s, update, money, L }} />
        </>
      }
      results={
        result.value ? (
          <>
            <div className="stat-grid">
              <Stat
                label={L('Estimated value', 'अनुमानित रकम')}
                value={show(result.value.value)}
                sub={words(result.value.value)}
                tone="accent"
                peek
              />
              <Stat label={L('You invest', 'आप लगाएँगे')} value={show(result.value.invested)} />
              <Stat label={L('Estimated gains', 'अनुमानित फ़ायदा')} value={show(result.value.gains)} />
              {level ? (
                <Stat
                  label={L('More than without the increase', 'बिना बढ़ोतरी के मुकाबले ज़्यादा')}
                  value={show(result.value.value - level.value)}
                />
              ) : null}
            </div>
            <OtherSites {...{ s, update, money, L }} />
            <Growth {...{ money, L }} rows={result.value.yearly} name="sip" />
          </>
        ) : (
          <Problem problem={result.problem} />
        )
      }
    />
  )
}

function Growth({
  rows,
  money,
  name,
  L,
}: {
  rows: { year: number; invested: number; value: number }[]
  money: Money
  name: string
  L: Words
}) {
  return (
    <>
      <YearBars
        rows={rows.map((row) => ({ year: row.year, base: row.invested, total: row.value }))}
        money={money}
        base={L('Invested', 'लगाया')}
        rest={L('Growth', 'बढ़त')}
      />
      <ScheduleTable
        title={L('Year by year', 'साल-दर-साल')}
        fileName={name}
        money={money}
        columns={yearColumns(L)}
        rows={rows.map((row) => [row.year, row.invested, row.value])}
      />
    </>
  )
}

function OncePlan({ s, update, money, L }: PlanProps) {
  const result = attempt(() => lumpsum(s.lump, s.sipRate, s.sipYears))
  const { show, words } = money
  return (
    <Panels
      inputs={
        <>
          <NumberBox
            label={L('One-time investment', 'एक बार का निवेश')}
            prefix={money.symbol}
            locale={money.locale}
            value={s.lump}
            onChange={(lump) => update({ lump })}
            max={MOST_MONEY}
            hint={words(s.lump)}
            slider={{ min: 1000, max: 10_000_000, step: 1000 }}
          />
          <ReturnAndYears {...{ s, update, money, L }} />
        </>
      }
      results={
        result.value ? (
          <>
            <div className="stat-grid">
              <Stat
                label={L('Estimated value', 'अनुमानित रकम')}
                value={show(result.value.value)}
                sub={words(result.value.value)}
                tone="accent"
                peek
              />
              <Stat label={L('You invest', 'आप लगाएँगे')} value={show(result.value.invested)} />
              <Stat label={L('Estimated gains', 'अनुमानित फ़ायदा')} value={show(result.value.gains)} />
              <Stat label={L('Grows to', 'बढ़कर')} value={timesText(result.value.value / result.value.invested, L)} />
            </div>
            <Growth {...{ money, L }} rows={result.value.yearly} name="lumpsum" />
          </>
        ) : (
          <Problem problem={result.problem} />
        )
      }
    />
  )
}

function WithdrawPlan({ s, update, money, L }: PlanProps) {
  const result = attempt(() => withdrawPlan(s.drawFrom, s.drawMonthly, s.drawStep, s.sipRate, s.sipYears, s.sipWay))
  const plan = result.value
  const { show, words } = money
  return (
    <Panels
      inputs={
        <>
          <NumberBox
            label={L('Money you have invested', 'निवेश में लगी रकम')}
            prefix={money.symbol}
            locale={money.locale}
            value={s.drawFrom}
            onChange={(drawFrom) => update({ drawFrom })}
            max={MOST_MONEY}
            hint={words(s.drawFrom)}
            slider={{ min: 10_000, max: 50_000_000, step: 10_000 }}
          />
          <NumberBox
            label={L('Take out every month', 'हर महीने निकालें')}
            prefix={money.symbol}
            locale={money.locale}
            value={s.drawMonthly}
            onChange={(drawMonthly) => update({ drawMonthly })}
            max={MOST_MONEY}
            slider={{ min: 500, max: 500_000, step: 500 }}
          />
          <NumberBox
            label={L('Take out more every year', 'हर साल ज़्यादा निकालें')}
            suffix="%"
            value={s.drawStep}
            onChange={(drawStep) => update({ drawStep })}
            max={100}
            slider={{ max: 15, step: 0.5 }}
            hint={L(
              'To keep up with rising prices. 0 keeps it the same.',
              'महँगाई के साथ चलने के लिए। 0 रखने पर रकम वही रहेगी।',
            )}
          />
          <ReturnAndYears {...{ s, update, money, L }} />
          <RateChoice {...{ s, update, money, L }} />
        </>
      }
      results={
        plan ? (
          <>
            <div className="stat-grid">
              {plan.emptyAfter === null ? (
                <Stat
                  label={L('Left at the end', 'अंत में बाकी')}
                  value={show(plan.left)}
                  sub={words(plan.left)}
                  tone="accent"
                  peek
                />
              ) : (
                <Stat
                  label={L('The money lasts', 'पैसा इतना चलेगा')}
                  value={termText(plan.emptyAfter, L)}
                  tone="accent"
                  peek
                />
              )}
              <Stat
                label={L('You take out in all', 'कुल निकालेंगे')}
                value={show(plan.taken)}
                sub={words(plan.taken)}
              />
              <Stat
                label={L('Most you could take a month', 'हर महीने इतना तक निकाल सकते हैं')}
                value={show(plan.sustainable)}
                sub={L('First year, ending at zero', 'पहले साल, अंत में शून्य बचेगा')}
              />
            </div>
            {plan.emptyAfter !== null ? (
              <p className="finance-warning" role="status">
                {L(
                  'It runs out before the end. Take out less, or plan for fewer years.',
                  'पैसा तय समय से पहले ख़त्म हो जाएगा। कम निकालें, या कम साल रखें।',
                )}
              </p>
            ) : null}
            <YearBars
              rows={plan.yearly.map((row) => ({ year: row.year, base: 0, total: row.left }))}
              money={money}
              rest={L('Left at the end of the year', 'साल के अंत में बाकी')}
            />
            <ScheduleTable
              title={L('Year by year', 'साल-दर-साल')}
              fileName="withdrawal-plan"
              money={money}
              columns={[
                { label: L('Year', 'साल') },
                { label: L('Taken out', 'निकाला'), money: true },
                { label: L('Left', 'बाकी'), money: true },
              ]}
              rows={plan.yearly.map((row) => [row.year, row.taken, row.left])}
            />
          </>
        ) : (
          <Problem problem={result.problem} />
        )
      }
    />
  )
}

function GoalPlan({ s, update, money, L }: PlanProps) {
  const result = attempt(() => goalPlan(s.target, s.sipYears, s.sipRate, s.sipStep, s.inflation, s.sipWay))
  const goal = result.value
  const { show, words } = money
  return (
    <Panels
      inputs={
        <>
          <NumberBox
            label={L('How much you want', 'कितनी रकम चाहिए')}
            prefix={money.symbol}
            locale={money.locale}
            value={s.target}
            onChange={(target) => update({ target })}
            max={MOST_MONEY}
            hint={words(s.target)}
            slider={{ min: 10_000, max: 100_000_000, step: 10_000 }}
          />
          <NumberBox
            label={L('Prices rise every year', 'हर साल महँगाई')}
            suffix="%"
            value={s.inflation}
            onChange={(inflation) => update({ inflation })}
            max={100}
            slider={{ max: 15, step: 0.5 }}
            hint={L('Use it when the target is in today’s prices.', 'जब लक्ष्य आज की कीमत में हो, तब भरें।')}
          />
          <NumberBox
            label={L('Increase every year', 'हर साल बढ़ोतरी')}
            suffix="%"
            value={s.sipStep}
            onChange={(sipStep) => update({ sipStep })}
            max={100}
            slider={{ max: 25, step: 1 }}
            hint={L('How much more you can invest each year.', 'हर साल कितना ज़्यादा लगा सकते हैं।')}
          />
          <ReturnAndYears {...{ s, update, money, L }} />
          <RateChoice {...{ s, update, money, L }} />
        </>
      }
      results={
        goal ? (
          <>
            <div className="stat-grid">
              <Stat
                label={
                  s.sipStep > 0
                    ? L('Invest a month, first year', 'पहले साल हर महीने लगाएँ')
                    : L('Invest every month', 'हर महीने लगाएँ')
                }
                value={show(goal.monthly)}
                sub={words(goal.monthly)}
                tone="accent"
                peek
              />
              <Stat label={L('Or once, today', 'या आज एक बार')} value={show(goal.once)} sub={words(goal.once)} />
              {s.inflation > 0 ? (
                <Stat
                  label={L('Target with rising prices', 'महँगाई के साथ लक्ष्य')}
                  value={show(goal.needed)}
                  sub={words(goal.needed)}
                />
              ) : null}
              <Stat label={L('You invest in all', 'कुल लगाएँगे')} value={show(goal.plan.invested)} />
              <Stat label={L('Estimated gains', 'अनुमानित फ़ायदा')} value={show(goal.plan.gains)} />
            </div>
            <Growth {...{ money, L }} rows={goal.plan.yearly} name="goal-plan" />
          </>
        ) : (
          <Problem problem={result.problem} />
        )
      }
    />
  )
}
