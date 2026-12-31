import type { ReactNode } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { Peek, PeekArea, PeekBar } from '../../components/Peek'
import { MONEY, MONEY_CODES } from '../../lib/currency'
import { useI18n } from '../../lib/i18n'
import { problemText, type MoneyError } from '../../lib/moneyError'
import type { Money } from './money'
import './finance.css'

export function Stat({
  label,
  value,
  sub,
  tone,
  peek,
}: {
  label: string
  value: string
  sub?: string
  tone?: 'accent'
  /** The main answer: phones keep it in sight above the settings. */
  peek?: boolean
}) {
  return (
    <div className="stat" data-tone={tone} data-long={value.length > 11 || undefined}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {sub ? <span className="hint">{sub}</span> : null}
      {peek ? <Peek label={label}>{value}</Peek> : null}
    </div>
  )
}

/** Settings beside results, or above them on a phone. */
export function Panels({ inputs, results }: { inputs: ReactNode; results: ReactNode }) {
  return (
    <PeekArea className="finance-grid">
      <section className="panel">
        <PeekBar />
        {inputs}
      </section>
      <section className="panel finance-results" data-result>
        {results}
      </section>
    </PeekArea>
  )
}

export function Problem({ problem }: { problem: MoneyError | null }) {
  const { language } = useI18n()
  if (!problem) return null
  return <ErrorText report={false}>{problemText(problem, language)}</ErrorText>
}

export function CurrencyMenu({ code, onChange }: { code: string; onChange: (code: string) => void }) {
  const { language } = useI18n()
  return (
    <label className="row finance-currency">
      <span className="hint">{language === 'hi' ? 'मुद्रा' : 'Currency'}</span>
      <select className="select-inline" value={code} onChange={(event) => onChange(event.target.value)}>
        {MONEY_CODES.map((item) => (
          <option key={item} value={item}>
            {MONEY[item].label[language]}
          </option>
        ))}
      </select>
    </label>
  )
}

/** Two parts of a whole as a ring. */
export function Donut({ a, b, labelA, labelB }: { a: number; b: number; labelA: string; labelB: string }) {
  const total = a + b
  const share = total > 0 ? a / total : 0
  const percent = Math.round(share * 100)
  const r = 42
  const c = 2 * Math.PI * r
  return (
    <figure className="donut">
      <svg viewBox="0 0 100 100" role="img" aria-label={`${labelA} ${percent}%, ${labelB} ${100 - percent}%`}>
        <circle cx="50" cy="50" r={r} className="donut-track" />
        <circle
          cx="50"
          cy="50"
          r={r}
          className="donut-value"
          strokeDasharray={`${share * c} ${c}`}
          transform="rotate(-90 50 50)"
        />
        <text x="50" y="48" textAnchor="middle" className="donut-pct">
          {percent}%
        </text>
        <text x="50" y="61" textAnchor="middle" className="donut-caption">
          {labelA.toLowerCase()}
        </text>
      </svg>
      <figcaption>
        <span className="legend-dot" data-series="a" /> {labelA}
        <span className="legend-dot" data-series="b" /> {labelB}
      </figcaption>
    </figure>
  )
}

/** A bar for each year. `base` is the lighter part at the foot of the bar. */
export function YearBars({
  rows,
  money,
  base,
  rest,
}: {
  rows: { year: number; base: number; total: number }[]
  money: Money
  /** Leave it out when the bars have one part only. */
  base?: string
  rest: string
}) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const max = Math.max(...rows.map((row) => Math.max(row.total, row.base)), Number.MIN_VALUE)
  const w = 100 / rows.length
  const last = rows.at(-1)
  return (
    <figure className="growth">
      <svg
        viewBox="0 0 100 60"
        preserveAspectRatio="none"
        role="img"
        aria-label={
          last
            ? L(
                `Bars for ${rows.length} years. After year ${last.year}: ${money.show(last.total)}`,
                `${rows.length} साल की पट्टियाँ। साल ${last.year} के बाद: ${money.show(last.total)}`,
              )
            : undefined
        }
      >
        {rows.map((row, i) => {
          const total = (Math.max(0, row.total) / max) * 56
          const foot = (Math.min(row.base, row.total) / max) * 56
          return (
            <g key={row.year}>
              <rect className="bar-growth" x={i * w + w * 0.15} y={60 - total} width={w * 0.7} height={total} />
              <rect className="bar-invested" x={i * w + w * 0.15} y={60 - foot} width={w * 0.7} height={foot} />
            </g>
          )
        })}
      </svg>
      <figcaption>
        {base ? (
          <>
            <span className="legend-dot" data-series="b" /> {base}
          </>
        ) : null}
        <span className="legend-dot" data-series="a" /> {rest}
        <span className="muted finance-span">
          {rows.length > 1 ? L(`Year 1 to ${rows.length}`, `साल 1 से ${rows.length}`) : L('Year 1', 'साल 1')}
        </span>
      </figcaption>
    </figure>
  )
}
