import { lineAmount, money, totalsOf, type Invoice } from './invoice'
import { openPaper } from './pdfPaper'

/**
 * The fonts built into PDF readers have no ₹ and few other currency signs.
 * An invoice in Latin letters spells the sign out and stays a tiny file; one
 * that needs a larger font anyway shows the sign itself.
 */
function plainCurrency(currency: string): string {
  const map: Record<string, string> = { '₹': 'Rs. ', '€': 'EUR ', '£': 'GBP ', '¥': 'JPY ', $: '$' }
  return map[currency.trim()] ?? currency
}

export async function drawInvoice(invoice: Invoice): Promise<Blob> {
  const spelled = plainCurrency(invoice.currency)
  const paper = await openPaper({
    title: [invoice.title || 'Invoice', invoice.number].filter(Boolean).join(' '),
    texts: [
      invoice.title,
      invoice.number,
      invoice.date,
      invoice.dueDate,
      spelled,
      invoice.from,
      invoice.billTo,
      invoice.taxLabel,
      invoice.notes,
      ...invoice.items.map((item) => item.description),
    ],
    needed: [invoice.currency],
  })
  const currency = paper.unicode ? invoice.currency : spelled
  const totals = totalsOf(invoice)
  const margin = 18
  const right = paper.width - margin
  const middle = paper.width / 2
  const line = 4.6
  const amount = (n: number) => money(n, invoice.currency, currency)

  paper.setFont('bold').setSize(22)
  paper.text(invoice.title || 'Invoice', margin, margin + 4)

  paper.setFont('normal').setSize(10)
  paper.text(`No. ${invoice.number}`, right, margin, 'right')
  paper.text(`Date: ${invoice.date}`, right, margin + 5, 'right')
  if (invoice.dueDate) paper.text(`Due: ${invoice.dueDate}`, right, margin + 10, 'right')

  let y = margin + 20
  paper.setFont('bold')
  paper.text('From', margin, y)
  paper.text('Bill to', middle, y)
  paper.setFont('normal')
  const fromLines = paper.split(invoice.from || '', middle - margin - 6)
  const toLines = paper.split(invoice.billTo || '', middle - margin - 6)
  paper.text(fromLines, margin, y + 5)
  paper.text(toLines, middle, y + 5)
  y += 5 + Math.max(fromLines.length, toLines.length) * line + 8

  const colQty = right - 78
  const colRate = right - 48

  paper.setRule(200)
  paper.setFont('bold')
  paper.text('Description', margin, y)
  paper.text('Qty', colQty, y, 'right')
  paper.text('Rate', colRate, y, 'right')
  paper.text('Amount', right, y, 'right')
  y += 2
  paper.line(margin, y, right, y)
  y += 6

  paper.setFont('normal')
  for (const item of invoice.items) {
    if (y > paper.height - 60) {
      paper.addPage()
      y = margin
    }
    const lines = paper.split(item.description || '', colQty - margin - 8)
    paper.text(lines, margin, y)
    paper.text(String(item.quantity), colQty, y, 'right')
    paper.text(amount(item.rate), colRate, y, 'right')
    paper.text(amount(lineAmount(item)), right, y, 'right')
    y += Math.max(1, lines.length) * line + 2
  }

  y += 2
  paper.line(colQty - 10, y, right, y)
  y += 6

  const row = (label: string, value: string, bold = false) => {
    paper.setFont(bold ? 'bold' : 'normal')
    paper.text(label, colRate, y, 'right')
    paper.text(value, right, y, 'right')
    y += 5.5
  }
  row('Subtotal', amount(totals.subtotal))
  if (totals.discount) row(`Discount ${invoice.discount}%`, `-${amount(totals.discount)}`)
  if (totals.tax) row(invoice.taxLabel || 'Tax', amount(totals.tax))
  y += 1
  paper.setSize(12)
  row('Total', amount(totals.total), true)
  paper.setSize(10)

  if (invoice.notes) {
    y += 6
    paper.setFont('normal')
    const lines = paper.split(invoice.notes, right - margin)
    // The heading stays with the first line of its text.
    if (y + 5 > paper.height - margin) {
      paper.addPage()
      y = margin
    }
    paper.setFont('bold').text('Notes', margin, y)
    paper.setFont('normal')
    y += 5
    for (const text of lines) {
      if (y > paper.height - margin) {
        paper.addPage()
        y = margin
      }
      paper.text(text, margin, y)
      y += line
    }
  }

  return paper.finish()
}
