import type { BizProfile, DocLayout } from './bizDocs'
import { profileLines } from './bizDocs'
import { openPaper } from './pdfPaper'

/** Everything the document says, so the right letters are at hand before drawing starts. */
function everyText(layout: DocLayout, profile: BizProfile): string[] {
  return [
    layout.title,
    profile.name,
    ...profileLines(profile),
    ...layout.meta.flat(),
    ...layout.parties.flatMap((party) => [party.label, party.text]),
    layout.intro ?? '',
    ...(layout.table?.columns.map((column) => column.label) ?? []),
    ...(layout.table?.rows.flat() ?? []),
    ...(layout.table?.footer ?? []),
    ...layout.totals.flatMap((row) => [row.label, row.value]),
    layout.words ?? '',
    ...layout.sections.flatMap((section) => [section.label, section.text]),
  ]
}

/**
 * A4 PDF in the Invoice tool's look: bold title, number and dates on the
 * right, parties side by side, a ruled table, right-aligned totals.
 */
export async function bizDocPdf(layout: DocLayout, profile: BizProfile): Promise<Blob> {
  const doc = await openPaper({ title: layout.title, texts: everyText(layout, profile) })
  const pageWidth = doc.width
  const pageHeight = doc.height
  const margin = 18
  const right = pageWidth - margin
  const width = right - margin
  const line = 4.6
  let y = margin

  const ensure = (needed: number) => {
    if (y + needed > pageHeight - margin) {
      doc.addPage()
      y = margin
    }
  }

  // Business header: logo, name, address on the left; title block on the right.
  let left = margin
  // A logo that cannot be read is left out; the rest still prints.
  const logo = profile.logo ? await doc.readPicture(profile.logo) : null
  if (logo) {
    const ratio = logo.width / logo.height
    const w = Math.min(40, 16 * ratio)
    doc.picture(logo, margin, y - 4, w, w / ratio)
    left = margin + w + 4
  }
  doc.setFont('bold')
  doc.setSize(13)
  doc.text(profile.name || '', left, y)
  doc.setFont('normal')
  doc.setSize(9)
  const headerWidth = pageWidth / 2 - left + margin - 6
  const headLines = profileLines(profile).flatMap((text) => doc.split(text, headerWidth))
  doc.text(headLines, left, y + 5)

  doc.setFont('bold')
  doc.setSize(20)
  doc.text(layout.title, right, y + 2, 'right')
  doc.setFont('normal')
  doc.setSize(9.5)
  let metaY = y + 8
  for (const [label, value] of layout.meta) {
    doc.text(`${label}: ${value}`, right, metaY, 'right')
    metaY += 4.6
  }
  y = Math.max(y + 5 + headLines.length * 4, metaY, logo ? y + 14 : 0) + 6

  doc.setRule(200)
  doc.line(margin, y - 3, right, y - 3)
  doc.setSize(10)

  // Parties, up to three side by side.
  if (layout.parties.length) {
    const colW = width / layout.parties.length
    let tallest = 0
    layout.parties.forEach((party, i) => {
      const x = margin + i * colW
      doc.setFont('bold')
      doc.text(party.label, x, y + 3)
      doc.setFont('normal')
      const lines = doc.split(party.text || '', colW - 6)
      doc.text(lines, x, y + 8)
      tallest = Math.max(tallest, lines.length)
    })
    y += 8 + tallest * line + 6
  }

  if (layout.intro) {
    const lines = doc.split(layout.intro, width)
    ensure(lines.length * line + 4)
    doc.text(lines, margin, y)
    y += lines.length * line + 6
  }

  // Table.
  if (layout.table) {
    const table = layout.table
    const total = table.columns.reduce((sum, c) => sum + c.weight, 0)
    const xs: number[] = []
    let acc = margin
    for (const col of table.columns) {
      xs.push(acc)
      acc += (col.weight / total) * width
    }
    const colWidth = (i: number) => (table.columns[i].weight / total) * width
    const anchor = (i: number) => (table.columns[i].align === 'right' ? xs[i] + colWidth(i) - 1 : xs[i])

    const header = () => {
      doc.setFont('bold')
      table.columns.forEach((col, i) => doc.text(col.label, anchor(i), y, col.align))
      y += 2
      doc.line(margin, y, right, y)
      y += 5.5
      doc.setFont('normal')
    }
    ensure(14)
    header()
    const drawRow = (cells: string[], bold = false) => {
      doc.setFont(bold ? 'bold' : 'normal')
      const wrapped = cells.map((cell, i) =>
        table.columns[i].align === 'left' ? doc.split(cell || '', Math.max(8, colWidth(i) - 3)) : [cell || ''],
      )
      const height = Math.max(1, ...wrapped.map((w) => w.length)) * line + 1.6
      if (y + height > pageHeight - margin) {
        doc.addPage()
        y = margin
        header()
        doc.setFont(bold ? 'bold' : 'normal')
      }
      wrapped.forEach((lines, i) => doc.text(lines, anchor(i), y, table.columns[i].align))
      y += height
    }
    for (const row of table.rows) drawRow(row)
    if (table.footer) {
      doc.line(margin, y - 3, right, y - 3)
      y += 1.5
      drawRow(table.footer, true)
    }
    y += 2
  }

  // Totals, right-aligned.
  if (layout.totals.length) {
    ensure(layout.totals.length * 6 + 8)
    const labelX = right - 48
    doc.line(labelX - 30, y - 2, right, y - 2)
    y += 4
    for (const row of layout.totals) {
      doc.setFont(row.strong ? 'bold' : 'normal')
      doc.setSize(row.strong ? 11.5 : 10)
      doc.text(row.label, labelX, y, 'right')
      doc.text(row.value, right, y, 'right')
      y += row.strong ? 6.5 : 5.5
    }
    doc.setSize(10)
  }

  if (layout.words) {
    const lines = doc.split(`Amount in words: ${layout.words}`, width)
    ensure(lines.length * line + 4)
    doc.setFont('italic')
    doc.text(lines, margin, y + 2)
    doc.setFont('normal')
    y += lines.length * line + 6
  }

  for (const section of layout.sections) {
    const lines = doc.split(section.text, width)
    // Kept together when it fits on a page. Longer terms run on to the next one.
    const whole = lines.length * line + 10
    ensure(whole > pageHeight - margin * 2 ? 20 : whole)
    y += 3
    doc.setFont('bold')
    doc.text(section.label, margin, y)
    doc.setFont('normal')
    y += 5
    for (const text of lines) {
      ensure(0)
      doc.text(text, margin, y)
      y += line
    }
    y += 2
  }

  // Signature line.
  ensure(22)
  y = Math.max(y + 10, y)
  doc.setFont('normal')
  doc.setSize(9)
  doc.text(`For ${profile.name || ''}`, right, y, 'right')
  doc.line(right - 55, y + 14, right, y + 14)
  doc.text('Authorised signatory', right, y + 18, 'right')

  return doc.finish()
}
