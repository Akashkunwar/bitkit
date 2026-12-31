import { describe, expect, it } from 'vitest'
import { readMoment, usualOrder } from '../lib/time'

const India = { zone: 'Asia/Kolkata' }
const iso = (text: string, options = {}) => {
  const read = readMoment(text, { ...India, ...options })
  return read.instant?.iso ?? read.problem
}

describe('Unix times', () => {
  it('reads every bare number as one, small and negative ones too', () => {
    expect(iso('0')).toBe('1970-01-01T00:00:00.000Z')
    expect(iso('86400')).toBe('1970-01-02T00:00:00.000Z')
    expect(iso('-1')).toBe('1969-12-31T23:59:59.000Z')
    expect(iso('−86400')).toBe('1969-12-31T00:00:00.000Z')
    expect(iso('१७१०००००००')).toBe('2024-03-09T16:00:00.000Z')
    expect(iso('1,710,000,000')).toBe('2024-03-09T16:00:00.000Z')
  })

  it('works out the unit from the length, and takes another one when asked', () => {
    const at = '2024-03-09T16:00:00.000Z'
    for (const [text, unit] of [
      ['1710000000', 's'],
      ['1710000000000', 'ms'],
      ['1710000000000000', 'us'],
      ['1710000000000000000', 'ns'],
    ]) {
      expect(iso(text), text).toBe(at)
      expect(readMoment(text)).toMatchObject({ reading: { kind: 'unix', unit } })
    }
    expect(iso('1710000000', { unit: 'ms' })).toBe('1970-01-20T19:00:00.000Z')
    expect(iso('1710000000.123')).toBe('2024-03-09T16:00:00.123Z')
    expect(iso('-1.5')).toBe('1969-12-31T23:59:58.500Z')
  })

  it('names the date a number could have been, and refuses one no calendar reaches', () => {
    expect(readMoment('2026')).toMatchObject({ instant: { unixSec: 2026 }, reading: { meant: '2026-01-01' } })
    expect(readMoment('20260309')).toMatchObject({ reading: { meant: '2026-03-09' } })
    expect(readMoment('20260231')).toMatchObject({ reading: { meant: null } })
    expect(iso('9'.repeat(30))).toBe('range')
  })
})

describe('written dates', () => {
  it('says when day and month could be swapped, and reads both ways', () => {
    expect(iso('09/03/2026')).toBe('2026-03-08T18:30:00.000Z')
    expect(iso('09/03/2026', { order: 'mdy' })).toBe('2026-09-02T18:30:00.000Z')
    expect(readMoment('09/03/2026')).toMatchObject({ reading: { unsure: true, order: 'dmy' } })
    // Only one way is possible here, whatever was asked for.
    expect(iso('13/03/2026', { order: 'mdy' })).toBe('2026-03-12T18:30:00.000Z')
    expect(iso('03/13/2026')).toBe('2026-03-12T18:30:00.000Z')
    expect(readMoment('13/03/2026')).toMatchObject({ reading: { unsure: false } })
    expect(readMoment('05/05/2026')).toMatchObject({ reading: { unsure: false } })
  })

  it('refuses days and times that do not exist', () => {
    for (const text of [
      '2026-02-30',
      '2026-13-01',
      '2026-02-29',
      '31/04/2026',
      '45/45/2026',
      '30 Feb 2026',
      '2026-03-09 25:00',
      '2026-03-09 13:00 pm',
      '2026-00-10',
    ])
      expect(iso(text), text).toBe('impossible')
    expect(iso('2024-02-29')).toBe('2024-02-28T18:30:00.000Z')
    for (const text of ['hello', 'foo 5', '12:30', '2026-03-09 nonsense', '1.2.3.4'])
      expect(iso(text), text).toBe('unclear')
  })

  it('reads the shapes people paste', () => {
    const noon = '2026-03-09T12:00:00.000Z'
    for (const text of [
      '2026-03-09T12:00:00Z',
      '2026-03-09 12:00 UTC',
      '2026-03-09T17:30:00+05:30',
      '2026-03-09 17:30 IST',
      '2026-03-09 17:30',
      '9 March 2026 5:30 pm',
      'March 9, 2026 5:30 PM',
      '9 मार्च 2026 17:30',
      '9th Mar 2026, 17:30',
      '09-Mar-2026 17:30',
      'Mon, 09 Mar 2026 12:00:00 GMT',
      'Mon Mar 09 2026 17:30:00 GMT+0530 (India Standard Time)',
      'Mon Mar  9 12:00:00 UTC 2026',
      '09/Mar/2026:17:30:00 +0530',
    ])
      expect(iso(text), text).toBe(noon)
    expect(iso('2026-03-09T12:00:00.250Z')).toBe('2026-03-09T12:00:00.250Z')
    expect(iso('2026-03')).toBe('2026-02-28T18:30:00.000Z')
    expect(readMoment('2026-03-09T12:00:00Z', India)).toMatchObject({ reading: { zone: null } })
  })

  it('follows summer time in the chosen zone', () => {
    expect(iso('2026-07-01 12:00', { zone: 'America/New_York' })).toBe('2026-07-01T16:00:00.000Z')
    expect(iso('2026-01-01 12:00', { zone: 'America/New_York' })).toBe('2026-01-01T17:00:00.000Z')
    expect(iso('2026-03-08 03:30', { zone: 'America/New_York' })).toBe('2026-03-08T07:30:00.000Z')
    expect(iso('0099-01-01', { zone: 'UTC' })).toBe('0099-01-01T00:00:00.000Z')
  })

  it('knows the order of each country', () => {
    expect(usualOrder('en-US')).toBe('mdy')
    expect(usualOrder('en-IN')).toBe('dmy')
  })
})
