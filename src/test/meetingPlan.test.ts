import { describe, expect, it } from 'vitest'
import {
  buildGrid,
  dayTimes,
  findOverlaps,
  fitOf,
  isPerson,
  overlapIn,
  peopleFromRows,
  peopleToRows,
  suggestTimes,
  zoneLabel,
  type Person,
} from '../lib/meeting'
import { findPlaces, placeForZone, popularPlaces } from '../lib/places'
import { countryOfZone, modernZone, usableZone } from '../lib/zones'

const INDIA = 'Asia/Kolkata'
const person = (zone: string, start = 9, end = 18, name = ''): Person => ({ name, zone, start, end })
const winter = new Date(2026, 11, 22)

describe('names of places', () => {
  it('shows a renamed city under its present name', () => {
    expect(zoneLabel('Asia/Calcutta')).toBe('Kolkata')
    expect(zoneLabel('Europe/Kiev')).toBe('Kyiv')
    expect(modernZone('Asia/Tokyo')).toBe('Asia/Tokyo')
    expect(buildGrid(['Asia/Calcutta'], 'Asia/Calcutta', winter)[0].label).toBe('Kolkata')
    expect(countryOfZone('Asia/Calcutta')).toBe('IN')
    expect(usableZone('Mars/Base')).toBeNull()
  })

  it('finds cities that the short list never had', () => {
    const zone = (query: string) => findPlaces(query, 'en')[0]?.zone
    expect(zone('Karachi')).toBe('Asia/Karachi')
    expect(zone('Dhaka')).toBe('Asia/Dhaka')
    expect(zone('kathmandu')).toBe('Asia/Kathmandu')
    expect(zone('Toronto')).toBe('America/Toronto')
    expect(zone('johannes')).toBe('Africa/Johannesburg')
    expect(zone('reykjavik')).toBe('Atlantic/Reykjavik')
  })

  it('finds a city by an old name, a country, a clock name, Hindi, and without accents', () => {
    expect(findPlaces('bangalore', 'en')[0].name).toBe('Bengaluru')
    expect(findPlaces('nepal', 'en')[0].name).toBe('Kathmandu')
    expect(findPlaces('ist', 'en')[0].zone).toBe(INDIA)
    expect(findPlaces('sao paulo', 'en')[0].name).toBe('São Paulo')
    expect(findPlaces('दिल्ली', 'hi')[0]).toEqual({ name: 'दिल्ली', country: 'भारत', zone: INDIA })
    expect(findPlaces('   ', 'en')).toEqual([])
    expect(findPlaces('zzzz', 'en')).toEqual([])
  })

  it('names a zone after its own city', () => {
    expect(placeForZone('Asia/Calcutta', 'en')).toBe('Kolkata')
    expect(placeForZone('America/Sao_Paulo', 'en')).toBe('São Paulo')
    expect(placeForZone('America/Edmonton', 'en')).toBe('Edmonton')
    expect(popularPlaces('en')).toHaveLength(8)
  })
})

describe('own working hours', () => {
  it('uses the hours of each person', () => {
    const rows = buildGrid([person(INDIA), person('Europe/London', 14, 23, 'Asha')], INDIA, winter)
    expect(rows[1].label).toBe('Asha')
    // 14:00 in London is 19:30 in India, after work there.
    expect(findOverlaps(rows)).toHaveLength(0)
    expect(rows[1].hours[20].withinHours).toBe(true)
  })

  it('understands a night shift', () => {
    const [night] = buildGrid([person(INDIA, 22, 6)], INDIA, winter)
    expect(night.hours.filter((hour) => hour.withinHours).map((hour) => hour.hour)).toEqual([0, 1, 2, 3, 4, 5, 22, 23])
  })

  it('takes half hours and the whole day', () => {
    const [half] = buildGrid([person(INDIA, 9.5, 17.5)], INDIA, winter)
    expect(half.hours[9].work).toEqual({ from: 0.5, to: 1 })
    expect(half.hours[17].work).toEqual({ from: 0, to: 0.5 })
    const [always] = buildGrid([person(INDIA, 0, 24)], INDIA, winter)
    expect(always.hours.every((hour) => hour.withinHours)).toBe(true)
    expect(fitOf(always.start + 23.5 * 3_600_000, 60, always).outside).toBe(0)
  })
})

describe('a time when nothing suits everyone', () => {
  const rows = buildGrid([INDIA, 'Europe/London', 'America/New_York'], INDIA, winter)

  it('measures how far each person is outside their hours', () => {
    const at = (hour: number) => rows[0].start + hour * 3_600_000
    expect(fitOf(at(18), 60, rows[0])).toEqual({ outside: 60, side: 'after' })
    expect(fitOf(at(18), 60, rows[1])).toEqual({ outside: 0, side: null })
    expect(fitOf(at(18), 60, rows[2])).toEqual({ outside: 90, side: 'before' })
    // 8:00 is an hour before work, not fourteen hours after yesterday's.
    expect(fitOf(at(8), 60, rows[0])).toEqual({ outside: 60, side: 'before' })
  })

  it('suggests the hour that is fairest to all', () => {
    expect(findOverlaps(rows)).toHaveLength(0)
    const [first, second] = suggestTimes(rows, 60)
    expect(overlapIn(first, INDIA, INDIA).text).toBe('18:00–19:00')
    expect(Math.max(...first.fits.map((fit) => fit.outside))).toBe(90)
    expect(Math.abs(second.start - first.start)).toBeGreaterThanOrEqual(3_600_000)
  })

  it('stays inside everyone’s hours when it can, also from a quarter past', () => {
    const [near] = suggestTimes(buildGrid([INDIA, 'Europe/London'], INDIA, winter), 60)
    expect(overlapIn(near, INDIA, INDIA).text).toBe('14:30–15:30')
    expect(near.fits.every((fit) => fit.outside === 0)).toBe(true)
    // Work starts at 9:15 Indian time in Nepal's 9:30, and ends at 10:15.
    const tight = buildGrid([person(INDIA), person('Asia/Kathmandu', 9.5, 10.5)], INDIA, winter)
    expect(overlapIn(suggestTimes(tight, 60)[0], INDIA, INDIA).text).toBe('09:15–10:15')
  })
})

describe('the clock of a day and the link', () => {
  it('tells the two 1 o’clocks apart when clocks go back', () => {
    const times = dayTimes('America/New_York', new Date(2026, 10, 1))
    expect(times).toHaveLength(100)
    const ones = times.filter((time) => time.hour === 1 && time.minute === 0)
    expect(ones.map((time) => time.key)).toEqual(['01:00', '01:00+'])
    expect(ones[1].start - ones[0].start).toBe(3_600_000)
  })

  it('starts the working day by the real clock when clocks go forward', () => {
    const rows = buildGrid([person('America/New_York')], 'America/New_York', new Date(2026, 2, 8))
    const [best] = findOverlaps(rows)
    expect(new Date(best.start).toISOString()).toBe('2026-03-08T13:00:00.000Z')
  })

  it('carries people in a link and refuses what it cannot use', () => {
    const people = [person('Asia/Calcutta', 9, 18, 'Asha'), person('Europe/London', 22, 6)]
    expect(peopleFromRows(peopleToRows(people))).toEqual([{ ...people[0], zone: INDIA }, people[1]])
    expect(peopleFromRows([['x', 'Mars/Base', '9', '18']])).toBeNull()
    expect(peopleFromRows([['x', 'UTC', 'nine', '18'], []])).toBeNull()
    expect(isPerson(null)).toBe(false)
    expect(peopleFromRows(Array.from({ length: 500 }, () => ['', 'UTC', '9', '18']))).toHaveLength(24)
  })
})
