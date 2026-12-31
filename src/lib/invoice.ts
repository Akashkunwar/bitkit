import { moneyLocale } from './numberStyle'

export type LineItem = {
  id: string
  description: string
  quantity: number
  rate: number
}

export type Invoice = {
  title: string
  number: string
  date: string
  dueDate: string
  currency: string
  from: string
  billTo: string
  items: LineItem[]
  taxLabel: string
  taxPercent: number
  discount: number
  notes: string
}

let counter = 0
export function itemId(): string {
  counter += 1
  return `li${Date.now().toString(36)}${counter}`
}

function localISODate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** Rupee amounts come with GST. Other countries have rates of their own, so theirs starts at none. */
export function emptyInvoice(currency = '₹'): Invoice {
  const today = localISODate(new Date())
  const due = localISODate(new Date(Date.now() + 14 * 86_400_000))
  return {
    title: 'Invoice',
    number: `INV-${new Date().getFullYear()}-001`,
    date: today,
    dueDate: due,
    currency,
    from: 'Your name\nStreet, City\nemail@example.com',
    billTo: 'Client name\nCompany\nCity',
    items: [
      { id: itemId(), description: 'Design work', quantity: 10, rate: 1500 },
      { id: itemId(), description: 'Revisions', quantity: 2, rate: 900 },
    ],
    taxLabel: currency === '₹' ? 'GST 18%' : 'Tax',
    taxPercent: currency === '₹' ? 18 : 0,
    discount: 0,
    notes: 'Payment due within 14 days.',
  }
}

export type Totals = { subtotal: number; discount: number; tax: number; total: number }

/** Round to the nearest paisa/cent before summing, so printed lines add up to the subtotal. */
export function moneyRound(amount: number): number {
  if (!Number.isFinite(amount)) return 0
  return Math.round(amount * 100 + Math.sign(amount) * 1e-8) / 100
}

export function lineAmount(item: { quantity: number; rate: number }): number {
  return moneyRound(item.quantity * item.rate)
}

export function totalsOf(invoice: Invoice): Totals {
  const subtotal = moneyRound(invoice.items.reduce((sum, item) => sum + lineAmount(item), 0))
  const discount = moneyRound((subtotal * (invoice.discount || 0)) / 100)
  const taxable = moneyRound(subtotal - discount)
  const tax = moneyRound((taxable * (invoice.taxPercent || 0)) / 100)
  return { subtotal, discount, tax, total: moneyRound(taxable + tax) }
}

/** The same on the page and in the PDF: rupees in lakhs, other money in thousands. */
export function money(amount: number, currency: string, shown = currency): string {
  const rupees = /^(₹|rs\.?|inr)$/i.test(currency.trim())
  const locale = moneyLocale(rupees ? 'en-IN' : 'en-US')
  return `${shown}${amount.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** The invoice as an A4 PDF. The drawing code and the PDF library load on the first call. */
export async function invoicePdf(invoice: Invoice): Promise<Blob> {
  return (await import('./invoicePdf')).drawInvoice(invoice)
}
