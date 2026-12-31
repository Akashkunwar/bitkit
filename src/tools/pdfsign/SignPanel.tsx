import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { Link } from 'react-router-dom'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { PdfGate } from '../../components/PdfGate'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import type { SigningKey } from '../../lib/certs/keyFile'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { destroyPdfJs, openPdf, warmPdfEngines } from '../../lib/pdfJs'
import type { SignLook } from '../../lib/pdfSign'
import type { SignatureResult } from '../../lib/pdfVerify'
import { fitPlace, type PageSize, type Place } from '../../lib/signPlaces'
import { usePdfGate } from '../../lib/usePdfGate'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { PageStage } from '../signrequest/PageStage'
import { PlaceBox } from '../signrequest/PlaceBox'
import { CertificateBox } from './CertificateBox'
import { SignatureList } from './SignatureList'

type Opened = { file: File; bytes: Uint8Array; unlocked: boolean; look: SignLook; doc: PDFDocumentProxy }
type Where = 'box' | 'field' | 'hidden'
type Done = { file: File; results: SignatureResult[] }

/** Wide enough for a name beside the details, in points. */
const BOX = { w: 220, h: 64 }

export function SignPanel({ first }: { first: File | null }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const gate = usePdfGate()
  const [opened, setOpened] = useState<Opened | null>(null)
  const [reading, setReading] = useState(false)
  const [damaged, setDamaged] = useState(false)
  const [signer, setSigner] = useState<SigningKey | null>(null)
  const [where, setWhere] = useState<Where>('box')
  const [field, setField] = useState('')
  const [page, setPage] = useState(0)
  const [size, setSize] = useState<PageSize | null>(null)
  const [place, setPlace] = useState<Place | null>(null)
  const [reason, setReason] = useState('')
  const [town, setTown] = useState('')
  const [contact, setContact] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  const turn = useRef(0)
  const current = useRef<PDFDocumentProxy | null>(null)
  useWarmEngine(warmPdfEngines)

  useEffect(
    () => () => {
      turn.current += 1
      void destroyPdfJs(current.current)
    },
    [],
  )

  const take = async (file: File) => {
    const mine = (turn.current += 1)
    setDamaged(false)
    setDone(null)
    setError(null)
    const ready = (await gate.open([file]))?.[0]
    if (!ready || mine !== turn.current) return
    setReading(true)
    try {
      const { lookBeforeSigning } = await import('../../lib/pdfSign')
      const look = await lookBeforeSigning(ready.bytes)
      const doc = await openPdf(ready.bytes)
      if (mine !== turn.current) return void destroyPdfJs(doc)
      void destroyPdfJs(current.current)
      current.current = doc
      setOpened({ ...ready, look, doc })
      setPlace(null)
      setSize(null)
      // People sign at the end.
      setPage(doc.numPages - 1)
      setField(look.fields[0] ?? '')
      // Somebody who chose "not on a page" while the file was still opening means it.
      setWhere((chosen) => (chosen === 'hidden' ? chosen : look.fields.length ? 'field' : 'box'))
    } catch (err) {
      console.warn('Could not open the PDF to sign', err)
      if (mine === turn.current) setDamaged(true)
    } finally {
      if (mine === turn.current) setReading(false)
    }
  }
  const start = useRef(take)
  start.current = take
  useEffect(() => {
    if (first) void start.current(first)
  }, [first])

  const change = <T,>(set: (value: T) => void) => {
    return (value: T) => {
      setDone(null)
      set(value)
    }
  }

  const putHere = (on: PageSize) =>
    setPlace(
      fitPlace<Place>(
        { id: 'sign', person: 0, kind: 'signature', page, x: 0.08, y: 0.78, w: BOX.w / on.width, h: BOX.h / on.height },
        on,
      ),
    )
  const onSize = (next: PageSize) => {
    setSize(next)
    if (!place) putHere(next)
  }

  const sign = async () => {
    if (!opened || !signer) return
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      const [{ signPdf }, { checkSignatures }] = await Promise.all([
        import('../../lib/pdfSign'),
        import('../../lib/pdfVerify'),
      ])
      const bytes = await signPdf(opened.bytes, {
        key: signer,
        where:
          where === 'field'
            ? { kind: 'field', name: field }
            : where === 'box' && place
              ? { kind: 'box', page: place.page, x: place.x, y: place.y, w: place.w, h: place.h }
              : { kind: 'hidden' },
        reason,
        place: town,
        contact,
        words: {
          signedBy: L('Digitally signed by', 'डिजिटल हस्ताक्षर'),
          date: L('Date', 'तारीख़'),
          reason: L('Reason', 'कारण'),
          place: L('Place', 'स्थान'),
        },
      })
      const name = `${opened.file.name.replace(/\.pdf$/i, '')}-signed.pdf`
      const file = new File([bytes], name, { type: 'application/pdf' })
      const results = await checkSignatures(bytes)
      setDone({ file, results: results.slice(-1) })
      await downloadNamed(file, name)
    } catch (err) {
      console.warn('Could not sign', err)
      setError(
        L(
          'The PDF could not be signed. Try Repair PDF first, then sign the new file.',
          'PDF पर हस्ताक्षर नहीं हो सके। पहले PDF ठीक करें वाले टूल से गुज़ारें, फिर नई फ़ाइल पर हस्ताक्षर करें।',
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  const look = opened?.look
  const missing = !opened
    ? L('Add a PDF first.', 'पहले PDF डालें।')
    : !signer
      ? L('Open your certificate first.', 'पहले अपना सर्टिफ़िकेट खोलें।')
      : null

  return (
    <div className="split">
      <section className="panel stack">
        <DropZone
          accept="application/pdf,.pdf"
          compact={Boolean(opened)}
          label={
            opened ? L('Use another PDF', 'दूसरी PDF लें') : L('Drop the PDF to sign.', 'हस्ताक्षर वाली PDF डालें।')
          }
          onFiles={([file]) => file && void take(file)}
        />
        <PdfGate gate={gate} />
        {damaged ? (
          <p className="status-bad" role="alert">
            {L('This PDF could not be read. It may be damaged.', 'यह PDF पढ़ी नहीं जा सकी। शायद ख़राब है।')}{' '}
            <Link to="/repair-pdf">{L('Try Repair PDF', 'PDF ठीक करके देखें')}</Link>
          </p>
        ) : null}
        <StatusText busy={reading && L('Reading the PDF…', 'PDF पढ़ी जा रही है…')} />
        {opened && look ? (
          <>
            <h2 className="psn-name">{opened.file.name}</h2>
            {look.signed && opened.unlocked ? (
              <p className="status-bad" role="alert">
                {L(
                  'Taking the password off breaks the signatures that were in this file.',
                  'पासवर्ड हटाने से इस फ़ाइल के पुराने हस्ताक्षर टूट जाते हैं।',
                )}
              </p>
            ) : look.closed ? (
              <p className="status-bad" role="alert">
                {L(
                  'The first signer closed this file for changes. Adding a signature makes theirs invalid.',
                  'पहले हस्ताक्षरकर्ता ने इस फ़ाइल में बदलाव बंद कर दिए हैं। नया हस्ताक्षर जोड़ने से उनका अमान्य हो जाएगा।',
                )}
              </p>
            ) : look.signed ? (
              <p className="hint">
                {L(
                  `This file already has ${look.signed === 1 ? 'a signature' : `${look.signed} signatures`}. Yours is added behind ${look.signed === 1 ? 'it' : 'them'}, and the old stays valid.`,
                  `इस फ़ाइल में पहले से ${look.signed} हस्ताक्षर हैं। आपका उनके बाद जुड़ेगा, और पुराने मान्य रहेंगे।`,
                )}
              </p>
            ) : null}
            {where === 'box' ? (
              <>
                <PageStage doc={opened.doc} page={page} onPage={setPage} onSize={onSize}>
                  {place && size && place.page === page ? (
                    <PlaceBox
                      place={place}
                      size={size}
                      label={signer?.certificate.owner.name || L('Your signature', 'आपका हस्ताक्षर')}
                      hint={L(
                        'Drag to move. Arrow keys move it, with Shift they change its size.',
                        'खींचकर हिलाएँ। तीर वाले बटन हिलाते हैं, Shift के साथ आकार बदलते हैं।',
                      )}
                      selected
                      onSelect={() => undefined}
                      onChange={change(setPlace)}
                      onRemove={() => change(setWhere)('hidden')}
                    />
                  ) : null}
                </PageStage>
                {place && size && place.page !== page ? (
                  <button type="button" className="btn" onClick={() => putHere(size)}>
                    {L('Put the box on this page', 'ख़ाना इस पेज पर रखें')}
                  </button>
                ) : null}
              </>
            ) : null}
          </>
        ) : null}
      </section>
      <aside className="panel stack">
        <h2>{L('Your certificate', 'आपका सर्टिफ़िकेट')}</h2>
        <CertificateBox signer={signer} onSigner={change(setSigner)} />
        <Segmented
          label={L('Where it shows', 'कहाँ दिखे')}
          value={where}
          onChange={change(setWhere)}
          options={[
            ...(look?.fields.length ? [{ value: 'field' as const, label: L('In the field', 'दिए ख़ाने में') }] : []),
            { value: 'box', label: L('In a box', 'एक ख़ाने में') },
            { value: 'hidden', label: L('Not on a page', 'पेज पर नहीं') },
          ]}
        />
        {where === 'field' && look && look.fields.length > 1 ? (
          <label className="field">
            <span>{L('Signature field', 'हस्ताक्षर का ख़ाना')}</span>
            <select value={field} onChange={(event) => change(setField)(event.target.value)}>
              {look.fields.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        ) : null}
        {where === 'hidden' ? (
          <p className="hint">
            {L(
              'The signature counts just the same. Readers list it in their signature panel.',
              'हस्ताक्षर उतना ही मान्य है। PDF रीडर उसे हस्ताक्षर वाली सूची में दिखाते हैं।',
            )}
          </p>
        ) : null}
        <label className="field">
          <span>{L('Reason (optional)', 'कारण (चाहें तो)')}</span>
          <input
            className="text-input"
            value={reason}
            maxLength={120}
            placeholder={L('I approve this document', 'मुझे यह दस्तावेज़ मंज़ूर है')}
            onChange={(event) => change(setReason)(event.target.value)}
          />
        </label>
        <label className="field">
          <span>{L('Place (optional)', 'स्थान (चाहें तो)')}</span>
          <input
            className="text-input"
            value={town}
            maxLength={80}
            onChange={(event) => change(setTown)(event.target.value)}
          />
        </label>
        <label className="field">
          <span>{L('Phone or email (optional)', 'फ़ोन या ईमेल (चाहें तो)')}</span>
          <input
            className="text-input"
            value={contact}
            maxLength={120}
            onChange={(event) => change(setContact)(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!opened || !signer || busy || (where === 'box' && !place)}
          onClick={() => void sign()}
        >
          {busy ? L('Signing…', 'हस्ताक्षर हो रहे हैं…') : L('Sign and download', 'हस्ताक्षर करें और डाउनलोड करें')}
        </button>
        {missing ? <p className="hint">{missing}</p> : null}
        <ErrorText>{error}</ErrorText>
        <StatusText>
          {done ? L('Signed. We checked the new file:', 'हस्ताक्षर हो गए। नई फ़ाइल की जाँच:') : null}
        </StatusText>
        {done ? (
          <>
            <SignatureList results={done.results} />
            <SendTo from="pdfsign" files={[done.file]} />
            <p className="hint">
              {L(
                'Any change to the new file breaks the signature.',
                'नई फ़ाइल में कोई भी बदलाव हस्ताक्षर को तोड़ देगा।',
              )}
            </p>
          </>
        ) : null}
        <p className="hint">
          {L(
            'Your certificate and password stay on this device and are forgotten when you leave. Certificates on a USB token cannot be used in a browser, and no time stamp service is asked.',
            'सर्टिफ़िकेट और पासवर्ड इसी डिवाइस पर रहते हैं और पेज छोड़ते ही भुला दिए जाते हैं। USB टोकन वाला सर्टिफ़िकेट ब्राउज़र में नहीं चलता, और समय की मोहर किसी सेवा से नहीं ली जाती।',
          )}
        </p>
        <p className="hint">
          {L('No certificate?', 'सर्टिफ़िकेट नहीं है?')}{' '}
          <Link to="/pdf">{L('Draw your signature in the PDF editor', 'PDF एडिटर में हस्ताक्षर बनाएँ')}</Link>
        </p>
      </aside>
    </div>
  )
}
