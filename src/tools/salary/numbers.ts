import { plainDigits } from '../../lib/digits'
import { showNumber } from '../../lib/numberStyle'

export type ShowMoney = (value: number, digits?: number) => string

/** What a box holds. An empty box is 0, and text that is no number is NaN, which the sums refuse. */
export function numberIn(text: string): number {
  const clean = plainDigits(text).replace(/[,\s]/g, '')
  return /^-?\d*\.?\d*$/.test(clean) ? Number(clean || 0) : Number.NaN
}

export const plain = (value: number, digits = 2) => showNumber(value, { maximumFractionDigits: digits })
