import { describe, expect, it } from 'vitest'
import { DEFAULT_PREFS, formatOffset, mergePrefs, prefsToParams, sanitizePrefs } from '../lib/liveClock'
import {
  citiesFromParam,
  citiesToParam,
  cityIn,
  cityTime,
  differenceWords,
  readCities,
  startingCities,
} from '../lib/worldClock'

/** 31 December 2026, 21:30 UTC: 03:00 in India on New Year's Day. */
const AT = Date.UTC(2026, 11, 31, 21, 30)

describe('the world clock', () => {
  it('gives time, date, difference and daylight from home', () => {
    expect(cityTime(AT, 'Asia/Kolkata', 'Asia/Kolkata')).toMatchObject({
      hour: 3,
      minute: 0,
      difference: 0,
      dayShift: 0,
    })
    const newYork = cityTime(AT, 'America/New_York', 'Asia/Kolkata')
    expect(newYork).toMatchObject({ hour: 16, minute: 30, difference: -630, dayShift: -1, light: true })
    expect(new Date(newYork.day).toISOString().slice(0, 10)).toBe('2026-12-31')
    expect(cityTime(AT, 'Asia/Kathmandu', 'UTC')).toMatchObject({ hour: 3, minute: 15, dayShift: 1, light: false })
    expect(cityTime(AT, 'Pacific/Kiritimati', 'Pacific/Pago_Pago').dayShift).toBe(1)
  })

  it('knows that a clock changes in summer', () => {
    const july = Date.UTC(2026, 6, 1, 12)
    expect(cityTime(AT, 'Europe/London', 'Asia/Kolkata').difference).toBe(-330)
    expect(cityTime(july, 'Europe/London', 'Asia/Kolkata').difference).toBe(-270)
  })

  it('says the difference in words', () => {
    expect(differenceWords(-630, 'en')).toBe('10 h 30 min behind')
    expect(differenceWords(45, 'en')).toBe('45 min ahead')
    expect(differenceWords(0, 'en')).toBe('Same time')
    expect(differenceWords(120, 'hi')).toBe('2 घंटे आगे')
    expect(formatOffset(-75 * 60_000, 'hi')).toBe('1 घंटे 15 मिनट पीछे')
  })

  it('names a city in the language of the visitor', () => {
    expect(cityIn({ name: 'London', zone: 'Europe/London' }, 'hi')).toBe('लंदन')
    expect(cityIn({ name: 'लंदन', zone: 'Europe/London' }, 'en')).toBe('London')
  })

  it('keeps cities in a link, and only cities we know', () => {
    const cities = [
      { name: 'Toronto', zone: 'America/Toronto' },
      { name: 'London', zone: 'Europe/London' },
    ]
    expect(citiesFromParam(citiesToParam(cities))).toEqual(cities)
    expect(citiesFromParam('Win a prize~Europe/London|x~No/Where|London~Europe/London')).toEqual([cities[1]])
    expect(citiesFromParam('')).toEqual([])
    expect(readCities('London')).toBeNull()
    expect(readCities([null, 5, { name: 'London' }])).toEqual([])
  })

  it('remembers the view and the cities, and keeps the link of one clock short', () => {
    const prefs = mergePrefs(null, new URLSearchParams('view=world&cities=London~Europe/London'))
    expect(prefs).toMatchObject({ view: 'world', cities: [{ name: 'London', zone: 'Europe/London' }] })
    expect(mergePrefs(null, prefsToParams(prefs))).toEqual(prefs)
    expect(prefsToParams({ ...prefs, view: 'clock' }).toString()).toBe('')
    expect(mergePrefs(null, new URLSearchParams('view=moon'))).toEqual(DEFAULT_PREFS)
    expect(sanitizePrefs({ view: 'world', cities: [] })).toEqual({ view: 'world', cities: [] })
  })

  it('starts with big cities on another time than home', () => {
    const cities = startingCities('Europe/London')
    expect(cities).toHaveLength(5)
    expect(cities.some((city) => city.zone === 'Europe/London')).toBe(false)
    // The old name some browsers still give.
    expect(startingCities('Asia/Calcutta').some((city) => city.name === 'Delhi')).toBe(false)
  })
})
