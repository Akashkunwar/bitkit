import { Segmented } from '../../components/Segmented'
import { parseDate } from '../../lib/dates'
import { useI18n } from '../../lib/i18n'
import { attempt } from '../../lib/moneyError'
import { showDate } from '../../lib/numberStyle'
import { NPS_CHECKED, NPS_MIDDLE, NPS_MIDDLE_LUMP, NPS_SMALL, npsPlan } from '../../lib/retirement'
import { useMoney } from '../finance/money'
import { NumberBox } from '../finance/NumberBox'
import { Panels, Problem, Stat, YearBars } from '../finance/parts'
import { ScheduleTable } from '../finance/ScheduleTable'
import { MOST_MONEY } from '../finance/settings'
import type { Settings, Update } from './settings'

const percent = (share: number) => `${Number((share * 100).toFixed(1))}%`

/** What an NPS account could be worth at 60, and the pension it buys. */
export function NpsPanel({ s, update }: { s: Settings; update: Update }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const money = useMoney('INR')
  const { show, words } = money
  const result = attempt(() =>
    npsPlan({
      age: s.npsAge,
      retireAt: s.npsRetireAt,
      monthly: s.npsMonthly,
      step: s.npsStep,
      balance: s.npsBalance,
      annualReturn: s.npsReturn,
      job: s.npsJob,
      annuityPct: s.npsAnnuity,
      annuityRate: s.npsRate,
      inflation: s.npsInflation,
    }),
  )
  const plan = result.value
  const checked = showDate(parseDate(NPS_CHECKED)!, { day: 'numeric', month: 'long', year: 'numeric' }, language)

  const rule = (corpus: number) =>
    corpus <= NPS_SMALL
      ? L(
          `Up to ${show(NPS_SMALL)}, you may take out everything.`,
          `${show(NPS_SMALL)} तक हो, तो पूरा पैसा निकाल सकते हैं।`,
        )
      : corpus <= NPS_MIDDLE
        ? s.npsJob === 'government'
          ? L(
              `Between ${show(NPS_SMALL)} and ${show(NPS_MIDDLE)}, you may take out ${show(NPS_MIDDLE_LUMP)} or 60%, whichever is more. The rest buys a pension. With ${show(NPS_MIDDLE_LUMP)}, the rest can also be paid out over at least six years.`,
              `${show(NPS_SMALL)} से ${show(NPS_MIDDLE)} के बीच हो, तो ${show(NPS_MIDDLE_LUMP)} या 60%, जो ज़्यादा हो, निकाल सकते हैं। बाकी से पेंशन मिलती है। ${show(NPS_MIDDLE_LUMP)} लेने पर बाकी पैसा कम से कम छह साल में थोड़ा-थोड़ा भी मिल सकता है।`,
            )
          : L(
              `Between ${show(NPS_SMALL)} and ${show(NPS_MIDDLE)}, at least 20% has to buy a pension. Or you take ${show(NPS_MIDDLE_LUMP)}, and the rest is paid out over at least six years.`,
              `${show(NPS_SMALL)} से ${show(NPS_MIDDLE)} के बीच हो, तो कम से कम 20% से पेंशन ख़रीदनी होती है। या ${show(NPS_MIDDLE_LUMP)} लें, और बाकी कम से कम छह साल में थोड़ा-थोड़ा मिलता है।`,
            )
        : s.npsJob === 'government'
          ? L(
              'In a government job at least 40% has to buy a pension.',
              'सरकारी नौकरी में कम से कम 40% से पेंशन ख़रीदनी होती है।',
            )
          : L(
              'Outside government jobs at least 20% has to buy a pension.',
              'सरकारी नौकरी के अलावा कम से कम 20% से पेंशन ख़रीदनी होती है।',
            )

  return (
    <Panels
      inputs={
        <>
          <NumberBox
            label={L('Your age now', 'अभी आपकी उम्र')}
            value={s.npsAge}
            onChange={(npsAge) => update({ npsAge })}
            max={84}
            whole
            slider={{ min: 18, max: 75, step: 1 }}
          />
          <NumberBox
            label={L('Take it out at', 'पैसा निकालने की उम्र')}
            value={s.npsRetireAt}
            onChange={(npsRetireAt) => update({ npsRetireAt })}
            min={60}
            max={85}
            whole
            hint={L('60 to 85. Leaving earlier has other rules.', '60 से 85। इससे पहले निकलने के नियम अलग हैं।')}
          />
          <NumberBox
            label={L('Paid in each month', 'हर महीने जमा')}
            prefix="₹"
            locale={money.locale}
            value={s.npsMonthly}
            onChange={(npsMonthly) => update({ npsMonthly })}
            max={MOST_MONEY}
            hint={L('Yours and your employer’s together.', 'आपका और कंपनी का, दोनों मिलाकर।')}
            slider={{ min: 500, max: 100_000, step: 500 }}
          />
          <NumberBox
            label={L('In the account now', 'खाते में अभी')}
            prefix="₹"
            locale={money.locale}
            value={s.npsBalance}
            onChange={(npsBalance) => update({ npsBalance })}
            max={MOST_MONEY}
            hint={words(s.npsBalance)}
          />
          <NumberBox
            label={L('Expected return (per year)', 'अनुमानित रिटर्न (सालाना)')}
            suffix="%"
            value={s.npsReturn}
            onChange={(npsReturn) => update({ npsReturn })}
            max={30}
            slider={{ min: 1, max: 15, step: 0.5 }}
            hint={L('A guess. It depends on the funds you choose.', 'सिर्फ़ अनुमान। यह चुने हुए फ़ंड पर निर्भर है।')}
          />
          <Segmented
            label={L('Your job', 'आपकी नौकरी')}
            value={s.npsJob}
            onChange={(npsJob) => update({ npsJob })}
            options={[
              { value: 'other', label: L('Private or own work', 'निजी या अपना काम') },
              { value: 'government', label: L('Government', 'सरकारी') },
            ]}
          />
          <NumberBox
            label={L('Used to buy a pension', 'पेंशन ख़रीदने में')}
            suffix="%"
            value={s.npsAnnuity}
            onChange={(npsAnnuity) => update({ npsAnnuity })}
            max={100}
            slider={{ max: 100, step: 5 }}
            hint={plan ? rule(plan.corpus) : undefined}
          />
          <details className="finance-more">
            <summary>{L('Pension rate and prices', 'पेंशन की दर और महँगाई')}</summary>
            <NumberBox
              label={L('Pension rate (per year)', 'पेंशन की दर (सालाना)')}
              suffix="%"
              value={s.npsRate}
              onChange={(npsRate) => update({ npsRate })}
              max={30}
              hint={L(
                'Insurers quote it on the day you buy. It is higher when no money goes back to the family.',
                'बीमा कंपनी यह दर ख़रीदने के दिन बताती है। परिवार को पैसा वापस न मिलना हो, तो दर ज़्यादा होती है।',
              )}
            />
            <NumberBox
              label={L('You pay in more every year', 'हर साल जमा में बढ़ोतरी')}
              suffix="%"
              value={s.npsStep}
              onChange={(npsStep) => update({ npsStep })}
              max={30}
            />
            <NumberBox
              label={L('Prices rise every year', 'हर साल महँगाई')}
              suffix="%"
              value={s.npsInflation}
              onChange={(npsInflation) => update({ npsInflation })}
              max={30}
            />
          </details>
        </>
      }
      results={
        plan ? (
          <>
            <div className="stat-grid">
              <Stat
                label={L('Pension a month', 'महीने की पेंशन')}
                value={show(plan.pension)}
                sub={L(
                  `Buys what ${show(plan.pensionToday)} buys today`,
                  `आज की कीमतों में ${show(plan.pensionToday)} जैसी`,
                )}
                tone="accent"
                peek
              />
              <Stat
                label={L(`In the account at ${s.npsRetireAt}`, `${s.npsRetireAt} की उम्र में खाते में`)}
                value={show(plan.corpus)}
                sub={words(plan.corpus)}
              />
              <Stat label={L('You can take out', 'निकाल सकते हैं')} value={show(plan.lump)} sub={words(plan.lump)} />
              <Stat
                label={L('Buys the pension', 'पेंशन ख़रीदने में')}
                value={show(plan.annuity)}
                sub={L(`${percent(plan.share)} of the money`, `पैसे का ${percent(plan.share)}`)}
              />
              <Stat label={L('Paid in', 'जमा किया')} value={show(plan.invested)} />
              <Stat label={L('Estimated growth', 'अनुमानित बढ़त')} value={show(plan.gains)} />
            </div>
            {plan.least > s.npsAnnuity / 100 + 1e-9 ? (
              <p className="finance-warning" role="status">
                {L(
                  `You chose ${percent(s.npsAnnuity / 100)} for the pension. The rules ask for at least ${percent(plan.least)}, so that is used.`,
                  `आपने पेंशन के लिए ${percent(s.npsAnnuity / 100)} चुना है। नियम कम से कम ${percent(plan.least)} माँगते हैं, इसलिए वही लिया गया है।`,
                )}
              </p>
            ) : null}
            <p className="hint">
              {plan.lump > plan.taxFree + 1
                ? L(
                    `${show(plan.taxFree)} of the lump sum is free of tax for certain, 60% of the money. The law does not say so for the other ${show(plan.lump - plan.taxFree)}, so plan for tax on it. The pension is taxed as income.`,
                    `निकाली रकम में से ${show(plan.taxFree)} पर पक्का टैक्स नहीं लगता, यानी पैसे के 60% पर। बाकी ${show(plan.lump - plan.taxFree)} के लिए क़ानून साफ़ नहीं कहता, इसलिए उस पर टैक्स मानकर चलें। पेंशन पर आय की तरह टैक्स लगता है।`,
                  )
                : L(
                    'The lump sum is free of tax. The pension is taxed as income.',
                    'एक साथ निकाली रकम पर टैक्स नहीं लगता। पेंशन पर आय की तरह टैक्स लगता है।',
                  )}
            </p>
            <YearBars
              rows={plan.rows.map((row, index) => ({ year: index + 1, base: row.invested, total: row.value }))}
              money={money}
              base={L('Paid in', 'जमा')}
              rest={L('Growth', 'बढ़त')}
            />
            <ScheduleTable
              title={L('Year by year', 'साल-दर-साल')}
              fileName="nps"
              money={money}
              columns={[
                { label: L('Age', 'उम्र') },
                { label: L('Paid in, so far', 'अब तक जमा'), money: true },
                { label: L('Value', 'कुल रकम'), money: true },
              ]}
              rows={plan.rows.map((row) => [row.age, row.invested, row.value])}
            />
            <p className="hint">
              {L(
                `NPS exit rules of December 2025, last checked on ${checked}.`,
                `NPS से निकलने के दिसंबर 2025 के नियम, ${checked} को जाँचे गए।`,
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
