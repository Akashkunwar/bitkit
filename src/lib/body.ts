import { calendarDaysBetween } from './dateMath'
import type { Sex } from './health'

export type BodyProblem = 'waist' | 'hips' | 'measurements' | 'resting' | 'height'

/** A set of measurements that cannot go together. `problem` lets the screen say so in the visitor's language. */
export class BodyError extends Error {
  readonly problem: BodyProblem

  constructor(problem: BodyProblem, message: string) {
    super(message)
    this.name = 'BodyError'
    this.problem = problem
  }
}

/** US Navy circumference method. Inputs are centimetres. The hip is only used for women. */
export function navyBodyFat(sex: Sex, heightCm: number, neckCm: number, waistCm: number, hipCm: number): number {
  const height = heightCm / 2.54
  const neck = neckCm / 2.54
  const waist = waistCm / 2.54
  const hip = hipCm / 2.54
  if (height <= 0) throw new BodyError('height', 'Height must be above zero.')
  let estimate: number
  if (sex === 'male') {
    if (waist <= neck) throw new BodyError('waist', 'Waist has to be larger than the neck measurement.')
    estimate = 86.01 * Math.log10(waist - neck) - 70.041 * Math.log10(height) + 36.76
  } else {
    if (waist + hip <= neck) throw new BodyError('hips', 'Waist plus hip has to be larger than the neck measurement.')
    estimate = 163.205 * Math.log10(waist + hip - neck) - 97.684 * Math.log10(height) - 78.387
  }
  if (!Number.isFinite(estimate) || estimate < 0) {
    throw new BodyError(
      'measurements',
      "Those measurements don't produce a usable body-fat percentage. Check the circumferences against the height.",
    )
  }
  return estimate
}

/** The Devine formula starts at five feet; below it the result is an extension of the line. */
export const DEVINE_FROM_CM = 152.4
export const DEVINE_LOWEST_CM = 140

/** Devine formula, in kilograms. Height is centimetres. */
export function devineWeight(sex: Sex, heightCm: number): number {
  if (heightCm < DEVINE_LOWEST_CM) throw new BodyError('height', 'The Devine formula does not work under 140 cm.')
  const over = heightCm / 2.54 - 60
  return (sex === 'male' ? 50 : 45.5) + 2.3 * over
}

export type ZoneName = 'recovery' | 'aerobic' | 'tempo' | 'threshold' | 'peak'

export function maxHeartRate(age: number): number {
  return 220 - age
}

/** Karvonen zones, from the gap between the resting and the highest heart rate. */
export function heartZones(age: number, resting: number): { name: ZoneName; low: number; high: number }[] {
  const max = maxHeartRate(age)
  if (resting >= max) {
    throw new BodyError('resting', 'Resting heart rate has to be below the estimated maximum.')
  }
  const reserve = max - resting
  const bands = [
    ['recovery', 0.5, 0.6],
    ['aerobic', 0.6, 0.7],
    ['tempo', 0.7, 0.8],
    ['threshold', 0.8, 0.9],
    ['peak', 0.9, 1],
  ] as const
  return bands.map(([name, low, high]) => ({
    name,
    low: Math.round(resting + reserve * low),
    high: Math.round(resting + reserve * high),
  }))
}

/** Widmark estimate as a percent. Not a legal or medical measurement. */
export function bacPercent(sex: Sex, weightKg: number, ml: number, abv: number, hours: number): number {
  const r = sex === 'male' ? 0.68 : 0.55
  const grams = ml * (abv / 100) * 0.789
  const raw = (grams / (weightKg * 1000 * r)) * 100 - 0.015 * hours
  return Math.max(0, raw)
}

export const KM_PER_MILE = 1.609344

/** Minutes and seconds, rounded together so 299.6 seconds is 5:00 and never 4:60. */
export function formatPace(seconds: number): string {
  const total = Math.round(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = String(total % 60).padStart(2, '0')
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`
}

/** Pace in seconds for one kilometre and one mile, and speed in both units. */
export function runningPace(km: number, seconds: number) {
  const perKm = seconds / km
  const kmh = km / (seconds / 3600)
  return { perKm, perMile: perKm * KM_PER_MILE, kmh, mph: kmh / KM_PER_MILE }
}

/** Naegele's rule: 280 days after the first day of the last period. */
export function dueDate(lastPeriod: Date, today: Date): { due: Date; daysSoFar: number; daysLeft: number } {
  const due = new Date(lastPeriod.getFullYear(), lastPeriod.getMonth(), lastPeriod.getDate() + 280)
  return { due, daysSoFar: calendarDaysBetween(lastPeriod, today), daysLeft: calendarDaysBetween(today, due) }
}
