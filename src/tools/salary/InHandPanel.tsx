import { Link } from 'react-router-dom'
import { Segmented } from '../../components/Segmented'
import { useEmbed } from '../../lib/embedContext'
import { useI18n } from '../../lib/i18n'
import { EMPLOYER_FUND_LIMIT, inHand, type InHand, type PfWay } from '../../lib/inHand'
import { attempt } from '../../lib/moneyError'
import { encodeSettingsToHash } from '../../lib/prefs'
import type { RentCity } from '../../lib/tax'
import { useMoney } from '../finance/money'
import { NumberBox } from '../finance/NumberBox'
import { Panels, Problem, Stat } from '../finance/parts'
import { ScheduleTable, type Cell } from '../finance/ScheduleTable'
import { MOST_MONEY } from '../finance/settings'
import type { IndiaSettings, UpdateIndia } from './settings'

type Props = { s: IndiaSettings; update: UpdateIndia }

/** Cost to company turned into the money that arrives each month. */
export function InHandPanel({ s, update }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const embedded = useEmbed() !== null
  // Indian pay is in rupees, whatever currency the other tabs use.
  const money = useMoney('INR')
  const { show, words } = money
  const result = attempt(() => inHand(s))
  const pay = result.value
  const month = (yearly: number) => L(`${show(yearly / 12)} a month`, `महीने में ${show(yearly / 12)}`)

  const amount = (
    label: string,
    key:
      | 'bonus'
      | 'insurance'
      | 'professionalTax'
      | 'otherMonthly'
      | 'savings80c'
      | 'health'
      | 'homeLoan'
      | 'otherDeductions'
      | 'rent',
    hint?: string,
    max = MOST_MONEY,
  ) => (
    <NumberBox
      label={label}
      prefix="₹"
      locale={money.locale}
      value={s[key]}
      onChange={(value) => update({ [key]: value })}
      max={max}
      hint={hint}
    />
  )

  return (
    <Panels
      inputs={
        <>
          <NumberBox
            label={L('CTC in the year', 'साल की CTC')}
            prefix="₹"
            locale={money.locale}
            value={s.ctc}
            onChange={(ctc) => update({ ctc })}
            max={MOST_MONEY}
            hint={words(s.ctc)}
            slider={{ min: 200_000, max: 6_000_000, step: 10_000 }}
          />
          <NumberBox
            label={L('Basic pay, part of CTC', 'मूल वेतन, CTC का हिस्सा')}
            suffix="%"
            value={s.basicPct}
            onChange={(basicPct) => update({ basicPct })}
            max={100}
            hint={month((s.ctc * s.basicPct) / 100)}
            slider={{ min: 20, max: 80, step: 1 }}
          />
          <NumberBox
            label={L('HRA, part of basic pay', 'HRA, मूल वेतन का हिस्सा')}
            suffix="%"
            value={s.hraPct}
            onChange={(hraPct) => update({ hraPct })}
            max={100}
            hint={month((s.ctc * s.basicPct * s.hraPct) / 10_000)}
          />
          {amount(
            L('Bonus in the year', 'साल का बोनस'),
            'bonus',
            L(
              'Only the part inside the CTC that is not in the monthly pay.',
              'CTC का वह हिस्सा जो हर महीने के वेतन में नहीं आता।',
            ),
          )}
          <label className="field">
            <span>{L('Provident fund (PF)', 'भविष्य निधि (PF)')}</span>
            <select
              className="text-input"
              value={s.pf}
              onChange={(event) => update({ pf: event.target.value as PfWay })}
            >
              <option value="limit">{L('On the first ₹25,000 a month', 'महीने के पहले ₹25,000 पर')}</option>
              <option value="full">{L('On the whole basic pay', 'पूरे मूल वेतन पर')}</option>
              <option value="none">{L('No PF', 'PF नहीं')}</option>
            </select>
          </label>
          <p className="hint">
            {L(
              '12% from you and 12% from your employer. Your payslip shows which one applies.',
              '12% आपका और 12% कंपनी का। कौन सा लागू है, यह सैलरी स्लिप में दिखता है।',
            )}
          </p>
          {s.pf === 'none' ? null : (
            <label className="row">
              <input type="checkbox" checked={s.pfInside} onChange={(e) => update({ pfInside: e.target.checked })} />
              <span>{L('The CTC includes the employer’s PF', 'CTC में कंपनी का PF शामिल है')}</span>
            </label>
          )}
          <label className="row">
            <input
              type="checkbox"
              checked={s.gratuityInside}
              onChange={(e) => update({ gratuityInside: e.target.checked })}
            />
            <span>{L('The CTC includes gratuity', 'CTC में ग्रेच्युटी शामिल है')}</span>
          </label>

          <details className="finance-more">
            <summary>{L('Insurance, NPS and other cuts', 'बीमा, NPS और बाकी कटौती')}</summary>
            {amount(
              L('Insurance paid by the company', 'कंपनी का दिया बीमा'),
              'insurance',
              L('Yearly, when it is part of the CTC.', 'साल का, अगर CTC में शामिल हो।'),
            )}
            <NumberBox
              label={L('Employer’s NPS, part of basic pay', 'कंपनी का NPS, मूल वेतन का हिस्सा')}
              suffix="%"
              value={s.npsPct}
              onChange={(npsPct) => update({ npsPct })}
              max={100}
              hint={L(
                'Up to 14% is free of tax in the new regime, 10% in the old.',
                'नई व्यवस्था में 14% तक और पुरानी में 10% तक टैक्स नहीं लगता।',
              )}
            />
            {amount(
              L('Professional tax in the year', 'साल का प्रोफ़ेशनल टैक्स'),
              'professionalTax',
              L(
                'Set by your state, at most ₹2,500. Some states have none.',
                'राज्य तय करता है, ज़्यादा से ज़्यादा ₹2,500। कुछ राज्यों में नहीं लगता।',
              ),
              2_500,
            )}
            {amount(
              L('Other cuts each month', 'हर महीने की बाकी कटौती'),
              'otherMonthly',
              L('Meals, transport, ESI or a loan from the company.', 'खाना, आना-जाना, ESI या कंपनी का लोन।'),
            )}
          </details>

          <div className="finance-sub">
            <Segmented
              label={L('Income tax', 'आयकर')}
              value={s.regime}
              onChange={(regime) => update({ regime })}
              options={[
                { value: 'new', label: L('New regime', 'नई व्यवस्था') },
                { value: 'old', label: L('Old regime', 'पुरानी व्यवस्था') },
              ]}
            />
          </div>
          <details className="finance-more">
            <summary>{L('Rent and savings, for the old regime', 'किराया और बचत, पुरानी व्यवस्था के लिए')}</summary>
            {amount(L('Rent you pay each month', 'हर महीने का किराया'), 'rent')}
            <label className="field">
              <span>{L('City', 'शहर')}</span>
              <select
                className="text-input"
                value={s.city}
                onChange={(e) => update({ city: e.target.value as RentCity })}
              >
                <option value="first">{L('Delhi, Mumbai, Kolkata, Chennai', 'दिल्ली, मुंबई, कोलकाता, चेन्नई')}</option>
                <option value="added">
                  {L('Bengaluru, Hyderabad, Pune, Ahmedabad', 'बेंगलुरु, हैदराबाद, पुणे, अहमदाबाद')}
                </option>
                <option value="other">{L('Somewhere else', 'कोई और जगह')}</option>
              </select>
            </label>
            {amount(
              L('80C savings besides PF', 'PF के अलावा 80C की बचत'),
              'savings80c',
              pay
                ? L(
                    `Your own PF of ${show(pay.ownPf)} is counted already. ₹1,50,000 together.`,
                    `आपका ${show(pay.ownPf)} का PF पहले से गिना है। दोनों मिलाकर ₹1,50,000 तक।`,
                  )
                : undefined,
            )}
            {amount(L('Health insurance (80D)', 'स्वास्थ्य बीमा (80D)'), 'health', L('Up to ₹25,000.', '₹25,000 तक।'))}
            {amount(L('Home loan interest', 'होम लोन का ब्याज'), 'homeLoan', L('Up to ₹2,00,000.', '₹2,00,000 तक।'))}
            {amount(L('Other deductions', 'बाकी कटौती'), 'otherDeductions')}
          </details>
        </>
      }
      results={pay ? <Result {...{ s, pay, L, money, embedded }} /> : <Problem problem={result.problem} />}
    />
  )
}

function Result({
  s,
  pay,
  L,
  money,
  embedded,
}: {
  s: IndiaSettings
  pay: InHand
  L: (en: string, hi: string) => string
  money: ReturnType<typeof useMoney>
  embedded: boolean
}) {
  const { show, words } = money
  const other = s.regime === 'new' ? 'old' : 'new'
  const better = pay.regimes[s.regime].total - pay.regimes[other].total
  const otherName = other === 'new' ? L('new regime', 'नई व्यवस्था') : L('old regime', 'पुरानी व्यवस्था')
  const kept =
    pay.employerPf * (s.pfInside ? 1 : 0) + pay.gratuity * (s.gratuityInside ? 1 : 0) + pay.insurance + pay.employerNps

  /** A line with its yearly amount. A month is a twelfth, except where the bonus changes it. */
  const line = (label: string, yearly: number, sign = '', monthly: number | '' = yearly / 12): Cell[] | null =>
    Math.abs(yearly) < 0.5 ? null : [label, monthly === '' ? '' : sign ? -monthly : monthly, sign ? -yearly : yearly]
  const rows = [
    line('CTC', s.ctc),
    s.pfInside ? line(L('Employer’s PF', 'कंपनी का PF'), pay.employerPf, '-') : null,
    s.gratuityInside ? line(L('Gratuity set aside', 'ग्रेच्युटी के लिए रखा'), pay.gratuity, '-') : null,
    line(L('Insurance', 'बीमा'), pay.insurance, '-'),
    line(L('Employer’s NPS', 'कंपनी का NPS'), pay.employerNps, '-'),
    line(L('Pay before cuts', 'कटौती से पहले वेतन'), pay.gross, '', (pay.gross - pay.bonus) / 12),
    line(L('of which basic pay', 'इसमें मूल वेतन'), pay.basic),
    line(L('of which HRA', 'इसमें HRA'), pay.hra),
    line(L('of which other allowances', 'इसमें बाकी भत्ते'), pay.special),
    line(L('of which bonus', 'इसमें बोनस'), pay.bonus, '', ''),
    line(L('Your PF', 'आपका PF'), pay.ownPf, '-'),
    line(L('Professional tax', 'प्रोफ़ेशनल टैक्स'), pay.professionalTax, '-'),
    line(L('Income tax', 'आयकर'), pay.tax, '-', pay.monthlyTax),
    line(L('Other cuts', 'बाकी कटौती'), pay.other, '-'),
    line(L('In hand', 'हाथ में'), pay.yearly, '', pay.monthly),
  ].filter((row) => row !== null)

  return (
    <>
      <div className="stat-grid">
        <Stat
          label={L('In hand each month', 'हर महीने हाथ में')}
          value={show(pay.monthly)}
          sub={L(
            `${Math.round((pay.yearly / s.ctc) * 100)}% of the CTC over the year`,
            `साल भर में CTC का ${Math.round((pay.yearly / s.ctc) * 100)}%`,
          )}
          tone="accent"
          peek
        />
        <Stat label={L('In hand in the year', 'साल भर में हाथ में')} value={show(pay.yearly)} sub={words(pay.yearly)} />
        <Stat
          label={L('Income tax in the year', 'साल का आयकर')}
          value={show(pay.tax)}
          sub={s.regime === 'new' ? L('New regime', 'नई व्यवस्था') : L('Old regime', 'पुरानी व्यवस्था')}
        />
        {pay.bonus > 0 ? (
          <Stat label={L('Bonus after tax', 'टैक्स के बाद बोनस')} value={show(pay.bonusInHand)} />
        ) : null}
        <Stat
          label={L('Goes into your PF', 'आपके PF में जाता है')}
          value={show(pay.ownPf + pay.employerPf)}
          sub={L('Yours and your employer’s, in the year', 'आपका और कंपनी का, साल भर में')}
        />
      </div>
      {better > 0 ? (
        <p className="finance-warning" role="status">
          {L(
            `The ${otherName} would leave you ${show(better)} more in the year.`,
            `${otherName} में साल भर में ${show(better)} ज़्यादा बचेंगे।`,
          )}
        </p>
      ) : (
        <p className="hint">
          {better < 0
            ? L(
                `The ${otherName} would cost ${show(-better)} more in the year.`,
                `${otherName} में साल भर में ${show(-better)} ज़्यादा लगेंगे।`,
              )
            : L('Both regimes cost the same here.', 'यहाँ दोनों व्यवस्थाओं में बराबर टैक्स है।')}
        </p>
      )}
      {pay.raised ? (
        <p className="hint">
          {L(
            `PF and gratuity are counted on ${show(pay.wages / 12)} a month, not on the basic pay alone. The labour codes ask for at least half of the whole pay.`,
            `PF और ग्रेच्युटी सिर्फ़ मूल वेतन पर नहीं, महीने के ${show(pay.wages / 12)} पर गिने गए हैं। नए श्रम क़ानून में यह पूरे वेतन का कम से कम आधा होता है।`,
          )}
        </p>
      ) : null}
      {pay.employerPf + pay.employerNps > EMPLOYER_FUND_LIMIT ? (
        <p className="hint">
          {L(
            'Your employer pays more than ₹7,50,000 a year into PF and NPS. The part above that is taxed as salary, and is counted here.',
            'कंपनी साल में PF और NPS में ₹7,50,000 से ज़्यादा देती है। उससे ऊपर के हिस्से पर वेतन की तरह टैक्स लगता है, और वह यहाँ गिना गया है।',
          )}
        </p>
      ) : null}
      <div className="sal-steps">
        <ScheduleTable
          title={L('How the CTC becomes your pay', 'CTC से आपका वेतन कैसे बनता है')}
          fileName="in-hand-salary"
          money={money}
          open
          columns={[
            { label: L('Part', 'हिस्सा') },
            { label: L('Month', 'महीना'), money: true },
            { label: L('Year', 'साल'), money: true },
          ]}
          rows={rows}
        />
      </div>
      {kept > 0 ? (
        <p className="hint">
          {L(
            `${show(kept)} of the CTC never reaches your bank as salary, but it is still yours or spent on you.`,
            `CTC में से ${show(kept)} वेतन के रूप में बैंक में नहीं आते, पर वे आपके ही हैं या आप पर ख़र्च होते हैं।`,
          )}
        </p>
      ) : null}
      <p className="hint">
        {L(
          'For someone under 60 living in India, with no other income, for tax year 2026-27. Employers take the tax in twelve about equal parts.',
          '60 साल से कम उम्र के, भारत में रहने वाले और बिना दूसरी आय वाले व्यक्ति के लिए, टैक्स वर्ष 2026-27। कंपनी टैक्स लगभग बारह बराबर हिस्सों में काटती है।',
        )}{' '}
        {embedded ? null : (
          <Link
            to={{
              pathname: '/income-tax',
              hash: encodeSettingsToHash({
                gross: Math.round(pay.taxed),
                basic: Math.round(pay.basic),
                hra: Math.round(pay.hra),
                rent: s.rent * 12,
                c80: Math.round(pay.ownPf + s.savings80c),
                health: s.health,
                homeLoan: s.homeLoan,
                oldDeductions: s.otherDeductions,
                professionalTax: s.professionalTax,
                employerNps: Math.round(pay.employerNps),
                ownNps: 0,
                parentsHealth: 0,
                government: false,
                age: 'below60',
                resident: true,
                salaried: true,
                year: '2026-27',
                city: s.city,
              }),
            }}
          >
            {L('See this tax slab by slab', 'यह टैक्स स्लैब के हिसाब से देखें')}
          </Link>
        )}
      </p>
    </>
  )
}
