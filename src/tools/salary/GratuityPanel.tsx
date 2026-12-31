import { gratuity, GRATUITY_LIMIT, type JobKind } from '../../lib/gratuity'
import { useI18n } from '../../lib/i18n'
import { attempt } from '../../lib/moneyError'
import { showNumber } from '../../lib/numberStyle'
import { useMoney } from '../finance/money'
import { NumberBox } from '../finance/NumberBox'
import { Panels, Problem, Stat } from '../finance/parts'
import { MOST_MONEY } from '../finance/settings'
import type { IndiaSettings, UpdateIndia } from './settings'

/** The thank-you sum an employer owes when a job in India ends. */
export function GratuityPanel({ s, update }: { s: IndiaSettings; update: UpdateIndia }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const money = useMoney('INR')
  const { show, words } = money
  const outside = s.gKind === 'outside'
  const result = attempt(() =>
    gratuity({
      basic: s.gBasic,
      total: outside ? 0 : s.gTotal,
      years: s.gYears,
      months: s.gMonths,
      kind: s.gKind,
      forced: s.gForced && !outside,
    }),
  )
  const found = result.value
  const years = (value: number) => showNumber(value, { maximumFractionDigits: 2 })
  const need = s.gKind === 'fixed' ? L('one year', 'एक साल') : L('five years', 'पाँच साल')

  return (
    <Panels
      inputs={
        <>
          <NumberBox
            label={L('Last basic pay and DA, a month', 'आख़िरी मूल वेतन और DA, महीने का')}
            prefix="₹"
            locale={money.locale}
            value={s.gBasic}
            onChange={(gBasic) => update({ gBasic })}
            max={MOST_MONEY}
            hint={words(s.gBasic)}
            slider={{ min: 5_000, max: 300_000, step: 500 }}
          />
          {outside ? null : (
            <NumberBox
              label={L('Whole pay, a month', 'पूरा वेतन, महीने का')}
              prefix="₹"
              locale={money.locale}
              value={s.gTotal}
              onChange={(gTotal) => update({ gTotal })}
              max={MOST_MONEY}
              hint={L(
                'With HRA and all allowances, before cuts. Leave 0 if you do not know it.',
                'HRA और सभी भत्तों के साथ, कटौती से पहले। पता न हो तो 0 रहने दें।',
              )}
            />
          )}
          <div className="finance-pair">
            <NumberBox
              label={L('Years worked', 'काम के साल')}
              value={s.gYears}
              onChange={(gYears) => update({ gYears })}
              max={60}
              whole
            />
            <NumberBox
              label={L('and months', 'और महीने')}
              value={s.gMonths}
              onChange={(gMonths) => update({ gMonths })}
              max={11}
              whole
            />
          </div>
          <label className="field">
            <span>{L('Kind of job', 'किस तरह की नौकरी')}</span>
            <select
              className="text-input"
              value={s.gKind}
              onChange={(event) => update({ gKind: event.target.value as JobKind })}
            >
              <option value="regular">{L('Regular', 'स्थायी')}</option>
              <option value="fixed">{L('For a fixed term', 'तय समय के लिए')}</option>
              <option value="outside">{L('Employer with fewer than 10 people', '10 से कम लोगों वाली कंपनी')}</option>
            </select>
          </label>
          {outside ? null : (
            <label className="row">
              <input type="checkbox" checked={s.gForced} onChange={(e) => update({ gForced: e.target.checked })} />
              <span>{L('It ended through death or disablement', 'नौकरी मृत्यु या विकलांगता से ख़त्म हुई')}</span>
            </label>
          )}
        </>
      }
      results={
        found ? (
          <>
            <div className="stat-grid">
              <Stat
                label={outside ? L('Usual amount', 'आम तौर पर') : L('Gratuity', 'ग्रेच्युटी')}
                value={show(found.amount)}
                sub={words(found.amount)}
                tone="accent"
                peek
              />
              <Stat label={L('Years counted', 'गिने गए साल')} value={years(found.counted)} />
              <Stat label={L('Monthly wages used', 'महीने का वेतन जो गिना गया')} value={show(found.wages)} />
            </div>
            {found.eligible ? null : (
              <p className="finance-warning" role="status">
                {outside
                  ? L('Nothing is counted for less than one full year.', 'एक पूरे साल से कम के लिए कुछ नहीं गिना जाता।')
                  : L(
                      `This job needs ${need} of service first. After that it would be ${show(found.full)} on these numbers.`,
                      `इस नौकरी में पहले ${need} पूरे होने चाहिए। अभी के अंकों पर रकम ${show(found.full)} बनती है।`,
                    )}
              </p>
            )}
            <p>
              {outside
                ? L(
                    `${show(found.wages)} ÷ 2 × ${years(found.counted)} years = ${show(found.full)}`,
                    `${show(found.wages)} ÷ 2 × ${years(found.counted)} साल = ${show(found.full)}`,
                  )
                : L(
                    `${show(found.wages)} × 15 ÷ 26 × ${years(found.counted)} years = ${show(found.full)}`,
                    `${show(found.wages)} × 15 ÷ 26 × ${years(found.counted)} साल = ${show(found.full)}`,
                  )}
            </p>
            {found.capped ? (
              <p className="hint">
                {L(
                  `The law stops at ${show(GRATUITY_LIMIT)}. An employer may pay more, but that part is taxed.`,
                  `क़ानून में सीमा ${show(GRATUITY_LIMIT)} है। कंपनी ज़्यादा दे सकती है, पर उस हिस्से पर टैक्स लगता है।`,
                )}
              </p>
            ) : null}
            {found.wages > s.gBasic ? (
              <p className="hint">
                {L(
                  'Half of the whole pay is used, because it is more than the basic pay. The labour codes have asked for this since 21 November 2025.',
                  'पूरे वेतन का आधा लिया गया है, क्योंकि वह मूल वेतन से ज़्यादा है। श्रम क़ानूनों में 21 नवंबर 2025 से यही नियम है।',
                )}
              </p>
            ) : null}
            <p className="hint">
              {outside
                ? L(
                    'The law does not make so small an employer pay gratuity. This is half a month’s pay for each full year, the rule used for tax. Your contract may say something else.',
                    'इतनी छोटी कंपनी पर ग्रेच्युटी देने की क़ानूनी मजबूरी नहीं है। यह हर पूरे साल के लिए आधे महीने का वेतन है, जो नियम टैक्स में चलता है। आपके अनुबंध में कुछ और हो सकता है।',
                  )
                : s.gKind === 'fixed'
                  ? L(
                      'For a fixed term, every month counts, once a year is complete.',
                      'तय समय की नौकरी में एक साल पूरा होने के बाद हर महीना गिना जाता है।',
                    )
                  : L(
                      'More than six months over a full year count as one more year. Six months or less are left out.',
                      'पूरे साल के ऊपर छह महीने से ज़्यादा हों तो एक और साल गिना जाता है। छह महीने या उससे कम नहीं गिने जाते।',
                    )}{' '}
              {L(
                `Up to ${show(GRATUITY_LIMIT)} over your whole working life is free of tax in a private job.`,
                `निजी नौकरी में पूरे कामकाजी जीवन में ${show(GRATUITY_LIMIT)} तक पर टैक्स नहीं लगता।`,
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
