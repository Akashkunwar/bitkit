import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { DateField } from '../../components/DateField'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { SendTo } from '../../components/SendTo'
import { downloadNamed } from '../../lib/download'
import { getPref, setPref } from '../../lib/db'
import { useCurrency } from '../../lib/currency'
import {
  BIZ_CURRENCIES,
  EXPENSE_CATEGORIES,
  KIND_ORDER,
  KINDS,
  PAYMENT_MODES,
  counterAfter,
  currencyOf,
  defaultCounters,
  docLayout,
  docTotals,
  emptyDoc,
  emptyProfile,
  formatAmount,
  formatDocNumber,
  isoDay,
  itemId,
  receiptBalance,
  timesheetToItems,
  timesheetTotals,
  type BizDoc,
  type BizItem,
  type BizProfile,
  type ChallanLine,
  type Counter,
  type DocKind,
  type ExpenseLine,
  type PaymentMode,
  type TaxMode,
  type TimeEntry,
} from '../../lib/bizDocs'
import { bizDocPdf } from '../../lib/bizDocsPdf'
import { useQueryMode } from '../../lib/useQueryMode'
import { useRemoval } from '../../lib/useRemoval'
import { BizPaper } from './BizPaper'
import { RowEditor } from './RowEditor'

const KEYS = {
  profile: 'bizdocs-profile',
  counters: 'bizdocs-counters',
  drafts: 'bizdocs-drafts',
  kind: 'bizdocs-kind',
}

type Drafts = Partial<Record<DocKind, BizDoc>>

const TAX_MODES: { value: TaxMode; label: string }[] = [
  { value: 'gst', label: 'CGST + SGST' },
  { value: 'igst', label: 'IGST' },
  { value: 'other', label: 'Other tax' },
  { value: 'none', label: 'No tax' },
]

function Text({
  label,
  value,
  onChange,
  type = 'text',
  rows,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  type?: 'text' | 'date' | 'email' | 'tel'
  rows?: number
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {rows ? (
        <textarea className="text-input" rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : type === 'date' ? (
        <DateField value={value} onChange={onChange} />
      ) : (
        <input className="text-input" type={type} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  )
}

function Num({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        className="text-input"
        type="number"
        step="any"
        min={0}
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
      />
    </label>
  )
}

function Grid({ children }: { children: ReactNode }) {
  return <div className="bzd-fields">{children}</div>
}

/** Reads an image file into a small PNG data URL so the logo stays light in storage and in the PDF. */
async function logoDataUrl(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.min(1, 360 / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('This browser cannot draw images.')
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Says which tools can open the document before it is made. */
const AS_PDF = [new File([], 'document.pdf', { type: 'application/pdf' })]

const CURRENCY_CODES = BIZ_CURRENCIES.map((entry) => entry.code)

export default function BizDocsTool() {
  const takeOut = useRemoval()
  const [kind, setKind] = useQueryMode<DocKind>(KIND_ORDER, 'receipt')
  const [profile, setProfile] = useState<BizProfile>(() => emptyProfile())
  const [counters, setCounters] = useState<Record<DocKind, Counter>>(() => defaultCounters())
  const [drafts, setDrafts] = useState<Drafts>({})
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const currency = useCurrency(CURRENCY_CODES)
  const [groupByTask, setGroupByTask] = useState(true)

  useEffect(() => {
    let alive = true
    void Promise.all([
      getPref<BizProfile | null>(KEYS.profile, null),
      getPref<Record<DocKind, Counter> | null>(KEYS.counters, null),
      getPref<Drafts | null>(KEYS.drafts, null),
      getPref<DocKind | null>(KEYS.kind, null),
    ])
      .then(([p, c, d, k]) => {
        if (!alive) return
        if (p) setProfile({ ...emptyProfile(), ...p })
        if (c) setCounters({ ...defaultCounters(), ...c })
        if (d) {
          const clean: Drafts = {}
          for (const key of KIND_ORDER) {
            const draft = d[key]
            if (draft && Array.isArray(draft.items)) clean[key] = { ...emptyDoc(key, draft.number), ...draft }
          }
          setDrafts(clean)
        }
        // A link that names a document wins over the one that was open last.
        if (k && k in KINDS && !new URLSearchParams(window.location.search).has('mode')) setKind(k)
      })
      .finally(() => {
        if (alive) setLoaded(true)
      })
    return () => {
      alive = false
    }
  }, [setKind])

  // Autosave, debounced, once the stored state has been read.
  useEffect(() => {
    if (!loaded) return
    const id = window.setTimeout(() => {
      void setPref(KEYS.profile, profile)
      void setPref(KEYS.counters, counters)
      void setPref(KEYS.drafts, drafts)
      void setPref(KEYS.kind, kind)
    }, 400)
    return () => window.clearTimeout(id)
  }, [loaded, profile, counters, drafts, kind])

  const doc = drafts[kind] ?? emptyDoc(kind, formatDocNumber(counters[kind]), currency.code)
  const cur = currencyOf(doc.currency)
  const fmt = (n: number) => formatAmount(n, cur)
  const update = (patch: Partial<BizDoc>) => setDrafts((all) => ({ ...all, [kind]: { ...doc, ...patch } }))
  const setP = (patch: Partial<BizProfile>) => setProfile((p) => ({ ...p, ...patch }))
  const counter = counters[kind]

  const layout = useMemo(() => docLayout(doc, profile), [doc, profile])
  const priced = kind === 'quote' || kind === 'po' || kind === 'proforma' || kind === 'credit'
  const taxed = priced || kind === 'timesheet'
  const totals = useMemo(() => docTotals(doc.items, doc.tax), [doc.items, doc.tax])
  const fileInput = useRef<HTMLInputElement>(null)

  const issue = () => setCounters((all) => ({ ...all, [kind]: counterAfter(all[kind], doc.number) }))

  const makePdf = async (): Promise<File | null> => {
    try {
      const blob = await bizDocPdf(docLayout(doc, profile, true), profile)
      issue()
      setError(null)
      return new File([blob], `${(doc.number || kind).replace(/[\\/:*?"<>|]+/g, '-')}.pdf`, { type: 'application/pdf' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build the PDF.')
      return null
    }
  }

  const download = async () => {
    const file = await makePdf()
    if (file) void downloadNamed(file, file.name)
  }

  const prepareToSend = async () => {
    const file = await makePdf()
    return file && [file]
  }

  const fresh = () => {
    const next = emptyDoc(kind, formatDocNumber(counters[kind]))
    setDrafts((all) => ({
      ...all,
      [kind]: { ...next, currency: doc.currency, tax: doc.tax, terms: doc.terms || next.terms, showBank: doc.showBank },
    }))
    setStatus(`Started ${next.number}.`)
  }

  const billHours = () => {
    const items = timesheetToItems(doc.timesheet.entries, doc.timesheet.rate, groupByTask)
    if (!items.length) {
      setError('Add some hours first.')
      return
    }
    const base = drafts.proforma ?? emptyDoc('proforma', formatDocNumber(counters.proforma), currency.code)
    setDrafts((all) => ({
      ...all,
      proforma: { ...base, items, party: doc.party, currency: doc.currency, tax: doc.tax },
    }))
    setKind('proforma')
    setError(null)
    setStatus('The hours are now line items on the proforma invoice.')
  }

  const itemCols = [
    { key: 'description' as const, label: 'Description', width: '14rem' },
    { key: 'hsn' as const, label: 'HSN/SAC', width: '6rem' },
    { key: 'quantity' as const, label: 'Qty', type: 'number' as const, width: '5rem' },
    { key: 'unit' as const, label: 'Unit', width: '5rem', options: ['pcs', 'nos', 'kg', 'box', 'hr', 'day', 'job'] },
    { key: 'rate' as const, label: 'Rate', type: 'number' as const, width: '7rem' },
  ]

  return (
    <ToolLayout
      title="Business documents"
      lede="Receipts, quotes, purchase orders, credit notes, and packing slips as PDF."
    >
      <div className="no-print bzd-controls">
        <label className="field">
          <span>Document</span>
          <select className="text-input" value={kind} onChange={(e) => setKind(e.target.value as DocKind)}>
            {KIND_ORDER.map((k) => (
              <option key={k} value={k}>
                {KINDS[k].label}
              </option>
            ))}
          </select>
        </label>

        <details className="panel bzd-profile">
          <summary>Your business profile</summary>
          <p className="hint">Saved in this browser and reused on every document type.</p>
          <Grid>
            <Text label="Business name" value={profile.name} onChange={(v) => setP({ name: v })} />
            <Text label="GSTIN / tax ID" value={profile.taxId} onChange={(v) => setP({ taxId: v })} />
            <Text label="Phone" type="tel" value={profile.phone} onChange={(v) => setP({ phone: v })} />
            <Text label="Email" type="email" value={profile.email} onChange={(v) => setP({ email: v })} />
          </Grid>
          <Text label="Address" rows={2} value={profile.address} onChange={(v) => setP({ address: v })} />
          <Grid>
            <Text label="Bank details" rows={3} value={profile.bank} onChange={(v) => setP({ bank: v })} />
            <Text label="UPI ID" value={profile.upi} onChange={(v) => setP({ upi: v })} />
          </Grid>
          <div className="row">
            <input
              ref={fileInput}
              id="bzd-logo"
              hidden
              type="file"
              aria-label="Logo"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                logoDataUrl(file)
                  .then((logo) => setP({ logo }))
                  .catch(() => setError('That image could not be read. Try a PNG or JPEG.'))
              }}
            />
            <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
              {profile.logo ? 'Change logo' : 'Add logo'}
            </button>
            {profile.logo ? (
              <>
                <img className="bzd-logo-thumb" src={profile.logo} alt="Current logo" />
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    takeOut(profile.logo, (change) => setProfile((p) => ({ ...p, logo: change(p.logo) })), '')
                  }
                >
                  Remove logo
                </button>
              </>
            ) : null}
          </div>
        </details>

        <h2 className="bzd-h">{KINDS[kind].label}</h2>
        <Grid>
          <Text label="Title" value={doc.title} onChange={(v) => update({ title: v })} />
          <Text label="Number" value={doc.number} onChange={(v) => update({ number: v })} />
          <Text label="Date" type="date" value={doc.date} onChange={(v) => update({ date: v })} />
          <label className="field">
            <span>Currency</span>
            <select
              className="text-input"
              value={doc.currency}
              onChange={(e) => {
                currency.set(e.target.value)
                update({ currency: e.target.value })
              }}
            >
              {BIZ_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.symbol.trim()} {c.code}
                </option>
              ))}
            </select>
          </label>
        </Grid>
        <div className="row bzd-numbering">
          <label className="field">
            <span>Number prefix</span>
            <input
              className="text-input"
              value={counter.prefix}
              onChange={(e) => setCounters((all) => ({ ...all, [kind]: { ...all[kind], prefix: e.target.value } }))}
            />
          </label>
          <label className="field">
            <span>Next number</span>
            <input
              className="text-input"
              type="number"
              min={1}
              value={counter.next}
              onChange={(e) =>
                setCounters((all) => ({
                  ...all,
                  [kind]: { ...all[kind], next: Math.max(1, Math.floor(Number(e.target.value) || 1)) },
                }))
              }
            />
          </label>
          <button type="button" className="btn" onClick={() => update({ number: formatDocNumber(counter) })}>
            Use {formatDocNumber(counter)}
          </button>
        </div>
        <p className="hint">The counter moves on when you download or print a document that uses it.</p>

        {kind === 'expense' ? (
          <>
            <Grid>
              <Text
                label="Employee"
                value={doc.expense.employee}
                onChange={(v) => update({ expense: { ...doc.expense, employee: v } })}
              />
              <Text
                label="Period from"
                type="date"
                value={doc.expense.periodFrom}
                onChange={(v) => update({ expense: { ...doc.expense, periodFrom: v } })}
              />
              <Text
                label="Period to"
                type="date"
                value={doc.expense.periodTo}
                onChange={(v) => update({ expense: { ...doc.expense, periodTo: v } })}
              />
              <Num
                label="Advance taken"
                value={doc.expense.advance}
                onChange={(v) => update({ expense: { ...doc.expense, advance: v } })}
              />
            </Grid>
            <Text label="Approver (optional)" rows={2} value={doc.party} onChange={(v) => update({ party: v })} />
          </>
        ) : (
          <Grid>
            <Text label={KINDS[kind].party} rows={3} value={doc.party} onChange={(v) => update({ party: v })} />
            {kind === 'po' ? (
              <Text
                label="Bill to (blank uses your profile)"
                rows={3}
                value={doc.billTo}
                onChange={(v) => update({ billTo: v })}
              />
            ) : null}
            {kind === 'po' || kind === 'quote' || kind === 'proforma' || kind === 'challan' ? (
              <Text label="Ship to (optional)" rows={3} value={doc.shipTo} onChange={(v) => update({ shipTo: v })} />
            ) : null}
          </Grid>
        )}

        {kind === 'quote' ? (
          <Grid>
            <Text label="Valid until" type="date" value={doc.dueDate} onChange={(v) => update({ dueDate: v })} />
          </Grid>
        ) : null}
        {kind === 'proforma' ? (
          <Grid>
            <Text label="Due date" type="date" value={doc.dueDate} onChange={(v) => update({ dueDate: v })} />
          </Grid>
        ) : null}
        {kind === 'po' ? (
          <Grid>
            <Text label="Delivery date" type="date" value={doc.dueDate} onChange={(v) => update({ dueDate: v })} />
            <Text label="Payment terms" value={doc.paymentTerms} onChange={(v) => update({ paymentTerms: v })} />
          </Grid>
        ) : null}
        {kind === 'credit' ? (
          <Grid>
            <Text label="Against invoice no." value={doc.refNumber} onChange={(v) => update({ refNumber: v })} />
            <Text label="Invoice date" type="date" value={doc.refDate} onChange={(v) => update({ refDate: v })} />
            <Text label="Reason" value={doc.reason} onChange={(v) => update({ reason: v })} />
          </Grid>
        ) : null}
        {kind === 'challan' ? (
          <Grid>
            <Text
              label="Order or invoice no. (optional)"
              value={doc.refNumber}
              onChange={(v) => update({ refNumber: v })}
            />
          </Grid>
        ) : null}

        {kind === 'receipt' ? (
          <>
            <Grid>
              <Num
                label="Amount received"
                value={doc.receipt.amount}
                onChange={(v) => update({ receipt: { ...doc.receipt, amount: v } })}
              />
              <label className="field">
                <span>Paid by</span>
                <select
                  className="text-input"
                  value={doc.receipt.mode}
                  onChange={(e) => update({ receipt: { ...doc.receipt, mode: e.target.value as PaymentMode } })}
                >
                  {PAYMENT_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
              {doc.receipt.mode !== 'cash' ? (
                <Text
                  label={PAYMENT_MODES.find((m) => m.value === doc.receipt.mode)?.ref ?? 'Reference'}
                  value={doc.receipt.modeRef}
                  onChange={(v) => update({ receipt: { ...doc.receipt, modeRef: v } })}
                />
              ) : null}
              <Text label="Against invoice no." value={doc.refNumber} onChange={(v) => update({ refNumber: v })} />
              <Num
                label="Invoice total (optional)"
                value={doc.receipt.invoiceTotal}
                onChange={(v) => update({ receipt: { ...doc.receipt, invoiceTotal: v } })}
              />
              <Num
                label="Paid earlier"
                value={doc.receipt.paidBefore}
                onChange={(v) => update({ receipt: { ...doc.receipt, paidBefore: v } })}
              />
            </Grid>
            {doc.receipt.invoiceTotal > 0 ? (
              <div className="pill-row">
                <span className="pill">
                  Balance due{' '}
                  {fmt(receiptBalance(doc.receipt.invoiceTotal, doc.receipt.paidBefore, doc.receipt.amount).balance)}
                </span>
              </div>
            ) : null}
          </>
        ) : null}

        {priced ? (
          <RowEditor<BizItem>
            caption="Line items"
            rows={doc.items}
            cols={itemCols}
            onChange={(items) => update({ items })}
            make={() => ({ id: itemId(), description: '', hsn: '', quantity: 1, unit: 'pcs', rate: 0 })}
            addLabel="Add line"
          />
        ) : null}

        {kind === 'challan' ? (
          <RowEditor<ChallanLine>
            caption="Items (no prices)"
            rows={doc.challan}
            cols={[
              { key: 'description', label: 'Item', width: '14rem' },
              { key: 'quantity', label: 'Qty', type: 'number', width: '5rem' },
              { key: 'unit', label: 'Unit', width: '5rem', options: ['pcs', 'nos', 'kg', 'box', 'carton', 'set'] },
              { key: 'packages', label: 'Packages', type: 'number', width: '5rem' },
              { key: 'netKg', label: 'Net kg', type: 'number', width: '5rem' },
              { key: 'grossKg', label: 'Gross kg', type: 'number', width: '5rem' },
            ]}
            onChange={(challan) => update({ challan })}
            make={() => ({
              id: itemId(),
              description: '',
              quantity: 1,
              unit: 'pcs',
              packages: 1,
              netKg: 0,
              grossKg: 0,
            })}
            addLabel="Add item"
          />
        ) : null}

        {kind === 'expense' ? (
          <RowEditor<ExpenseLine>
            caption="Expenses"
            rows={doc.expense.lines}
            cols={[
              { key: 'date', label: 'Date', type: 'date', width: '9rem' },
              { key: 'category', label: 'Category', width: '8rem', options: EXPENSE_CATEGORIES },
              { key: 'description', label: 'Description', width: '12rem' },
              { key: 'amount', label: 'Amount', type: 'number', width: '7rem' },
              { key: 'receiptRef', label: 'Receipt ref', width: '6rem' },
            ]}
            onChange={(lines) => update({ expense: { ...doc.expense, lines } })}
            make={() => ({
              id: itemId(),
              date: isoDay(),
              category: 'Travel',
              description: '',
              amount: 0,
              receiptRef: '',
            })}
            addLabel="Add expense"
          />
        ) : null}

        {kind === 'timesheet' ? (
          <>
            <Grid>
              <Num
                label="Hourly rate"
                value={doc.timesheet.rate}
                onChange={(v) => update({ timesheet: { ...doc.timesheet, rate: v } })}
              />
            </Grid>
            <RowEditor<TimeEntry>
              caption="Hours"
              rows={doc.timesheet.entries}
              cols={[
                { key: 'date', label: 'Date', type: 'date', width: '9rem' },
                { key: 'task', label: 'Task', width: '14rem' },
                { key: 'hours', label: 'Hours', type: 'number', width: '5rem' },
              ]}
              onChange={(entries) => update({ timesheet: { ...doc.timesheet, entries } })}
              make={() => ({ id: itemId(), date: isoDay(), task: '', hours: 1 })}
              addLabel="Add entry"
            />
            <div className="pill-row">
              <span className="pill">
                {timesheetTotals(doc.timesheet.entries, doc.timesheet.rate).hours} hours ·{' '}
                {fmt(timesheetTotals(doc.timesheet.entries, doc.timesheet.rate).amount)}
              </span>
            </div>
            <div className="row">
              <label className="row">
                <input type="checkbox" checked={groupByTask} onChange={(e) => setGroupByTask(e.target.checked)} />
                One line per task
              </label>
              <button type="button" className="btn" onClick={billHours}>
                Bill as proforma invoice
              </button>
            </div>
          </>
        ) : null}

        {taxed ? (
          <>
            <Grid>
              <label className="field">
                <span>Tax</span>
                <select
                  className="text-input"
                  value={doc.tax.mode}
                  onChange={(e) => update({ tax: { ...doc.tax, mode: e.target.value as TaxMode } })}
                >
                  {TAX_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
              {doc.tax.mode !== 'none' ? (
                <Num
                  label="Tax rate %"
                  value={doc.tax.percent}
                  onChange={(v) => update({ tax: { ...doc.tax, percent: v } })}
                />
              ) : null}
              {doc.tax.mode === 'other' ? (
                <Text
                  label="Tax name"
                  value={doc.tax.label}
                  onChange={(v) => update({ tax: { ...doc.tax, label: v } })}
                />
              ) : null}
              <Num
                label="Discount %"
                value={doc.tax.discountPct}
                onChange={(v) => update({ tax: { ...doc.tax, discountPct: v } })}
              />
            </Grid>
            {doc.tax.mode !== 'none' ? (
              <Segmented
                label="Rates are"
                value={doc.tax.inclusive ? 'in' : 'ex'}
                options={[
                  { value: 'ex', label: 'Before tax' },
                  { value: 'in', label: 'Tax included' },
                ]}
                onChange={(v) => update({ tax: { ...doc.tax, inclusive: v === 'in' } })}
              />
            ) : null}
            <p className="hint">CGST + SGST is for a sale within your state; IGST is for a sale to another state.</p>
            {priced ? (
              <div className="pill-row">
                <span className="pill">Taxable {fmt(totals.taxable)}</span>
                {totals.tax ? <span className="pill">Tax {fmt(totals.tax)}</span> : null}
                <span className="pill">
                  <strong>Total {fmt(totals.total)}</strong>
                </span>
              </div>
            ) : null}
          </>
        ) : null}

        <Grid>
          <Text label="Notes" rows={2} value={doc.notes} onChange={(v) => update({ notes: v })} />
          {kind === 'quote' || kind === 'proforma' || kind === 'po' ? (
            <Text label="Terms" rows={2} value={doc.terms} onChange={(v) => update({ terms: v })} />
          ) : null}
        </Grid>
        {kind !== 'challan' && kind !== 'expense' ? (
          <label className="row">
            <input type="checkbox" checked={doc.showBank} onChange={(e) => update({ showBank: e.target.checked })} />
            Print bank and UPI details
          </label>
        ) : null}

        {error ? <ErrorText>{error}</ErrorText> : null}
        {status ? (
          <p className="status-ok" role="status">
            {status}
          </p>
        ) : null}
        {cur.symbol !== cur.pdfSymbol ? (
          <p className="hint">
            The PDF fonts only cover Latin-1, so {cur.symbol.trim()} is written as “{cur.pdfSymbol.trim()}” in the PDF.
            Print keeps the symbol.
          </p>
        ) : null}

        <div className="row bzd-actions">
          <button type="button" className="btn btn-primary" onClick={() => void download()}>
            Download PDF
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              issue()
              window.print()
            }}
          >
            Print
          </button>
          <button type="button" className="btn" onClick={fresh}>
            New {KINDS[kind].label.split(' / ')[0].toLowerCase()}
          </button>
        </div>
        <SendTo from="bizdocs" files={AS_PDF} prepare={prepareToSend} />
        <p className="hint">Drafts, numbering and your profile are saved in this browser only.</p>
        <h2 className="bzd-h">Preview</h2>
      </div>

      <BizPaper layout={layout} profile={profile} />
    </ToolLayout>
  )
}
