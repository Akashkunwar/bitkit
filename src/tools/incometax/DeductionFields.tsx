import { useState, type ReactNode } from 'react'
import { useI18n } from '../../lib/i18n'
import type { DeductionId, RegimeResult, TaxComparison } from '../../lib/tax'
import type { TaxSettings } from '../../lib/taxSettings'
import type { Money } from '../finance/money'
import { NumberBox } from '../finance/NumberBox'
import { MOST_MONEY } from '../finance/settings'

type Props = {
  /** The settings, with 80C and the other deductions already told apart. */
  s: TaxSettings
  update: (patch: Partial<TaxSettings>) => void
  tax: TaxComparison
  money: Money
  /** The house rent questions, which belong to the same list. */
  rent: ReactNode
}

const countedOf = (result: RegimeResult, ids: DeductionId[]) =>
  result.deductions.filter(({ id }) => ids.includes(id)).reduce((sum, { counted }) => sum + counted, 0)

/** A part of the list that opens, with what counts from it on the right. */
export function TaxGroup({
  name,
  counted,
  open,
  children,
}: {
  name: string
  counted: string
  open?: boolean
  children: ReactNode
}) {
  // Opens for an amount that comes with a link or a saved set, and never closes by itself:
  // an amount being cleared to type another one is 0 for a moment.
  const [shown, setShown] = useState(!!open)
  const [had, setHad] = useState(!!open)
  if (had !== !!open) {
    setHad(!!open)
    if (open) setShown(true)
  }
  return (
    <details className="tax-group" open={shown} onToggle={(event) => setShown(event.currentTarget.open)}>
      <summary>
        <span>{name}</span>
        <span className="tax-counted">{counted}</span>
      </summary>
      <div className="tax-group-body">{children}</div>
    </details>
  )
}

/** Every deduction by its section, with the limit of the law beside it. */
export function DeductionFields({ s, update, tax, money, rent }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { show, locale } = money
  const renamed = s.year === '2026-27'

  /** "Up to ₹50,000 counts." or, when more was typed, how much of it does. */
  const limit = (id: DeductionId, text: string, regime: 'old' | 'new' = 'old') => {
    const found = tax[regime].deductions.find((item) => item.id === id)
    const cut =
      found && found.counted < found.claimed
        ? L(`${show(found.counted)} of this counts. `, `इसमें से ${show(found.counted)} गिने जाते हैं। `)
        : ''
    return cut + text
  }
  const upTo = (id: DeductionId, most: number, what: string) =>
    limit(id, L(`${what} Up to ${show(most)}.`, `${what} ${show(most)} तक।`))
  const box = (
    label: string,
    id: 'c80' | 'ownNps' | 'health' | 'parentsHealth' | 'homeLoan' | 'professionalTax' | 'employerNps',
    hint: string,
    most: number,
    step = 500,
  ) => (
    <NumberBox
      label={label}
      prefix="₹"
      locale={locale}
      value={s[id]}
      onChange={(value) => update(id === 'c80' ? { c80: value, oldDeductions: s.oldDeductions } : { [id]: value })}
      max={MOST_MONEY}
      hint={hint}
      slider={{ max: most, step }}
    />
  )
  const old = (...ids: DeductionId[]) => show(countedOf(tax.old, ids))
  const healthLimit = s.resident && s.age !== 'below60' ? 50_000 : 25_000

  return (
    <>
      {s.salaried ? (
        <>
          <h2 className="finance-sub">{L('Counts in both regimes', 'दोनों व्यवस्थाओं में गिना जाता है')}</h2>
          <TaxGroup
            name={L('NPS paid by your employer', 'कंपनी की ओर से NPS')}
            counted={show(countedOf(tax.new, ['employerNps']))}
            open={s.employerNps > 0}
          >
            {box(
              L('Employer’s NPS in the year', 'साल भर में कंपनी का NPS'),
              'employerNps',
              limit(
                'employerNps',
                L(
                  'Section 80CCD(2). Up to 14% of basic pay in the new regime; in the old one 10%, or 14% for government jobs. Include it in your income above.',
                  'धारा 80CCD(2)। नई व्यवस्था में मूल वेतन के 14% तक; पुरानी में 10%, सरकारी नौकरी में 14%। इसे ऊपर अपनी आय में भी जोड़ें।',
                ),
                'new',
              ),
              500_000,
              1000,
            )}
            <label className="row">
              <input
                type="checkbox"
                checked={s.government}
                onChange={(e) => update({ government: e.target.checked })}
              />
              <span>{L('I work for the government', 'मेरी नौकरी सरकारी है')}</span>
            </label>
            <NumberBox
              label={L('Basic pay and DA in the year', 'साल भर का मूल वेतन और DA')}
              prefix="₹"
              locale={locale}
              value={s.basic}
              onChange={(basic) => update({ basic })}
              max={MOST_MONEY}
              slider={{ max: 5_000_000, step: 10_000 }}
            />
          </TaxGroup>
        </>
      ) : null}

      <h2 className="finance-sub">{L('Only for the old regime', 'सिर्फ़ पुरानी व्यवस्था के लिए')}</h2>
      {renamed ? (
        <p className="hint tax-names">
          {L(
            'The new law gave these sections other numbers: 80C is now 123, 80CCD is 124 and 80D is 126. The limits are the same.',
            'नए क़ानून में इन धाराओं के नंबर बदले हैं: 80C अब 123, 80CCD अब 124 और 80D अब 126 है। सीमाएँ वही हैं।',
          )}
        </p>
      ) : null}
      <TaxGroup name={L('Savings and NPS', 'बचत और NPS')} counted={old('c80', 'ownNps')} open>
        {box(
          L('80C: PF, PPF, ELSS, insurance', '80C: PF, PPF, ELSS, बीमा'),
          'c80',
          upTo('c80', 150_000, L('Also home-loan principal and school fees.', 'होम लोन का मूलधन और स्कूल की फ़ीस भी।')),
          200_000,
          1000,
        )}
        {box(
          L('80CCD(1B): your own NPS', '80CCD(1B): आपका अपना NPS'),
          'ownNps',
          upTo('ownNps', 50_000, L('On top of 80C.', '80C के अलावा।')),
          75_000,
        )}
      </TaxGroup>
      <TaxGroup
        name={L('Health insurance (80D)', 'स्वास्थ्य बीमा (80D)')}
        counted={old('health', 'parentsHealth')}
        open={s.health + s.parentsHealth > 0}
      >
        {box(
          L('You, your partner and children', 'आप, जीवनसाथी और बच्चे'),
          'health',
          upTo(
            'health',
            healthLimit,
            L('Check-ups count for up to ₹5,000 of it.', 'इसमें जाँच के ₹5,000 तक गिने जाते हैं।'),
          ),
          75_000,
        )}
        {box(
          L('Your parents', 'आपके माता-पिता'),
          'parentsHealth',
          upTo(
            'parentsHealth',
            s.parentsSenior ? 50_000 : 25_000,
            L('Separate from the one above.', 'ऊपर वाली सीमा से अलग।'),
          ),
          75_000,
        )}
        <label className="row">
          <input
            type="checkbox"
            checked={s.parentsSenior}
            onChange={(e) => update({ parentsSenior: e.target.checked })}
          />
          <span>
            {L('A parent I pay for is 60 or older', 'जिन माता-पिता का मैं देता हूँ, उनमें कोई 60 या ज़्यादा का है')}
          </span>
        </label>
      </TaxGroup>
      <TaxGroup name={L('Home loan interest', 'होम लोन का ब्याज')} counted={old('homeLoan')} open={s.homeLoan > 0}>
        {box(
          L('Interest paid in the year', 'साल भर में दिया ब्याज'),
          'homeLoan',
          upTo(
            'homeLoan',
            200_000,
            L('Section 24(b), for a home you live in.', 'धारा 24(b), जिस घर में आप ख़ुद रहते हैं।'),
          ),
          500_000,
          5000,
        )}
      </TaxGroup>
      {rent}
      <TaxGroup
        name={
          s.salaried
            ? L('Professional tax and others', 'प्रोफ़ेशनल टैक्स और बाकी')
            : L('Other deductions', 'बाकी कटौती')
        }
        counted={old('professionalTax', 'other')}
        open={s.professionalTax + s.oldDeductions > 0}
      >
        {s.salaried
          ? box(
              L('Professional tax in the year', 'साल भर का प्रोफ़ेशनल टैक्स'),
              'professionalTax',
              upTo(
                'professionalTax',
                2_500,
                L('On your payslip. Some states have none.', 'आपकी वेतन पर्ची में होता है। कुछ राज्यों में नहीं लगता।'),
              ),
              2_500,
              50,
            )
          : null}
        <NumberBox
          label={L('Other deductions', 'बाकी कटौती')}
          prefix="₹"
          locale={locale}
          value={s.oldDeductions}
          onChange={(oldDeductions) => update({ c80: s.c80, oldDeductions })}
          max={MOST_MONEY}
          hint={L(
            'Such as education loan interest (80E), donations (80G) and savings interest (80TTA). No limit is checked here.',
            'जैसे पढ़ाई के लोन का ब्याज (80E), दान (80G) और बचत खाते का ब्याज (80TTA)। यहाँ सीमा नहीं जाँची जाती।',
          )}
          slider={{ max: 500_000, step: 1000 }}
        />
      </TaxGroup>
    </>
  )
}
