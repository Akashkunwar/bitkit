/**
 * Indian income-tax estimate for a resident or non-resident individual.
 *
 * Slabs, rebate, standard deduction and surcharge follow the Income Tax
 * Department's tables. The Finance Act 2026 left them as they were, so both
 * years share them; what differs is the list of cities for house rent. The new
 * regime is the default one. Health and education cess is 4%.
 *
 * This is an estimate for comparing regimes. It is not a return.
 */

/** Newest first. The newest is the year whose income is being earned now. */
export const TAX_YEARS = ['2026-27', '2025-26'] as const
export type TaxYear = (typeof TAX_YEARS)[number]

/** The day the rules here were last compared with the published ones. */
export const TAX_CHECKED = '2026-12-31'

/**
 * Where the rented home is. The Income-tax Rules 2026 added the second group to
 * the cities with the higher limit, from the tax year 2026-27.
 */
export const RENT_CITIES = ['first', 'added', 'other'] as const
export type RentCity = (typeof RENT_CITIES)[number]

/** Whether half of the salary counts for house rent there, instead of 40%. */
export const isMetro = (city: RentCity, year: TaxYear): boolean =>
  city === 'first' || (city === 'added' && year === '2026-27')

export type AgeBand = 'below60' | 'senior' | 'super'

export type TaxInput = {
  /** Annual gross income, rupees. */
  gross: number
  salaried: boolean
  age: AgeBand
  resident: boolean
  /** Basic pay + dearness allowance. HRA exemption is computed on this. */
  basic: number
  hraReceived: number
  /** Rent paid during the year. */
  rentPaid: number
  /** See `isMetro`: half of salary there, 40% elsewhere. */
  metro: boolean
  /** Old-regime deductions with no limit checked here: 80E, 80G, savings interest and so on. */
  oldDeductions: number
  /** Deductions by section. Their limits are applied. */
  claims?: Partial<TaxClaims>
}

/** What a person claims, before any limit. The comments give the section of the 1961 Act, then of the 2025 one. */
export type TaxClaims = {
  /** 80C, now 123: PF, PPF, ELSS, life insurance, home-loan principal, school fees. */
  c80: number
  /** 80CCD(1B), now 124(3): own payments into NPS on top of 80C. */
  ownNps: number
  /** 80D, now 126: health insurance for the person, partner and children. */
  health: number
  /** 80D for the parents. */
  parentsHealth: number
  parentsSenior: boolean
  /** 24(b), now 22: interest on the loan for a home the person lives in. */
  homeLoan: number
  /** 16(iii), now 19: tax on having a job, which some states collect. */
  professionalTax: number
  /** 80CCD(2), now 124: what the employer pays into NPS. It counts in both regimes. */
  employerNps: number
  /** The central or a state government pays the salary. */
  government: boolean
}

export type DeductionId =
  'employerNps' | 'professionalTax' | 'homeLoan' | 'c80' | 'ownNps' | 'health' | 'parentsHealth' | 'other'

/** One deduction: what was claimed, the most the section allows, and what counts in the end. */
export type Deduction = { id: DeductionId; claimed: number; limit: number | null; counted: number }

/** One slab: the part of the income that falls in it and the tax on that part. */
export type SlabLine = { from: number; upto: number; rate: number; amount: number; tax: number }

export type RegimeResult = {
  standardDeduction: number
  hraExemption: number
  /** All of `deductions` together. */
  otherDeductions: number
  deductions: Deduction[]
  taxable: number
  slabs: SlabLine[]
  /** Slab tax, before rebate. */
  slabTax: number
  rebate: number
  /** After marginal relief. */
  surcharge: number
  /** 0.1 for 10%, before marginal relief. */
  surchargeRate: number
  /** What marginal relief took off the surcharge. */
  relief: number
  cess: number
  total: number
}

export type TaxComparison = {
  old: RegimeResult
  new: RegimeResult
  /** Which regime collects less. `tie` when the totals match. */
  better: 'old' | 'new' | 'tie'
}

type Band = { upto: number; rate: number }

const NEW_BANDS: Band[] = [
  { upto: 400_000, rate: 0 },
  { upto: 800_000, rate: 0.05 },
  { upto: 1_200_000, rate: 0.1 },
  { upto: 1_600_000, rate: 0.15 },
  { upto: 2_000_000, rate: 0.2 },
  { upto: 2_400_000, rate: 0.25 },
  { upto: Number.POSITIVE_INFINITY, rate: 0.3 },
]

const OLD_BANDS: Record<AgeBand, Band[]> = {
  below60: [
    { upto: 250_000, rate: 0 },
    { upto: 500_000, rate: 0.05 },
    { upto: 1_000_000, rate: 0.2 },
    { upto: Number.POSITIVE_INFINITY, rate: 0.3 },
  ],
  senior: [
    { upto: 300_000, rate: 0 },
    { upto: 500_000, rate: 0.05 },
    { upto: 1_000_000, rate: 0.2 },
    { upto: Number.POSITIVE_INFINITY, rate: 0.3 },
  ],
  super: [
    { upto: 500_000, rate: 0 },
    { upto: 1_000_000, rate: 0.2 },
    { upto: Number.POSITIVE_INFINITY, rate: 0.3 },
  ],
}

function rupee(n: number): number {
  return Math.round(n)
}

function nonNegative(n: number): number {
  return Number.isFinite(n) ? Math.max(0, n) : 0
}

/** Least of actual HRA, the metro percentage of salary, and rent minus 10% of salary. */
export function hraExemption(basic: number, hraReceived: number, rentPaid: number, metro: boolean): number {
  const salary = nonNegative(basic)
  const hra = nonNegative(hraReceived)
  const rent = nonNegative(rentPaid)
  if (!salary || !hra || !rent) return 0
  const excessRent = Math.max(0, rent - salary * 0.1)
  return Math.min(hra, salary * (metro ? 0.5 : 0.4), excessRent)
}

function slabLines(taxable: number, bands: Band[]): SlabLine[] {
  return bands.map(({ upto, rate }, index) => {
    const from = bands[index - 1]?.upto ?? 0
    const amount = Math.max(0, Math.min(taxable, upto) - from)
    return { from, upto, rate, amount, tax: amount * rate }
  })
}

const slabTax = (taxable: number, bands: Band[]): number =>
  slabLines(taxable, bands).reduce((sum, line) => sum + line.tax, 0)

const SENIOR_HEALTH = 50_000
const HEALTH = 25_000

/** The most each section allows, or null where nothing is checked. */
export function deductionLimit(id: DeductionId, input: TaxInput, regime: 'new' | 'old'): number | null {
  const claims = input.claims ?? {}
  if (id === 'c80') return 150_000
  if (id === 'ownNps') return 50_000
  if (id === 'homeLoan') return 200_000
  // The Constitution lets no state take more than this.
  if (id === 'professionalTax') return 2_500
  if (id === 'health') return input.resident && input.age !== 'below60' ? SENIOR_HEALTH : HEALTH
  if (id === 'parentsHealth') return claims.parentsSenior ? SENIOR_HEALTH : HEALTH
  if (id === 'employerNps') {
    const share = regime === 'new' || claims.government ? 0.14 : 0.1
    return Math.round(nonNegative(input.basic) * share)
  }
  return null
}

const OF_SALARY: DeductionId[] = ['employerNps', 'professionalTax']
const DEDUCTION_ORDER: Exclude<DeductionId, 'other'>[] = [
  ...(['employerNps', 'professionalTax', 'homeLoan'] as const),
  ...(['c80', 'ownNps', 'health', 'parentsHealth'] as const),
]

/** The deductions one regime allows, never more than `room` together. */
function deductionsOf(regime: 'new' | 'old', input: TaxInput, room: number): Deduction[] {
  const claimed: [DeductionId, number][] = [
    ...DEDUCTION_ORDER.filter((id) => input.salaried || !OF_SALARY.includes(id))
      .filter((id) => regime === 'old' || id === 'employerNps')
      .map((id): [DeductionId, number] => [id, nonNegative(input.claims?.[id] ?? 0)]),
    ...(regime === 'old' ? [['other', nonNegative(input.oldDeductions)] as [DeductionId, number]] : []),
  ]
  let left = room
  return claimed
    .filter(([, amount]) => amount > 0)
    .map(([id, amount]) => {
      const limit = deductionLimit(id, input, regime)
      const counted = Math.min(amount, limit ?? amount, left)
      left -= counted
      return { id, claimed: rupee(amount), limit, counted: rupee(counted) }
    })
}

/**
 * Section 87A. The new regime rebates tax up to ₹12 lakh and applies
 * marginal relief, so one rupee over the line is not a cliff. The old
 * regime rebates tax only when taxable income is at most ₹5 lakh (capped
 * at ₹12,500). The statute gives the old regime no marginal relief.
 */
function applyRebate(
  regime: 'new' | 'old',
  taxable: number,
  tax: number,
  resident: boolean,
): { tax: number; rebate: number } {
  if (!resident || tax <= 0) return { tax, rebate: 0 }
  if (regime === 'new') {
    if (taxable <= 1_200_000) {
      const rebate = Math.min(tax, 60_000)
      return { tax: tax - rebate, rebate }
    }
    const excess = taxable - 1_200_000
    if (tax > excess) return { tax: excess, rebate: tax - excess }
    return { tax, rebate: 0 }
  }
  if (taxable <= 500_000) {
    const rebate = Math.min(tax, 12_500)
    return { tax: tax - rebate, rebate }
  }
  return { tax, rebate: 0 }
}

const SURCHARGE = [
  { over: 5_000_000, rate: 0.1 },
  { over: 10_000_000, rate: 0.15 },
  { over: 20_000_000, rate: 0.25 },
  { over: 50_000_000, rate: 0.37 },
]

/**
 * Surcharge with marginal relief: tax and surcharge together may not exceed
 * what is due at the threshold by more than the income above it. `at` gives
 * the slab tax for an income.
 */
function surchargeOf(
  regime: 'new' | 'old',
  taxable: number,
  at: (income: number) => number,
): { surcharge: number; relief: number; rate: number } {
  // The new regime stops at 25%.
  const steps = regime === 'new' ? SURCHARGE.slice(0, 3) : SURCHARGE
  const step = steps.filter(({ over }) => taxable > over).length - 1
  if (step < 0) return { surcharge: 0, relief: 0, rate: 0 }
  const { over, rate } = steps[step]
  const full = at(taxable) * rate
  const most = at(over) * (1 + (steps[step - 1]?.rate ?? 0)) + (taxable - over) - at(taxable)
  const surcharge = Math.min(full, Math.max(0, most))
  return { surcharge, relief: full - surcharge, rate }
}

function settle(regime: 'new' | 'old', input: TaxInput): RegimeResult {
  const gross = nonNegative(input.gross)
  const standardDeduction = input.salaried ? Math.min(gross, regime === 'new' ? 75_000 : 50_000) : 0
  const hra =
    regime === 'old' && input.salaried ? hraExemption(input.basic, input.hraReceived, input.rentPaid, input.metro) : 0
  const deductions = deductionsOf(regime, input, Math.max(0, gross - standardDeduction - hra))
  const other = deductions.reduce((sum, { counted }) => sum + counted, 0)
  const taxable = Math.max(0, gross - standardDeduction - hra - other)
  // The Finance Act gives the higher limits to people of 60 and over who are resident in India.
  const bands = regime === 'new' ? NEW_BANDS : OLD_BANDS[input.resident ? input.age : 'below60']
  const raw = slabTax(taxable, bands)
  const relieved = applyRebate(regime, taxable, raw, input.resident)
  const tax = rupee(relieved.tax)
  const rebate = rupee(relieved.rebate)
  const extra = surchargeOf(regime, taxable, (income) => slabTax(income, bands))
  const surcharge = rupee(extra.surcharge)
  const cess = rupee((tax + surcharge) * 0.04)
  return {
    standardDeduction,
    hraExemption: rupee(hra),
    otherDeductions: rupee(other),
    deductions,
    taxable: rupee(taxable),
    slabs: slabLines(taxable, bands),
    slabTax: rupee(raw),
    rebate,
    surcharge,
    surchargeRate: extra.rate,
    relief: rupee(extra.relief),
    cess,
    total: tax + surcharge + cess,
  }
}

export function compareTax(input: TaxInput): TaxComparison {
  const old = settle('old', input)
  const next = settle('new', input)
  const better = old.total === next.total ? 'tie' : old.total < next.total ? 'old' : 'new'
  return { old, new: next, better }
}
