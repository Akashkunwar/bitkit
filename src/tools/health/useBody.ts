import { useState } from 'react'
import { cmToFeet, feetToCm, LB_PER_KG, parseDecimal, type Sex } from '../../lib/health'

export type Units = 'metric' | 'imperial'

/** Lengths are kept in centimetres and weight in kilograms, whatever is on screen. */
export type Measure = 'height' | 'weight' | 'neck' | 'waist' | 'hip'
/** Plain numbers with no unit to convert. */
export type Count = 'age' | 'resting' | 'ml' | 'abv' | 'hours' | 'runHours' | 'runMinutes' | 'runSeconds'
export type FieldId = Measure | Count | 'distance'

export type Problem =
  { kind: 'blank' } | { kind: 'text' } | { kind: 'inches' } | { kind: 'range'; min: number; max: number }

export type Reading = { value: number | null; problem: Problem | null }

const LIMITS: Record<FieldId, { min: number; max: number }> = {
  height: { min: 50, max: 260 },
  weight: { min: 2, max: 650 },
  neck: { min: 15, max: 100 },
  waist: { min: 30, max: 350 },
  hip: { min: 30, max: 350 },
  age: { min: 0, max: 120 },
  resting: { min: 25, max: 150 },
  ml: { min: 0, max: 20_000 },
  abv: { min: 0, max: 100 },
  hours: { min: 0, max: 72 },
  runHours: { min: 0, max: 99 },
  runMinutes: { min: 0, max: 999 },
  runSeconds: { min: 0, max: 59.99 },
  distance: { min: 0.1, max: 1000 },
}

const round = (value: number, places = 1) => String(Number(value.toFixed(places)))

export type SavedBody = { texts: Record<string, string>; sex: Sex }

/** False for a saved or linked value these boxes could not show. */
export function isSavedBody(value: SavedBody | null): boolean {
  if (value === null) return true
  if (typeof value !== 'object' || !value.texts || typeof value.texts !== 'object') return false
  return (
    (value.sex === 'male' || value.sex === 'female') && Object.values(value.texts).every((t) => typeof t === 'string')
  )
}

/** What fills the boxes on a first visit. */
const START: Record<string, string> = {
  height: '170',
  weight: '70',
  neck: '38',
  waist: '86',
  hip: '96',
  age: '30',
  resting: '60',
  ml: '330',
  abv: '5',
  hours: '1',
  distance: '10',
  runHours: '0',
  runMinutes: '52',
  runSeconds: '30',
}

const PER_UNIT: Record<Exclude<Measure, 'height'>, number> = {
  weight: 1 / LB_PER_KG,
  neck: 2.54,
  waist: 2.54,
  hip: 2.54,
}

function textsFor(values: Record<Measure, number | null>, units: Units): Record<string, string> {
  const texts: Record<string, string> = {}
  for (const id of ['weight', 'neck', 'waist', 'hip'] as const) {
    const value = values[id]
    texts[id] = value === null ? '' : round(units === 'metric' ? value : value / PER_UNIT[id])
  }
  const { height } = values
  if (units === 'metric') texts.height = height === null ? '' : round(height)
  else {
    const split = height === null ? null : cmToFeet(height, 10)
    texts.feet = split ? String(split.feet) : ''
    texts.inches = split ? round(split.inches) : ''
  }
  return texts
}

function readMeasures(texts: Record<string, string>, units: Units): Record<Measure, number | null> {
  const read = (id: Exclude<Measure, 'height'>) => {
    const value = parseDecimal(texts[id] ?? '')
    return value === null ? null : units === 'metric' ? value : value * PER_UNIT[id]
  }
  let height: number | null
  if (units === 'metric') height = parseDecimal(texts.height ?? '')
  else {
    const feet = parseDecimal(texts.feet ?? '')
    const inches = parseDecimal(texts.inches ?? '')
    height = feet === null || inches === null ? null : feetToCm(feet, inches)
  }
  return { height, weight: read('weight'), neck: read('neck'), waist: read('waist'), hip: read('hip') }
}

/**
 * The one set of measurements every calculator here shares.
 *
 * Boxes keep exactly what was typed. The number behind each box is kept apart
 * from its text, so 170 cm shown as 5 ft 6.9 in is still 170 cm on the way back.
 */
export function useBody(units: Units) {
  const [texts, setTexts] = useState<Record<string, string>>(START)
  const [measures, setMeasures] = useState(() => readMeasures(START, 'metric'))
  const [sex, setSex] = useState<Sex>('male')

  const type = (id: string, text: string) => {
    const next = { ...texts, [id]: text }
    setTexts(next)
    const read = readMeasures(next, units)
    const changed: Measure = id === 'feet' || id === 'inches' ? 'height' : (id as Measure)
    if (changed in measures) setMeasures({ ...measures, [changed]: read[changed] })
  }

  const showIn = (next: Units) => setTexts({ ...texts, ...textsFor(measures, next) })

  const load = (saved: SavedBody, savedUnits: Units) => {
    const next = { ...START, ...saved.texts }
    setTexts(next)
    setMeasures(readMeasures(next, savedUnits))
    setSex(saved.sex)
  }

  const read = (id: FieldId): Reading => {
    const boxes = id === 'height' && units === 'imperial' ? ['feet', 'inches'] : [id]
    if (boxes.some((box) => !(texts[box] ?? '').trim())) return { value: null, problem: { kind: 'blank' } }
    const value = id in measures ? measures[id as Measure] : parseDecimal(texts[id] ?? '')
    if (value === null) return { value: null, problem: { kind: 'text' } }
    if (boxes.includes('inches')) {
      const inches = parseDecimal(texts.inches) ?? 0
      if (inches < 0 || inches >= 12) return { value: null, problem: { kind: 'inches' } }
    }
    const { min, max } = LIMITS[id]
    if (value < min || value > max) {
      const per = units === 'metric' || !(id in measures) ? 1 : id === 'height' ? 30.48 : PER_UNIT[id as 'weight']
      const inside = (limit: number, toward: (n: number) => number) => (per === 1 ? limit : toward(limit / per))
      return { value: null, problem: { kind: 'range', min: inside(min, Math.ceil), max: inside(max, Math.floor) } }
    }
    return { value, problem: null }
  }

  return { texts, sex, setSex, type, showIn, load, read }
}

export type Body = ReturnType<typeof useBody>
