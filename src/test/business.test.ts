import { describe, expect, it } from 'vitest'
import {
  amountWords,
  challanTotals,
  counterAfter,
  currencyOf,
  docLayout,
  docTotals,
  emptyDoc,
  emptyProfile,
  expenseTotals,
  formatAmount,
  formatDocNumber,
  receiptBalance,
  timesheetToItems,
  timesheetTotals,
  totalRows,
  type TaxSettings,
} from '../lib/bizDocs'
import { bizDocPdf } from '../lib/bizDocsPdf'
import {
  flatCommission,
  funnel,
  growthProjection,
  ltv,
  monthlyFromAnnual,
  solveRatio,
  tieredCommission,
} from '../lib/marketing'
import { EXAMPLE_SLABS, convertPay, electricityCost, freelanceRate, overtime, slabCost } from '../lib/salary'
import {
  buildIsoDuration,
  countdownParts,
  durationSeconds,
  durationText,
  isoForms,
  parseIsoDuration,
  parseRelative,
  relativeParts,
  relativeTime,
} from '../lib/dateMath'
import { colorAs, namePoolSize, NAMES, randomColor, randomNames, rerollSwatches } from '../lib/randomize'
import { hexToOklch } from '../lib/tailwind'

const tax = (patch: Partial<TaxSettings> = {}): TaxSettings => ({
  mode: 'gst',
  percent: 18,
  inclusive: false,
  discountPct: 0,
  label: 'VAT',
  ...patch,
})

/** A deterministic integer source: cycles through the given fractions of `max`. */
function seq(...fractions: number[]) {
  let i = 0
  return (max: number) => {
    const f = fractions[i % fractions.length]
    i += 1
    return Math.min(max - 1, Math.floor(f * max))
  }
}

describe('business documents: totals', () => {
  it('splits GST into CGST and SGST on prices before tax', () => {
    const t = docTotals(
      [
        { quantity: 2, rate: 1500 },
        { quantity: 1, rate: 800 },
      ],
      tax(),
    )
    expect(t).toMatchObject({ gross: 3800, taxable: 3800, cgst: 342, sgst: 342, igst: 0, tax: 684, total: 4484 })
  })

  it('backs IGST out of tax-inclusive rates', () => {
    const t = docTotals([{ quantity: 1, rate: 1180 }], tax({ mode: 'igst', inclusive: true }))
    expect(t).toMatchObject({ taxable: 1000, igst: 180, tax: 180, total: 1180 })
  })

  it('applies the discount before tax', () => {
    const t = docTotals([{ quantity: 1, rate: 1000 }], tax({ discountPct: 10 }))
    expect(t).toMatchObject({ gross: 1000, discount: 100, taxable: 900, tax: 162, total: 1062 })
  })

  it('puts an odd paisa on CGST so the halves add back up', () => {
    const t = docTotals([{ quantity: 1, rate: 1 }], tax({ percent: 5 }))
    expect(t.tax).toBe(0.05)
    expect(t.cgst).toBe(0.03)
    expect(t.sgst).toBe(0.02)
  })

  it('charges nothing in no-tax mode and labels the rows', () => {
    expect(docTotals([{ quantity: 3, rate: 10 }], tax({ mode: 'none' })).total).toBe(30)
    const rows = totalRows(docTotals([{ quantity: 1, rate: 100 }], tax()), tax())
    expect(rows.map((r) => r.label)).toEqual(['Subtotal', 'CGST 9%', 'SGST 9%', 'Total'])
  })

  it('works out the balance after a receipt', () => {
    expect(receiptBalance(10000, 3000, 5000)).toEqual({ paidToDate: 8000, balance: 2000, excess: 0 })
    expect(receiptBalance(10000, 8000, 5000)).toEqual({ paidToDate: 13000, balance: 0, excess: 3000 })
  })

  it('sums challan quantities and weights', () => {
    const lines = [
      { id: 'a', description: 'A', quantity: 10, unit: 'pcs', packages: 2, netKg: 4.5, grossKg: 5.1 },
      { id: 'b', description: 'B', quantity: 3, unit: 'box', packages: 1, netKg: 1.2, grossKg: 1.4 },
    ]
    expect(challanTotals(lines)).toEqual({ quantity: 13, packages: 3, netKg: 5.7, grossKg: 6.5 })
  })

  it('nets an expense report against the advance and groups by category', () => {
    const line = (category: string, amount: number) => ({
      id: category + amount,
      date: '2026-12-01',
      category,
      description: '',
      amount,
      receiptRef: '',
    })
    const t = expenseTotals([line('Travel', 450), line('Meals', 300), line('Travel', 200)], 1000)
    expect(t.total).toBe(950)
    expect(t.net).toBe(-50)
    expect(t.byCategory).toEqual([
      { category: 'Travel', amount: 650 },
      { category: 'Meals', amount: 300 },
    ])
  })

  it('turns timesheet hours into totals and grouped line items', () => {
    const entries = [
      { id: '1', date: '2026-12-01', task: 'Design', hours: 3 },
      { id: '2', date: '2026-12-02', task: 'Build', hours: 2 },
      { id: '3', date: '2026-12-03', task: 'Design ', hours: 1.5 },
    ]
    expect(timesheetTotals(entries, 1200)).toEqual({ hours: 6.5, amount: 7800 })
    const items = timesheetToItems(entries, 1200)
    expect(items.map((i) => [i.description, i.quantity, i.unit, i.rate])).toEqual([
      ['Design', 4.5, 'hr', 1200],
      ['Build', 2, 'hr', 1200],
    ])
    expect(timesheetToItems(entries, 1200, false)).toHaveLength(3)
  })

  it('numbers documents per prefix and moves the counter past issued numbers', () => {
    expect(formatDocNumber({ prefix: 'RCPT-', next: 7 })).toBe('RCPT-007')
    expect(formatDocNumber({ prefix: 'QT-2026/', next: 1234 })).toBe('QT-2026/1234')
    const counter = { prefix: 'RCPT-', next: 7 }
    expect(counterAfter(counter, 'RCPT-007').next).toBe(8)
    expect(counterAfter(counter, 'RCPT-012').next).toBe(13)
    expect(counterAfter(counter, 'RCPT-003').next).toBe(7)
    expect(counterAfter(counter, 'INV-9').next).toBe(7)
    expect(counterAfter(counter, 'RCPT-7a').next).toBe(7)
  })

  it('formats money and words with Indian grouping', () => {
    const inr = currencyOf('INR')
    expect(formatAmount(123456.5, inr)).toBe('₹1,23,456.50')
    expect(formatAmount(-5, inr, true)).toBe('-Rs. 5.00')
    expect(amountWords(1180.5, inr)).toBe('One thousand one hundred and eighty rupees and fifty paise only')
  })

  it('lays out a receipt with the balance due and a PDF builds', async () => {
    const doc = emptyDoc('receipt', 'RCPT-001')
    doc.party = 'Asha Traders\nPune'
    doc.refNumber = 'INV-042'
    doc.receipt = { amount: 5000, mode: 'upi', modeRef: '4321', invoiceTotal: 12000, paidBefore: 2000 }
    const layout = docLayout(doc, emptyProfile())
    expect(layout.intro).toContain('Asha Traders')
    expect(layout.intro).toContain('INV-042')
    expect(layout.totals.find((r) => r.label === 'Balance due')?.value).toBe('₹5,000.00')
    const pdf = await bizDocPdf(docLayout(doc, emptyProfile(), true), emptyProfile())
    expect(pdf.size).toBeGreaterThan(500)
  })

  it('hides prices on a delivery challan', () => {
    const layout = docLayout(emptyDoc('challan'), emptyProfile())
    expect(layout.table?.columns.map((c) => c.label)).toEqual(['#', 'Item', 'Qty', 'Pkgs', 'Net kg', 'Gross kg'])
    expect(layout.totals).toEqual([])
  })
})

describe('marketing maths', () => {
  it('solves whichever of the three is blank', () => {
    expect(solveRatio(1, 40000, 10000, null).result).toBe(4)
    expect(solveRatio(100, null, 20000, 1.5)).toMatchObject({ top: 300, solved: 'top' })
    expect(solveRatio(1000, 500, null, 250)).toMatchObject({ bottom: 2000, solved: 'bottom' })
    expect(() => solveRatio(1, 5, null, null)).toThrow(/two/)
    expect(() => solveRatio(1, 5, 0, null)).toThrow(/zero/)
  })

  it('runs a funnel with cost per stage and ROAS', () => {
    const r = funnel({ impressions: 100000, ctrPct: 1.5, leadPct: 10, closePct: 20, spend: 15000, aov: 2500 })
    expect(r.stages.map((s) => s.count)).toEqual([100000, 1500, 150, 30])
    expect(r.stages.map((s) => s.costEach)).toEqual([150, 10, 100, 500])
    expect(r.revenue).toBe(75000)
    expect(r.roas).toBe(5)
    expect(r.overallPct).toBeCloseTo(0.03, 10)
  })

  it('pays commission flat, by marginal slab, or on the whole amount', () => {
    const slabs = [
      { upTo: 300000, pct: 4 },
      { upTo: 100000, pct: 2 },
      { upTo: null, pct: 6 },
    ]
    expect(flatCommission(500000, 5)).toBe(25000)
    const marginal = tieredCommission(500000, slabs, 'marginal')
    expect(marginal.commission).toBe(22000)
    expect(marginal.portions.map((p) => p.commission)).toEqual([2000, 8000, 12000])
    expect(tieredCommission(500000, slabs, 'whole').commission).toBe(30000)
    expect(tieredCommission(250000, slabs, 'whole').commission).toBe(10000)
  })

  it('projects monthly growth with a yearly equivalent', () => {
    const g = growthProjection(100000, 10, 3)
    expect(g.rows.map((r) => Math.round(r.revenue))).toEqual([100000, 110000, 121000])
    expect(g.total).toBeCloseTo(331000, 6)
    expect(g.annualPct).toBeCloseTo(213.8428376721, 6)
    expect(monthlyFromAnnual(g.annualPct)).toBeCloseTo(10, 8)
  })

  it('works out LTV, LTV:CAC and payback', () => {
    expect(ltv(1000, 70, 5, 3500)).toEqual({
      lifetimeMonths: 20,
      marginPerMonth: 700,
      ltv: 14000,
      ratio: 4,
      paybackMonths: 5,
    })
    expect(() => ltv(1000, 70, 0)).toThrow(/Churn/)
  })
})

describe('salary and rates', () => {
  const pattern = { hoursPerDay: 8, daysPerWeek: 5, weeksPerYear: 52 }

  it('converts pay between units', () => {
    const p = convertPay(1200000, 'yearly', pattern)
    expect(p.monthly).toBe(100000)
    expect(p.weekly).toBeCloseTo(23076.923, 3)
    expect(p.daily).toBeCloseTo(4615.385, 3)
    expect(p.hourly).toBeCloseTo(576.923, 3)
    expect(convertPay(500, 'hourly', pattern).yearly).toBe(1040000)
  })

  it('adds overtime', () => {
    expect(overtime(500, 1.5, 4, 52)).toEqual({ otHourly: 750, weekly: 3000, monthly: 13000, yearly: 156000 })
  })

  it('builds a freelance rate from take-home, tax, expenses and time off', () => {
    const r = freelanceRate({
      takeHome: 1200000,
      expenses: 300000,
      taxPct: 20,
      vacationWeeks: 4,
      holidayDays: 10,
      sickDays: 5,
      hoursPerDay: 8,
      daysPerWeek: 5,
      billablePct: 75,
    })
    expect(r.preTax).toBe(1500000)
    expect(r.revenue).toBe(1800000)
    expect(r.workingDays).toBe(225)
    expect(r.billableHours).toBe(1350)
    expect(r.hourly).toBeCloseTo(1333.333, 3)
    expect(r.daily).toBeCloseTo(10666.667, 3)
    expect(r.monthlyRetainer).toBe(150000)
  })

  it('charges telescopic slabs slice by slice', () => {
    expect(slabCost(80, EXAMPLE_SLABS)).toBe(240)
    expect(slabCost(350, EXAMPLE_SLABS)).toBe(1650)
    expect(slabCost(600, EXAMPLE_SLABS)).toBe(3600)
  })

  it('costs appliances per month and year', () => {
    const fans = { id: 'f', name: 'Fan', watts: 75, hoursPerDay: 10, daysPerMonth: 30, quantity: 3 }
    const bulb = { id: 'b', name: 'Bulb', watts: 10, hoursPerDay: 5, daysPerMonth: 30, quantity: 1 }
    const flat = electricityCost([fans, bulb], { kind: 'flat', rate: 8, fixed: 50 })
    expect(flat.appliances[0].kwhPerDay).toBe(2.25)
    expect(flat.appliances[0].kwhPerMonth).toBe(67.5)
    expect(flat.kwhPerMonth).toBe(69)
    expect(flat.energyCost).toBe(552)
    expect(flat.appliances[0].costPerMonth).toBe(540)
    expect(flat.monthly).toBe(602)
    expect(flat.yearly).toBe(7224)
    const slab = electricityCost([fans], { kind: 'slab', slabs: EXAMPLE_SLABS, fixed: 0 })
    expect(slab.energyCost).toBe(202.5)
  })
})

describe('date maths: relative time, ISO 8601, countdown', () => {
  const now = new Date(2026, 11, 1, 10, 0, 0)

  it('describes a date relative to now', () => {
    expect(relativeTime(new Date(2026, 11, 4, 9), now)).toBe('in 3 days')
    expect(relativeTime(new Date(2026, 10, 28, 10), now)).toBe('3 days ago')
    expect(relativeTime(new Date(2026, 11, 15, 10), now)).toBe('in 2 weeks')
    expect(relativeTime(new Date(2026, 11, 1, 13), now)).toBe('in 3 hours')
    expect(relativeTime(new Date(2026, 11, 2, 15), now, 'auto', 'en', 'auto')).toBe('tomorrow')
    expect(relativeTime(new Date(2026, 10, 28, 10), now, 'auto', 'hi')).toBe('3 दिन पहले')
    expect(relativeParts(new Date(2026, 11, 11, 10), now, 'week')).toEqual({ value: 1.4, unit: 'week' })
  })

  it('reads relative text back into a date', () => {
    const iso = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}`
    expect(iso(parseRelative('3 days ago', now))).toBe('2026-11-28 10')
    expect(iso(parseRelative('in 2 weeks', now))).toBe('2026-12-15 10')
    expect(iso(parseRelative('1 year 2 months from now', now))).toBe('2028-2-1 10')
    expect(iso(parseRelative('next month', now))).toBe('2027-1-1 10')
    expect(iso(parseRelative('an hour ago', now))).toBe('2026-12-1 9')
    expect(iso(parseRelative('tomorrow', now))).toBe('2026-12-2 10')
    expect(iso(parseRelative('3 दिन पहले', now))).toBe('2026-11-28 10')
    expect(iso(parseRelative('2 हफ़्ते बाद', now))).toBe('2026-12-15 10')
    expect(() => parseRelative('3 days', now)).toThrow(/ago/)
    expect(() => parseRelative('in 3 bananas', now)).toThrow(/bananas/)
  })

  it('clamps month ends when moving by months', () => {
    const jan31 = new Date(2026, 0, 31, 12)
    const d = parseRelative('in 1 month', jan31)
    expect([d.getMonth(), d.getDate()]).toEqual([1, 28])
  })

  it('writes the common ISO 8601 forms', () => {
    const forms = isoForms(new Date(2026, 11, 1), { h: 10, m: 30, s: 0 }, 330)
    expect(forms).toEqual({
      date: '2026-12-01',
      local: '2026-12-01T10:30:00+05:30',
      utc: '2026-12-01T05:00:00Z',
      week: '2026-W49-2',
      ordinal: '2026-335',
      basic: '20261201T103000+0530',
      unix: 1796101200,
    })
    expect(isoForms(new Date(2027, 0, 1), { h: 0, m: 0, s: 0 }, -300).week).toBe('2026-W53-5')
  })

  it('parses and builds ISO durations', () => {
    const parts = parseIsoDuration('P1Y2M10DT2H30M')
    expect(parts).toMatchObject({ years: 1, months: 2, days: 10, hours: 2, minutes: 30, seconds: 0 })
    expect(durationSeconds(parts)).toBe(37593000)
    expect(durationText(parts)).toBe('1 year, 2 months, 10 days, 2 hours and 30 minutes')
    expect(durationSeconds(parseIsoDuration('PT1.5H'))).toBe(5400)
    expect(durationSeconds(parseIsoDuration('-P2W'))).toBe(-1209600)
    for (const bad of ['P', 'PT', '1Y', 'P1H', 'PT1D']) expect(() => parseIsoDuration(bad)).toThrow()
    expect(buildIsoDuration({ days: 1, hours: 2, minutes: 30 })).toBe('P1DT2H30M')
    expect(buildIsoDuration({ weeks: 2 })).toBe('P2W')
    expect(buildIsoDuration({})).toBe('PT0S')
  })

  it('counts down to a date, then up from it', () => {
    const target = Date.UTC(2026, 11, 2, 12, 3, 4)
    const start = Date.UTC(2026, 11, 1, 10, 0, 0)
    expect(countdownParts(target, start)).toMatchObject({ past: false, days: 1, hours: 2, minutes: 3, seconds: 4 })
    expect(countdownParts(target, target + 61_000)).toMatchObject({ past: true, days: 0, minutes: 1, seconds: 1 })
  })
})

describe('random names and colors', () => {
  it('draws unique first names from the chosen set and caps at the list size', () => {
    const names = randomNames({ set: 'indian', part: 'first', count: 5, unique: true }, seq(0.1, 0.5, 0.9, 0.3))
    expect(new Set(names).size).toBe(5)
    for (const name of names) expect(NAMES.indian.first).toContain(name)
    const all = randomNames({ set: 'international', part: 'last', count: 999, unique: true })
    expect(all).toHaveLength(NAMES.international.last.length)
  })

  it('keeps full names within one set and unique when asked', () => {
    const names = randomNames({ set: 'both', part: 'full', count: 40, unique: true })
    expect(new Set(names).size).toBe(40)
    for (const name of names) {
      const [first, ...rest] = name.split(' ')
      const last = rest.join(' ')
      const indian = NAMES.indian.first.includes(first) && NAMES.indian.last.includes(last)
      const intl = NAMES.international.first.includes(first) && NAMES.international.last.includes(last)
      expect(indian || intl).toBe(true)
    }
    expect(namePoolSize('indian', 'full')).toBe(NAMES.indian.first.length * NAMES.indian.last.length)
  })

  it('makes colors in hex, rgb and hsl', () => {
    expect(randomColor('any', () => 0)).toBe('#000000')
    expect(randomColor('any', (max) => max - 1)).toBe('#ffffff')
    expect(colorAs('#ff0000', 'rgb')).toBe('rgb(255 0 0)')
    expect(colorAs('#ff0000', 'hsl')).toBe('hsl(0 100% 50%)')
  })

  it('keeps pleasant colors in a calm lightness and chroma range', () => {
    for (let i = 0; i < 40; i += 1) {
      const { l, c } = hexToOklch(randomColor('pleasant'))
      expect(l).toBeGreaterThan(0.58)
      expect(l).toBeLessThan(0.86)
      expect(c).toBeLessThan(0.17)
    }
  })

  it('rerolls only unlocked swatches and resizes', () => {
    const first = rerollSwatches([], 4, 'any', seq(0.2, 0.4, 0.6, 0.8))
    const locked = first.map((s, i) => ({ ...s, locked: i === 1 }))
    const next = rerollSwatches(locked, 6, 'any', seq(0.05, 0.95))
    expect(next).toHaveLength(6)
    expect(next[1]).toEqual(locked[1])
    expect(next[0].hex).not.toBe(locked[0].hex)
    expect(rerollSwatches(next, 2, 'pleasant')).toHaveLength(2)
  })
})
