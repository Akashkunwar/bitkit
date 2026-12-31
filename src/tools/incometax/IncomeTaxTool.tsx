import { useEffect, useState } from 'react'
import { Peek } from '../../components/Peek'
import { PresetBar } from '../../components/PresetBar'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { parseDate } from '../../lib/dates'
import { useI18n } from '../../lib/i18n'
import { showDate } from '../../lib/numberStyle'
import { usableSettings, useToolSettings } from '../../lib/prefs'
import { useShareLink } from '../../lib/shareLink'
import {
  compareTax,
  isMetro,
  TAX_CHECKED,
  TAX_YEARS,
  type AgeBand,
  type DeductionId,
  type RegimeResult,
  type RentCity,
} from '../../lib/tax'
import {
  moveTaxSettings,
  splitDeductions,
  TAX_ALL,
  TAX_DEFAULTS,
  TAX_MORE,
  TAX_RULES,
  TAX_SECTIONS,
} from '../../lib/taxSettings'
import { useMoney } from '../finance/money'
import { NumberBox } from '../finance/NumberBox'
import { Panels, Stat } from '../finance/parts'
import { MOST_MONEY, pick } from '../finance/settings'
import { DeductionFields, TaxGroup } from './DeductionFields'
import { SlabTable } from './SlabTable'
import './incometax.css'

export default function IncomeTaxTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { settings, update, preview } = useToolSettings('incometax', TAX_ALL, TAX_RULES)
  const s = { ...settings, ...splitDeductions(settings) }
  const [regime, setRegime] = useState<'new' | 'old' | null>(null)
  useShareLink({
    // A link from before the sections has one amount for all of them, so none of this visitor's own may stay.
    settings: [pick(s, TAX_DEFAULTS) as typeof TAX_DEFAULTS, (linked) => preview({ ...TAX_SECTIONS, ...linked })],
    more: [pick(s, TAX_MORE) as typeof TAX_MORE, preview],
    sections: [pick(s, TAX_SECTIONS) as typeof TAX_SECTIONS, preview],
  })
  useEffect(() => {
    // Numbers that came with the link stay.
    const linked = window.location.hash.length > 1
    void moveTaxSettings().then((old) => {
      if (old && !linked) update(old)
    })
  }, [update])

  // Indian tax is in rupees, whatever currency the other calculators use.
  const money = useMoney('INR')
  const { show, words } = money
  const metro = isMetro(s.city, s.year)
  const tax = compareTax({
    gross: s.gross,
    salaried: s.salaried,
    age: s.age,
    resident: s.resident,
    basic: s.basic,
    hraReceived: s.hra,
    rentPaid: s.rent,
    metro,
    oldDeductions: s.oldDeductions,
    claims: s,
  })
  const best = tax.better === 'old' ? tax.old : tax.new
  const shownRegime = regime ?? (tax.better === 'old' ? 'old' : 'new')
  const saving = Math.abs(tax.old.total - tax.new.total)
  const share = (result: RegimeResult) =>
    s.gross > 0
      ? L(
          `${((result.total / s.gross) * 100).toFixed(1)}% of your income`,
          `आपकी आय का ${((result.total / s.gross) * 100).toFixed(1)}%`,
        )
      : undefined
  const newName = L('New regime', 'नई व्यवस्था')
  const oldName = L('Old regime', 'पुरानी व्यवस्था')

  const names: Record<DeductionId, string> = {
    employerNps: L('Employer’s NPS', 'कंपनी का NPS'),
    professionalTax: L('Professional tax', 'प्रोफ़ेशनल टैक्स'),
    homeLoan: L('Home loan interest', 'होम लोन का ब्याज'),
    c80: L('80C savings', '80C की बचत'),
    ownNps: L('Own NPS', 'अपना NPS'),
    health: L('Health insurance', 'स्वास्थ्य बीमा'),
    parentsHealth: L('Parents’ health insurance', 'माता-पिता का स्वास्थ्य बीमा'),
    other: L('Other deductions', 'बाकी कटौती'),
  }

  const minus = (value: number) => (value > 0 ? `− ${show(value)}` : show(0))
  const plus = (value: number) => (value > 0 ? `+ ${show(value)}` : show(0))
  const lines: { label: string; of: (result: RegimeResult) => string; always?: boolean; strong?: boolean }[] = [
    { label: L('Income', 'आय'), of: () => show(s.gross), always: true },
    { label: L('Standard deduction', 'मानक कटौती'), of: (r) => minus(r.standardDeduction) },
    { label: L('House rent exemption', 'मकान किराये की छूट'), of: (r) => minus(r.hraExemption) },
    ...(Object.keys(names) as DeductionId[]).map((id) => ({
      label: names[id],
      of: (r: RegimeResult) => minus(r.deductions.find((item) => item.id === id)?.counted ?? 0),
    })),
    { label: L('Taxable income', 'कर योग्य आय'), of: (r) => show(r.taxable), always: true, strong: true },
    { label: L('Tax by slabs', 'स्लैब से टैक्स'), of: (r) => show(r.slabTax), always: true },
    { label: L('Rebate for residents', 'निवासी को छूट (रिबेट)'), of: (r) => minus(r.rebate) },
    { label: L('Surcharge', 'सरचार्ज'), of: (r) => plus(r.surcharge + r.relief) },
    { label: L('Marginal relief', 'सीमांत राहत'), of: (r) => minus(r.relief) },
    { label: L('Health and education cess, 4%', 'स्वास्थ्य और शिक्षा उपकर, 4%'), of: (r) => plus(r.cess) },
    { label: L('Total tax', 'कुल टैक्स'), of: (r) => show(r.total), always: true, strong: true },
  ]
  const nothing = show(0)
  const shown = lines.filter((line) => line.always || line.of(tax.old) !== nothing || line.of(tax.new) !== nothing)
  const checked = showDate(parseDate(TAX_CHECKED)!, { day: 'numeric', month: 'long', year: 'numeric' }, language)

  return (
    <ToolLayout
      title="Income tax calculator (India)"
      lede="Compare the old and new regime for tax year 2026-27 or the year before, with every deduction, and see the tax slab by slab."
    >
      <div className="toolbar finance-toolbar tax-years">
        <Segmented
          label={L('Income earned in', 'किस साल की कमाई')}
          value={s.year}
          onChange={(year) => update({ year })}
          options={TAX_YEARS.map((year) => ({ value: year, label: year }))}
        />
        <p className="hint">
          {s.year === '2026-27'
            ? L(
                'Tax year 2026-27: what you earn from April 2026 to March 2027.',
                'टैक्स वर्ष 2026-27: अप्रैल 2026 से मार्च 2027 तक की कमाई।',
              )
            : L(
                'Financial year 2025-26, also called AY 2026-27: April 2025 to March 2026.',
                'वित्त वर्ष 2025-26, जिसे AY 2026-27 भी कहते हैं: अप्रैल 2025 से मार्च 2026।',
              )}
        </p>
      </div>

      <Panels
        inputs={
          <>
            <NumberBox
              label={L('Income in the year', 'साल भर की आय')}
              prefix="₹"
              locale={money.locale}
              value={s.gross}
              onChange={(gross) => update({ gross })}
              max={MOST_MONEY}
              hint={words(s.gross) || L('Before anything is taken off.', 'कुछ भी कटने से पहले।')}
              slider={{ max: 5_000_000, step: 10_000 }}
            />
            <label className="row">
              <input type="checkbox" checked={s.salaried} onChange={(e) => update({ salaried: e.target.checked })} />
              <span>
                {L('I have a salary or a pension (standard deduction)', 'मुझे वेतन या पेंशन मिलती है (मानक कटौती)')}
              </span>
            </label>
            <label className="field">
              <span>{L('Age', 'उम्र')}</span>
              <select className="text-input" value={s.age} onChange={(e) => update({ age: e.target.value as AgeBand })}>
                <option value="below60">{L('Under 60', '60 से कम')}</option>
                <option value="senior">{L('60 to 79', '60 से 79')}</option>
                <option value="super">{L('80 or older', '80 या ज़्यादा')}</option>
              </select>
            </label>
            <label className="row">
              <input type="checkbox" checked={s.resident} onChange={(e) => update({ resident: e.target.checked })} />
              <span>{L('Resident in India for tax', 'टैक्स के लिए भारत का निवासी')}</span>
            </label>
            {s.resident ? null : (
              <p className="hint">
                {L(
                  'The rebate, and the higher old-regime limits from the age of 60, are for residents only.',
                  'रिबेट, और पुरानी व्यवस्था में 60 की उम्र से मिलने वाली ऊँची सीमा, सिर्फ़ निवासियों के लिए है।',
                )}
              </p>
            )}

            <DeductionFields
              s={s}
              update={update}
              tax={tax}
              money={money}
              rent={
                s.salaried ? (
                  <TaxGroup
                    name={L('House rent (HRA)', 'मकान किराया (HRA)')}
                    counted={show(tax.old.hraExemption)}
                    open={s.rent > 0}
                  >
                    <NumberBox
                      label={L('Rent paid in the year', 'साल भर का किराया')}
                      prefix="₹"
                      locale={money.locale}
                      value={s.rent}
                      onChange={(rent) => update({ rent })}
                      max={MOST_MONEY}
                      slider={{ max: 2_000_000, step: 5_000 }}
                    />
                    <NumberBox
                      label={L('HRA received in the year', 'साल भर में मिला HRA')}
                      prefix="₹"
                      locale={money.locale}
                      value={s.hra}
                      onChange={(hra) => update({ hra })}
                      max={MOST_MONEY}
                      slider={{ max: 2_000_000, step: 5_000 }}
                    />
                    <NumberBox
                      label={L('Basic pay and DA in the year', 'साल भर का मूल वेतन और DA')}
                      prefix="₹"
                      locale={money.locale}
                      value={s.basic}
                      onChange={(basic) => update({ basic })}
                      max={MOST_MONEY}
                      slider={{ max: 5_000_000, step: 10_000 }}
                    />
                    <label className="field">
                      <span>{L('City of the rented home', 'किराये का घर किस शहर में है')}</span>
                      <select
                        className="text-input"
                        value={s.city}
                        aria-describedby="tax-city"
                        onChange={(e) => update({ city: e.target.value as RentCity })}
                      >
                        <option value="first">
                          {L('Mumbai, Delhi, Kolkata or Chennai', 'मुंबई, दिल्ली, कोलकाता या चेन्नई')}
                        </option>
                        <option value="added">
                          {L('Bengaluru, Hyderabad, Pune or Ahmedabad', 'बेंगलुरु, हैदराबाद, पुणे या अहमदाबाद')}
                        </option>
                        <option value="other">{L('Any other place', 'कोई और जगह')}</option>
                      </select>
                    </label>
                    <p className="hint" id="tax-city">
                      {metro
                        ? L('Up to 50% of basic pay counts here.', 'यहाँ मूल वेतन के 50% तक गिना जाता है।')
                        : L('Up to 40% of basic pay counts here.', 'यहाँ मूल वेतन के 40% तक गिना जाता है।')}{' '}
                      {s.city === 'added'
                        ? L(
                            'These four cities moved from 40% to 50% with the tax year 2026-27.',
                            'ये चार शहर टैक्स वर्ष 2026-27 से 40% से 50% में आए।',
                          )
                        : ''}
                    </p>
                  </TaxGroup>
                ) : null
              }
            />
          </>
        }
        results={
          <>
            <Peek
              label={
                tax.better === 'tie'
                  ? L('Same in both', 'दोनों में बराबर')
                  : `${tax.better === 'new' ? newName : oldName} (${L('lower', 'कम')})`
              }
            >
              {show(best.total)}
            </Peek>
            <div className="stat-grid">
              <Stat
                label={newName}
                value={show(tax.new.total)}
                sub={share(tax.new)}
                tone={tax.better === 'old' ? undefined : 'accent'}
              />
              <Stat
                label={oldName}
                value={show(tax.old.total)}
                sub={share(tax.old)}
                tone={tax.better === 'old' ? 'accent' : undefined}
              />
            </div>
            <p className="compare-verdict">
              {tax.better === 'tie'
                ? L('Both regimes cost the same.', 'दोनों व्यवस्थाओं में टैक्स बराबर है।')
                : tax.better === 'new'
                  ? L(`The new regime costs ${show(saving)} less.`, `नई व्यवस्था में ${show(saving)} कम टैक्स है।`)
                  : L(`The old regime costs ${show(saving)} less.`, `पुरानी व्यवस्था में ${show(saving)} कम टैक्स है।`)}
            </p>
            <table className="compare-table" data-count={2}>
              <caption className="visually-hidden">{L('How the tax adds up', 'टैक्स का पूरा हिसाब')}</caption>
              <thead>
                <tr>
                  <td />
                  <th scope="col">{newName}</th>
                  <th scope="col">{oldName}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((line) => (
                  <tr key={line.label} data-strong={line.strong || undefined}>
                    <th scope="row">{line.label}</th>
                    <td>{line.of(tax.new)}</td>
                    <td>{line.of(tax.old)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <SlabTable
              regime={shownRegime}
              onRegime={setRegime}
              result={shownRegime === 'old' ? tax.old : tax.new}
              money={money}
            />
            <p className="hint">
              {L(
                `Rules last checked on ${checked}. The slabs are the same for both years. Income taxed at special rates, such as gains on shares, is not included.`,
                `नियम आखिरी बार ${checked} को जाँचे गए। दोनों सालों की स्लैब एक जैसी हैं। ख़ास दर वाली आय, जैसे शेयरों का फ़ायदा, इसमें शामिल नहीं है।`,
              )}
            </p>
          </>
        }
      />

      <PresetBar
        toolId="incometax"
        example={L('With home loan deduction', 'होम लोन की कटौती के साथ')}
        snapshot={s}
        onApply={(value) => update({ ...TAX_SECTIONS, ...usableSettings(value, TAX_ALL, TAX_RULES) })}
      />
    </ToolLayout>
  )
}
