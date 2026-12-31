import { useMemo, useState } from 'react'
import { DateField } from '../../components/DateField'
import { ToolLayout } from '../../components/ToolLayout'
import { ErrorText } from '../../components/ErrorText'
import { SendTo } from '../../components/SendTo'
import { useCopied } from '../../lib/useCopied'
import {
  bonafideLetter,
  leaveLetter,
  offerLetter,
  quotation,
  resignationLetter,
  salarySlip,
  type LetterFields,
} from '../../lib/letters'
import { amountToWords } from '../../lib/numwords'
import { useQueryMode } from '../../lib/useQueryMode'
import { parseDate, toInput } from '../../lib/dates'
import { textPagePdf } from '../../lib/textPagePdf'
import { useI18n } from '../../lib/i18n'
import { useDraft } from '../../lib/drafts'
import { dateLocale } from '../../lib/numberStyle'

const MODE_IDS = ['leave', 'resign', 'offer', 'bonafide', 'salary', 'quote'] as const
type Mode = (typeof MODE_IDS)[number]

const MODES: { value: Mode; label: string }[] = [
  { value: 'leave', label: 'Leave' },
  { value: 'resign', label: 'Resignation' },
  { value: 'offer', label: 'Offer' },
  { value: 'bonafide', label: 'Bonafide' },
  { value: 'salary', label: 'Salary slip' },
  { value: 'quote', label: 'Quotation' },
]

/** Says which tools can open the letter before it is made. */
const AS_PDF = [new File([], 'letter.pdf', { type: 'application/pdf' })]

const EMPTY: LetterFields = { sender: '', recipient: '', org: '', role: '', date: '', subject: '', body: '', extra: '' }

/** Drafts from before the date picker hold whatever was typed. */
function asDate(text: string): string {
  if (parseDate(text)) return text
  const read = new Date(text)
  return Number.isNaN(read.getTime()) ? '' : toInput(read)
}

/** The letters are in English, and a named month cannot be misread. */
function writtenDate(iso: string): string {
  return parseDate(iso)?.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'long', year: 'numeric' }) ?? ''
}

export default function LettersTool() {
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'leave')
  const [fields, setFields] = useState<LetterFields>({
    ...EMPTY,
    sender: 'A. Sharma',
    recipient: 'The Manager',
    org: 'Northwind Studio',
    role: 'Designer',
    date: toInput(new Date()),
    subject: 'casual leave',
    extra: '12 May to 14 May',
  })
  const [earnings, setEarnings] = useState('Basic 40000\nHRA 16000')
  const [deductions, setDeductions] = useState('PF 4800\nTax 2000')
  const [items, setItems] = useState('Design, 1, 12000\nPrint, 50, 40')
  useDraft('letters', { fields, earnings, deductions, items }, (saved) => {
    setFields({ ...saved.fields, date: asDate(saved.fields.date) })
    setEarnings(saved.earnings)
    setDeductions(saved.deductions)
    setItems(saved.items)
  })
  const [tax, setTax] = useState('18')
  const { copied, copy } = useCopied()
  const { language } = useI18n()
  const [sendError, setSendError] = useState(false)

  const set = (key: keyof LetterFields) => (value: string) => setFields((prev) => ({ ...prev, [key]: value }))

  const output = useMemo(() => {
    const written = { ...fields, date: writtenDate(fields.date) }
    try {
      if (mode === 'leave') return { text: leaveLetter(written), error: null }
      if (mode === 'resign') return { text: resignationLetter(written), error: null }
      if (mode === 'offer') return { text: offerLetter(written), error: null }
      if (mode === 'bonafide') return { text: bonafideLetter(written), error: null }
      if (mode === 'salary') {
        const text = salarySlip({
          ...written,
          earnings: parseMoneyLines(earnings),
          deductions: parseMoneyLines(deductions),
        })
        const net = sumLines(earnings) - sumLines(deductions)
        return { text: `${text}\n\n${amountToWords(net, { chequeStyle: true })}`, error: null }
      }
      const parsed = parseItems(items)
      return { text: quotation({ ...written, items: parsed, taxPct: Number(tax) || 0 }), error: null }
    } catch (err) {
      return { text: '', error: err instanceof Error ? err.message : 'Could not build that letter.' }
    }
  }, [mode, fields, earnings, deductions, items, tax])

  const columns = mode === 'salary' || mode === 'quote'
  const asPdf = async () => {
    try {
      const blob = await textPagePdf(output.text, { title: MODES.find(({ value }) => value === mode)!.label, columns })
      setSendError(false)
      return [new File([blob], `${mode}-letter.pdf`, { type: 'application/pdf' })]
    } catch {
      setSendError(true)
      return null
    }
  }

  return (
    <ToolLayout
      title="Letter templates"
      lede="Leave, resignation, offer, bonafide, a salary slip, and a quotation. Edit the draft, then copy or print it."
    >
      <section className="panel no-print" aria-label="Letter details">
        <label className="field">
          <span>Letter</span>
          <select className="text-input" value={mode} onChange={(event) => setMode(event.target.value as Mode)}>
            {MODES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <div className="ltr-fields">
          <Field label="Your name" value={fields.sender} onChange={set('sender')} />
          <Field label="Recipient" value={fields.recipient} onChange={set('recipient')} />
          <Field label="Organisation" value={fields.org} onChange={set('org')} />
          <Field label="Role" value={fields.role} onChange={set('role')} />
          <label className="field">
            <span>Date</span>
            <DateField value={fields.date} onChange={set('date')} />
          </label>
          <Field
            label={mode === 'offer' ? 'Pay' : 'Subject or reason'}
            value={fields.subject}
            onChange={set('subject')}
          />
          <Field label={mode === 'salary' ? 'Month' : 'Dates or extra'} value={fields.extra} onChange={set('extra')} />
          {mode === 'quote' ? <Field label="Tax %" value={tax} onChange={setTax} /> : null}
        </div>
        {mode === 'salary' ? (
          <div className="grid-2">
            <Area label="Earnings — name and amount" value={earnings} onChange={setEarnings} />
            <Area label="Deductions — name and amount" value={deductions} onChange={setDeductions} />
          </div>
        ) : null}
        {mode === 'quote' ? <Area label="Items — name, qty, rate" value={items} onChange={setItems} /> : null}
        {mode !== 'salary' && mode !== 'quote' ? (
          <Area label="A sentence of your own" value={fields.body} onChange={set('body')} rows={3} />
        ) : mode === 'quote' ? (
          <Area label="Note" value={fields.body} onChange={set('body')} rows={3} />
        ) : null}
      </section>
      {output.error ? (
        <ErrorText>{output.error}</ErrorText>
      ) : (
        <section className="ltr-preview" aria-label="Letter preview">
          <div className="row no-print">
            <button type="button" className="btn btn-primary" onClick={() => void copy(output.text)}>
              {copied ? 'Copied' : 'Copy text'}
            </button>
            <button type="button" className="btn" onClick={() => window.print()}>
              Print
            </button>
          </div>
          <div className="ltr-paper-wrap">
            <pre className={`ltr-paper print-root${columns ? ' ltr-paper-mono' : ''}`}>{output.text}</pre>
          </div>
          {sendError ? (
            <ErrorText>
              {language === 'hi' ? 'इस पत्र की PDF नहीं बन सकी।' : 'This letter could not be made into a PDF.'}
            </ErrorText>
          ) : null}
          <div className="no-print">
            <SendTo from="letters" files={AS_PDF} prepare={asPdf} />
          </div>
        </section>
      )}
    </ToolLayout>
  )
}

function parseMoneyLines(input: string): { label: string; amount: number }[] {
  return input
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = /^(.*?)(-?\d[\d,]*(?:\.\d+)?)$/.exec(line)
      if (!match) throw new Error(`“${line}” needs a name and an amount.`)
      return { label: match[1].trim() || 'Item', amount: Number(match[2].replace(/,/g, '')) }
    })
}

function sumLines(input: string): number {
  return parseMoneyLines(input).reduce((total, line) => total + line.amount, 0)
}

function parseItems(input: string): { name: string; qty: number; rate: number }[] {
  const items = input
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(',').map((part) => part.trim())
      if (parts.length < 3) throw new Error(`“${line}” needs a name, a quantity, and a rate.`)
      const qty = Number(parts[1])
      const rate = Number(parts[2])
      if (!Number.isFinite(qty) || !Number.isFinite(rate))
        throw new Error(`“${line}” has a quantity or rate that is not a number.`)
      return { name: parts[0], qty, rate }
    })
  if (!items.length) throw new Error('Add at least one item.')
  return items
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input className="text-input" value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

function Area({
  label,
  value,
  onChange,
  rows = 5,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  rows?: number
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <textarea className="text-input" rows={rows} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}
