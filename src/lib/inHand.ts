/**
 * From the yearly cost to company (CTC) to what reaches the bank each month, for
 * a job in India. Income tax comes from `compareTax`; the parts of the CTC and
 * the provident fund are worked out here.
 */
import { MoneyError } from './moneyError'
import { EPF_WAGE_LIMIT } from './savings'
import { compareTax, isMetro, TAX_YEARS, type RegimeResult, type RentCity } from './tax'

/** Employee and employer each put this share of PF wages into the fund. */
export const PF_SHARE = 0.12
/** Fifteen days of a 26-day month for every year, set aside a year at a time. */
export const GRATUITY_SHARE = 15 / 26 / 12
/** What an employer may pay into PF and NPS together in a year before the rest is taxed as salary. */
export const EMPLOYER_FUND_LIMIT = 750_000

export const PF_WAYS = ['limit', 'full', 'none'] as const
export type PfWay = (typeof PF_WAYS)[number]

export type InHandInput = {
  /** Yearly. */
  ctc: number
  /** Basic pay with dearness allowance, as a share of the CTC. */
  basicPct: number
  /** House rent allowance, as a share of basic pay. */
  hraPct: number
  /** Yearly, inside the CTC and paid apart from the monthly salary. */
  bonus: number
  pf: PfWay
  /** Whether the CTC counts the employer's PF and the gratuity set aside. */
  pfInside: boolean
  gratuityInside: boolean
  /** Yearly premium the company pays, inside the CTC. */
  insurance: number
  /** Employer's NPS as a share of basic pay, inside the CTC. */
  npsPct: number
  /** Yearly. */
  professionalTax: number
  /** Monthly: meals, transport, a loan from the company, ESI. */
  otherMonthly: number
  regime: 'new' | 'old'
  /** For the old regime. Rent is monthly, the rest yearly. */
  rent: number
  city: RentCity
  savings80c: number
  health: number
  homeLoan: number
  otherDeductions: number
}

export type InHand = {
  basic: number
  hra: number
  /** What is left of the pay after basic, HRA and bonus. */
  special: number
  bonus: number
  employerPf: number
  gratuity: number
  insurance: number
  employerNps: number
  /** Everything paid as money, before anything is taken off. */
  gross: number
  ownPf: number
  professionalTax: number
  tax: number
  other: number
  /** In a year, bonus included. */
  yearly: number
  /** In a month without a bonus. */
  monthly: number
  /** Income tax in a month without a bonus. */
  monthlyTax: number
  bonusInHand: number
  /** Yearly wages that PF and gratuity are worked out on. */
  wages: number
  /** What the tax is worked out on: pay, employer's NPS, and employer payments over the yearly limit. */
  taxed: number
  /** The labour codes raised the wages above basic pay. */
  raised: boolean
  regimes: { old: RegimeResult; new: RegimeResult }
}

/** PF for a year, from the employee and again from the employer. */
export function pfOf(yearlyWages: number, way: PfWay): number {
  if (way === 'none') return 0
  const wages = way === 'limit' ? Math.min(yearlyWages, EPF_WAGE_LIMIT * 12) : yearlyWages
  return wages * PF_SHARE
}

export function inHand(input: InHandInput): InHand {
  const { ctc, bonus, pf, pfInside, gratuityInside, insurance } = input
  if (!(ctc > 0)) throw new MoneyError('Enter a CTC above zero.', 'CTC शून्य से ज़्यादा भरें।')
  if (!(input.basicPct > 0)) throw new MoneyError('Basic pay has to be above 0%.', 'मूल वेतन 0% से ज़्यादा होना चाहिए।')
  const basic = (ctc * input.basicPct) / 100
  const hra = (basic * input.hraPct) / 100
  const employerNps = (basic * input.npsPct) / 100

  // Under the labour codes wages are at least half of all pay. That pay depends on
  // the PF, which depends on the wages, so it is worked out until it stays the same.
  let wages = basic
  let employerPf = 0
  let gratuity = 0
  let gross = 0
  for (let round = 0; round < 60; round += 1) {
    employerPf = pfOf(wages, pf)
    gratuity = wages * GRATUITY_SHARE
    gross = ctc - insurance - employerNps - (pfInside ? employerPf : 0) - (gratuityInside ? gratuity : 0)
    wages = Math.max(basic, (gross + employerPf + employerNps) / 2)
  }
  const special = gross - basic - hra - bonus
  if (special < -0.5) {
    throw new MoneyError(
      'Basic pay, HRA, bonus and what the company pays for you come to more than the CTC. Make one of them smaller.',
      'मूल वेतन, HRA, बोनस और कंपनी के ख़र्च मिलाकर CTC से ज़्यादा हो रहे हैं। इनमें से कुछ कम करें।',
    )
  }

  const ownPf = pfOf(wages, pf)
  const extra = Math.max(0, employerPf + employerNps - EMPLOYER_FUND_LIMIT)
  const taxedOf = (pay: number) => pay + employerNps + extra
  const taxOn = (pay: number) =>
    compareTax({
      gross: taxedOf(pay),
      salaried: true,
      age: 'below60',
      resident: true,
      basic,
      hraReceived: hra,
      rentPaid: input.rent * 12,
      metro: isMetro(input.city, TAX_YEARS[0]),
      oldDeductions: input.otherDeductions,
      claims: {
        c80: ownPf + input.savings80c,
        health: input.health,
        homeLoan: input.homeLoan,
        professionalTax: input.professionalTax,
        employerNps,
      },
    })
  const regimes = taxOn(gross)
  const tax = regimes[input.regime].total
  const taxWithoutBonus = bonus > 0 ? taxOn(gross - bonus)[input.regime].total : tax
  const other = input.otherMonthly * 12
  const yearly = gross - ownPf - input.professionalTax - tax - other
  const bonusInHand = bonus - (tax - taxWithoutBonus)
  if (yearly < 0) {
    throw new MoneyError(
      'More is taken off than is paid. Check the deductions.',
      'वेतन से ज़्यादा कट रहा है। कटौती जाँचें।',
    )
  }
  return {
    basic,
    hra,
    special: Math.max(0, special),
    bonus,
    employerPf,
    gratuity,
    insurance,
    employerNps,
    gross,
    ownPf,
    professionalTax: input.professionalTax,
    tax,
    other,
    yearly,
    monthly: (yearly - bonusInHand) / 12,
    monthlyTax: taxWithoutBonus / 12,
    bonusInHand,
    wages,
    taxed: taxedOf(gross),
    raised: wages > basic + 1,
    regimes,
  }
}
