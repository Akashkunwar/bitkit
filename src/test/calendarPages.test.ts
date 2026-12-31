import { describe, expect, it } from 'vitest'
import { PDFDocument } from '@cantoo/pdf-lib'
import { calendarPdf, wrapText, type CalendarSheet } from '../lib/calendarPdf'
import { holidayList } from '../lib/holidayLists'
import { readHolidays } from '../lib/holidays'
import { marksOf, monthWeeks, usualStart, weekNumber, weekNumbers } from '../lib/month'

const naming = {
  nameOf: ({ en }: { en: string }, moved: boolean) => (moved ? `${en} (moved)` : en),
  unnamed: 'My day',
}
const marks = (year: number, list: string, own = '') =>
  marksOf(year, holidayList(list), readHolidays(own).holidays, naming)

describe('the weeks of a month', () => {
  it('starts on the day that is asked for', () => {
    // 1 June 2026 is a Monday.
    expect(monthWeeks(2026, 5, 1)[0]).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(monthWeeks(2026, 5, 0)[0]).toEqual([null, 1, 2, 3, 4, 5, 6])
    expect(monthWeeks(2026, 5, 6)[0]).toEqual([null, null, 1, 2, 3, 4, 5])
  })

  it('has every day once, with February right in leap years', () => {
    for (const [year, days] of [
      [2024, 29],
      [2026, 28],
      [2100, 28],
      [2000, 29],
    ])
      for (const start of [0, 1, 6] as const)
        expect(
          monthWeeks(year, 1, start)
            .flat()
            .filter((day) => day !== null),
        ).toHaveLength(days)
  })
})

describe('week numbers', () => {
  it('follows ISO 8601 from Monday', () => {
    expect(weekNumbers(2026, 0, 1)).toEqual([1, 2, 3, 4, 5])
    // 1 January 2027 is a Friday, so it is still in week 53 of 2026.
    expect(weekNumbers(2027, 0, 1)).toEqual([53, 1, 2, 3, 4])
  })

  it('gives week 1 to 1 January from Sunday or Saturday', () => {
    expect(weekNumbers(2027, 0, 0)).toEqual([1, 2, 3, 4, 5, 6])
    expect(weekNumbers(2026, 11, 0).slice(-1)).toEqual([1])
    expect(weekNumbers(2026, 1, 0)).toEqual([6, 7, 8, 9])
    expect(weekNumber(new Date(2026, 0, 3), 6)).toBe(2)
  })

  it('goes up by one each week through a whole year', () => {
    for (const start of [0, 1, 6] as const)
      for (let year = 2020; year < 2032; year += 1) {
        const all = Array.from({ length: 12 }, (_, month) => weekNumbers(year, month, start)).flat()
        for (let i = 1; i < all.length; i += 1) {
          const step = all[i] - all[i - 1]
          expect(step === 0 || step === 1 || all[i] === 1).toBe(true)
        }
      }
  })

  it('knows where people begin their week', () => {
    expect([usualStart('IN'), usualStart('US'), usualStart('GB'), usualStart('EG'), usualStart(null)]).toEqual([
      0, 0, 1, 6, 0,
    ])
  })
})

describe('the holidays on the calendar', () => {
  it.each([
    ['in', 0, 26, 'Republic Day'],
    ['in', 10, 8, 'Diwali'],
    ['us', 10, 26, 'Thanksgiving'],
    ['gb-eng', 3, 6, 'Easter Monday'],
  ])('has them for %s', (list, month, day, name) => {
    const found = marks(2026, list)[month].find((mark) => mark.day === day)
    expect(found?.names.join()).toContain(name)
  })

  it('adds own days, also on a holiday, every year or once', () => {
    const own = '26 Jan Reunion\n5 March 2026\n24 Dec to 2 Jan Holiday'
    const year = marks(2026, 'in', own)
    expect(year[0].find(({ day }) => day === 26)?.names).toEqual(['Republic Day', 'Reunion'])
    expect(year[2].find(({ day }) => day === 5)?.names).toEqual(['My day'])
    expect(year[11].filter(({ names }) => names.includes('Holiday'))).toHaveLength(8)
    expect(marks(2027, '', own)[2]).toEqual([])
  })

  it('keeps every name when two own days fall together', () => {
    expect(marks(2026, '', '8 Aug Asha\n8 Aug 2026 Ravi')[7]).toEqual([{ day: 8, names: ['Asha', 'Ravi'] }])
  })

  it('leaves out 29 February in other years', () => {
    expect(marks(2028, '', '29 Feb Birthday')[1]).toEqual([{ day: 29, names: ['Birthday'] }])
    expect(marks(2027, '', '29 Feb Birthday').flat()).toEqual([])
  })
})

describe('the calendar as a PDF', () => {
  const sheet: CalendarSheet = {
    start: 1,
    weekNumbers: true,
    marks: (year) => marks(year, 'gb-eng', '14 Feb Ærø & a name that goes on for quite some time'),
    lang: 'en',
    monthName: (year, month) => `Month ${month + 1} ${year}`,
    shortMonth: (month) => `Month ${month + 1}`,
    weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    initials: ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
    week: 'Wk',
    listTitle: 'Holidays',
    date: (_, month, day) => `${day}.${month + 1}`,
  }
  const sizes = async (bytes: Uint8Array) => {
    const pdf = await PDFDocument.load(bytes)
    return pdf.getPages().map((page) => [Math.round(page.getWidth()), Math.round(page.getHeight())])
  }

  it('makes A4 pages: a month on its side, a year upright', async () => {
    const year = await calendarPdf([{ year: 2026, month: null }], sheet, 'Calendar')
    expect(await sizes(year)).toEqual([[595, 842]])
    const months = await calendarPdf(
      Array.from({ length: 12 }, (_, month) => ({ year: 2026, month })),
      sheet,
      'Calendar',
    )
    expect(await sizes(months)).toEqual(Array.from({ length: 12 }, () => [842, 595]))
  })

  it('goes on with a long list of days on another page', async () => {
    const own = Array.from({ length: 28 * 12 }, (_, i) => `${(i % 28) + 1}/${Math.floor(i / 28) + 1}/2026 Day ${i}`)
    const full = { ...sheet, marks: (year: number) => marks(year, '', own.join('\n')) }
    expect((await sizes(await calendarPdf([{ year: 2026, month: null }], full, 'x'))).length).toBeGreaterThan(1)
  })

  it('breaks names at spaces and shortens a word that does not fit', () => {
    const measure = (text: string) => [...text].length
    expect(wrapText('Dr Ambedkar Jayanti', 11, measure)).toEqual(['Dr Ambedkar', 'Jayanti'])
    expect(wrapText('Unterhaltungselektronik ja', 10, measure)).toEqual(['Unterhalt…', 'ja'])
    expect(wrapText('  ', 10, measure)).toEqual([])
  })
})
