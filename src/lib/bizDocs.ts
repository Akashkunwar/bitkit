/**
 * Business documents: receipts, quotations, purchase orders, proforma
 * invoices, credit notes, delivery challans, expense reports and timesheets.
 *
 * Money follows the Invoice tool: every line is rounded to the paisa/cent
 * before it is summed, so the printed lines add up to the printed total.
 * GST is either CGST + SGST (half each, within a state) or IGST (between
 * states), on prices that either exclude or already include the tax.
 */
import { itemId, lineAmount, moneyRound } from './invoice'
import { moneyLocale } from './numberStyle'
import { amountToWords, type WordScale } from './numwords'

export { itemId, moneyRound }

export type DocKind = 'receipt' | 'quote' | 'po' | 'proforma' | 'credit' | 'challan' | 'expense' | 'timesheet'

export type KindInfo = { label: string; title: string; prefix: string; party: string }

export const KINDS: Record<DocKind, KindInfo> = {
  receipt: { label: 'Payment receipt', title: 'Payment Receipt', prefix: 'RCPT-', party: 'Received from' },
  quote: { label: 'Quotation / Estimate', title: 'Quotation', prefix: 'QT-', party: 'Quote for' },
  po: { label: 'Purchase order', title: 'Purchase Order', prefix: 'PO-', party: 'Supplier' },
  proforma: { label: 'Proforma invoice', title: 'Proforma Invoice', prefix: 'PI-', party: 'Bill to' },
  credit: { label: 'Credit note', title: 'Credit Note', prefix: 'CN-', party: 'Issued to' },
  challan: { label: 'Delivery challan / Packing slip', title: 'Delivery Challan', prefix: 'DC-', party: 'Deliver to' },
  expense: { label: 'Expense report', title: 'Expense Report', prefix: 'EXP-', party: 'Approver' },
  timesheet: { label: 'Timesheet to invoice', title: 'Timesheet', prefix: 'TS-', party: 'Client' },
}

export const KIND_ORDER: DocKind[] = ['receipt', 'quote', 'po', 'proforma', 'credit', 'challan', 'expense', 'timesheet']

/* ---------- Currency ---------- */

export type BizCurrency = {
  code: string
  symbol: string
  /** What the fonts built into PDF readers can print. */
  pdfSymbol: string
  locale: string
  major: string
  minor: string
  scale: WordScale
}

export const BIZ_CURRENCIES: BizCurrency[] = [
  {
    code: 'INR',
    symbol: '₹',
    pdfSymbol: 'Rs. ',
    locale: 'en-IN',
    major: 'rupees',
    minor: 'paise',
    scale: 'indian',
  },
  {
    code: 'USD',
    symbol: '$',
    pdfSymbol: '$',
    locale: 'en-US',
    major: 'dollars',
    minor: 'cents',
    scale: 'international',
  },
  {
    code: 'EUR',
    symbol: '€',
    pdfSymbol: 'EUR ',
    locale: 'en-IE',
    major: 'euros',
    minor: 'cents',
    scale: 'international',
  },
  {
    code: 'GBP',
    symbol: '£',
    pdfSymbol: 'GBP ',
    locale: 'en-GB',
    major: 'pounds',
    minor: 'pence',
    scale: 'international',
  },
  {
    code: 'AED',
    symbol: 'AED ',
    pdfSymbol: 'AED ',
    locale: 'en-AE',
    major: 'dirhams',
    minor: 'fils',
    scale: 'international',
  },
  {
    code: 'SGD',
    symbol: 'S$',
    pdfSymbol: 'S$',
    locale: 'en-SG',
    major: 'dollars',
    minor: 'cents',
    scale: 'international',
  },
]

export function currencyOf(code: string): BizCurrency {
  return BIZ_CURRENCIES.find((c) => c.code === code) ?? BIZ_CURRENCIES[0]
}

/** "₹1,23,456.50" on screen, "Rs. 1,23,456.50" in the PDF. */
export function formatAmount(value: number, currency: BizCurrency, forPdf = false): string {
  const n = moneyRound(value)
  const body = Math.abs(n).toLocaleString(moneyLocale(currency.locale), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `${n < 0 ? '-' : ''}${forPdf ? currency.pdfSymbol : currency.symbol}${body}`
}

export function amountWords(value: number, currency: BizCurrency): string {
  const words = amountToWords(moneyRound(value), {
    scale: moneyLocale(currency.locale) === 'en-IN' ? 'indian' : 'international',
    major: currency.major,
    minor: currency.minor,
  })
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/* ---------- Line items and tax ---------- */

export type BizItem = {
  id: string
  description: string
  /** HSN for goods, SAC for services. Optional. */
  hsn: string
  quantity: number
  unit: string
  rate: number
}

export type TaxMode = 'none' | 'gst' | 'igst' | 'other'

export type TaxSettings = {
  mode: TaxMode
  percent: number
  /** True when rates already include the tax. */
  inclusive: boolean
  discountPct: number
  /** Label for the 'other' mode, e.g. "VAT". */
  label: string
}

export type DocTotals = {
  /** Sum of the line amounts as entered. */
  gross: number
  discount: number
  /** The amount tax is charged on. */
  taxable: number
  cgst: number
  sgst: number
  igst: number
  other: number
  tax: number
  total: number
}

export function docTotals(items: Pick<BizItem, 'quantity' | 'rate'>[], tax: TaxSettings): DocTotals {
  const gross = moneyRound(items.reduce((sum, item) => sum + lineAmount(item), 0))
  const discount = moneyRound((gross * Math.max(0, tax.discountPct || 0)) / 100)
  const afterDiscount = moneyRound(gross - discount)
  const rate = tax.mode === 'none' ? 0 : Math.max(0, tax.percent || 0)
  let taxable: number
  let taxAmount: number
  if (tax.inclusive) {
    taxable = moneyRound(afterDiscount / (1 + rate / 100))
    taxAmount = moneyRound(afterDiscount - taxable)
  } else {
    taxable = afterDiscount
    taxAmount = moneyRound((taxable * rate) / 100)
  }
  let cgst = 0
  let sgst = 0
  let igst = 0
  let other = 0
  if (tax.mode === 'gst') {
    // Split so the halves always add back to the tax, with any odd paisa on CGST.
    cgst = moneyRound(Math.ceil(taxAmount * 50 - 1e-6) / 100)
    sgst = moneyRound(taxAmount - cgst)
  } else if (tax.mode === 'igst') igst = taxAmount
  else if (tax.mode === 'other') other = taxAmount
  return { gross, discount, taxable, cgst, sgst, igst, other, tax: taxAmount, total: moneyRound(taxable + taxAmount) }
}

/** The summary rows printed under a priced table. */
export function totalRows(totals: DocTotals, tax: TaxSettings): { label: string; value: number; strong?: boolean }[] {
  const rows: { label: string; value: number; strong?: boolean }[] = []
  rows.push({ label: tax.inclusive && tax.mode !== 'none' ? 'Amount (incl. tax)' : 'Subtotal', value: totals.gross })
  if (totals.discount) rows.push({ label: `Discount ${tax.discountPct}%`, value: -totals.discount })
  if (tax.mode !== 'none' && (tax.inclusive || totals.discount))
    rows.push({ label: 'Taxable value', value: totals.taxable })
  const half = Number(((tax.percent || 0) / 2).toFixed(3))
  if (tax.mode === 'gst') {
    rows.push({ label: `CGST ${half}%`, value: totals.cgst })
    rows.push({ label: `SGST ${half}%`, value: totals.sgst })
  } else if (tax.mode === 'igst') {
    rows.push({ label: `IGST ${tax.percent}%`, value: totals.igst })
  } else if (tax.mode === 'other') {
    rows.push({ label: `${tax.label.trim() || 'Tax'} ${tax.percent}%`, value: totals.other })
  }
  rows.push({ label: 'Total', value: totals.total, strong: true })
  return rows
}

/* ---------- Receipts ---------- */

export type PaymentMode = 'cash' | 'upi' | 'card' | 'bank' | 'cheque'

export const PAYMENT_MODES: { value: PaymentMode; label: string; ref: string }[] = [
  { value: 'cash', label: 'Cash', ref: '' },
  { value: 'upi', label: 'UPI', ref: 'UPI reference' },
  { value: 'card', label: 'Card', ref: 'Card last 4 / auth code' },
  { value: 'bank', label: 'Bank transfer', ref: 'UTR / transaction ID' },
  { value: 'cheque', label: 'Cheque', ref: 'Cheque no.' },
]

/** What is still owed after this payment. Never below zero; an overpayment is reported separately. */
export function receiptBalance(
  invoiceTotal: number,
  paidBefore: number,
  amount: number,
): { paidToDate: number; balance: number; excess: number } {
  const paidToDate = moneyRound((paidBefore || 0) + (amount || 0))
  const owed = moneyRound((invoiceTotal || 0) - paidToDate)
  return { paidToDate, balance: Math.max(0, owed), excess: Math.max(0, -owed) }
}

/* ---------- Delivery challan ---------- */

export type ChallanLine = {
  id: string
  description: string
  quantity: number
  unit: string
  packages: number
  netKg: number
  grossKg: number
}

export function challanTotals(lines: ChallanLine[]): {
  quantity: number
  packages: number
  netKg: number
  grossKg: number
} {
  const sum = (pick: (line: ChallanLine) => number) =>
    Math.round(lines.reduce((total, line) => total + (pick(line) || 0), 0) * 1000) / 1000
  return {
    quantity: sum((l) => l.quantity),
    packages: sum((l) => l.packages),
    netKg: sum((l) => l.netKg),
    grossKg: sum((l) => l.grossKg),
  }
}

/* ---------- Expense report ---------- */

export type ExpenseLine = {
  id: string
  date: string
  category: string
  description: string
  amount: number
  receiptRef: string
}

export const EXPENSE_CATEGORIES = ['Travel', 'Meals', 'Lodging', 'Fuel', 'Supplies', 'Phone & internet', 'Other']

export function expenseTotals(
  lines: ExpenseLine[],
  advance: number,
): { total: number; advance: number; net: number; byCategory: { category: string; amount: number }[] } {
  const total = moneyRound(lines.reduce((sum, line) => sum + moneyRound(line.amount || 0), 0))
  const map = new Map<string, number>()
  for (const line of lines) {
    const key = line.category.trim() || 'Other'
    map.set(key, moneyRound((map.get(key) ?? 0) + (line.amount || 0)))
  }
  const byCategory = [...map.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount)
  const adv = moneyRound(advance || 0)
  return { total, advance: adv, net: moneyRound(total - adv), byCategory }
}

/* ---------- Timesheet ---------- */

export type TimeEntry = { id: string; date: string; task: string; hours: number }

export function timesheetTotals(entries: TimeEntry[], rate: number): { hours: number; amount: number } {
  const hours = Math.round(entries.reduce((sum, e) => sum + (e.hours || 0), 0) * 100) / 100
  return { hours, amount: moneyRound(hours * (rate || 0)) }
}

/** Hours as invoice lines: one per task (hours summed, first-seen order) or one per entry. */
export function timesheetToItems(entries: TimeEntry[], rate: number, groupByTask = true): BizItem[] {
  if (!groupByTask) {
    return entries
      .filter((e) => e.hours)
      .map((e) => ({
        id: itemId(),
        description: [e.date, e.task.trim()].filter(Boolean).join(' · ') || 'Work',
        hsn: '',
        quantity: e.hours,
        unit: 'hr',
        rate,
      }))
  }
  const order: string[] = []
  const hours = new Map<string, number>()
  for (const entry of entries) {
    if (!entry.hours) continue
    const task = entry.task.trim() || 'Work'
    if (!hours.has(task)) order.push(task)
    hours.set(task, Math.round(((hours.get(task) ?? 0) + entry.hours) * 100) / 100)
  }
  return order.map((task) => ({
    id: itemId(),
    description: task,
    hsn: '',
    quantity: hours.get(task) ?? 0,
    unit: 'hr',
    rate,
  }))
}

/* ---------- Numbering ---------- */

export type Counter = { prefix: string; next: number }

export function formatDocNumber(counter: Counter, pad = 3): string {
  return `${counter.prefix}${String(Math.max(1, Math.floor(counter.next))).padStart(pad, '0')}`
}

/**
 * After a document is issued, move the counter past its number. A number
 * typed by hand that does not follow the prefix leaves the counter alone.
 */
export function counterAfter(counter: Counter, issued: string): Counter {
  if (!issued.startsWith(counter.prefix)) return counter
  const rest = issued.slice(counter.prefix.length)
  if (!/^\d+$/.test(rest)) return counter
  const used = Number(rest)
  return used >= counter.next ? { ...counter, next: used + 1 } : counter
}

export function defaultCounters(): Record<DocKind, Counter> {
  const out = {} as Record<DocKind, Counter>
  for (const kind of KIND_ORDER) out[kind] = { prefix: KINDS[kind].prefix, next: 1 }
  return out
}

/* ---------- Profile and document ---------- */

export type BizProfile = {
  name: string
  address: string
  taxId: string
  phone: string
  email: string
  /** PNG data URL, downscaled on upload. */
  logo: string
  bank: string
  upi: string
}

export function emptyProfile(): BizProfile {
  return {
    name: 'Your business',
    address: 'Street, City, State PIN',
    taxId: '',
    phone: '',
    email: '',
    logo: '',
    bank: '',
    upi: '',
  }
}

export type BizDoc = {
  kind: DocKind
  title: string
  number: string
  date: string
  currency: string
  party: string
  billTo: string
  shipTo: string
  items: BizItem[]
  tax: TaxSettings
  /** Quotation validity, PO delivery date. */
  dueDate: string
  paymentTerms: string
  /** Credit note / receipt: the invoice this refers to. */
  refNumber: string
  refDate: string
  reason: string
  notes: string
  terms: string
  showBank: boolean
  receipt: { amount: number; mode: PaymentMode; modeRef: string; invoiceTotal: number; paidBefore: number }
  challan: ChallanLine[]
  expense: { employee: string; periodFrom: string; periodTo: string; advance: number; lines: ExpenseLine[] }
  timesheet: { rate: number; entries: TimeEntry[] }
}

export function isoDay(date = new Date()): string {
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${m}-${d}`
}

function addDays(days: number): string {
  return isoDay(new Date(Date.now() + days * 86_400_000))
}

export function emptyDoc(
  kind: DocKind,
  number = formatDocNumber({ prefix: KINDS[kind].prefix, next: 1 }),
  currency = 'INR',
): BizDoc {
  const today = isoDay()
  const priced = kind === 'quote' || kind === 'po' || kind === 'proforma' || kind === 'credit'
  return {
    kind,
    title: KINDS[kind].title,
    number,
    date: today,
    currency,
    party: 'Client name\nCompany\nCity',
    billTo: '',
    shipTo: '',
    items: priced
      ? [
          { id: itemId(), description: 'Product or service', hsn: '', quantity: 2, unit: 'pcs', rate: 1500 },
          { id: itemId(), description: 'Installation', hsn: '', quantity: 1, unit: 'job', rate: 800 },
        ]
      : [],
    tax: { mode: 'gst', percent: 18, inclusive: false, discountPct: 0, label: 'VAT' },
    dueDate: kind === 'quote' ? addDays(15) : kind === 'po' ? addDays(7) : '',
    paymentTerms: kind === 'po' ? '30 days from delivery' : '',
    refNumber: '',
    refDate: '',
    reason: kind === 'credit' ? 'Goods returned' : '',
    notes: '',
    terms: kind === 'quote' ? 'Prices are valid until the date above. Taxes as shown.' : '',
    showBank: kind === 'proforma' || kind === 'quote' || kind === 'timesheet',
    receipt: { amount: 5000, mode: 'upi', modeRef: '', invoiceTotal: 0, paidBefore: 0 },
    challan:
      kind === 'challan'
        ? [{ id: itemId(), description: 'Item', quantity: 10, unit: 'pcs', packages: 1, netKg: 4.5, grossKg: 5 }]
        : [],
    expense: {
      employee: kind === 'expense' ? 'Employee name' : '',
      periodFrom: kind === 'expense' ? addDays(-30) : '',
      periodTo: kind === 'expense' ? today : '',
      advance: 0,
      lines:
        kind === 'expense'
          ? [
              {
                id: itemId(),
                date: today,
                category: 'Travel',
                description: 'Cab to client',
                amount: 450,
                receiptRef: '',
              },
            ]
          : [],
    },
    timesheet: {
      rate: kind === 'timesheet' ? 1200 : 0,
      entries: kind === 'timesheet' ? [{ id: itemId(), date: today, task: 'Design', hours: 3 }] : [],
    },
  }
}

/* ---------- A render-neutral layout shared by the preview and the PDF ---------- */

export type Align = 'left' | 'right'
export type LayoutTable = {
  columns: { label: string; align: Align; weight: number }[]
  rows: string[][]
  /** Optional bold last row. */
  footer?: string[]
}

export type DocLayout = {
  title: string
  meta: [string, string][]
  parties: { label: string; text: string }[]
  intro?: string
  table?: LayoutTable
  totals: { label: string; value: string; strong?: boolean }[]
  words?: string
  sections: { label: string; text: string }[]
}

const qty = (n: number) => (Number.isFinite(n) ? Number(n.toFixed(3)).toString() : '0')

function pricedTable(items: BizItem[], fmt: (n: number) => string): LayoutTable {
  const hsn = items.some((i) => i.hsn.trim())
  const columns: LayoutTable['columns'] = [
    { label: '#', align: 'left', weight: 0.5 },
    { label: 'Description', align: 'left', weight: 5 },
  ]
  if (hsn) columns.push({ label: 'HSN/SAC', align: 'left', weight: 1.6 })
  columns.push(
    { label: 'Qty', align: 'right', weight: 1.6 },
    { label: 'Rate', align: 'right', weight: 2.2 },
    { label: 'Amount', align: 'right', weight: 2.4 },
  )
  const rows = items.map((item, i) => {
    const row = [String(i + 1), item.description]
    if (hsn) row.push(item.hsn)
    row.push(
      `${qty(item.quantity)}${item.unit.trim() ? ` ${item.unit.trim()}` : ''}`,
      fmt(item.rate),
      fmt(lineAmount(item)),
    )
    return row
  })
  return { columns, rows }
}

function dateLabel(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!m) return value
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${Number(m[3])} ${months[Number(m[2]) - 1] ?? ''} ${m[1]}`
}

export { dateLabel }

export function docLayout(doc: BizDoc, profile: BizProfile, forPdf = false): DocLayout {
  const cur = currencyOf(doc.currency)
  const fmt = (n: number) => formatAmount(n, cur, forPdf)
  const meta: [string, string][] = [
    ['No.', doc.number],
    ['Date', dateLabel(doc.date)],
  ]
  const parties: DocLayout['parties'] = []
  const sections: DocLayout['sections'] = []
  const layout: DocLayout = { title: doc.title.trim() || KINDS[doc.kind].title, meta, parties, totals: [], sections }
  const party = { label: KINDS[doc.kind].party, text: doc.party }
  const bankText = [profile.bank.trim(), profile.upi.trim() ? `UPI: ${profile.upi.trim()}` : '']
    .filter(Boolean)
    .join('\n')

  const pricedTotals = (items: Pick<BizItem, 'quantity' | 'rate'>[]) => {
    const totals = docTotals(items, doc.tax)
    layout.totals = totalRows(totals, doc.tax).map((row) => ({
      label: row.label,
      value: row.value < 0 ? `-${fmt(-row.value)}` : fmt(row.value),
      strong: row.strong,
    }))
    layout.words = amountWords(totals.total, cur)
    return totals
  }

  switch (doc.kind) {
    case 'receipt': {
      const r = doc.receipt
      const mode = PAYMENT_MODES.find((m) => m.value === r.mode) ?? PAYMENT_MODES[0]
      if (doc.refNumber.trim()) meta.push(['Against invoice', doc.refNumber.trim()])
      parties.push(party)
      const how = r.modeRef.trim() ? `${mode.label} (${mode.ref || 'ref'} ${r.modeRef.trim()})` : mode.label
      const from = doc.party.split('\n')[0]?.trim() || 'the payer'
      layout.intro = `Received with thanks from ${from} the sum of ${fmt(r.amount)} by ${how}${
        doc.refNumber.trim() ? ` against invoice ${doc.refNumber.trim()}` : ''
      }.`
      layout.totals.push({ label: 'Amount received', value: fmt(r.amount), strong: true })
      if (r.invoiceTotal > 0) {
        const bal = receiptBalance(r.invoiceTotal, r.paidBefore, r.amount)
        layout.totals.push({ label: 'Invoice total', value: fmt(r.invoiceTotal) })
        if (r.paidBefore) layout.totals.push({ label: 'Paid earlier', value: fmt(r.paidBefore) })
        layout.totals.push({ label: 'Paid to date', value: fmt(bal.paidToDate) })
        layout.totals.push({ label: 'Balance due', value: fmt(bal.balance), strong: true })
        if (bal.excess) layout.totals.push({ label: 'Paid in excess', value: fmt(bal.excess) })
      }
      layout.words = amountWords(r.amount, cur)
      break
    }
    case 'quote':
    case 'proforma': {
      if (doc.dueDate) meta.push([doc.kind === 'quote' ? 'Valid until' : 'Due', dateLabel(doc.dueDate)])
      parties.push(party)
      if (doc.shipTo.trim()) parties.push({ label: 'Ship to', text: doc.shipTo })
      layout.table = pricedTable(doc.items, fmt)
      pricedTotals(doc.items)
      break
    }
    case 'po': {
      if (doc.dueDate) meta.push(['Deliver by', dateLabel(doc.dueDate)])
      if (doc.paymentTerms.trim()) meta.push(['Payment terms', doc.paymentTerms.trim()])
      parties.push(party)
      parties.push({ label: 'Bill to', text: doc.billTo.trim() || [profile.name, profile.address].join('\n') })
      if (doc.shipTo.trim()) parties.push({ label: 'Ship to', text: doc.shipTo })
      layout.table = pricedTable(doc.items, fmt)
      pricedTotals(doc.items)
      break
    }
    case 'credit': {
      if (doc.refNumber.trim()) meta.push(['Against invoice', doc.refNumber.trim()])
      if (doc.refDate) meta.push(['Invoice date', dateLabel(doc.refDate)])
      parties.push(party)
      if (doc.reason.trim()) sections.push({ label: 'Reason', text: doc.reason })
      layout.table = pricedTable(doc.items, fmt)
      pricedTotals(doc.items)
      if (layout.totals.length) layout.totals[layout.totals.length - 1].label = 'Total credit'
      break
    }
    case 'challan': {
      if (doc.refNumber.trim()) meta.push(['Order / invoice', doc.refNumber.trim()])
      parties.push(party)
      if (doc.shipTo.trim()) parties.push({ label: 'Ship to', text: doc.shipTo })
      const t = challanTotals(doc.challan)
      layout.table = {
        columns: [
          { label: '#', align: 'left', weight: 0.5 },
          { label: 'Item', align: 'left', weight: 5 },
          { label: 'Qty', align: 'right', weight: 1.8 },
          { label: 'Pkgs', align: 'right', weight: 1.2 },
          { label: 'Net kg', align: 'right', weight: 1.5 },
          { label: 'Gross kg', align: 'right', weight: 1.6 },
        ],
        rows: doc.challan.map((l, i) => [
          String(i + 1),
          l.description,
          `${qty(l.quantity)}${l.unit.trim() ? ` ${l.unit.trim()}` : ''}`,
          qty(l.packages),
          qty(l.netKg),
          qty(l.grossKg),
        ]),
        footer: ['', 'Total', qty(t.quantity), qty(t.packages), qty(t.netKg), qty(t.grossKg)],
      }
      sections.push({ label: 'Received in good condition', text: '\n\nSignature and date' })
      break
    }
    case 'expense': {
      const e = doc.expense
      if (e.periodFrom || e.periodTo) meta.push(['Period', `${dateLabel(e.periodFrom)} to ${dateLabel(e.periodTo)}`])
      parties.push({ label: 'Employee', text: e.employee })
      if (doc.party.trim()) parties.push(party)
      const t = expenseTotals(e.lines, e.advance)
      layout.table = {
        columns: [
          { label: 'Date', align: 'left', weight: 1.8 },
          { label: 'Category', align: 'left', weight: 1.8 },
          { label: 'Description', align: 'left', weight: 4 },
          { label: 'Receipt', align: 'left', weight: 1.4 },
          { label: 'Amount', align: 'right', weight: 2.2 },
        ],
        rows: e.lines.map((l) => [dateLabel(l.date), l.category, l.description, l.receiptRef, fmt(l.amount)]),
      }
      layout.totals.push({ label: 'Total expenses', value: fmt(t.total) })
      if (t.advance) layout.totals.push({ label: 'Advance taken', value: `-${fmt(t.advance)}` })
      layout.totals.push({
        label: t.net >= 0 ? 'Net reimbursable' : 'To return to company',
        value: fmt(Math.abs(t.net)),
        strong: true,
      })
      if (t.byCategory.length > 1) {
        sections.push({
          label: 'By category',
          text: t.byCategory.map((c) => `${c.category}: ${fmt(c.amount)}`).join('\n'),
        })
      }
      layout.words = amountWords(Math.abs(t.net), cur)
      break
    }
    case 'timesheet': {
      parties.push(party)
      const ts = doc.timesheet
      const t = timesheetTotals(ts.entries, ts.rate)
      layout.table = {
        columns: [
          { label: 'Date', align: 'left', weight: 1.8 },
          { label: 'Task', align: 'left', weight: 5 },
          { label: 'Hours', align: 'right', weight: 1.3 },
          { label: 'Amount', align: 'right', weight: 2.2 },
        ],
        rows: ts.entries.map((e) => [dateLabel(e.date), e.task, qty(e.hours), fmt(moneyRound(e.hours * ts.rate))]),
        footer: ['', `Total at ${fmt(ts.rate)} / hour`, qty(t.hours), fmt(t.amount)],
      }
      pricedTotals([{ quantity: t.hours, rate: ts.rate }])
      break
    }
  }

  if (doc.notes.trim()) sections.push({ label: 'Notes', text: doc.notes })
  if (doc.terms.trim()) sections.push({ label: 'Terms', text: doc.terms })
  if (doc.showBank && bankText) sections.push({ label: 'Payment details', text: bankText })
  return layout
}

export function profileLines(profile: BizProfile): string[] {
  return [
    profile.address.trim(),
    profile.taxId.trim() ? `GSTIN / Tax ID: ${profile.taxId.trim()}` : '',
    [profile.phone.trim(), profile.email.trim()].filter(Boolean).join(' · '),
  ].filter(Boolean)
}
