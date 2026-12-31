import { describe, expect, it } from 'vitest'
import { dateFormulas } from '../lib/dateMath'
import { utmLink } from '../lib/links'
import { buildGrid, dayWords, overlapIn } from '../lib/meeting'
import { findPlaces, placeForZone } from '../lib/places'
import { codeRows, guessColumn, guessHeading, readTable } from '../lib/qrList'

const first = (query: string) => findPlaces(query, 'en')[0]?.zone

describe('searching for a place', () => {
  it('knows what people call a country', () => {
    expect(first('usa')).toBe('America/New_York')
    expect(first('अमेरिका')).toBe('America/New_York')
    expect(first('यूके')).toBe('Europe/London')
  })

  it('reads a city together with its country, and a missing space', () => {
    expect(first('Kathmandu, Nepal')).toBe('Asia/Kathmandu')
    expect(first('london uk')).toBe('Europe/London')
    expect(first('newyork')).toBe('America/New_York')
  })

  it('does not need the dot that many Hindi keyboards leave out', () => {
    expect(first('कतर')).toBe('Asia/Qatar')
    expect(first('फीनिक्स')).toBe('America/Phoenix')
  })

  it('names a zone in Hindi and offers it once', () => {
    expect(placeForZone('Asia/Saigon', 'hi')).toBe('हो ची मिन्ह सिटी')
    expect(findPlaces('ho chi minh', 'en').filter((place) => place.name.startsWith('Ho Chi'))).toHaveLength(1)
  })
})

describe('days across the date line', () => {
  it('counts two days where the clocks are more than a day apart', () => {
    const day = new Date(2026, 0, 3)
    const [, samoa] = buildGrid(['Pacific/Chatham', 'Pacific/Pago_Pago'], 'Pacific/Chatham', day)
    expect(samoa.hours[0]).toMatchObject({ hour: 23, minute: 15, dayShift: -2 })
    const slot = { start: samoa.start, end: samoa.start + 3_600_000 }
    expect(overlapIn(slot, 'Pacific/Pago_Pago', 'Pacific/Chatham').dayShift).toBe(-2)
    expect(dayWords(-2, 'en')).toBe('2 days earlier')
    expect(dayWords(1, 'hi')).toBe('अगले दिन')
  })
})

describe('a table without links', () => {
  it('takes the column its heading names as the code', () => {
    const text = 'Asset\tCode\nLaptop\tA-001\nPhone\tA-002'
    const table = readTable(text)
    const column = guessColumn(table)
    expect(column).toBe(1)
    const heading = guessHeading(table, column)
    expect(codeRows(text, { kind: 'table', column, nameColumn: 0, heading, links: true })).toEqual([
      { payload: 'A-001', name: 'Laptop' },
      { payload: 'A-002', name: 'Phone' },
    ])
  })
})

describe('typing in Hindi and typing nonsense', () => {
  it('counts Hindi digits in the date calculators', () => {
    const add = dateFormulas('en').find((formula) => formula.id === 'add')!
    const result = (months: string) => add.run({ date: '2026-01-31', years: '0', months, days: '0' })[0].value
    expect(result('१३')).toBe(result('13'))
  })

  it('refuses a campaign address with spaces in the site name', () => {
    const parts = { source: 'a', medium: 'b', campaign: 'c' }
    expect(() => utmLink({ ...parts, url: 'not a url' })).toThrow()
    expect(utmLink({ ...parts, url: 'दुकान.भारत/a b' })).toContain('/a%20b?utm_source=a')
  })
})
