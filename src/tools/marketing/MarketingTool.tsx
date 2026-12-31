import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { MONEY, MONEY_CODES, moneyFormat, useCurrency } from '../../lib/currency'
import { formatMoney } from '../../lib/finance'
import { useI18n } from '../../lib/i18n'
import { showNumber } from '../../lib/numberStyle'
import {
  RATIOS,
  flatCommission,
  funnel,
  growthProjection,
  ltv,
  solveRatio,
  tieredCommission,
  type RatioSpec,
  type Slab,
} from '../../lib/marketing'
import { useQueryMode } from '../../lib/useQueryMode'
import { useShareLink, type ShareField } from '../../lib/shareLink'
import { useRemoval } from '../../lib/useRemoval'

const TABS = ['ads', 'funnel', 'commission', 'growth', 'ltv'] as const
type Tab = (typeof TABS)[number]

const num = (text: string): number | null => {
  const t = text.replace(/,/g, '').trim()
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

const plain = (n: number, digits = 2) => showNumber(n, { maximumFractionDigits: digits })

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        className="text-input"
        inputMode="decimal"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="stat" data-tone={accent ? 'accent' : undefined}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </div>
  )
}

function RatioCard({ spec, money }: { spec: RatioSpec; money: (n: number) => string }) {
  const takeOut = useRemoval()
  const [raw, setRaw] = useState<{ top: string; bottom: string; result: string }>({ top: '', bottom: '', result: '' })
  useShareLink({ [`ratio-${spec.id}`]: [raw, setRaw] as ShareField<typeof raw> })
  const solved = useMemo(() => {
    const filled = [raw.top, raw.bottom, raw.result].filter((t) => t.trim()).length
    if (filled < 2) return { value: null, error: null as string | null }
    try {
      return { value: solveRatio(spec.scale, num(raw.top), num(raw.bottom), num(raw.result)), error: null }
    } catch (err) {
      return { value: null, error: err instanceof Error ? err.message : 'Check the numbers.' }
    }
  }, [raw, spec.scale])

  const show = (key: 'top' | 'bottom' | 'result', n: number) => {
    const part = spec[key]
    if (part.money) return money(n)
    if (key === 'result') return `${plain(n)}${spec.result.suffix ?? ''}`
    return plain(n)
  }
  const placeholder = (key: 'top' | 'bottom' | 'result') =>
    solved.value && solved.value.solved === key ? `= ${plain(solved.value[key])}` : undefined

  return (
    <section className="panel mkt-card" aria-labelledby={`mkt-${spec.id}`}>
      <h3 id={`mkt-${spec.id}`}>{spec.label}</h3>
      <p className="hint mkt-desc">{spec.hint}</p>
      <Field
        label={spec.top.label}
        value={raw.top}
        placeholder={placeholder('top')}
        onChange={(v) => setRaw((r) => ({ ...r, top: v }))}
      />
      <Field
        label={spec.bottom.label}
        value={raw.bottom}
        placeholder={placeholder('bottom')}
        onChange={(v) => setRaw((r) => ({ ...r, bottom: v }))}
      />
      <Field
        label={`${spec.result.label}${spec.result.suffix ? ` (${spec.result.suffix})` : ''}`}
        value={raw.result}
        placeholder={placeholder('result')}
        onChange={(v) => setRaw((r) => ({ ...r, result: v }))}
      />
      {solved.error ? (
        <ErrorText>{solved.error}</ErrorText>
      ) : solved.value ? (
        <p className="mkt-answer" role="status">
          {spec[solved.value.solved].label}:{' '}
          <strong>{show(solved.value.solved, solved.value[solved.value.solved])}</strong>
          {spec.id === 'roas' ? ` · ${plain(solved.value.result * 100, 1)}%` : ''}
        </p>
      ) : (
        <p className="hint">Enter any two; leave the one you want blank.</p>
      )}
      {raw.top || raw.bottom || raw.result ? (
        <button
          type="button"
          className="btn-ghost"
          onClick={() => takeOut(raw, setRaw, { top: '', bottom: '', result: '' })}
        >
          Clear
        </button>
      ) : null}
    </section>
  )
}

function attempt<T>(fn: () => T): { value: T | null; error: string | null } {
  try {
    return { value: fn(), error: null }
  } catch (err) {
    return { value: null, error: err instanceof Error ? err.message : 'Check the numbers.' }
  }
}

const n0 = (text: string) => num(text) ?? 0

export default function MarketingTool() {
  const takeOut = useRemoval()
  const [tab, setTab] = useQueryMode<Tab>(TABS, 'ads')
  const { code: currency, set: setCurrency, show: showCurrency } = useCurrency(MONEY_CODES)
  const { language } = useI18n()
  const fmt = moneyFormat(currency)
  const money = (n: number, digits = 2) => formatMoney(n, fmt, digits)

  // Funnel
  const [f, setF] = useState({
    impressions: '100000',
    ctr: '1.5',
    lead: '10',
    close: '20',
    spend: '15000',
    aov: '2500',
  })
  // Commission
  const [c, setC] = useState({ sales: '500000', pct: '5', base: '25000' })
  const [slabMode, setSlabMode] = useState<'flat' | 'marginal' | 'whole'>('marginal')
  const [slabs, setSlabs] = useState<{ upTo: string; pct: string }[]>([
    { upTo: '100000', pct: '2' },
    { upTo: '300000', pct: '4' },
    { upTo: '', pct: '6' },
  ])
  // Growth
  const [g, setG] = useState({ start: '100000', pct: '8', months: '12' })
  // LTV
  const [l, setL] = useState({ arpu: '999', margin: '70', churn: '4', cac: '3000' })
  useShareLink({
    currency: [currency, showCurrency, MONEY_CODES],
    slabs: [
      slabs.map((slab) => [slab.upTo, slab.pct]),
      (rows) => setSlabs(rows.map(([upTo = '', pct = '0']) => ({ upTo, pct }))),
      (rows) => rows.length > 0 && rows.length <= 50,
    ],
    funnel: [f, setF],
    commission: [c, setC],
    growth: [g, setG],
    lifetime: [l, setL],
    slabMode: [slabMode, setSlabMode, ['flat', 'marginal', 'whole']],
  })

  const funnelResult = attempt(() =>
    funnel({
      impressions: n0(f.impressions),
      ctrPct: n0(f.ctr),
      leadPct: n0(f.lead),
      closePct: n0(f.close),
      spend: n0(f.spend),
      aov: n0(f.aov),
    }),
  )
  const parsedSlabs: Slab[] = slabs.map((s) => ({ upTo: num(s.upTo), pct: n0(s.pct) }))
  const commission = attempt(() =>
    slabMode === 'flat'
      ? {
          commission: flatCommission(n0(c.sales), n0(c.pct)),
          effectivePct: n0(c.pct),
          portions: [],
        }
      : tieredCommission(n0(c.sales), parsedSlabs, slabMode),
  )
  const growth = attempt(() => growthProjection(n0(g.start), n0(g.pct), n0(g.months)))
  const life = attempt(() => ltv(n0(l.arpu), n0(l.margin), n0(l.churn), n0(l.cac)))

  const err = (message: string | null) => (message ? <ErrorText>{message}</ErrorText> : null)

  return (
    <ToolLayout title="Marketing maths" lede="ROAS, CTR, CPM, CPC, conversion, commission, margin, and growth.">
      <div className="row mkt-top">
        <Segmented
          label="Calculator"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'ads', label: 'Ad metrics' },
            { value: 'funnel', label: 'Funnel' },
            { value: 'commission', label: 'Commission' },
            { value: 'growth', label: 'Growth' },
            { value: 'ltv', label: 'LTV' },
          ]}
        />
        <label className="field mkt-currency">
          <span>{language === 'hi' ? 'मुद्रा' : 'Currency'}</span>
          <select className="text-input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {MONEY_CODES.map((code) => (
              <option key={code} value={code}>
                {MONEY[code].label[language]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {tab === 'ads' ? (
        <>
          <div className="mkt-grid">
            {RATIOS.map((spec) => (
              <RatioCard key={spec.id} spec={spec} money={(n) => money(n)} />
            ))}
          </div>
          <p className="hint">
            For margin, markup, ROI and break-even, use the <Link to="/workshop">Workshop calculators</Link>.
          </p>
        </>
      ) : null}

      {tab === 'funnel' ? (
        <>
          <div className="mkt-fields">
            <Field label="Impressions" value={f.impressions} onChange={(v) => setF({ ...f, impressions: v })} />
            <Field label="Click-through rate %" value={f.ctr} onChange={(v) => setF({ ...f, ctr: v })} />
            <Field label="Click to lead %" value={f.lead} onChange={(v) => setF({ ...f, lead: v })} />
            <Field label="Lead to sale %" value={f.close} onChange={(v) => setF({ ...f, close: v })} />
            <Field label="Ad spend" value={f.spend} onChange={(v) => setF({ ...f, spend: v })} />
            <Field label="Average order value" value={f.aov} onChange={(v) => setF({ ...f, aov: v })} />
          </div>
          {err(funnelResult.error)}
          {funnelResult.value ? (
            <>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Stage</th>
                      <th>Count</th>
                      <th>Rate</th>
                      <th>Cost each</th>
                    </tr>
                  </thead>
                  <tbody>
                    {funnelResult.value.stages.map((stage) => (
                      <tr key={stage.name}>
                        <td>{stage.name}</td>
                        <td className="mono-val">{plain(stage.count, 1)}</td>
                        <td className="mono-val">
                          {stage.rateFromPrevious === null ? '—' : `${plain(stage.rateFromPrevious)}%`}
                        </td>
                        <td className="mono-val">
                          {stage.costEach === null
                            ? '—'
                            : `${money(stage.costEach)}${stage.name === 'Impressions' ? ' CPM' : ''}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="stat-grid mkt-stats">
                <Stat label="Revenue" value={money(funnelResult.value.revenue, 0)} accent />
                <Stat
                  label="ROAS"
                  value={funnelResult.value.roas === null ? '—' : `${plain(funnelResult.value.roas)}×`}
                />
                <Stat label="Revenue after ad spend" value={money(funnelResult.value.profitAfterAds, 0)} />
                <Stat label="Impression to sale" value={`${plain(funnelResult.value.overallPct, 4)}%`} />
              </div>
            </>
          ) : null}
        </>
      ) : null}

      {tab === 'commission' ? (
        <>
          <Segmented
            label="Commission type"
            value={slabMode}
            onChange={setSlabMode}
            options={[
              { value: 'flat', label: 'Flat %' },
              { value: 'marginal', label: 'Slabs, each slice' },
              { value: 'whole', label: 'Slabs, whole amount' },
            ]}
          />
          <p className="hint">
            {slabMode === 'marginal'
              ? 'Each slice of sales earns its own slab’s rate, like income tax slabs.'
              : slabMode === 'whole'
                ? 'The slab the total reaches sets one rate for the whole amount.'
                : 'One rate on all sales.'}
          </p>
          <div className="mkt-fields">
            <Field label="Sales" value={c.sales} onChange={(v) => setC({ ...c, sales: v })} />
            {slabMode === 'flat' ? (
              <Field label="Commission %" value={c.pct} onChange={(v) => setC({ ...c, pct: v })} />
            ) : null}
            <Field label="Base salary" value={c.base} onChange={(v) => setC({ ...c, base: v })} />
          </div>
          {slabMode !== 'flat' ? (
            <>
              <p className="field-label">Slabs</p>
              {slabs.map((slab, i) => (
                <div className="row mkt-slab" key={i}>
                  <label className="field">
                    <span>Up to (blank = no limit)</span>
                    <input
                      className="text-input"
                      inputMode="decimal"
                      value={slab.upTo}
                      onChange={(e) => setSlabs(slabs.map((s, j) => (j === i ? { ...s, upTo: e.target.value } : s)))}
                    />
                  </label>
                  <label className="field">
                    <span>Rate %</span>
                    <input
                      className="text-input"
                      inputMode="decimal"
                      value={slab.pct}
                      onChange={(e) => setSlabs(slabs.map((s, j) => (j === i ? { ...s, pct: e.target.value } : s)))}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn-ghost"
                    aria-label={`Remove slab ${i + 1}`}
                    disabled={slabs.length < 2}
                    onClick={() =>
                      takeOut(
                        slabs,
                        setSlabs,
                        slabs.filter((_, j) => j !== i),
                      )
                    }
                  >
                    ✕
                  </button>
                </div>
              ))}
              <div className="row">
                <button type="button" className="btn" onClick={() => setSlabs([...slabs, { upTo: '', pct: '0' }])}>
                  Add slab
                </button>
              </div>
            </>
          ) : null}
          {err(commission.error)}
          {commission.value ? (
            <>
              <div className="stat-grid mkt-stats">
                <Stat label="Commission" value={money(commission.value.commission)} accent />
                <Stat label="Effective rate" value={`${plain(commission.value.effectivePct)}%`} />
                <Stat label="Total earnings" value={money(commission.value.commission + n0(c.base))} />
              </div>
              {commission.value.portions.length ? (
                <div className="table-wrap mkt-table">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Slab</th>
                        <th>Sales in slab</th>
                        <th>Rate</th>
                        <th>Commission</th>
                      </tr>
                    </thead>
                    <tbody>
                      {commission.value.portions.map((p) => (
                        <tr key={`${p.from}-${p.to}`}>
                          <td className="mono-val">
                            {money(p.from, 0)} – {Number.isFinite(p.to) ? money(p.to, 0) : 'above'}
                          </td>
                          <td className="mono-val">{money(p.amount, 0)}</td>
                          <td className="mono-val">{plain(p.pct)}%</td>
                          <td className="mono-val">{money(p.commission)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}

      {tab === 'growth' ? (
        <>
          <div className="mkt-fields">
            <Field label="Revenue in month 1" value={g.start} onChange={(v) => setG({ ...g, start: v })} />
            <Field label="Monthly growth %" value={g.pct} onChange={(v) => setG({ ...g, pct: v })} />
            <Field label="Months" value={g.months} onChange={(v) => setG({ ...g, months: v })} />
          </div>
          {err(growth.error)}
          {growth.value ? (
            <>
              <div className="stat-grid mkt-stats">
                <Stat label="Total over the period" value={money(growth.value.total, 0)} accent />
                <Stat label="Last month" value={money(growth.value.final, 0)} />
                <Stat label="Growth, first to last" value={`${plain(growth.value.overallPct, 1)}%`} />
                <Stat label="Yearly equivalent (CAGR)" value={`${plain(growth.value.annualPct, 1)}%`} />
              </div>
              <div className="table-wrap mkt-table">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th>Revenue</th>
                      <th>Running total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {growth.value.rows.map((row) => (
                      <tr key={row.month}>
                        <td>{row.month}</td>
                        <td className="mono-val">{money(row.revenue, 0)}</td>
                        <td className="mono-val">{money(row.cumulative, 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </>
      ) : null}

      {tab === 'ltv' ? (
        <>
          <div className="mkt-fields">
            <Field label="Revenue per user per month (ARPU)" value={l.arpu} onChange={(v) => setL({ ...l, arpu: v })} />
            <Field label="Gross margin %" value={l.margin} onChange={(v) => setL({ ...l, margin: v })} />
            <Field label="Monthly churn %" value={l.churn} onChange={(v) => setL({ ...l, churn: v })} />
            <Field label="Cost to acquire (CAC)" value={l.cac} onChange={(v) => setL({ ...l, cac: v })} />
          </div>
          {err(life.error)}
          {life.value ? (
            <div className="stat-grid mkt-stats">
              <Stat label="Lifetime value" value={money(life.value.ltv, 0)} accent />
              <Stat label="Average lifetime" value={`${plain(life.value.lifetimeMonths, 1)} months`} />
              <Stat label="Margin per month" value={money(life.value.marginPerMonth)} />
              <Stat label="LTV : CAC" value={life.value.ratio === null ? '—' : `${plain(life.value.ratio, 1)} : 1`} />
              <Stat
                label="CAC payback"
                value={life.value.paybackMonths === null ? '—' : `${plain(life.value.paybackMonths, 1)} months`}
              />
            </div>
          ) : null}
          <p className="hint">
            A simple model: lifetime is 1 ÷ monthly churn, and churn is assumed steady. A ratio of 3 : 1 or better is
            the usual rule of thumb.
          </p>
        </>
      ) : null}
    </ToolLayout>
  )
}
