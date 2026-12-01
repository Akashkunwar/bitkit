import { jsPDF } from 'jspdf'
import type { BizProfile, DocLayout } from './bizDocs'
import { profileLines } from './bizDocs'

/** jsPDF's built-in fonts are Latin-1 only; anything else is dropped rather than printed as garbage. */
function latin1(text: string): string {
  return text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/…/g, '...')
    .replace(/[^\n -ÿ]/g, '')
}

function logoFormat(dataUrl: string): 'PNG' | 'JPEG' | null {
  if (dataUrl.startsWith('data:image/png')) return 'PNG'
  if (dataUrl.startsWith('data:image/jpeg')) return 'JPEG'
  return null
}

/**
 * A4 PDF in the Invoice tool's look: bold title, number and dates on the
 * right, parties side by side, a ruled table, right-aligned totals.
 */
export function bizDocPdf(layout: DocLayout, profile: BizProfile): Blob {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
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
  const format = profile.logo ? logoFormat(profile.logo) : null
  if (format) {
    try {
      const props = doc.getImageProperties(profile.logo)
      const ratio = props.height ? props.width / props.height : 1
      const w = Math.min(40, 16 * ratio)
      doc.addImage(profile.logo, format, margin, y - 4, w, w / ratio)
      left = margin + w + 4
    } catch {
      /* an unreadable logo is skipped, the rest still prints */
    }
  }
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text(latin1(profile.name || ''), left, y)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  const headerWidth = pageWidth / 2 - left + margin - 6
  const headLines = profileLines(profile).flatMap((text) => doc.splitTextToSize(latin1(text), headerWidth) as string[])
  doc.text(headLines, left, y + 5)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(20)
  doc.text(latin1(layout.title), right, y + 2, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  let metaY = y + 8
  for (const [label, value] of layout.meta) {
    doc.text(latin1(`${label}: ${value}`), right, metaY, { align: 'right' })
    metaY += 4.6
  }
  y = Math.max(y + 5 + headLines.length * 4, metaY, format ? y + 14 : 0) + 6

  doc.setDrawColor(200)
  doc.line(margin, y - 3, right, y - 3)
  doc.setFontSize(10)

  // Parties, up to three side by side.
  if (layout.parties.length) {
    const colW = width / layout.parties.length
    let tallest = 0
    layout.parties.forEach((party, i) => {
      const x = margin + i * colW
      doc.setFont('helvetica', 'bold')
      doc.text(latin1(party.label), x, y + 3)
      doc.setFont('helvetica', 'normal')
      const lines = doc.splitTextToSize(latin1(party.text || ''), colW - 6) as string[]
      doc.text(lines, x, y + 8)
      tallest = Math.max(tallest, lines.length)
    })
    y += 8 + tallest * line + 6
  }

  if (layout.intro) {
    const lines = doc.splitTextToSize(latin1(layout.intro), width) as string[]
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
      doc.setFont('helvetica', 'bold')
      table.columns.forEach((col, i) => doc.text(latin1(col.label), anchor(i), y, { align: col.align }))
      y += 2
      doc.line(margin, y, right, y)
      y += 5.5
      doc.setFont('helvetica', 'normal')
    }
    ensure(14)
    header()
    const drawRow = (cells: string[], bold = false) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal')
      const wrapped = cells.map((cell, i) =>
        table.columns[i].align === 'left'
          ? (doc.splitTextToSize(latin1(cell || ''), Math.max(8, colWidth(i) - 3)) as string[])
          : [latin1(cell || '')],
      )
      const height = Math.max(1, ...wrapped.map((w) => w.length)) * line + 1.6
      if (y + height > pageHeight - margin) {
        doc.addPage()
        y = margin
        header()
        doc.setFont('helvetica', bold ? 'bold' : 'normal')
      }
      wrapped.forEach((lines, i) => doc.text(lines, anchor(i), y, { align: table.columns[i].align }))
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
      doc.setFont('helvetica', row.strong ? 'bold' : 'normal')
      doc.setFontSize(row.strong ? 11.5 : 10)
      doc.text(latin1(row.label), labelX, y, { align: 'right' })
      doc.text(latin1(row.value), right, y, { align: 'right' })
      y += row.strong ? 6.5 : 5.5
    }
    doc.setFontSize(10)
  }

  if (layout.words) {
    const lines = doc.splitTextToSize(latin1(`Amount in words: ${layout.words}`), width) as string[]
    ensure(lines.length * line + 4)
    doc.setFont('helvetica', 'italic')
    doc.text(lines, margin, y + 2)
    doc.setFont('helvetica', 'normal')
    y += lines.length * line + 6
  }

  for (const section of layout.sections) {
    const lines = doc.splitTextToSize(latin1(section.text), width) as string[]
    ensure(lines.length * line + 10)
    y += 3
    doc.setFont('helvetica', 'bold')
    doc.text(latin1(section.label), margin, y)
    doc.setFont('helvetica', 'normal')
    doc.text(lines, margin, y + 5)
    y += 5 + lines.length * line + 2
  }

  // Signature line.
  ensure(22)
  y = Math.max(y + 10, y)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.text(latin1(`For ${profile.name || ''}`), right, y, { align: 'right' })
  doc.line(right - 55, y + 14, right, y + 14)
  doc.text('Authorised signatory', right, y + 18, { align: 'right' })

  return doc.output('blob')
}
