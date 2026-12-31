import { describe, expect, it } from 'vitest'
import {
  bacPercent,
  BodyError,
  devineWeight,
  dueDate,
  formatPace,
  heartZones,
  navyBodyFat,
  runningPace,
} from '../lib/body'
import {
  ASIAN_BANDS,
  bandFor,
  bmi,
  BMI_BANDS,
  bmiGroup,
  bmiText,
  bmr,
  calorieTarget,
  cmToFeet,
  defaultBmiScale,
  feetToCm,
  healthyRangeIn,
  LB_PER_KG,
  macrosFor,
  parseDecimal,
  tdee,
} from '../lib/health'

describe('parseDecimal', () => {
  it.each([
    ['72.5', 72.5],
    ['72,5', 72.5],
    [' 72. ', 72],
    ['.5', 0.5],
    ['1,000', 1000],
    ['1,00,000.5', 100000.5],
    ['७२.५', 72.5],
    ['٧٢٫٥', 72.5],
    ['７２', 72],
    ['−5', -5],
    ['0', 0],
  ])('reads %s', (raw, value) => {
    expect(parseDecimal(raw)).toBe(value)
  })

  it.each(['', '   ', '-', '.', ',', 'abc', '72kg', '1e3', '0x10', '7 2.5.1', 'Infinity', '1,2,3'])(
    'refuses %j rather than guessing',
    (raw) => {
      expect(parseDecimal(raw)).toBeNull()
    },
  )
})

describe('running pace', () => {
  it('never shows 60 seconds', () => {
    expect(formatPace(runningPace(10, 49 * 60 + 56).perKm)).toBe('5:00')
    for (let seconds = 1200; seconds < 4200; seconds += 1) {
      expect(formatPace(runningPace(10, seconds).perKm)).toMatch(/^\d+:[0-5]\d$/)
    }
  })

  it('keeps ordinary paces and switches to hours when a pace is that slow', () => {
    expect(formatPace(runningPace(10, 52 * 60 + 30).perKm)).toBe('5:15')
    expect(formatPace(3599.6)).toBe('1:00:00')
    expect(runningPace(1.609344, 480).perMile).toBeCloseTo(480, 6)
    expect(runningPace(10, 3600).mph).toBeCloseTo(6.2137, 3)
  })
})

describe('BMI by age', () => {
  it('uses adult bands only for adults', () => {
    expect(bmiGroup(1.5)).toBe('baby')
    expect(bmiGroup(2)).toBe('child')
    expect(bmiGroup(8)).toBe('child')
    expect(bmiGroup(19.9)).toBe('child')
    expect(bmiGroup(20)).toBe('adult')
  })
})

describe('BMI scale', () => {
  it('follows the visitor’s region', () => {
    expect(defaultBmiScale(['en-US'])).toBe('who')
    expect(defaultBmiScale(['en-GB', 'fr-FR'])).toBe('who')
    expect(defaultBmiScale(['en-IN'])).toBe('asian')
    expect(defaultBmiScale(['hi'])).toBe('asian')
    expect(defaultBmiScale(['en-US', 'zh-Hant-TW'])).toBe('asian')
    expect(defaultBmiScale([])).toBe('who')
    expect(defaultBmiScale(['not a locale'])).toBe('who')
  })

  it('no longer calls 170 cm and 70 kg overweight on the international scale', () => {
    expect(bandFor(bmi(70, 170), BMI_BANDS).label).toBe('Healthy')
    expect(bandFor(bmi(70, 170), ASIAN_BANDS).label).toBe('Overweight')
  })

  it('puts a BMI that lands exactly on a cut-off in the higher band', () => {
    // In binary, 64 / (1.6 * 1.6) comes out a hair under 25.
    expect(bandFor(bmi(64, 160), BMI_BANDS).label).toBe('Overweight')
    expect(bandFor(bmi(76.8, 160), BMI_BANDS).label).toBe('Obese')
    expect(bandFor(bmi(58.88, 160), ASIAN_BANDS).label).toBe('Overweight')
  })

  it('never shows a number from the next band beside the name of this one', () => {
    expect(bmiText(bmi(72.24, 170), BMI_BANDS)).toBe('24.9')
    expect(bmiText(bmi(72.25, 170), BMI_BANDS)).toBe('25.0')
    expect(bmiText(24.26, BMI_BANDS)).toBe('24.3')
    for (let value = 15; value < 35; value += 0.007) {
      for (const bands of [BMI_BANDS, ASIAN_BANDS]) {
        expect(bandFor(Number(bmiText(value, bands)), bands).label, String(value)).toBe(bandFor(value, bands).label)
      }
    }
  })

  it.each([BMI_BANDS, ASIAN_BANDS])('gives a range whose ends are both healthy, in kg and lb', (...bands) => {
    for (let cm = 140; cm <= 205; cm += 1) {
      for (const unit of ['kg', 'lb'] as const) {
        const range = healthyRangeIn(cm, bands, unit)
        for (const end of [range.min, range.max]) {
          const kg = unit === 'lb' ? end / LB_PER_KG : end
          expect(bandFor(bmi(kg, cm), bands).tone, `${cm} cm, ${end} ${unit}`).toBe('ok')
        }
      }
    }
    expect(healthyRangeIn(170, BMI_BANDS, 'lb')).toEqual({ min: 117.9, max: 159.2 })
  })
})

describe('calorie target', () => {
  const smallWoman = tdee(bmr(45, 150, 60, 'female'), 'sedentary')

  it('does not cut below the floor', () => {
    const plan = calorieTarget(1400, 'lose', 'female')
    expect(plan).toMatchObject({ target: 1200, floor: 1200, state: 'raised' })
    expect(plan.wanted).toBeCloseTo(1120)
    expect(calorieTarget(1700, 'lose', 'male')).toMatchObject({ target: 1500, state: 'raised' })
    expect(calorieTarget(2400, 'lose', 'male')).toMatchObject({ target: 1920, state: 'ok' })
  })

  it('makes no cut at all when the body already uses less than the floor', () => {
    expect(smallWoman).toBeCloseTo(1111.8, 0)
    expect(calorieTarget(smallWoman, 'lose', 'female')).toMatchObject({ target: smallWoman, state: 'low' })
    expect(calorieTarget(smallWoman, 'maintain', 'female').state).toBe('low')
    expect(macrosFor(smallWoman, 45, 'lose', 'female').calories).toBe(Math.round(smallWoman))
  })
})

describe('heights', () => {
  it('keeps tenths of an inch and never shows 12 inches', () => {
    expect(cmToFeet(170, 10)).toEqual({ feet: 5, inches: 6.9 })
    expect(cmToFeet(182.85, 10)).toEqual({ feet: 6, inches: 0 })
    for (let cm = 100; cm < 220; cm += 0.1) {
      const { feet, inches } = cmToFeet(cm, 10)
      expect(inches).toBeLessThan(12)
      expect(Math.abs(feetToCm(feet, inches) - cm)).toBeLessThan(0.13)
    }
  })
})

describe('body estimates', () => {
  it('says which measurement is wrong', () => {
    const problem = (run: () => unknown) => {
      try {
        run()
      } catch (err) {
        return err instanceof BodyError ? err.problem : 'other'
      }
      return null
    }
    expect(problem(() => navyBodyFat('male', 178, 38, 30, 96))).toBe('waist')
    expect(problem(() => navyBodyFat('male', 178, 38, 38.2, 96))).toBe('measurements')
    expect(problem(() => heartZones(35, 185))).toBe('resting')
    expect(problem(() => devineWeight('female', 120))).toBe('height')
    expect(devineWeight('female', 165)).toBeCloseTo(56.9, 1)
  })

  it('keeps the heart-rate zones and the alcohol estimate', () => {
    expect(heartZones(35, 60)[0]).toEqual({ name: 'recovery', low: 123, high: 135 })
    expect(bacPercent('female', 62, 150, 12, 1)).toBeCloseTo(0.0266, 3)
    expect(bacPercent('female', 62, 150, 12, 24)).toBe(0)
  })

  it('counts 280 days to a due date across a clock change', () => {
    const { due, daysSoFar, daysLeft } = dueDate(new Date(2026, 0, 1), new Date(2026, 5, 1))
    expect([due.getFullYear(), due.getMonth(), due.getDate()]).toEqual([2026, 9, 8])
    expect(daysSoFar).toBe(151)
    expect(daysLeft).toBe(129)
  })
})
