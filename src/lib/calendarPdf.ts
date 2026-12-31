import type { PDFFont, PDFPage } from '@cantoo/pdf-lib'
import { monthWeeks, weekNumbers, type Mark, type WeekStart } from './month'
import { embedTextFont } from './pdfFonts'
import { loadPdfLib } from './pdfLib'

export type CalendarPage = {
  year: number
  /** Null for the whole year on one page. */
  month: number | null
}

export type CalendarSheet = {
  start: WeekStart
  weekNumbers: boolean
  /** Holidays and own days of a year, by month. */
  marks: (year: number) => Mark[][]
  /** The language of the names, for the shapes of the letters. */
  lang: string
  monthName: (year: number, month: number) => string
  /** The month without the year. */
  shortMonth: (month: number) => string
  /** Seven names, from Sunday. */
  weekdays: string[]
  /** Letters for the small months of a year. */
  initials: string[]
  /** The head of the column with the week numbers. */
  week: string
  listTitle: string
  /** A day in the list under a year, such as "26 Jan". */
  date: (year: number, month: number, day: number) => string
}

const A4 = { short: 595.28, long: 841.89 }
const MARGIN = 34

/** Breaks a text at its spaces, and shortens a word that is wider than the line. */
export function wrapText(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word
    if (measure(longer) <= width) {
      line = longer
      continue
    }
    if (line) lines.push(line)
    line = word
    if (measure(line) > width) {
      const letters = [...line]
      while (letters.length > 1 && measure(`${letters.join('')}…`) > width) letters.pop()
      line = `${letters.join('')}…`
    }
  }
  if (line) lines.push(line)
  return lines
}

/** A calendar on A4: a month on its side with room to write in, or a year upright with its holidays under it. */
export async function calendarPdf(pages: CalendarPage[], sheet: CalendarSheet, title: string): Promise<Uint8Array> {
  const { PDFDocument, rgb } = await loadPdfLib()
  const pdf = await PDFDocument.create()
  pdf.setTitle(title)
  pdf.setLanguage(sheet.lang)
  const years = [...new Set(pages.map(({ year }) => year))]
  const marks = new Map(years.map((year) => [year, sheet.marks(year)]))
  const texts = [
    ...'0123456789…',
    sheet.week,
    sheet.listTitle,
    ...sheet.weekdays,
    ...sheet.initials,
    ...pages.flatMap(({ year, month }) =>
      month === null
        ? Array.from({ length: 12 }, (_, i) => [sheet.shortMonth(i), sheet.date(year, i, 20)]).flat()
        : [sheet.monthName(year, month)],
    ),
    ...[...marks.values()].flat(2).flatMap(({ names }) => names),
  ]
  const regular = await embedTextFont(pdf, texts, { lang: sheet.lang })
  const bold = await embedTextFont(pdf, texts, { lang: sheet.lang, bold: true })

  const ink = rgb(0.1, 0.11, 0.1)
  const soft = rgb(0.42, 0.44, 0.41)
  const line = rgb(0.78, 0.79, 0.76)
  const accent = rgb(0.11, 0.37, 0.26)
  const tint = rgb(0.9, 0.94, 0.85)
  const shade = rgb(0.955, 0.955, 0.94)
  type Ink = typeof ink

  const write = (page: PDFPage, text: string, x: number, y: number, size: number, font: PDFFont, color: Ink = ink) =>
    page.drawText(text, { x, y, size, font, color })
  const centre = (page: PDFPage, text: string, x: number, y: number, size: number, font: PDFFont, color: Ink = ink) =>
    write(page, text, x - font.widthOfTextAtSize(text, size) / 2, y, size, font, color)
  const order = Array.from({ length: 7 }, (_, i) => (sheet.start + i) % 7)
  const isWeekend = (weekday: number) => weekday === 0 || weekday === 6

  const drawMonth = (year: number, month: number) => {
    const page = pdf.addPage([A4.long, A4.short])
    write(page, sheet.monthName(year, month), MARGIN, A4.short - MARGIN - 20, 24, bold)
    const weeks = monthWeeks(year, month, sheet.start)
    const numbers = weekNumbers(year, month, sheet.start)
    const side = sheet.weekNumbers ? 30 : 0
    const width = (A4.long - 2 * MARGIN - side) / 7
    const top = A4.short - MARGIN - 58
    const height = (top - MARGIN) / weeks.length
    const noted = new Map(marks.get(year)![month].map(({ day, names }) => [day, names]))
    if (side) centre(page, sheet.week, MARGIN + side / 2 - 3, top + 7, 8, regular, soft)
    order.forEach((weekday, column) =>
      centre(page, sheet.weekdays[weekday], MARGIN + side + (column + 0.5) * width, top + 7, 10, bold, soft),
    )
    weeks.forEach((week, row) => {
      const y = top - (row + 1) * height
      if (side) centre(page, String(numbers[row]), MARGIN + side / 2 - 3, y + height - 15, 9, regular, soft)
      week.forEach((day, column) => {
        const x = MARGIN + side + column * width
        const names = day === null ? undefined : noted.get(day)
        page.drawRectangle({
          x,
          y,
          width,
          height,
          borderWidth: 0.6,
          borderColor: line,
          ...(names ? { color: tint } : day !== null && isWeekend(order[column]) ? { color: shade } : {}),
        })
        if (day === null) return
        write(page, String(day), x + 6, y + height - 18, 14, bold, names ? accent : ink)
        let at = y + height - 31
        for (const text of (names ?? []).flatMap((name) =>
          wrapText(name, width - 12, (part) => regular.widthOfTextAtSize(part, 8)),
        )) {
          if (at < y + 4) break
          write(page, text, x + 6, at, 8, regular)
          at -= 10
        }
      })
    })
  }

  const drawYear = (year: number) => {
    let page = pdf.addPage([A4.short, A4.long])
    write(page, String(year), MARGIN, A4.long - MARGIN - 20, 24, bold)
    const noted = marks.get(year)!
    const gap = 18
    const width = (A4.short - 2 * MARGIN - 2 * gap) / 3
    const top = A4.long - MARGIN - 44
    const block = 128
    const side = sheet.weekNumbers ? 16 : 0
    const cell = (width - side) / 7
    for (let month = 0; month < 12; month += 1) {
      const left = MARGIN + (month % 3) * (width + gap)
      const head = top - Math.floor(month / 3) * block
      write(page, sheet.shortMonth(month), left + 2, head - 8, 10.5, bold, accent)
      order.forEach((weekday, column) =>
        centre(page, sheet.initials[weekday], left + side + (column + 0.5) * cell, head - 22, 6.5, regular, soft),
      )
      const numbers = weekNumbers(year, month, sheet.start)
      const days = new Map(noted[month].map(({ day, names }) => [day, names]))
      monthWeeks(year, month, sheet.start).forEach((week, row) => {
        const y = head - 35 - row * 14
        if (side) centre(page, String(numbers[row]), left + side / 2 - 2, y, 6, regular, soft)
        week.forEach((day, column) => {
          if (day === null) return
          const x = left + side + (column + 0.5) * cell
          const marked = days.has(day)
          if (marked) page.drawCircle({ x, y: y + 2.9, size: 6.4, color: tint })
          centre(
            page,
            String(day),
            x,
            y,
            8,
            marked ? bold : regular,
            marked ? accent : isWeekend(order[column]) ? soft : ink,
          )
        })
      })
    }

    const items = noted.flatMap((days, month) =>
      days.map(({ day, names }) => ({ date: sheet.date(year, month, day), text: names.join(', ') })),
    )
    if (!items.length) return
    const dates = Math.max(...items.map(({ date }) => bold.widthOfTextAtSize(date, 7.5))) + 6
    let head = top - 4 * block - 4
    write(page, sheet.listTitle, MARGIN + 2, head, 10.5, bold, accent)
    let column = 0
    let y = head - 15
    for (const { date, text } of items) {
      const lines = wrapText(text, width - dates, (part) => regular.widthOfTextAtSize(part, 7.5))
      if (y - (lines.length - 1) * 9.5 < MARGIN) {
        column += 1
        if (column === 3) {
          page = pdf.addPage([A4.short, A4.long])
          head = A4.long - MARGIN - 8
          column = 0
        }
        y = head - 15
      }
      const x = MARGIN + column * (width + gap) + 2
      write(page, date, x, y, 7.5, bold)
      for (const part of lines) {
        write(page, part, x + dates, y, 7.5, regular)
        y -= 9.5
      }
      y -= 2
    }
  }

  for (const { year, month } of pages) {
    if (month === null) drawYear(year)
    else drawMonth(year, month)
  }
  return pdf.save()
}
