import { describe, expect, it } from 'vitest'
import { buildGrid, findOverlaps, overlapIn, overlapShare } from '../lib/meeting'

const INDIA = 'Asia/Kolkata'
const clock = (cell: { hour: number; minute: number }) => `${cell.hour}:${String(cell.minute).padStart(2, '0')}`

describe('meeting grid with half-hour zones', () => {
  const day = new Date(2026, 11, 22)

  it('keeps the minutes in each cell', () => {
    const [india, london, nepal] = buildGrid([INDIA, 'Europe/London', 'Asia/Kathmandu'], INDIA, day)
    expect(clock(india.hours[15])).toBe('15:00')
    expect(clock(london.hours[15])).toBe('9:30')
    expect(clock(london.hours[0])).toBe('18:30')
    expect(london.hours[0].dayShift).toBe(-1)
    expect(clock(nepal.hours[15])).toBe('15:15')
  })

  it('knows an hour that is only partly inside working time', () => {
    const [, london] = buildGrid([INDIA, 'Europe/London'], INDIA, day)
    // 14:00-15:00 in India is 08:30-09:30 in London.
    expect(london.hours[14]).toMatchObject({ withinHours: false, work: { from: 0.5, to: 1 } })
    expect(london.hours[15]).toMatchObject({ withinHours: true, work: { from: 0, to: 1 } })
    // 23:00-24:00 in India is 17:30-18:30 in London.
    expect(london.hours[23]).toMatchObject({ withinHours: false, work: { from: 0, to: 0.5 } })
    expect(london.hours[13].work).toBeNull()
  })

  it('finds the overlap to the minute and reports each local time', () => {
    const [best] = findOverlaps(buildGrid([INDIA, 'Europe/London'], INDIA, day))
    expect(best.minutes).toBe(210)
    expect(overlapIn(best, INDIA, INDIA).text).toBe('14:30–18:00')
    expect(overlapIn(best, 'Europe/London', INDIA).text).toBe('09:00–12:30')
    expect(overlapShare(best, 13)).toBeNull()
    expect(overlapShare(best, 14)).toEqual({ from: 0.5, to: 1 })
    expect(overlapShare(best, 17)).toEqual({ from: 0, to: 1 })
    expect(overlapShare(best, 18)).toBeNull()
  })

  it('gives the same answer whichever zone the columns follow', () => {
    const zones = [INDIA, 'Europe/London', 'Asia/Kathmandu']
    const spans = [INDIA, 'Europe/London', 'UTC'].map((reference) => findOverlaps(buildGrid(zones, reference, day))[0])
    for (const span of spans) {
      expect(overlapIn(span, INDIA, 'UTC').text).toBe('14:30–17:45')
      expect(overlapIn(span, 'Asia/Kathmandu', 'UTC').text).toBe('14:45–18:00')
    }
  })

  it('says when the local time is on another day, and ends a day at 24:00', () => {
    const [best] = findOverlaps(buildGrid(['UTC', 'Pacific/Auckland'], 'UTC', day, { start: 0, end: 24 }))
    expect(overlapIn(best, 'UTC', 'UTC')).toEqual({ text: '00:00–24:00', dayShift: 0 })
    const late = { ...best, start: best.start + 20 * 3_600_000 }
    expect(overlapIn(late, 'Pacific/Auckland', 'UTC').dayShift).toBe(1)
  })
})

describe('meeting grid on days when clocks change', () => {
  const labels = (reference: string, y: number, m: number, d: number) =>
    buildGrid([reference], reference, new Date(y, m - 1, d))[0].hours.map(clock)

  it('labels columns with the hours the reference zone really has', () => {
    // Clocks skip 02:00 in Sydney on 4 October 2026.
    const spring = labels('Australia/Sydney', 2026, 10, 4)
    expect(spring).toHaveLength(23)
    expect(spring.slice(0, 4)).toEqual(['0:00', '1:00', '3:00', '4:00'])
    expect(spring.at(-1)).toBe('23:00')
    // New York shows 01:00 twice on 1 November 2026.
    const autumn = labels('America/New_York', 2026, 11, 1)
    expect(autumn).toHaveLength(25)
    expect(autumn.slice(0, 4)).toEqual(['0:00', '1:00', '1:00', '2:00'])
    expect(autumn.at(-1)).toBe('23:00')
  })

  it('starts the day at its first real moment when midnight is skipped', () => {
    // Santiago goes from 23:59 on 5 September 2026 to 01:00 on 6 September.
    const labelled = labels('America/Santiago', 2026, 9, 6)
    expect(labelled[0]).toBe('1:00')
    expect(labelled).toHaveLength(23)
  })

  it('reports working hours by the wall clock after the change', () => {
    const rows = buildGrid(['Australia/Sydney'], 'Australia/Sydney', new Date(2026, 9, 4))
    expect(rows[0].offsetLabel).toBe('UTC+11')
    const [best] = findOverlaps(rows)
    expect(overlapIn(best, 'Australia/Sydney', 'Australia/Sydney').text).toBe('09:00–18:00')
  })
})
