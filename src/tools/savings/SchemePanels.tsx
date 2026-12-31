import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import { attempt } from '../../lib/moneyError'
import {
  epf,
  EPF_WAGE_LIMIT,
  OFFICIAL_RATES,
  ppf,
  PPF_YEARLY,
  SSY_YEARLY,
  SSY_YEARS,
  sukanya,
  type Rhythm,
  type Scheme,
} from '../../lib/savings'
import type { Money } from '../finance/money'
import { NumberBox } from '../finance/NumberBox'
import { Panels, Problem, Stat, YearBars } from '../finance/parts'
import { ScheduleTable } from '../finance/ScheduleTable'
import { MOST_MONEY } from '../finance/settings'
import type { Words } from '../finance/words'
import { RateBox } from './RateBox'
import type { Settings, Update } from './settings'

type Props = { s: Settings; update: Update; money: Money }

function useL(): Words {
  const { language } = useI18n()
  return (en, hi) => (language === 'hi' ? hi : en)
}

/** The same yearly sum whichever way it is paid, to the rupee, so switching back gives the number typed. */
const inRhythm = (pay: number, from: Rhythm, to: Rhythm) =>
  from === to ? pay : to === 'monthly' ? Math.round((pay / 12) * 100) / 100 : Math.round(pay * 12)

function Deposit({
  pay,
  rhythm,
  onChange,
  most,
  money,
  L,
}: {
  pay: number
  rhythm: Rhythm
  onChange: (pay: number, rhythm: Rhythm) => void
  /** The most that may be paid in a year. */
  most: number
  money: Money
  L: Words
}) {
  const limit = rhythm === 'monthly' ? most / 12 : most
  return (
    <>
      <Segmented
        block
        label={L('You pay in', 'जमा करेंगे')}
        value={rhythm}
        onChange={(next) => onChange(inRhythm(pay, rhythm, next), next)}
        options={[
          { value: 'yearly', label: L('Once a year', 'साल में एक बार') },
          { value: 'monthly', label: L('Every month', 'हर महीने') },
        ]}
      />
      <NumberBox
        label={rhythm === 'monthly' ? L('Deposit every month', 'हर महीने जमा') : L('Deposit every year', 'हर साल जमा')}
        prefix={money.symbol}
        locale={money.locale}
        value={pay}
        onChange={(next) => onChange(next, rhythm)}
        max={limit}
        slider={{ min: rhythm === 'monthly' ? 50 : 500, max: limit, step: rhythm === 'monthly' ? 50 : 500 }}
        hint={
          rhythm === 'monthly'
            ? L(
                `Pay by the 5th, or that month earns nothing on it. The most is ${money.show(most)} a year.`,
                `5 तारीख़ तक जमा करें, वरना उस महीने उस पर ब्याज नहीं मिलता। साल में ज़्यादा से ज़्यादा ${money.show(most)}।`,
              )
            : L(
                `Paid by 5 April it earns for the whole year. The most is ${money.show(most)} a year.`,
                `5 अप्रैल तक जमा करने पर पूरे साल का ब्याज मिलता है। साल में ज़्यादा से ज़्यादा ${money.show(most)}।`,
              )
        }
      />
    </>
  )
}

function SchemeGrowth({
  plan,
  opening,
  money,
  name,
  L,
}: {
  plan: Scheme
  opening: number
  money: Money
  name: string
  L: Words
}) {
  let paid = opening
  return (
    <>
      <YearBars
        rows={plan.rows.map((row) => ({ year: row.year, base: (paid += row.paidIn), total: row.balance }))}
        money={money}
        base={L('Paid in', 'जमा')}
        rest={L('Interest', 'ब्याज')}
      />
      <ScheduleTable
        title={L('Year by year', 'साल-दर-साल')}
        fileName={name}
        money={money}
        columns={[
          { label: L('Year', 'साल') },
          { label: L('Paid in', 'जमा'), money: true },
          { label: L('Interest', 'ब्याज'), money: true },
          { label: L('Balance', 'बैलेंस'), money: true },
        ]}
        rows={plan.rows.map((row) => [row.year, row.paidIn, row.interest, row.balance])}
      />
    </>
  )
}

const quarter = (L: Words) => L('October to December 2026', 'अक्टूबर से दिसंबर 2026')

export function PpfPanel({ s, update, money }: Props) {
  const L = useL()
  const { show, words } = money
  const result = attempt(() => ppf(s.ppfBalance, s.ppfPay, s.ppfRhythm, s.ppfRate, s.ppfYears))
  const plan = result.value
  return (
    <Panels
      inputs={
        <>
          <Deposit
            pay={s.ppfPay}
            rhythm={s.ppfRhythm}
            onChange={(ppfPay, ppfRhythm) => update({ ppfPay, ppfRhythm })}
            most={PPF_YEARLY.max}
            {...{ money, L }}
          />
          <RateBox
            value={s.ppfRate}
            onChange={(ppfRate) => update({ ppfRate })}
            official={OFFICIAL_RATES.ppf}
            period={quarter(L)}
          />
          <NumberBox
            label={L('Years', 'साल')}
            whole
            value={s.ppfYears}
            onChange={(ppfYears) => update({ ppfYears })}
            max={100}
            slider={{ min: 1, max: 50, step: 1 }}
            hint={L(
              'A new account runs for 15 years and can then be extended 5 years at a time.',
              'नया खाता 15 साल का होता है, फिर 5-5 साल बढ़ाया जा सकता है।',
            )}
          />
          <NumberBox
            label={L('Already in the account', 'खाते में पहले से')}
            prefix={money.symbol}
            locale={money.locale}
            value={s.ppfBalance}
            onChange={(ppfBalance) => update({ ppfBalance })}
            max={MOST_MONEY}
            hint={
              words(s.ppfBalance) ||
              L(
                'For an account you have now. Enter the years left above.',
                'अगर खाता पहले से है। ऊपर बचे हुए साल भरें।',
              )
            }
          />
        </>
      }
      results={
        plan ? (
          <>
            <div className="stat-grid">
              <Stat
                label={L('Value at the end', 'अंत में रकम')}
                value={show(plan.value)}
                sub={words(plan.value)}
                tone="accent"
                peek
              />
              <Stat label={L('You pay in', 'आप जमा करेंगे')} value={show(plan.invested)} sub={words(plan.invested)} />
              <Stat label={L('Interest', 'ब्याज')} value={show(plan.interest)} sub={words(plan.interest)} />
            </div>
            <SchemeGrowth {...{ plan, money, L }} opening={s.ppfBalance} name="ppf" />
            <p className="hint">
              {L(
                'One rate is used for all the years. The real one is set every three months. PPF interest is free of income tax.',
                'सभी सालों के लिए एक ही दर मानी गई है। असली दर हर तीन महीने में तय होती है। PPF के ब्याज पर आयकर नहीं लगता।',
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

export function SukanyaPanel({ s, update, money }: Props) {
  const L = useL()
  const { show, words } = money
  const result = attempt(() => sukanya(s.ssyPay, s.ssyRhythm, s.ssyRate))
  const plan = result.value
  return (
    <Panels
      inputs={
        <>
          <Deposit
            pay={s.ssyPay}
            rhythm={s.ssyRhythm}
            onChange={(ssyPay, ssyRhythm) => update({ ssyPay, ssyRhythm })}
            most={SSY_YEARLY.max}
            {...{ money, L }}
          />
          <RateBox
            value={s.ssyRate}
            onChange={(ssyRate) => update({ ssyRate })}
            official={OFFICIAL_RATES.ssy}
            period={quarter(L)}
          />
          <NumberBox
            label={L('Her age when it is opened', 'खाता खोलते समय उसकी उम्र')}
            suffix={L('years', 'साल')}
            whole
            value={s.ssyAge}
            onChange={(ssyAge) => update({ ssyAge })}
            max={9}
            slider={{ max: 9, step: 1 }}
            hint={L('The account can be opened until she turns 10.', 'खाता उसके 10 साल की होने तक खुल सकता है।')}
          />
        </>
      }
      results={
        plan ? (
          <>
            <div className="stat-grid">
              <Stat
                label={L('Value after 21 years', '21 साल बाद रकम')}
                value={show(plan.value)}
                sub={words(plan.value)}
                tone="accent"
                peek
              />
              <Stat
                label={L('She will be', 'तब उसकी उम्र')}
                value={L(`${s.ssyAge + SSY_YEARS} years old`, `${s.ssyAge + SSY_YEARS} साल`)}
              />
              <Stat label={L('You pay in', 'आप जमा करेंगे')} value={show(plan.invested)} sub={words(plan.invested)} />
              <Stat label={L('Interest', 'ब्याज')} value={show(plan.interest)} sub={words(plan.interest)} />
            </div>
            <SchemeGrowth {...{ plan, money, L }} opening={0} name="sukanya-samriddhi" />
            <p className="hint">
              {L(
                'You pay in for 15 years, and it earns interest until 21 years after opening. From 18, up to half can be taken out for her studies. One rate is used for all the years.',
                'पैसा 15 साल जमा होता है, और खाता खुलने के 21 साल तक ब्याज मिलता है। 18 की उम्र से पढ़ाई के लिए आधी रकम तक निकाल सकते हैं। सभी सालों के लिए एक ही दर मानी गई है।',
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

export function EpfPanel({ s, update, money }: Props) {
  const L = useL()
  const { show, words } = money
  const result = attempt(() =>
    epf({
      basic: s.epfBasic,
      balance: s.epfBalance,
      age: s.epfAge,
      retireAt: s.epfRetire,
      raise: s.epfRaise,
      own: s.epfOwn,
      rate: s.epfRate,
      limited: s.epfLimited,
      pension: s.epfPension,
    }),
  )
  const plan = result.value
  const limit = show(EPF_WAGE_LIMIT)
  let paid = s.epfBalance
  return (
    <Panels
      inputs={
        <>
          <NumberBox
            label={L('Basic pay and DA, a month', 'मूल वेतन और DA, हर महीने')}
            prefix={money.symbol}
            locale={money.locale}
            value={s.epfBasic}
            onChange={(epfBasic) => update({ epfBasic })}
            max={MOST_MONEY}
            slider={{ min: 5_000, max: 300_000, step: 1_000 }}
          />
          <NumberBox
            label={L('PF balance now', 'अभी PF में रकम')}
            prefix={money.symbol}
            locale={money.locale}
            value={s.epfBalance}
            onChange={(epfBalance) => update({ epfBalance })}
            max={MOST_MONEY}
            hint={words(s.epfBalance)}
          />
          <div className="finance-pair">
            <NumberBox
              label={L('Your age', 'आपकी उम्र')}
              whole
              value={s.epfAge}
              onChange={(epfAge) => update({ epfAge })}
              max={100}
            />
            <NumberBox
              label={L('Stop working at', 'काम कब छोड़ेंगे')}
              whole
              value={s.epfRetire}
              onChange={(epfRetire) => update({ epfRetire })}
              max={100}
            />
          </div>
          <NumberBox
            label={L('Pay rises every year', 'हर साल वेतन बढ़ोतरी')}
            suffix="%"
            value={s.epfRaise}
            onChange={(epfRaise) => update({ epfRaise })}
            max={100}
            slider={{ max: 20, step: 0.5 }}
          />
          <NumberBox
            label={L('Your share of pay', 'वेतन से आपका हिस्सा')}
            suffix="%"
            value={s.epfOwn}
            onChange={(epfOwn) => update({ epfOwn })}
            max={100}
            slider={{ min: 10, max: 100, step: 1 }}
            hint={L(
              'Usually 12%. More than that is voluntary (VPF).',
              'आम तौर पर 12%। इससे ज़्यादा अपनी मर्ज़ी से (VPF)।',
            )}
          />
          <RateBox
            value={s.epfRate}
            onChange={(epfRate) => update({ epfRate })}
            official={OFFICIAL_RATES.epf}
            period={L('2025-26, the latest year declared', '2025-26 (घोषित हुआ आखिरी साल)')}
          />
          <label className="row">
            <input type="checkbox" checked={s.epfLimited} onChange={(e) => update({ epfLimited: e.target.checked })} />
            <span>
              {L(
                `My PF is cut on ${limit} a month at most, not on my full basic pay`,
                `मेरा PF पूरे मूल वेतन पर नहीं, ज़्यादा से ज़्यादा ${limit} पर कटता है`,
              )}
            </span>
          </label>
          <label className="row">
            <input type="checkbox" checked={s.epfPension} onChange={(e) => update({ epfPension: e.target.checked })} />
            <span>
              {L(
                'I am in the pension scheme (EPS). Your payslip or passbook shows it',
                'मैं पेंशन योजना (EPS) में हूँ। यह वेतन पर्ची या पासबुक में दिखता है',
              )}
            </span>
          </label>
        </>
      }
      results={
        plan ? (
          <>
            <div className="stat-grid">
              <Stat
                label={L(`PF at the age of ${Math.round(s.epfRetire)}`, `${Math.round(s.epfRetire)} की उम्र में PF`)}
                value={show(plan.value)}
                sub={words(plan.value)}
                tone="accent"
                peek
              />
              <Stat label={L('You put in', 'आपका हिस्सा')} value={show(plan.own)} sub={words(plan.own)} />
              <Stat
                label={L('Your employer puts in', 'कंपनी का हिस्सा')}
                value={show(plan.employer)}
                sub={words(plan.employer)}
              />
              <Stat label={L('Interest', 'ब्याज')} value={show(plan.interest)} sub={words(plan.interest)} />
            </div>
            <table className="finance-parts">
              <caption>{L('What goes in every month now', 'अभी हर महीने क्या जमा होता है')}</caption>
              <tbody>
                <tr>
                  <th scope="row">{L('From your pay', 'आपके वेतन से')}</th>
                  <td>{show(plan.first.own)}</td>
                </tr>
                <tr>
                  <th scope="row">{L('Employer, to PF', 'कंपनी से, PF में')}</th>
                  <td>{show(plan.first.employer)}</td>
                </tr>
                {plan.first.pension ? (
                  <tr>
                    <th scope="row">{L('Employer, to the pension scheme', 'कंपनी से, पेंशन योजना में')}</th>
                    <td>{show(plan.first.pension)}</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
            <YearBars
              rows={plan.rows.map((row, i) => ({
                year: i + 1,
                base: (paid += row.own + row.employer),
                total: row.balance,
              }))}
              money={money}
              base={L('Paid in', 'जमा')}
              rest={L('Interest', 'ब्याज')}
            />
            <ScheduleTable
              title={L('Year by year', 'साल-दर-साल')}
              fileName="epf"
              money={money}
              columns={[
                { label: L('Age', 'उम्र') },
                { label: L('You', 'आप'), money: true },
                { label: L('Employer', 'कंपनी'), money: true },
                { label: L('Interest', 'ब्याज'), money: true },
                { label: L('Balance', 'बैलेंस'), money: true },
              ]}
              rows={plan.rows.map((row) => [row.age, row.own, row.employer, row.interest, row.balance])}
            />
            <p className="hint">
              {plan.pension
                ? L(
                    `The employer pays 12% too. 8.33% of pay up to ${limit} goes to the pension scheme, ${show(plan.pension)} in all here, and is not part of this balance.`,
                    `कंपनी भी 12% देती है। इसमें से ${limit} तक के वेतन का 8.33% पेंशन योजना में जाता है, यहाँ कुल ${show(plan.pension)}, और वह इस रकम में शामिल नहीं है।`,
                  )
                : L(
                    'The employer pays 12% too, and all of it goes to PF here.',
                    'कंपनी भी 12% देती है, और यहाँ वह पूरा PF में जाता है।',
                  )}{' '}
              {L(
                'Interest on what you put in above ₹2.5 lakh a year is taxed.',
                'साल में ₹2.5 लाख से ज़्यादा के अपने हिस्से पर मिले ब्याज पर टैक्स लगता है।',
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
