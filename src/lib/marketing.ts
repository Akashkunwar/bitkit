/**
 * Marketing maths. Each ratio links three numbers, so any two give the third:
 * result = scale × top / bottom (CTR is clicks / impressions × 100, CPM is
 * cost / impressions × 1000, and so on).
 */

export type RatioId = 'roas' | 'ctr' | 'cpm' | 'cpc' | 'cpa' | 'cr'

export type RatioSpec = {
  id: RatioId
  label: string
  hint: string
  top: { key: string; label: string; money?: boolean }
  bottom: { key: string; label: string; money?: boolean }
  result: { key: string; label: string; money?: boolean; suffix?: string }
  scale: number
}

export const RATIOS: RatioSpec[] = [
  {
    id: 'roas',
    label: 'ROAS',
    hint: 'Return on ad spend: revenue earned for every unit spent on ads. 4× is the same as 400%.',
    top: { key: 'revenue', label: 'Revenue', money: true },
    bottom: { key: 'spend', label: 'Ad spend', money: true },
    result: { key: 'roas', label: 'ROAS', suffix: '×' },
    scale: 1,
  },
  {
    id: 'ctr',
    label: 'CTR',
    hint: 'Click-through rate: the share of impressions that got a click.',
    top: { key: 'clicks', label: 'Clicks' },
    bottom: { key: 'impressions', label: 'Impressions' },
    result: { key: 'ctr', label: 'CTR', suffix: '%' },
    scale: 100,
  },
  {
    id: 'cpm',
    label: 'CPM',
    hint: 'Cost per mille: what a thousand impressions cost.',
    top: { key: 'cost', label: 'Cost', money: true },
    bottom: { key: 'impressions', label: 'Impressions' },
    result: { key: 'cpm', label: 'CPM', money: true },
    scale: 1000,
  },
  {
    id: 'cpc',
    label: 'CPC',
    hint: 'Cost per click.',
    top: { key: 'cost', label: 'Cost', money: true },
    bottom: { key: 'clicks', label: 'Clicks' },
    result: { key: 'cpc', label: 'CPC', money: true },
    scale: 1,
  },
  {
    id: 'cpa',
    label: 'CPA / CPL',
    hint: 'Cost per acquisition, or per lead when the conversions are leads.',
    top: { key: 'cost', label: 'Cost', money: true },
    bottom: { key: 'conversions', label: 'Conversions' },
    result: { key: 'cpa', label: 'CPA', money: true },
    scale: 1,
  },
  {
    id: 'cr',
    label: 'Conversion rate',
    hint: 'The share of visitors who converted.',
    top: { key: 'conversions', label: 'Conversions' },
    bottom: { key: 'visitors', label: 'Visitors' },
    result: { key: 'cr', label: 'Conversion rate', suffix: '%' },
    scale: 100,
  },
]

export type Triple = { top: number; bottom: number; result: number; solved: 'top' | 'bottom' | 'result' }

const given = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n)

/**
 * Fills in whichever of the three is missing. With all three given, the
 * result is recalculated from the other two so the numbers always agree.
 */
export function solveRatio(
  scale: number,
  top: number | null | undefined,
  bottom: number | null | undefined,
  result: number | null | undefined,
): Triple {
  const count = [top, bottom, result].filter(given).length
  if (count < 2) throw new Error('Enter any two of the three values.')
  if (given(top) && given(bottom)) {
    if (bottom === 0) throw new Error('The second value cannot be zero.')
    return { top, bottom, result: (scale * top) / bottom, solved: 'result' }
  }
  if (given(result) && given(bottom)) {
    return { top: (result * bottom) / scale, bottom, result, solved: 'top' }
  }
  if (given(result) && given(top)) {
    if (result === 0) throw new Error('The result cannot be zero when solving for the second value.')
    return { top, bottom: (scale * top) / result, result, solved: 'bottom' }
  }
  throw new Error('Enter any two of the three values.')
}

/* ---------- Funnel ---------- */

export type FunnelInput = {
  impressions: number
  ctrPct: number
  leadPct: number
  closePct: number
  spend: number
  aov: number
}

export type FunnelStage = { name: string; count: number; rateFromPrevious: number | null; costEach: number | null }

export type FunnelResult = {
  stages: FunnelStage[]
  revenue: number
  roas: number | null
  profitAfterAds: number
  /** End-to-end: sales per impression, as a percentage. */
  overallPct: number
}

export function funnel(input: FunnelInput): FunnelResult {
  const { impressions, ctrPct, leadPct, closePct, spend, aov } = input
  if (!(impressions >= 0) || !(spend >= 0) || !(aov >= 0)) throw new Error('Values cannot be negative.')
  for (const pct of [ctrPct, leadPct, closePct]) {
    if (!(pct >= 0 && pct <= 100)) throw new Error('Rates must be between 0 and 100%.')
  }
  const clicks = (impressions * ctrPct) / 100
  const leads = (clicks * leadPct) / 100
  const sales = (leads * closePct) / 100
  const each = (count: number, per = 1) => (count > 0 ? (spend / count) * per : null)
  const revenue = sales * aov
  return {
    stages: [
      { name: 'Impressions', count: impressions, rateFromPrevious: null, costEach: each(impressions, 1000) },
      { name: 'Clicks', count: clicks, rateFromPrevious: ctrPct, costEach: each(clicks) },
      { name: 'Leads', count: leads, rateFromPrevious: leadPct, costEach: each(leads) },
      { name: 'Sales', count: sales, rateFromPrevious: closePct, costEach: each(sales) },
    ],
    revenue,
    roas: spend > 0 ? revenue / spend : null,
    profitAfterAds: revenue - spend,
    overallPct: impressions > 0 ? (sales / impressions) * 100 : 0,
  }
}

/* ---------- Commission ---------- */

export type Slab = { upTo: number | null; pct: number }

export type SlabPortion = { from: number; to: number; amount: number; pct: number; commission: number }

export function flatCommission(sales: number, pct: number): number {
  return (Math.max(0, sales) * pct) / 100
}

function sortedSlabs(slabs: Slab[]): Slab[] {
  const capped = slabs
    .filter((s) => s.upTo !== null && Number.isFinite(s.upTo))
    .sort((a, b) => (a.upTo ?? 0) - (b.upTo ?? 0))
  const open = slabs.find((s) => s.upTo === null)
  return open ? [...capped, open] : capped
}

/**
 * Tiered commission.
 * - marginal: each slice of sales earns its own slab's rate, like income tax.
 * - whole: the slab the total lands in sets one rate for the whole amount.
 * Sales above the last capped slab with no open-ended slab earn nothing extra.
 */
export function tieredCommission(
  sales: number,
  slabs: Slab[],
  mode: 'marginal' | 'whole',
): { commission: number; effectivePct: number; portions: SlabPortion[] } {
  const amount = Math.max(0, sales)
  const ordered = sortedSlabs(slabs)
  if (!ordered.length) throw new Error('Add at least one slab.')
  const portions: SlabPortion[] = []
  if (mode === 'whole') {
    const slab = ordered.find((s) => s.upTo === null || amount <= s.upTo) ?? ordered[ordered.length - 1]
    const commission = (amount * slab.pct) / 100
    const index = ordered.indexOf(slab)
    portions.push({
      from: index > 0 ? (ordered[index - 1].upTo ?? 0) : 0,
      to: slab.upTo ?? Infinity,
      amount,
      pct: slab.pct,
      commission,
    })
    return { commission, effectivePct: amount ? (commission / amount) * 100 : 0, portions }
  }
  let floor = 0
  let commission = 0
  for (const slab of ordered) {
    const ceiling = slab.upTo ?? Infinity
    if (amount <= floor) break
    const slice = Math.min(amount, ceiling) - floor
    if (slice > 0) {
      const earned = (slice * slab.pct) / 100
      portions.push({ from: floor, to: ceiling, amount: slice, pct: slab.pct, commission: earned })
      commission += earned
    }
    floor = ceiling
  }
  return { commission, effectivePct: amount ? (commission / amount) * 100 : 0, portions }
}

/* ---------- Growth ---------- */

export type GrowthRow = { month: number; revenue: number; cumulative: number }

/**
 * Month 1 earns `start`; each later month grows by `monthlyPct` on the one before.
 */
export function growthProjection(
  start: number,
  monthlyPct: number,
  months: number,
): { rows: GrowthRow[]; total: number; final: number; annualPct: number; overallPct: number } {
  const n = Math.round(months)
  if (!(start >= 0)) throw new Error('Enter a starting revenue.')
  if (n < 1 || n > 600) throw new Error('Use between 1 and 600 months.')
  if (monthlyPct <= -100) throw new Error('Monthly growth must be above -100%.')
  const g = monthlyPct / 100
  const rows: GrowthRow[] = []
  let cumulative = 0
  for (let m = 1; m <= n; m += 1) {
    const revenue = start * (1 + g) ** (m - 1)
    cumulative += revenue
    rows.push({ month: m, revenue, cumulative })
  }
  const final = rows[rows.length - 1].revenue
  return {
    rows,
    total: cumulative,
    final,
    annualPct: ((1 + g) ** 12 - 1) * 100,
    overallPct: start > 0 ? (final / start - 1) * 100 : 0,
  }
}

/** Monthly rate that compounds to a given annual (CAGR) rate. */
export function monthlyFromAnnual(annualPct: number): number {
  return ((1 + annualPct / 100) ** (1 / 12) - 1) * 100
}

/* ---------- LTV ---------- */

export type LtvResult = {
  lifetimeMonths: number
  marginPerMonth: number
  ltv: number
  ratio: number | null
  paybackMonths: number | null
}

/** Simple LTV: monthly margin per customer divided by monthly churn. */
export function ltv(arpu: number, grossMarginPct: number, churnPct: number, cac = 0): LtvResult {
  if (!(arpu >= 0)) throw new Error('Enter the average revenue per user.')
  if (!(churnPct > 0 && churnPct <= 100)) throw new Error('Churn must be above 0 and at most 100%.')
  if (!(grossMarginPct >= 0 && grossMarginPct <= 100)) throw new Error('Gross margin must be between 0 and 100%.')
  const marginPerMonth = (arpu * grossMarginPct) / 100
  const lifetimeMonths = 100 / churnPct
  const value = marginPerMonth * lifetimeMonths
  return {
    lifetimeMonths,
    marginPerMonth,
    ltv: value,
    ratio: cac > 0 ? value / cac : null,
    paybackMonths: cac > 0 && marginPerMonth > 0 ? cac / marginPerMonth : null,
  }
}
