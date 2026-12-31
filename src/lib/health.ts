export type Sex = 'male' | 'female'
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active' | 'athlete'
export type Goal = 'lose' | 'maintain' | 'gain'

export const ACTIVITIES: { value: Activity; label: string; factor: number; note: string }[] = [
  { value: 'sedentary', label: 'Sedentary', factor: 1.2, note: 'Desk job, little exercise' },
  { value: 'light', label: 'Light', factor: 1.375, note: 'Exercise 1–3 days a week' },
  { value: 'moderate', label: 'Moderate', factor: 1.55, note: 'Exercise 3–5 days a week' },
  { value: 'active', label: 'Active', factor: 1.725, note: 'Hard exercise 6–7 days a week' },
  { value: 'athlete', label: 'Athlete', factor: 1.9, note: 'Physical job or twice-daily training' },
]

/** Pounds in a kilogram. */
export const LB_PER_KG = 2.20462262185

const DIGIT_ZEROS = [0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0660, 0x06f0]

/**
 * Reads a typed measurement: "72.5", "72,5", "1,000" or "७२.५". Returns null for
 * a blank or anything that is not a number, so an empty box is never read as 0.
 */
export function parseDecimal(raw: string): number | null {
  const text = [...raw.normalize('NFKC')]
    .map((char) => {
      const code = char.codePointAt(0) ?? 0
      const zero = DIGIT_ZEROS.find((start) => code >= start && code < start + 10)
      return zero === undefined ? char : String(code - zero)
    })
    .join('')
    .replace(/[\s\u066c]/g, '')
    .replace(/\u2212/g, '-')
    .replace(/\u066b/g, '.')
  // A comma is a thousands mark only when exactly three digits follow each one.
  const plain = /^-?\d{1,3}(,\d{2,3})*,\d{3}(\.\d*)?$/.test(text)
    ? text.replace(/,/g, '')
    : text.replace(/^(-?\d*),(\d*)$/, '$1.$2')
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(plain)) return null
  return Number(plain)
}

export type BmiGroup = 'baby' | 'child' | 'adult'

/**
 * The bands below describe adults. From 2 to 19 a BMI only means something
 * against growth charts for that age and sex, and under 2 it is not used.
 */
export function bmiGroup(age: number): BmiGroup {
  if (age < 2) return 'baby'
  return age < 20 ? 'child' : 'adult'
}

export type BmiScale = 'who' | 'asian'

const ASIAN_REGIONS = new Set(
  'IN PK BD LK NP BT MV CN HK MO TW JP KR KP MN SG MY ID TH VN PH KH LA MM BN TL'.split(' '),
)

/** The Asian cut-offs when any of the visitor's languages points to South, Southeast or East Asia. */
export function defaultBmiScale(locales: readonly string[]): BmiScale {
  const asian = locales.some((locale) => {
    try {
      return ASIAN_REGIONS.has(new Intl.Locale(locale).maximize().region ?? '')
    } catch {
      return false
    }
  })
  return asian ? 'asian' : 'who'
}

export type BmiBand = {
  label: string
  from: number
  to: number
  tone: 'low' | 'ok' | 'warn' | 'high'
}

/** WHO international cut-offs. Asian populations use lower thresholds — see ASIAN_BANDS. */
export const BMI_BANDS: BmiBand[] = [
  { label: 'Underweight', from: 0, to: 18.5, tone: 'low' },
  { label: 'Healthy', from: 18.5, to: 25, tone: 'ok' },
  { label: 'Overweight', from: 25, to: 30, tone: 'warn' },
  { label: 'Obese', from: 30, to: Infinity, tone: 'high' },
]

/** India/WHO-Asia cut-offs: risk rises at a lower BMI than the international bands. */
export const ASIAN_BANDS: BmiBand[] = [
  { label: 'Underweight', from: 0, to: 18.5, tone: 'low' },
  { label: 'Healthy', from: 18.5, to: 23, tone: 'ok' },
  { label: 'Overweight', from: 23, to: 27.5, tone: 'warn' },
  { label: 'Obese', from: 27.5, to: Infinity, tone: 'high' },
]

export function bmi(kg: number, cm: number): number {
  if (kg <= 0 || cm <= 0) return 0
  const m = cm / 100
  // 64 kg at 160 cm is exactly 25, but plain division gives 24.999999999999996 and the band below.
  return Math.round((kg / (m * m)) * 1e9) / 1e9
}

/** One decimal, cut short when rounding up would show a number from the next band: 24.97 is 24.9, not "25.0 Healthy". */
export function bmiText(value: number, bands: BmiBand[]): string {
  const text = value.toFixed(1)
  return bandFor(Number(text), bands) === bandFor(value, bands) ? text : (Math.floor(value * 10) / 10).toFixed(1)
}

export function bandFor(value: number, bands: BmiBand[]): BmiBand {
  return bands.find((b) => value >= b.from && value < b.to) ?? bands[bands.length - 1]
}

/** Weight range that lands inside the healthy band for this height. */
export function healthyWeightRange(cm: number, bands: BmiBand[]): { min: number; max: number } {
  const healthy = bands.find((b) => b.tone === 'ok') ?? bands[1]
  const m = cm / 100
  const min = healthy.from * m * m
  // Bands are half-open, and the tool shows one decimal. The upper cut-off itself is the next band.
  const max = Math.max(min, Math.floor((healthy.to * m * m - 1e-6) * 10) / 10)
  return { min, max }
}

/** The same range to one decimal in the unit on screen, rounded inwards so both ends really are inside the band. */
export function healthyRangeIn(cm: number, bands: BmiBand[], unit: 'kg' | 'lb'): { min: number; max: number } {
  const healthy = bands.find((b) => b.tone === 'ok') ?? bands[1]
  const m = cm / 100
  const per = unit === 'lb' ? LB_PER_KG : 1
  return {
    min: Math.ceil((healthy.from * m * m * per + 1e-6) * 10) / 10,
    max: Math.floor((healthy.to * m * m * per - 1e-6) * 10) / 10,
  }
}

/**
 * Mifflin–St Jeor, which predicts resting energy more accurately than
 * Harris–Benedict for most people.
 */
export function bmr(kg: number, cm: number, age: number, sex: Sex): number {
  if (kg <= 0 || cm <= 0 || age <= 0) return 0
  const base = 10 * kg + 6.25 * cm - 5 * age
  return sex === 'male' ? base + 5 : base - 161
}

export function tdee(basal: number, activity: Activity): number {
  const found = ACTIVITIES.find((a) => a.value === activity)
  return basal * (found?.factor ?? 1.2)
}

/** The least a day this tool will plan for. Below it, eating should be guided by a doctor. */
export const CALORIE_FLOOR: Record<Sex, number> = { female: 1200, male: 1500 }

export type CalorieTarget = {
  /** What to eat in a day. */
  target: number
  /** What the goal works out at before the floor. */
  wanted: number
  floor: number
  /** 'raised': the goal went under the floor. 'low': the body itself uses less than the floor, so nothing is cut. */
  state: 'ok' | 'raised' | 'low'
}

export function calorieTarget(maintenance: number, goal: Goal, sex: Sex): CalorieTarget {
  const floor = CALORIE_FLOOR[sex]
  const wanted = maintenance * (1 + (GOALS.find((g) => g.value === goal)?.delta ?? 0))
  // Raising someone above what their body uses would turn "lose" into "gain".
  const target = goal === 'lose' ? Math.max(wanted, Math.min(maintenance, floor)) : wanted
  const state = target < floor ? 'low' : target > wanted ? 'raised' : 'ok'
  return { target, wanted, floor, state }
}

export type Macros = { protein: number; carbs: number; fat: number; calories: number }

export const GOALS: { value: Goal; label: string; delta: number; note: string }[] = [
  { value: 'lose', label: 'Lose weight', delta: -0.2, note: '20% below maintenance' },
  { value: 'maintain', label: 'Maintain', delta: 0, note: 'At maintenance' },
  { value: 'gain', label: 'Build muscle', delta: 0.12, note: '12% above maintenance' },
]

/**
 * Protein is set per kilo of bodyweight (the part that actually matters), fat
 * takes a fixed share of energy, and carbohydrate fills the remainder.
 */
export function macrosFor(maintenance: number, kg: number, goal: Goal, sex: Sex): Macros {
  const { target } = calorieTarget(maintenance, goal, sex)
  const proteinPerKg = goal === 'lose' ? 2.0 : goal === 'gain' ? 1.8 : 1.6
  const protein = Math.max(0, kg * proteinPerKg)
  const fatCalories = target * 0.27
  const fat = fatCalories / 9
  const carbCalories = target - protein * 4 - fatCalories
  return {
    calories: Math.round(target),
    protein: Math.round(protein),
    fat: Math.round(fat),
    carbs: Math.round(Math.max(0, carbCalories) / 4),
  }
}

export function waterLitres(kg: number): number {
  return (kg * 35) / 1000
}

/** Height in feet and inches, for people who think in those units. `parts` of 10 keeps tenths of an inch. */
export function cmToFeet(cm: number, parts = 1): { feet: number; inches: number } {
  const total = Math.max(0, Math.round((cm / 2.54) * parts))
  const feet = Math.floor(total / (12 * parts))
  return { feet, inches: (total - feet * 12 * parts) / parts }
}

export function feetToCm(feet: number, inches: number): number {
  return (feet * 12 + inches) * 2.54
}
