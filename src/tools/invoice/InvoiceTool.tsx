import { useEffect, useMemo, useState } from 'react'
import { DateField } from '../../components/DateField'
import { ToolLayout } from '../../components/ToolLayout'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { downloadNamed } from '../../lib/download'
import { getPref, setPref } from '../../lib/db'
import { useRemoval } from '../../lib/useRemoval'
import { emptyInvoice, invoicePdf, itemId, money, totalsOf, type Invoice } from '../../lib/invoice'
import { saveSymbol, startSymbol } from '../../lib/currency'
import { useI18n } from '../../lib/i18n'
import { useDraft } from '../../lib/drafts'
import { useUnsavedWork } from '../../lib/unsaved'

const STORE_KEY = 'invoice-draft'

export default function InvoiceTool() {
  const [invoice, setInvoice] = useState<Invoice>(() => emptyInvoice(startSymbol()))
  /** The invoice as it was last saved, loaded or started. Anything else would be lost with the page. */
  const [kept, setKept] = useState(invoice)
  const [saved, setSaved] = useState(false)
  const open = (next: Invoice) => {
    setInvoice(next)
    setKept(next)
  }
  useEffect(() => {
    void getPref<Invoice | null>(STORE_KEY, null).then((stored) => {
      if (stored && Array.isArray(stored.items)) open({ ...emptyInvoice(), ...stored })
    })
  }, [])
  const unsaved = invoice === kept ? null : invoice
  useUnsavedWork(unsaved)
  // iPhones do not ask before a tab closes.
  useDraft('invoice', unsaved, (typed) => setInvoice(typed ?? kept))
  const [error, setError] = useState<string | null>(null)
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)

  const takeOut = useRemoval()
  /** Swaps the whole invoice, and can bring back what was typed. */
  const swap = (next: Invoice, label: string) => {
    takeOut(invoice, setInvoice, next, { label, restore: () => setKept(kept) })
    setKept(next)
  }

  const totals = useMemo(() => totalsOf(invoice), [invoice])
  const set = <K extends keyof Invoice>(key: K, value: Invoice[K]) =>
    setInvoice((current) => ({ ...current, [key]: value }))

  const setItem = (id: string, patch: Partial<Invoice['items'][number]>) =>
    setInvoice((current) => ({
      ...current,
      items: current.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }))

  const download = async () => {
    try {
      const blob = await invoicePdf(invoice)
      void downloadNamed(blob, `${invoice.number || 'invoice'}.pdf`)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build the PDF.')
    }
  }

  return (
    <ToolLayout
      title={L('Invoice', 'इनवॉइस')}
      lede={L(
        'Fill in the lines, get a clean PDF. The draft is saved in this browser.',
        'पंक्तियाँ भरें, पीडीएफ पाएँ। मसौदा इसी ब्राउज़र में रहता है।',
      )}
    >
      <div className="split">
        <label className="field">
          <span>{L('Title', 'शीर्षक')}</span>
          <input className="text-input" value={invoice.title} onChange={(e) => set('title', e.target.value)} />
        </label>
        <label className="field">
          <span>{L('Invoice number', 'इनवॉइस संख्या')}</span>
          <input className="text-input" value={invoice.number} onChange={(e) => set('number', e.target.value)} />
        </label>
      </div>

      <div className="split">
        <div className="field">
          <span id="invoice-date">{L('Date', 'तारीख')}</span>
          <DateField labelId="invoice-date" value={invoice.date} onChange={(value) => set('date', value)} />
        </div>
        <div className="field">
          <span id="invoice-due">{L('Due date', 'देय तारीख')}</span>
          <DateField labelId="invoice-due" value={invoice.dueDate} onChange={(value) => set('dueDate', value)} />
        </div>
      </div>

      <div className="split">
        <label className="field">
          <span>{L('From', 'भेजने वाला')}</span>
          <textarea
            className="text-input"
            rows={4}
            value={invoice.from}
            onChange={(e) => set('from', e.target.value)}
          />
        </label>
        <label className="field">
          <span>{L('Bill to', 'बिल प्राप्तकर्ता')}</span>
          <textarea
            className="text-input"
            rows={4}
            value={invoice.billTo}
            onChange={(e) => set('billTo', e.target.value)}
          />
        </label>
      </div>

      <p className="field-label" style={{ marginTop: '1rem' }}>
        {L('Line items', 'मदें')}
      </p>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>{L('Description', 'विवरण')}</th>
              <th style={{ width: '6rem' }}>{L('Qty', 'मात्रा')}</th>
              <th style={{ width: '8rem' }}>{L('Rate', 'दर')}</th>
              <th style={{ width: '8rem' }}>{L('Amount', 'राशि')}</th>
              <th>
                <span className="visually-hidden">{L('Remove', 'हटाएँ')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {invoice.items.map((item, row) => (
              <tr key={item.id}>
                <td>
                  <input
                    className="grid-input"
                    aria-label={L(`Description, line ${row + 1}`, `विवरण, पंक्ति ${row + 1}`)}
                    value={item.description}
                    onChange={(e) => setItem(item.id, { description: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    className="grid-input"
                    type="number"
                    aria-label={L(`Quantity, line ${row + 1}`, `मात्रा, पंक्ति ${row + 1}`)}
                    min={0}
                    step="any"
                    value={item.quantity}
                    onChange={(e) => setItem(item.id, { quantity: Number(e.target.value) || 0 })}
                  />
                </td>
                <td>
                  <input
                    className="grid-input"
                    type="number"
                    aria-label={L(`Rate, line ${row + 1}`, `दर, पंक्ति ${row + 1}`)}
                    min={0}
                    step="any"
                    value={item.rate}
                    onChange={(e) => setItem(item.id, { rate: Number(e.target.value) || 0 })}
                  />
                </td>
                <td className="mono-val">{money(item.quantity * item.rate, invoice.currency)}</td>
                <td>
                  <button
                    type="button"
                    className="btn-ghost"
                    aria-label={L(`Remove line ${row + 1}`, `पंक्ति ${row + 1} हटाएँ`)}
                    title={L(`Remove line ${row + 1}`, `पंक्ति ${row + 1} हटाएँ`)}
                    onClick={() =>
                      takeOut(
                        invoice.items,
                        (change) => setInvoice((current) => ({ ...current, items: change(current.items) })),
                        invoice.items.filter((i) => i.id !== item.id),
                        { name: item.description || L(`line ${row + 1}`, `पंक्ति ${row + 1}`) },
                      )
                    }
                  >
                    <span aria-hidden="true">✕</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="row">
        <button
          type="button"
          className="btn"
          onClick={() => set('items', [...invoice.items, { id: itemId(), description: '', quantity: 1, rate: 0 }])}
        >
          {L('Add line', 'पंक्ति जोड़ें')}
        </button>
      </div>

      <div className="split">
        <label className="field">
          <span>{L('Currency symbol', 'मुद्रा चिह्न')}</span>
          <input
            className="text-input"
            value={invoice.currency}
            onChange={(e) => {
              set('currency', e.target.value)
              saveSymbol(e.target.value)
            }}
          />
        </label>
        <label className="field">
          <span>{L('Discount %', 'छूट %')}</span>
          <input
            className="text-input"
            type="number"
            min={0}
            max={100}
            value={invoice.discount}
            onChange={(e) => set('discount', Number(e.target.value) || 0)}
          />
        </label>
      </div>

      <div className="split">
        <label className="field">
          <span>{L('Tax label', 'कर का नाम')}</span>
          <input className="text-input" value={invoice.taxLabel} onChange={(e) => set('taxLabel', e.target.value)} />
        </label>
        <label className="field">
          <span>{L('Tax %', 'कर %')}</span>
          <input
            className="text-input"
            type="number"
            min={0}
            max={100}
            step="any"
            value={invoice.taxPercent}
            onChange={(e) => set('taxPercent', Number(e.target.value) || 0)}
          />
        </label>
      </div>

      <label className="field">
        <span>{L('Notes', 'टिप्पणी')}</span>
        <textarea
          className="text-input"
          rows={3}
          value={invoice.notes}
          onChange={(e) => set('notes', e.target.value)}
        />
      </label>

      <div className="pill-row">
        <span className="pill">
          {L('Subtotal', 'उप-योग')} {money(totals.subtotal, invoice.currency)}
        </span>
        {totals.discount ? (
          <span className="pill">
            {L('Discount', 'छूट')} −{money(totals.discount, invoice.currency)}
          </span>
        ) : null}
        {totals.tax ? (
          <span className="pill">
            {invoice.taxLabel} {money(totals.tax, invoice.currency)}
          </span>
        ) : null}
        <span className="pill">
          {L('Total', 'कुल')} {money(totals.total, invoice.currency)}
        </span>
      </div>

      {error ? <ErrorText>{error}</ErrorText> : null}
      {invoice.currency && !/^[\u0020-\u00ff]*$/.test(invoice.currency) ? (
        <p className="hint">
          The PDF fonts only cover Latin-1, so “{invoice.currency}” is written out in the PDF (for example ₹ becomes
          “Rs.”).
        </p>
      ) : null}

      <div className="row" style={{ marginTop: '1rem', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary" onClick={() => void download()}>
          {L('Download PDF', 'पीडीएफ डाउनलोड')}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            void setPref(STORE_KEY, invoice).then(() => {
              setKept(invoice)
              setSaved(true)
              window.setTimeout(() => setSaved(false), 1500)
            })
          }}
        >
          {saved ? L('Saved', 'सहेजा गया') : L('Save draft', 'मसौदा सहेजें')}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            void getPref<Invoice | null>(STORE_KEY, null).then((stored) => {
              if (stored) swap({ ...emptyInvoice(), ...stored }, L('Draft opened', 'मसौदा खोला गया'))
            })
          }}
        >
          {L('Load draft', 'मसौदा खोलें')}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => swap(emptyInvoice(startSymbol()), L('Invoice cleared', 'इनवॉइस ख़ाली किया गया'))}
        >
          {L('Reset', 'रीसेट')}
        </button>
      </div>

      <SendTo from="invoice" text={`${invoice.number} — ${money(totals.total, invoice.currency)}`} />
    </ToolLayout>
  )
}
