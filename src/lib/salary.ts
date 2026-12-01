/**
 * Pay, freelance rates and electricity cost. Plain arithmetic with the
 * assumptions spelled out, so the numbers can be checked by hand.
 */

export type PayUnit = 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly'

export type WorkPattern = { hoursPerDay: number; daysPerWeek: number; weeksPerYear: number }

export type PayTable = Record<PayUnit, number>

export const PAY_UNITS: { value: PayUnit; label: string }[] = [
  { value: 'hourly', label: 'Hourly' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
]

function checkPattern({ hoursPerDay, daysPerWeek, weeksPerYear }: WorkPattern): void {
  if (!(hoursPerDay > 0 && hoursPerDay <= 24)) throw new Error('Hours per day must be between 0 and 24.')
  if (!(daysPerWeek > 0 && daysPerWeek <= 7)) throw new Error('Days per week must be between 0 and 7.')
  if (!(weeksPerYear > 0 && weeksPerYear <= 53)) throw new Error('Paid weeks per year must be between 0 and 53.')
}

/** One pay figure in every unit. A month is a twelfth of the year. */
export function convertPay(amount: number, unit: PayUnit, pattern: WorkPattern): PayTable {
  checkPattern(pattern)
  if (!(amount >= 0)) throw new Error('Enter an amount of zero or more.')
  const hoursPerYear = pattern.hoursPerDay * pattern.daysPerWeek * pattern.weeksPerYear
  const perYear: Record<PayUnit, number> = {
    hourly: hoursPerYear,
    daily: pattern.daysPerWeek * pattern.weeksPerYear,
    weekly: pattern.weeksPerYear,
    monthly: 12,
    yearly: 1,
  }
  const yearly = amount * perYear[unit]
  return {
    hourly: yearly / perYear.hourly,
    daily: yearly / perYear.daily,
    weekly: yearly / perYear.weekly,
    monthly: yearly / 12,
    yearly,
  }
}

export function overtime(
  hourly: number,
  multiplier: number,
  otHoursPerWeek: number,
  weeksPerYear: number,
): { otHourly: number; weekly: number; monthly: number; yearly: number } {
  if (!(multiplier >= 0)) throw new Error('The overtime multiplier cannot be negative.')
  if (!(otHoursPerWeek >= 0)) throw new Error('Overtime hours cannot be negative.')
  const otHourly = hourly * multiplier
  const weekly = otHourly * otHoursPerWeek
  const yearly = weekly * weeksPerYear
  return { otHourly, weekly, monthly: yearly / 12, yearly }
}

/* ---------- Freelance rate ---------- */

export type FreelanceInput = {
  takeHome: number
  expenses: number
  taxPct: number
  vacationWeeks: number
  holidayDays: number
  sickDays: number
  hoursPerDay: number
  daysPerWeek: number
  billablePct: number
}

export type FreelanceResult = {
  /** Profit before tax that leaves the take-home after tax. */
  preTax: number
  tax: number
  /** What clients have to pay in a year. */
  revenue: number
  workingDays: number
  billableDays: number
  billableHours: number
  hourly: number
  daily: number
  monthlyRetainer: number
}

export function freelanceRate(input: FreelanceInput): FreelanceResult {
  const { takeHome, expenses, taxPct, vacationWeeks, holidayDays, sickDays, hoursPerDay, daysPerWeek, billablePct } =
    input
  if (!(takeHome >= 0) || !(expenses >= 0)) throw new Error('Income and expenses cannot be negative.')
  if (!(taxPct >= 0 && taxPct < 100)) throw new Error('Tax must be at least 0 and below 100%.')
  if (!(billablePct > 0 && billablePct <= 100)) throw new Error('Billable share must be above 0 and at most 100%.')
  if (!(hoursPerDay > 0 && hoursPerDay <= 24)) throw new Error('Hours per day must be between 0 and 24.')
  if (!(daysPerWeek > 0 && daysPerWeek <= 7)) throw new Error('Days per week must be between 0 and 7.')
  const preTax = takeHome / (1 - taxPct / 100)
  const tax = preTax - takeHome
  const revenue = preTax + expenses
  const workingDays = (52 - Math.max(0, vacationWeeks)) * daysPerWeek - Math.max(0, holidayDays) - Math.max(0, sickDays)
  if (workingDays <= 0) throw new Error('Time off leaves no working days.')
  const billableDays = (workingDays * billablePct) / 100
  const billableHours = billableDays * hoursPerDay
  const hourly = revenue / billableHours
  return {
    preTax,
    tax,
    revenue,
    workingDays,
    billableDays,
    billableHours,
    hourly,
    daily: hourly * hoursPerDay,
    monthlyRetainer: revenue / 12,
  }
}

/* ---------- Electricity ---------- */

export type Appliance = {
  id: string
  name: string
  watts: number
  hoursPerDay: number
  daysPerMonth: number
  quantity: number
}

export type TariffSlab = { upTo: number | null; rate: number }

export type Tariff =
  { kind: 'flat'; rate: number; fixed: number } | { kind: 'slab'; slabs: TariffSlab[]; fixed: number }

/** An Indian-style domestic telescopic tariff, as an editable example. Check your own board's rates. */
export const EXAMPLE_SLABS: TariffSlab[] = [
  { upTo: 100, rate: 3 },
  { upTo: 300, rate: 5 },
  { upTo: 500, rate: 7 },
  { upTo: null, rate: 9 },
]

export const APPLIANCE_PRESETS: { name: string; watts: number; hoursPerDay: number }[] = [
  { name: 'Ceiling fan', watts: 75, hoursPerDay: 10 },
  { name: 'LED bulb', watts: 9, hoursPerDay: 6 },
  { name: 'Tube light', watts: 36, hoursPerDay: 6 },
  { name: 'Refrigerator', watts: 150, hoursPerDay: 10 },
  { name: 'Air conditioner 1.5 t', watts: 1500, hoursPerDay: 6 },
  { name: 'Geyser', watts: 2000, hoursPerDay: 0.5 },
  { name: 'Washing machine', watts: 500, hoursPerDay: 1 },
  { name: 'Television', watts: 100, hoursPerDay: 4 },
  { name: 'Laptop', watts: 60, hoursPerDay: 8 },
  { name: 'Wi-Fi router', watts: 10, hoursPerDay: 24 },
  { name: 'Microwave', watts: 1200, hoursPerDay: 0.3 },
  { name: 'Water pump', watts: 750, hoursPerDay: 1 },
]

/** Telescopic slabs: each slice of units is charged at its own slab rate. */
export function slabCost(units: number, slabs: TariffSlab[]): number {
  const capped = slabs.filter((s) => s.upTo !== null).sort((a, b) => (a.upTo ?? 0) - (b.upTo ?? 0))
  const open = slabs.find((s) => s.upTo === null)
  const ordered = open ? [...capped, open] : capped
  let floor = 0
  let cost = 0
  for (const slab of ordered) {
    if (units <= floor) break
    const ceiling = slab.upTo ?? Infinity
    cost += (Math.min(units, ceiling) - floor) * slab.rate
    floor = ceiling
  }
  // Units above the last capped slab, with no open slab, are charged at the last rate.
  if (units > floor && ordered.length) cost += (units - floor) * ordered[ordered.length - 1].rate
  return cost
}

export type ApplianceCost = { id: string; name: string; kwhPerDay: number; kwhPerMonth: number; costPerMonth: number }

export type ElectricityResult = {
  appliances: ApplianceCost[]
  kwhPerMonth: number
  energyCost: number
  fixed: number
  monthly: number
  daily: number
  yearly: number
  /** Average rate actually paid per kWh, fixed charge included. */
  effectiveRate: number
}

export function applianceKwh(appliance: Appliance): { perDay: number; perMonth: number } {
  const perDay =
    (Math.max(0, appliance.watts) * Math.max(0, appliance.quantity) * Math.max(0, appliance.hoursPerDay)) / 1000
  return { perDay, perMonth: perDay * Math.max(0, appliance.daysPerMonth) }
}

/**
 * Monthly bill. With slabs, the energy charge is shared between appliances in
 * proportion to their units, since slabs price the total, not any one device.
 */
export function electricityCost(appliances: Appliance[], tariff: Tariff): ElectricityResult {
  const rows = appliances.map((a) => ({ a, kwh: applianceKwh(a) }))
  const kwhPerMonth = rows.reduce((sum, row) => sum + row.kwh.perMonth, 0)
  const energyCost = tariff.kind === 'flat' ? kwhPerMonth * tariff.rate : slabCost(kwhPerMonth, tariff.slabs)
  const fixed = Math.max(0, tariff.fixed)
  const monthly = energyCost + fixed
  return {
    appliances: rows.map(({ a, kwh }) => ({
      id: a.id,
      name: a.name,
      kwhPerDay: kwh.perDay,
      kwhPerMonth: kwh.perMonth,
      costPerMonth: kwhPerMonth > 0 ? (energyCost * kwh.perMonth) / kwhPerMonth : 0,
    })),
    kwhPerMonth,
    energyCost,
    fixed,
    monthly,
    daily: (monthly * 12) / 365,
    yearly: monthly * 12,
    effectiveRate: kwhPerMonth > 0 ? monthly / kwhPerMonth : 0,
  }
}
