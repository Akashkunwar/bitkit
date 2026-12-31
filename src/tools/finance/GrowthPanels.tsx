import { Link } from 'react-router-dom'
import { useEmbed } from '../../lib/embedContext'
import { cagr, compound, COMPOUNDING, discount, simpleInterest, type Compounding } from '../../lib/finance'
import { useI18n } from '../../lib/i18n'
import { attempt } from '../../lib/moneyError'
import type { Money } from './money'
import { NumberBox } from './NumberBox'
import { Panels, Problem, Stat, YearBars } from './parts'
import { ScheduleTable } from './ScheduleTable'
import { MOST_MONEY, MOST_YEARS, type Settings, type Update } from './settings'
import { timesText } from './words'

type Props = { s: Settings; update: Update; money: Money }

const OFTEN: Record<Compounding, [string, string]> = {
  yearly: ['Yearly', 'साल में एक बार'],
  'half-yearly': ['Half-yearly', 'हर छह महीने'],
  quarterly: ['Quarterly', 'हर तीन महीने'],
  monthly: ['Monthly', 'हर महीने'],
  daily: ['Daily', 'रोज़'],
}

export function CompoundPanel({ s, update, money }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const embedded = useEmbed() !== null
  const result = attempt(() => compound(s.principal, s.rate, s.years, s.frequency))
  const { show, words } = money
  return (
    <Panels
      inputs={
        <>
          <NumberBox
            label={L('Principal', 'मूलधन')}
            prefix={money.symbol}
            locale={money.locale}
            value={s.principal}
            onChange={(principal) => update({ principal })}
            max={MOST_MONEY}
            hint={words(s.principal)}
            slider={{ min: 1000, max: 10_000_000, step: 1000 }}
          />
          <NumberBox
            label={L('Interest rate (per year)', 'ब्याज दर (सालाना)')}
            suffix="%"
            value={s.rate}
            onChange={(rate) => update({ rate })}
            max={100}
            slider={{ max: 25, step: 0.05 }}
          />
          <NumberBox
            label={L('Time period', 'समय')}
            suffix={L('years', 'साल')}
            value={s.years}
            onChange={(years) => update({ years })}
            max={MOST_YEARS}
            slider={{ min: 1, max: 40, step: 1 }}
          />
          <label className="field">
            <span>{L('Interest is added', 'ब्याज कब जुड़ता है')}</span>
            <select value={s.frequency} onChange={(e) => update({ frequency: e.target.value as Compounding })}>
              {(Object.keys(COMPOUNDING) as Compounding[]).map((often) => (
                <option key={often} value={often}>
                  {L(...OFTEN[often])}
                </option>
              ))}
            </select>
          </label>
          {embedded ? null : (
            <p className="hint">
              <Link to="/savings-calculator">
                {L(
                  'Fixed deposit with payouts and days, or a monthly RD',
                  'दिनों और नियमित ब्याज वाली FD, या मासिक RD',
                )}
              </Link>
            </p>
          )}
        </>
      }
      results={
        result.value ? (
          <>
            <div className="stat-grid">
              <Stat
                label={L('Value at the end', 'अंत में रकम')}
                value={show(result.value.value)}
                sub={words(result.value.value)}
                tone="accent"
                peek
              />
              <Stat label={L('Interest earned', 'मिला ब्याज')} value={show(result.value.gains)} />
              <Stat
                label={L('Simple interest instead', 'साधारण ब्याज होता तो')}
                value={show(simpleInterest(s.principal, s.rate, s.years))}
                sub={L('Without interest on interest', 'ब्याज पर ब्याज के बिना')}
              />
            </div>
            <YearBars
              rows={result.value.yearly.map((row) => ({ year: row.year, base: row.invested, total: row.value }))}
              money={money}
              base={L('Principal', 'मूलधन')}
              rest={L('Interest', 'ब्याज')}
            />
            <ScheduleTable
              title={L('Year by year', 'साल-दर-साल')}
              fileName="compound-interest"
              money={money}
              columns={[
                { label: L('Year', 'साल') },
                { label: L('Interest so far', 'अब तक ब्याज'), money: true },
                { label: L('Value', 'कुल रकम'), money: true },
              ]}
              rows={result.value.yearly.map((row) => [row.year, row.value - row.invested, row.value])}
            />
          </>
        ) : (
          <Problem problem={result.problem} />
        )
      }
    />
  )
}

export function CagrPanel({ s, update, money }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const result = attempt(() => cagr(s.cagrStart, s.cagrEnd, s.cagrYears))
  return (
    <Panels
      inputs={
        <>
          <NumberBox
            label={L('Starting value', 'शुरू की रकम')}
            prefix={money.symbol}
            locale={money.locale}
            value={s.cagrStart}
            onChange={(cagrStart) => update({ cagrStart })}
            max={MOST_MONEY}
            hint={money.words(s.cagrStart)}
            slider={{ min: 1000, max: 10_000_000, step: 1000 }}
          />
          <NumberBox
            label={L('Ending value', 'अंत की रकम')}
            prefix={money.symbol}
            locale={money.locale}
            value={s.cagrEnd}
            onChange={(cagrEnd) => update({ cagrEnd })}
            max={MOST_MONEY}
            hint={money.words(s.cagrEnd)}
            slider={{ min: 1000, max: 20_000_000, step: 1000 }}
          />
          <NumberBox
            label={L('Time', 'समय')}
            suffix={L('years', 'साल')}
            value={s.cagrYears}
            onChange={(cagrYears) => update({ cagrYears })}
            max={MOST_YEARS}
            slider={{ min: 1, max: 40, step: 0.5 }}
          />
        </>
      }
      results={
        result.value !== null ? (
          <div className="stat-grid">
            <Stat
              label="CAGR"
              value={`${result.value.toFixed(2)}%`}
              tone="accent"
              sub={L('Average growth a year', 'औसत सालाना बढ़त')}
              peek
            />
            <Stat
              label={L('Total change', 'कुल बदलाव')}
              value={`${(((s.cagrEnd - s.cagrStart) / s.cagrStart) * 100).toFixed(1)}%`}
            />
            <Stat
              label={L('Compared with the start', 'शुरू के मुकाबले')}
              value={timesText(s.cagrEnd / s.cagrStart, L)}
            />
          </div>
        ) : (
          <Problem problem={result.problem} />
        )
      }
    />
  )
}

export function DiscountPanel({ s, update, money }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const result = attempt(() => discount(s.price, s.off1, s.off2))
  const total = result.value?.effectivePct.toFixed(1)
  return (
    <Panels
      inputs={
        <>
          <NumberBox
            label={L('Price', 'कीमत')}
            prefix={money.symbol}
            locale={money.locale}
            value={s.price}
            onChange={(price) => update({ price })}
            max={MOST_MONEY}
            slider={{ max: 100_000, step: 50 }}
          />
          <NumberBox
            label={L('Discount', 'छूट')}
            suffix="%"
            value={s.off1}
            onChange={(off1) => update({ off1 })}
            max={100}
            slider={{ max: 100, step: 1 }}
          />
          <NumberBox
            label={L('Extra discount on top', 'ऊपर से और छूट')}
            suffix="%"
            value={s.off2}
            onChange={(off2) => update({ off2 })}
            max={100}
            slider={{ max: 100, step: 1 }}
          />
        </>
      }
      results={
        result.value ? (
          <>
            <div className="stat-grid">
              <Stat label={L('You pay', 'आप देंगे')} value={money.exact(result.value.final)} tone="accent" peek />
              <Stat label={L('You save', 'आप बचाएँगे')} value={money.exact(result.value.saved)} />
              <Stat label={L('Discount in all', 'कुल छूट')} value={`${total}%`} />
            </div>
            {s.off2 > 0 ? (
              <p className="hint">
                {L(
                  `${s.off1}% and then ${s.off2}% is ${total}% off in all, not ${s.off1 + s.off2}%. The second discount is taken from the price after the first.`,
                  `पहले ${s.off1}% और फिर ${s.off2}% मिलाकर ${total}% छूट होती है, ${s.off1 + s.off2}% नहीं। दूसरी छूट पहली के बाद बची कीमत पर लगती है।`,
                )}
              </p>
            ) : null}
          </>
        ) : (
          <Problem problem={result.problem} />
        )
      }
    />
  )
}
