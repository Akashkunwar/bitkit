import { useEffect, useState } from 'react'
import { CircleCheck, Clock3, Download } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { ShareButton } from '../../components/ShareButton'
import { StatusText } from '../../components/StatusText'
import { watchPref } from '../../lib/db'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { dateStamp, readSaved, SIGNATURES_KEY, type SavedSignature } from '../../lib/savedSignatures'
import { deviceTime, LONGEST_NAME, showTime, type SignRequest } from '../../lib/signPlaces'
import { addSignature, fingerprintOf } from '../../lib/signRequest'
import { useUnsavedWork } from '../../lib/unsaved'
import { SignaturePad } from '../pdf/SignaturePad'
import { boxStyle, colourOf } from './boxes'
import { PageStage } from './PageStage'
import { troubleText } from './trouble'

type Props = {
  file: File
  bytes: Uint8Array
  doc: PDFDocumentProxy
  request: SignRequest
  /** The signed copy, to show in place of this one. */
  onSigned: (file: File) => void
}

/** Keeps a name in Urdu or Arabic from turning the date and the words beside it round. */
const apart = (name: string) => `\u2068${name}\u2069`

/** The signer's side, and the record for everybody. */
export function SignView({ file, bytes, doc, request, onSigned }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const left = request.people.map((_, index) => index).filter((index) => !request.signed[index])
  const [picked, setPicked] = useState<number | null>(left.length === 1 ? left[0] : null)
  const person = picked !== null && left.includes(picked) ? picked : null
  const own = request.places.filter((place) => place.person === person)
  const [page, setPage] = useState(0)
  const [name, setName] = useState<string | null>(null)
  const typed = name ?? (person === null ? '' : request.people[person])
  const [picture, setPicture] = useState<string | null>(null)
  const [saved, setSaved] = useState<SavedSignature[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [match, setMatch] = useState<'same' | 'different' | null>(null)
  useUnsavedWork(picture)

  useEffect(
    () =>
      watchPref<unknown>(
        SIGNATURES_KEY,
        [],
        (value) => setSaved(readSaved(value).filter((item) => item.kind === 'signature')),
        () => setSaved([]),
      ),
    [],
  )

  // Open at the first place this person has to look at.
  const firstPage = own[0]?.page
  useEffect(() => {
    if (firstPage !== undefined) setPage(firstPage)
  }, [firstPage])

  const today = dateStamp(deviceTime(new Date()).slice(0, 10), 'long', request.language)

  const sign = async () => {
    if (person === null) return setError(L('Choose who you are first.', 'पहले चुनें कि आप कौन हैं।'))
    if (!typed.trim()) return setError(L('Write your name.', 'अपना नाम लिखें।'))
    if (!picture)
      return setError(
        L(
          'Draw or type your signature, then press the button under it.',
          'हस्ताक्षर बनाएँ या लिखें, फिर उसके नीचे का बटन दबाएँ।',
        ),
      )
    setBusy(true)
    setError(null)
    try {
      const signed = await addSignature(bytes, { person, name: typed, picture }, new Date())
      const base = file.name.replace(/\.pdf$/i, '').replace(/-(please-sign|signed(-\d+)?)$/, '')
      const count = signed.request.signed.filter(Boolean).length
      const out = new File(
        [signed.bytes as Uint8Array<ArrayBuffer>],
        `${base}-signed${request.people.length > 1 ? `-${count}` : ''}.pdf`,
        { type: 'application/pdf' },
      )
      setPicture(null)
      onSigned(out)
      await downloadNamed(out, out.name)
    } catch (err) {
      setError(troubleText(err, L))
    } finally {
      setBusy(false)
    }
  }

  const compare = async (files: File[]) => {
    setMatch(null)
    const same = (await fingerprintOf(new Uint8Array(await files[0].arrayBuffer()))) === request.fingerprint
    setMatch(same ? 'same' : 'different')
  }

  const done = left.length === 0
  const next = left.map((index) => apart(request.people[index]))
  return (
    <div className="sr-ask">
      <div className="stack">
        <section className="panel">
          <h2>{request.title || L('Signing request', 'हस्ताक्षर का अनुरोध')}</h2>
          {request.from ? (
            <p className="hint">{L(`Sent by ${apart(request.from)}`, `${apart(request.from)} ने भेजा`)}</p>
          ) : null}
          {request.message ? <blockquote className="sr-message">{request.message}</blockquote> : null}
          <ul className="sr-record">
            {request.people.map((who, index) => {
              const mark = request.signed[index]
              return (
                <li key={index} style={colourOf(index)}>
                  {mark ? <CircleCheck size={18} aria-hidden="true" /> : <Clock3 size={18} aria-hidden="true" />}
                  <span>
                    <b>{who}</b>
                    <small>
                      {mark
                        ? L(
                            `Signed as ${apart(mark.name)}, ${showTime(mark.at)}`,
                            `${apart(mark.name)} नाम से हस्ताक्षर किए, ${showTime(mark.at)}`,
                          )
                        : L('Has not signed yet', 'अभी हस्ताक्षर नहीं किए')}
                    </small>
                  </span>
                </li>
              )
            })}
          </ul>
          <StatusText>
            {done
              ? L('Everybody has signed.', 'सबने हस्ताक्षर कर दिए हैं।')
              : request.signed.some(Boolean)
                ? L(`Still to sign: ${next.join(', ')}.`, `अभी बाकी: ${next.join(', ')}।`)
                : null}
          </StatusText>
          {request.signed.some(Boolean) ? (
            <div className="row">
              <button type="button" className="btn" onClick={() => void downloadNamed(file, file.name)}>
                <Download size={16} aria-hidden="true" />
                {L('Save this file', 'यह फ़ाइल सहेजें')}
              </button>
              <ShareButton files={[file]} />
            </div>
          ) : null}
        </section>

        {done ? null : (
          <section className="panel sr-after">
            <h2>{L('Sign', 'हस्ताक्षर करें')}</h2>
            <p>{L('Read every page before you sign.', 'हस्ताक्षर करने से पहले हर पेज पढ़ लें।')}</p>
            {left.length > 1 ? (
              <fieldset className="sr-who">
                <legend>{L('Who are you?', 'आप कौन हैं?')}</legend>
                {left.map((index) => (
                  <label key={index}>
                    <input
                      type="radio"
                      name="signer"
                      checked={person === index}
                      onChange={() => {
                        setPicked(index)
                        setName(null)
                        setError(null)
                      }}
                    />
                    {request.people[index]}
                  </label>
                ))}
              </fieldset>
            ) : null}
            {person === null ? null : (
              <>
                <label className="field">
                  <span>{L('Your name', 'आपका नाम')}</span>
                  <input
                    className="text-input"
                    value={typed}
                    maxLength={LONGEST_NAME}
                    autoComplete="name"
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
                {saved.length ? (
                  <div className="sr-saved" role="group" aria-label={L('Kept on this device', 'इस डिवाइस पर रखे हुए')}>
                    {saved.map((item, index) => (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={picture === item.dataUrl}
                        aria-label={L(`Use saved signature ${index + 1}`, `सहेजा हस्ताक्षर ${index + 1} लगाएँ`)}
                        onClick={() => setPicture(item.dataUrl)}
                      >
                        <img src={item.dataUrl} alt="" />
                      </button>
                    ))}
                  </div>
                ) : null}
                <SignaturePad onSave={(ink) => setPicture(ink?.dataUrl ?? null)} onEdit={() => setPicture(null)} />
                <p className="hint" role="status">
                  {picture
                    ? L(
                        'Your signature is in its place on the page. Check it, then save.',
                        'आपके हस्ताक्षर पेज पर अपनी जगह दिख रहे हैं। जाँच लें, फिर सहेजें।',
                      )
                    : ''}
                </p>
              </>
            )}
            <ErrorText>{error}</ErrorText>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void sign()}>
              {busy
                ? L('Signing…', 'हस्ताक्षर हो रहे हैं…')
                : L('Sign and save the file', 'हस्ताक्षर करके फ़ाइल सहेजें')}
            </button>
          </section>
        )}

        <section className="panel sr-after">
          <h2>{L('What this proves', 'इससे क्या साबित होता है')}</h2>
          <p className="hint">
            {L(
              'The record shows who filled in a line and when, by the clock of their device. Nobody checked who they are, and the file can still be changed. For a signature that a court or a bank has to accept, ask them what they need.',
              'रिकॉर्ड में दिखता है कि किसने अपनी लाइन कब भरी, उनके डिवाइस की घड़ी के हिसाब से। किसी ने पहचान नहीं जाँची, और फ़ाइल अब भी बदली जा सकती है। अदालत या बैंक के लिए हस्ताक्षर चाहिए, तो उनसे पूछें कि क्या मान्य होगा।',
            )}
          </p>
          <DropZone
            accept="application/pdf,.pdf"
            label={L('Check it against the first file', 'पहली फ़ाइल से मिलाएँ')}
            hint={L(
              'For the sender: choose the PDF you started from.',
              'भेजने वाले के लिए: वह PDF चुनें जिससे शुरुआत की थी।',
            )}
            onFiles={(files) => void compare(files)}
          />
          <StatusText tone={match === 'same' ? 'ok' : 'quiet'}>
            {match === 'same'
              ? L(
                  'Yes, this request was made from that file. To see whether a page changed later, use the PDF compare tool.',
                  'हाँ, यह अनुरोध उसी फ़ाइल से बना है। बाद में कोई पेज बदला या नहीं, यह देखने के लिए PDF मिलाने वाला टूल इस्तेमाल करें।',
                )
              : match === 'different'
                ? L('No, this request was made from another file.', 'नहीं, यह अनुरोध किसी और फ़ाइल से बना है।')
                : null}
          </StatusText>
        </section>
      </div>

      <PageStage doc={doc} page={page} onPage={setPage}>
        {own
          .filter((place) => place.page === page)
          .map((place) => (
            <div
              key={place.id}
              className="sr-mine"
              data-filled={place.kind !== 'signature' || Boolean(picture)}
              style={boxStyle(place)}
            >
              {place.kind === 'signature' ? (
                picture ? (
                  <img src={picture} alt={L('Your signature', 'आपके हस्ताक्षर')} />
                ) : (
                  <span>{L('Sign here', 'यहाँ हस्ताक्षर')}</span>
                )
              ) : (
                <span>{place.kind === 'name' ? typed : today}</span>
              )}
            </div>
          ))}
      </PageStage>
    </div>
  )
}
