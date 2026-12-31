import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { SendTo } from '../../components/SendTo'
import { useCopied } from '../../lib/useCopied'
import { agreementText, billOfSale, businessCardSvg, resumeText, signatureHtml } from '../../lib/stationery'
import { useI18n } from '../../lib/i18n'
import { textPagePdf } from '../../lib/textPagePdf'
import { downloadNamed } from '../../lib/download'
import { useQueryMode } from '../../lib/useQueryMode'
import { useDraft } from '../../lib/drafts'

const MODE_IDS = ['resume', 'signature', 'card', 'bill', 'agreement'] as const
type Mode = (typeof MODE_IDS)[number]

export default function StationeryTool() {
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'resume')
  const [name, setName] = useState('')
  const [title, setTitle] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [company, setCompany] = useState('')
  const [website, setWebsite] = useState('')
  const [summary, setSummary] = useState('')
  const [experience, setExperience] = useState('')
  const [education, setEducation] = useState('')
  const [seller, setSeller] = useState('')
  const [buyer, setBuyer] = useState('')
  const [item, setItem] = useState('')
  const [price, setPrice] = useState('')
  useDraft(
    'stationery',
    { name, title, email, phone, company, website, summary, experience, education, seller, buyer, item, price },
    (saved) => {
      setName(saved.name)
      setTitle(saved.title)
      setEmail(saved.email)
      setPhone(saved.phone)
      setCompany(saved.company)
      setWebsite(saved.website)
      setSummary(saved.summary)
      setExperience(saved.experience)
      setEducation(saved.education)
      setSeller(saved.seller)
      setBuyer(saved.buyer)
      setItem(saved.item)
      setPrice(saved.price)
    },
  )
  const [date, setDate] = useState('')
  const [notes, setNotes] = useState('')
  const [partyA, setPartyA] = useState('')
  const [partyB, setPartyB] = useState('')
  const [subject, setSubject] = useState('')
  const [terms, setTerms] = useState('')
  const { copied, copy } = useCopied()
  const { language } = useI18n()
  const [sendError, setSendError] = useState(false)

  const output = useMemo(() => {
    if (mode === 'resume') return resumeText({ name, title, email, phone, summary, experience, education })
    if (mode === 'signature') return signatureHtml({ name, title, company, email, phone, website })
    if (mode === 'card') return businessCardSvg({ name, title, company, email, phone })
    if (mode === 'bill') return billOfSale({ seller, buyer, item, price, date, notes })
    return agreementText({ partyA, partyB, date, subject, terms })
  }, [
    mode,
    name,
    title,
    email,
    phone,
    company,
    website,
    summary,
    experience,
    education,
    seller,
    buyer,
    item,
    price,
    date,
    notes,
    partyA,
    partyB,
    subject,
    terms,
  ])

  const field = (label: string, value: string, set: (value: string) => void, placeholder?: string) => (
    <label className="field" key={label}>
      <span>{label}</span>
      <input className="text-input" value={value} placeholder={placeholder} onChange={(e) => set(e.target.value)} />
    </label>
  )

  const area = (label: string, value: string, set: (value: string) => void, rows: number, placeholder?: string) => (
    <label className="field" key={label}>
      <span>{label}</span>
      <textarea
        className="text-input"
        rows={rows}
        value={value}
        placeholder={placeholder}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  )

  const downloadName = mode === 'card' ? 'card.svg' : mode === 'signature' ? 'signature.html' : `${mode}.txt`

  // The written sheets go on as a PDF, the card as a picture. No other tool here opens an email signature.
  const offered = useMemo(
    () =>
      mode === 'card'
        ? [new File([output], 'card.svg', { type: 'image/svg+xml' })]
        : [new File([], `${mode}.pdf`, { type: 'application/pdf' })],
    [mode, output],
  )
  const asPdf = async () => {
    try {
      const blob = await textPagePdf(output, { title: output.split('\n')[0], heading: true })
      setSendError(false)
      return [new File([blob], `${mode}.pdf`, { type: 'application/pdf' })]
    } catch {
      setSendError(true)
      return null
    }
  }

  return (
    <ToolLayout
      title="Resume, card & agreement templates"
      lede="A resume, an email signature, a business card, a bill of sale, and a short agreement. Fill one in and print it."
    >
      <div className="doc-seg doc-seg-sm">
        <Segmented
          label="Template"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'resume', label: 'Resume' },
            { value: 'signature', label: 'Signature' },
            { value: 'card', label: 'Card' },
            { value: 'bill', label: 'Bill of sale' },
            { value: 'agreement', label: 'Agreement' },
          ]}
        />
      </div>
      <div className="stn-layout">
        <section className="panel" aria-label="Details">
          {mode === 'resume' || mode === 'signature' || mode === 'card' ? (
            <div className="stn-fields">
              {field('Name', name, setName, 'Asha Rao')}
              {field('Title', title, setTitle, 'Product designer')}
              {mode !== 'resume' ? field('Company', company, setCompany, 'Northwind Studio') : null}
              {field('Email', email, setEmail, 'asha@example.com')}
              {field('Phone', phone, setPhone, '+91 98765 43210')}
              {mode === 'signature' ? field('Website', website, setWebsite, 'example.com') : null}
            </div>
          ) : null}
          {mode === 'resume' ? (
            <>
              {area('Summary', summary, setSummary, 3, 'Two or three lines about you.')}
              {area('Experience', experience, setExperience, 4, 'One role per line.')}
              {area('Education', education, setEducation, 3, 'One entry per line.')}
            </>
          ) : null}
          {mode === 'bill' ? (
            <>
              <div className="stn-fields">
                {field('Date', date, setDate)}
                {field('Price', price, setPrice)}
                {field('Seller', seller, setSeller)}
                {field('Buyer', buyer, setBuyer)}
              </div>
              {field('Item', item, setItem)}
              {area('Notes', notes, setNotes, 3)}
            </>
          ) : null}
          {mode === 'agreement' ? (
            <>
              <div className="stn-fields">
                {field('First party', partyA, setPartyA)}
                {field('Second party', partyB, setPartyB)}
                {field('Date', date, setDate)}
                {field('Subject', subject, setSubject)}
              </div>
              {area('Terms', terms, setTerms, 5, 'One term per line.')}
            </>
          ) : null}
        </section>
        <section className="stn-preview" aria-label="Preview">
          <div className="stn-stage">
            {mode === 'signature' ? (
              <div className="stn-signature" dangerouslySetInnerHTML={{ __html: output }} />
            ) : mode === 'card' ? (
              <img
                className="stn-card"
                alt="Business card preview"
                src={`data:image/svg+xml,${encodeURIComponent(output)}`}
              />
            ) : (
              <pre className="ltr-paper">{output}</pre>
            )}
          </div>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => void copy(output, 'doc')}>
              {copied === 'doc'
                ? 'Copied'
                : mode === 'signature'
                  ? 'Copy HTML'
                  : mode === 'card'
                    ? 'Copy SVG'
                    : 'Copy text'}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() =>
                void downloadNamed(
                  new Blob([output], {
                    type: mode === 'card' ? 'image/svg+xml' : mode === 'signature' ? 'text/html' : 'text/plain',
                  }),
                  downloadName,
                )
              }
            >
              Download {downloadName.slice(downloadName.lastIndexOf('.'))}
            </button>
          </div>
          {sendError ? (
            <ErrorText>{language === 'hi' ? 'इसकी PDF नहीं बन सकी।' : 'This could not be made into a PDF.'}</ErrorText>
          ) : null}
          {mode !== 'signature' ? (
            <SendTo from="stationery" files={offered} prepare={mode === 'card' ? undefined : asPdf} />
          ) : null}
        </section>
      </div>
    </ToolLayout>
  )
}
