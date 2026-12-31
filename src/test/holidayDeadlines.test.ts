import { describe, expect, it } from 'vitest'
import { addWorkingDays, countWeekdays, countWorkingDays, MON_TO_FRI, toInput, type HolidayHit } from '../lib/dates'
import { gapsIn, HOLIDAY_LISTS, holidayList, holidaysIn, listCalendar } from '../lib/holidayLists'
import { joinCalendars, readHolidays, typedCalendar, type DateOrder } from '../lib/holidays'

const day = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8)))

/** What was read, as "2026-12-25 Christmas" or "0126 Republic Day" for one that comes every year. */
const read = (text: string, usual?: DateOrder, fixed?: boolean) =>
  readHolidays(text, usual, fixed).holidays.map(({ name, from, to }) => {
    const show = (d: typeof from) =>
      `${d.year === null ? '' : `${d.year}-`}${String(d.month + 1).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`
    return [show(from) + (to ? `..${show(to)}` : ''), name].filter(Boolean).join(' ')
  })

describe('reading holidays', () => {
  it('counts the two lines that used to be dropped', () => {
    const { holidays, unread } = readHolidays('25-12-2026\n01/01/2027')
    expect(unread).toEqual([])
    const calendar = typedCalendar(holidays)
    expect(toInput(addWorkingDays(day('2026-12-22'), 10, MON_TO_FRI, calendar))).toBe('2027-01-07')
  })

  it.each([
    ['2027-01-26', '2027-01-26'],
    ['26-01-2027', '2027-01-26'],
    ['26/1/27', '2027-01-26'],
    ['26.01.2027', '2027-01-26'],
    ['26-Jan-27', '2027-01-26'],
    ['20270126', '2027-01-26'],
    ['26 January 2027 Republic Day', '2027-01-26 Republic Day'],
    ['Tuesday, January 26th, 2027 - Republic Day', '2027-01-26 Republic Day'],
    ['3. Holi, 23/03/2027 (Tuesday)', '2027-03-23 Holi'],
    ['1. January 2027', '2027-01-01'],
    ['1. January 26, 2027', '2027-01-26'],
    ['1\tRepublic Day\tJanuary 26, 2027\tTuesday', '2027-01-26 Republic Day'],
    ['२६ जनवरी २०२७ गणतंत्र दिवस', '2027-01-26 गणतंत्र दिवस'],
    ['4 फ़रवरी 2027', '2027-02-04'],
    ['15 Aug', '08-15'],
    ['Company day 15/8', '08-15 Company day'],
    ['29 Feb', '02-29'],
    ['24 Dec to 2 Jan 2027 Winter break', '2026-12-24..2027-01-02 Winter break'],
    ['24/12/2026 - 02/01/2027', '2026-12-24..2027-01-02'],
    ['24-26 Dec 2027', '2027-12-24..2027-12-26'],
    ['Dec 24-26, 2027', '2027-12-24..2027-12-26'],
    ['२४ दिसंबर २०२६ से २ जनवरी २०२७ तक छुट्टी', '2026-12-24..2027-01-02 छुट्टी'],
    ['25\u201112\u20112026', '2026-12-25'],
    ['25–12–2026', '2026-12-25'],
    ['2026-12-25..2026-12-28', '2026-12-25..2026-12-28'],
    ['between 24 Dec 2026 and 2 Jan 2027', '2026-12-24..2027-01-02'],
    ['24 Dec 2026 (Thursday) to 2 Jan 2027 (Saturday)', '2026-12-24..2027-01-02'],
    ['24 Dec 2026 thru 2 Jan 2027', '2026-12-24..2027-01-02'],
    ['15 Aug 12 people', '08-15 12 people'],
    ['15 Aug 27', '2027-08-15'],
  ])('reads %s', (line, expected) => {
    expect(readHolidays(line).unread).toEqual([])
    expect(read(line)).toEqual([expected])
  })

  it('reads several dates on one line', () => {
    expect(read('2026-01-26, 2026-08-15,2026-10-02')).toEqual(['2026-01-26', '2026-08-15', '2026-10-02'])
    expect(read('Holi 23 Mar 2027, Diwali 29 Oct 2027')).toEqual(['2027-03-23 Holi', '2027-10-29 Diwali'])
    expect(read('24, 25 and 28 December 2027')).toEqual(['2027-12-24', '2027-12-25', '2027-12-28'])
    expect(read('26 Jan 15 Aug 2027')).toEqual(['01-26', '2027-08-15'])
  })

  it('hands back every line it cannot use, with its number', () => {
    const lines = [
      '26/01/2027',
      'Diwali',
      '31/02/2027',
      '',
      '24.12 or 25.12.2027',
      '45 Jan 2027',
      '1 Jan 2020 to 1 Jan 2027',
      '5 Jan 2027 to 1 Jan 2027',
      'x'.repeat(900) + ' 1 Jan 2027',
    ]
    const { holidays, unread } = readHolidays(lines.join('\n'))
    expect(holidays).toHaveLength(1)
    expect(unread.map(({ line }) => line)).toEqual([2, 3, 5, 6, 7, 8, 9])
  })

  it('works out day first or month first from the rest of the list', () => {
    expect(read('05/03/2027\n25/12/2027', 'mdy')).toEqual(['2027-03-05', '2027-12-25'])
    expect(read('05/03/2027\n12/25/2027', 'dmy')).toEqual(['2027-05-03', '2027-12-25'])
    expect(readHolidays('05/03/2027\n25/12/2027').unsure).toBe(false)
  })

  it('says when it cannot tell, and does as it is told', () => {
    expect(readHolidays('05/03/2027', 'mdy')).toMatchObject({ order: 'mdy', unsure: true })
    expect(read('05/03/2027', 'dmy')).toEqual(['2027-03-05'])
    expect(readHolidays('05/03/2027\n25/12/2027', 'mdy', true)).toMatchObject({ order: 'mdy', unsure: true })
    expect(readHolidays('01/01/2027').unsure).toBe(false)
  })

  it('stays quick with a very long paste', () => {
    const started = performance.now()
    readHolidays('1,1,'.repeat(50_000) + '\n' + '1-1-1-1 '.repeat(45) + '\n26 Jan 2027'.repeat(5_000))
    expect(performance.now() - started).toBeLessThan(2_000)
  })

  it('repeats a day without a year, also over New Year', () => {
    const calendar = typedCalendar(readHolidays('24 Dec - 2 Jan Closed\n29 Feb').holidays)
    expect(calendar(2031, 11).get(31)).toBe('Closed')
    expect(calendar(2032, 0).get(2)).toBe('Closed')
    expect(calendar(2032, 0).get(3)).toBeUndefined()
    expect(calendar(2032, 1).get(29)).toBe('')
  })
})

describe('sums with working days', () => {
  it('takes no time for a huge number', () => {
    const started = performance.now()
    const end = addWorkingDays(day('2026-01-05'), 2_000_000)
    expect(performance.now() - started).toBeLessThan(500)
    expect(end.getTime()).toBe(new Date(2026, 0, 5 + (2_000_000 / 5) * 7).getTime())
    expect(Number.isNaN(addWorkingDays(day('2026-01-05'), 5_000_000).getTime())).toBe(true)
    expect(Number.isNaN(addWorkingDays(day('2026-01-05'), -Infinity).getTime())).toBe(true)
  })

  it('ends when every day is a holiday', () => {
    const always = typedCalendar(readHolidays('1 Jan to 31 Dec').holidays)
    expect(Number.isNaN(addWorkingDays(day('2026-01-05'), 1, MON_TO_FRI, always).getTime())).toBe(true)
  })

  /** The old way, a day at a time, to check the new one against. */
  const slow = (start: Date, count: number, week: boolean[], holidays: Set<string>, saturdaysOff: number[]) => {
    const at = new Date(start)
    for (let left = Math.abs(count); left > 0;) {
      at.setDate(at.getDate() + Math.sign(count))
      const free = at.getDay() === 6 && saturdaysOff.includes(Math.ceil(at.getDate() / 7))
      if (week[at.getDay()] && !free && !holidays.has(toInput(at))) left -= 1
    }
    return toInput(at)
  }

  it('gives the same answers as counting one day at a time', () => {
    const holidays = new Set(['2027-01-01', '2027-01-26', '2027-03-23', '2026-12-25', '2026-10-02'])
    const weeks = [
      MON_TO_FRI,
      [false, true, true, true, true, true, true],
      [true, true, true, true, true, false, false],
    ]
    for (const week of weeks) {
      for (const off of [[], [2, 4], [1, 3, 5]]) {
        for (const count of [1, 7, 23, 260, -1, -45, -300]) {
          for (const from of ['2026-12-31', '2027-02-28', '2028-02-29']) {
            expect(toInput(addWorkingDays(day(from), count, week, holidays, off))).toBe(
              slow(day(from), count, week, holidays, off),
            )
          }
        }
      }
    }
  })

  it('leaves out the second and fourth Saturday', () => {
    const banks = [false, true, true, true, true, true, true]
    // January 2027 has five Saturdays: 2, 9, 16, 23 and 30.
    const january = countWorkingDays(day('2027-01-01'), day('2027-01-31'), banks, undefined, [2, 4])
    expect(january).toEqual({ working: 24, off: 7, holidaysHit: 0 })
    expect(toInput(addWorkingDays(day('2027-01-08'), 1, banks, undefined, [2, 4]))).toBe('2027-01-11')
    expect(toInput(addWorkingDays(day('2027-01-15'), 1, banks, undefined, [2, 4]))).toBe('2027-01-16')
  })

  it('names the holidays it skipped, and only those on a working day', () => {
    const hits: HolidayHit[] = []
    const calendar = typedCalendar(readHolidays('26 Jan 2027 Republic Day\n24 Jan 2027 Sunday fair').holidays)
    addWorkingDays(day('2027-01-20'), 5, MON_TO_FRI, calendar, [], (hit) => hits.push(hit))
    expect(hits.map(({ date, name }) => [toInput(date), name])).toEqual([['2027-01-26', 'Republic Day']])
  })

  it('counts weekdays without going through every day', () => {
    expect(countWeekdays(day('2026-12-26'), day('2027-01-04'))).toEqual({ weekdays: 5, weekendDays: 4 })
    expect(countWeekdays(day('2027-01-04'), day('2026-12-26'))).toEqual({ weekdays: 5, weekendDays: 4 })
    const started = performance.now()
    countWeekdays(day('1000-01-01'), day('9999-12-31'))
    expect(performance.now() - started).toBeLessThan(50)
  })
})

describe('holiday lists', () => {
  /** The weekdays off, which is what the official pages list. */
  const weekdaysOff = (id: string, year: number) =>
    [
      ...new Set(
        holidaysIn(holidayList(id)!, year)
          .filter(({ date }) => date.getDay() % 6)
          .map(({ date }) => toInput(date).slice(5)),
      ),
    ].join(' ')

  it.each([
    // gov.uk/bank-holidays.json
    ['gb-eng', 2026, '01-01 04-03 04-06 05-04 05-25 08-31 12-25 12-28'],
    ['gb-eng', 2027, '01-01 03-26 03-29 05-03 05-31 08-30 12-27 12-28'],
    ['gb-eng', 2028, '01-03 04-14 04-17 05-01 05-29 08-28 12-25 12-26'],
    ['gb-sct', 2026, '01-01 01-02 04-03 05-04 05-25 06-15 08-03 11-30 12-25 12-28'],
    ['gb-sct', 2027, '01-01 01-04 03-26 05-03 05-31 08-02 11-30 12-27 12-28'],
    ['gb-sct', 2028, '01-03 01-04 04-14 05-01 05-29 08-07 11-30 12-25 12-26'],
    ['gb-nir', 2026, '01-01 03-17 04-03 04-06 05-04 05-25 07-13 08-31 12-25 12-28'],
    // opm.gov
    ['us', 2026, '01-01 01-19 02-16 05-25 06-19 07-03 09-07 10-12 11-11 11-26 12-25'],
    ['us', 2027, '01-01 01-18 02-15 05-31 06-18 07-05 09-06 10-11 11-11 11-25 12-24 12-31'],
    // canada.ca, without Easter Monday and the Civic Holiday
    ['ca', 2027, '01-01 03-26 05-24 07-01 09-06 09-30 10-11 11-11 12-27 12-28'],
    // DoPT order of 16 July 2026
    ['in', 2027, '01-26 03-10 03-23 03-26 04-15 04-19 05-17 05-20 06-16 08-25 10-29'],
    // mom.gov.sg
    ['sg', 2026, '01-01 02-17 02-18 04-03 05-01 05-27 06-01 08-10 11-09 12-25'],
    ['sg', 2027, '01-01 02-08 03-10 03-26 05-17 05-20 08-09 10-28'],
    // employment.govt.nz
    ['nz', 2026, '01-01 01-02 02-06 04-03 04-06 04-27 06-01 07-10 10-26 12-25 12-28'],
  ])('%s %i is the official list', (id, year, expected) => {
    expect(weekdaysOff(id, year)).toBe(expected)
  })

  it('has every one of the 17 days of the Indian order for 2027', () => {
    expect(holidaysIn(holidayList('in')!, 2027).map(({ date }) => toInput(date).slice(5))).toEqual(
      '01-26 03-10 03-23 03-26 04-15 04-19 05-17 05-20 06-16 08-15 08-15 08-25 10-02 10-09 10-29 11-14 12-25'.split(
        ' ',
      ),
    )
  })

  it('knows where a list ends', () => {
    const india = holidayList('in')!
    expect(gapsIn(india, 2026, 2027)).toEqual({ before: false, after: false })
    expect(gapsIn(india, 2025, 2028)).toEqual({ before: true, after: true })
    // The fixed days are still there.
    expect(holidaysIn(india, 2030).map(({ id }) => id)).toContain('republic')
  })

  it('names everything in both languages, once per list', () => {
    for (const list of HOLIDAY_LISTS) {
      for (const text of [list.name, ...(list.note ? [list.note] : []), ...list.rules.map((rule) => rule.name)]) {
        expect(text.en).toBeTruthy()
        expect(text.hi).toMatch(/[\u0900-\u097f]/)
      }
      const ids = list.rules.filter((rule) => !rule.movedFrom).map((rule) => rule.id)
      expect(new Set(ids).size, list.id).toBe(ids.length)
    }
  })

  it('joins a list with typed days, and leaves out what the visitor works on', () => {
    const list = listCalendar(holidayList('in')!, ['holi'], ({ name }) => name.en)
    const both = joinCalendars([typedCalendar(readHolidays('22 March 2027 Office picnic').holidays), list])
    expect(both(2027, 2).get(22)).toBe('Office picnic')
    expect(both(2027, 2).get(23)).toBeUndefined()
    expect(both(2027, 2).get(26)).toBe('Good Friday')
  })
})
