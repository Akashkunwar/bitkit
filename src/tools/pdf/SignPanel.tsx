import { useEffect, useId, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { DateField } from '../../components/DateField'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { watchPref } from '../../lib/db'
import { useI18n } from '../../lib/i18n'
import { readSignature, type Picture } from '../../lib/pdfPicture'
import {
  dateStamp,
  DATE_STYLES,
  forgetSignature,
  readSaved,
  saveSignature,
  SIGNATURES_KEY,
  type DateStyle,
  type SavedSignature,
  type SignatureKind,
} from '../../lib/savedSignatures'
import { useUndo } from '../../lib/undo'
import { SignaturePad } from './SignaturePad'
import type { Stamp } from './types'

type Props = {
  stamp: Stamp | null
  onStamp: (stamp: Stamp | null) => void
  /** Puts it in the middle of the page, for anyone who cannot point at a spot. */
  onPlace: () => void
}

/** Today where the visitor is, the way a date box wants it. */
function today(): string {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

export function SignPanel({ stamp, onStamp, onPlace }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const keepId = useId()
  const undo = useUndo()
  const [kind, setKind] = useState<Stamp['kind']>(stamp?.kind ?? 'signature')
  const [saved, setSaved] = useState<SavedSignature[]>([])
  const [keep, setKeep] = useState(false)
  const [kept, setKept] = useState(false)
  const [paper, setPaper] = useState(true)
  const [working, setWorking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [day, setDay] = useState(today)
  const [style, setStyle] = useState<DateStyle>('long')

  useEffect(
    () =>
      watchPref<unknown>(
        SIGNATURES_KEY,
        [],
        (value) => setSaved(readSaved(value)),
        () => setSaved([]),
      ),
    [],
  )

  const store = (picture: Picture, as: SignatureKind) => {
    saveSignature({ id: crypto.randomUUID(), kind: as, ...picture, made: Date.now() })
      .then(() => setKept(true))
      .catch(() =>
        setProblem(
          L(
            'It could not be kept on this device. The storage may be full, or this is a private window. You can still use it now.',
            'इसे इस डिवाइस पर नहीं रखा जा सका। जगह भरी हो सकती है, या यह प्राइवेट विंडो है। अभी के लिए आप इसे लगा सकते हैं।',
          ),
        ),
      )
  }

  const take = (picture: Picture | null) => {
    setProblem(null)
    setKept(false)
    if (kind === 'date') return
    onStamp(picture && { kind, picture })
    if (picture && keep) store(picture, kind)
  }

  const upload = async (files: File[]) => {
    if (kind === 'date') return
    setWorking(true)
    setProblem(null)
    try {
      const picture = await readSignature(files[0], paper)
      if (picture) take(picture)
      else {
        setProblem(
          L(
            'No signature stands out in this picture. Use dark ink on plain light paper, and let the signature fill the photo.',
            'इस तस्वीर में हस्ताक्षर साफ़ नहीं दिखता। सादे हल्के काग़ज़ पर गहरी स्याही से करें, और फ़ोटो में हस्ताक्षर बड़ा रखें।',
          ),
        )
      }
    } catch {
      setProblem(
        L(
          'This picture could not be opened. Try a JPG or PNG file.',
          'यह तस्वीर नहीं खुल सकी। JPG या PNG फ़ाइल आज़माएँ।',
        ),
      )
    } finally {
      setWorking(false)
    }
  }

  const pickKind = (next: Stamp['kind']) => {
    setKind(next)
    setProblem(null)
    setKept(false)
    onStamp(next === 'date' ? { kind: 'date', text: dateStamp(day, style, language) } : null)
  }
  const pickDate = (nextDay: string, nextStyle: DateStyle) => {
    setDay(nextDay)
    setStyle(nextStyle)
    const text = dateStamp(nextDay, nextStyle, language)
    onStamp(text ? { kind: 'date', text } : null)
  }

  const ready = stamp?.kind === kind
  const placing = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (ready) placing.current?.scrollIntoView({ block: 'nearest' })
  }, [ready, stamp])
  const own = saved.filter((item) => item.kind === kind)
  const initials = kind === 'initials'

  return (
    <div className="pdf-sign">
      <Segmented
        label={L('What to add', 'क्या जोड़ना है')}
        value={kind}
        block
        options={[
          { value: 'signature', label: L('Signature', 'हस्ताक्षर') },
          { value: 'initials', label: L('Initials', 'आद्याक्षर') },
          { value: 'date', label: L('Date', 'तारीख़') },
        ]}
        onChange={pickKind}
      />
      {kind === 'date' ? (
        <>
          <label className="field">
            <span>{L('Date', 'तारीख़')}</span>
            <DateField value={day} onChange={(next) => pickDate(next, style)} />
          </label>
          <label className="field">
            <span>{L('Written as', 'लिखने का तरीका')}</span>
            <select className="text-input" value={style} onChange={(e) => pickDate(day, e.target.value as DateStyle)}>
              {DATE_STYLES.map((id) => (
                <option key={id} value={id}>
                  {dateStamp(day || today(), id, language)}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <>
          {own.length ? (
            <div className="field">
              <span className="field-label">{L('Kept on this device', 'इस डिवाइस पर रखे हुए')}</span>
              <ul className="pdf-saved">
                {own.map((item, i) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="pdf-saved-pick"
                      aria-pressed={stamp !== null && 'picture' in stamp && stamp.picture.dataUrl === item.dataUrl}
                      aria-label={
                        initials
                          ? L(`Use initials ${i + 1}`, `आद्याक्षर ${i + 1} लगाएँ`)
                          : L(`Use signature ${i + 1}`, `हस्ताक्षर ${i + 1} लगाएँ`)
                      }
                      onClick={() => {
                        setProblem(null)
                        setKept(false)
                        onStamp({ kind: item.kind, picture: item })
                      }}
                    >
                      <img src={item.dataUrl} alt="" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={
                        initials
                          ? L(`Forget initials ${i + 1}`, `आद्याक्षर ${i + 1} मिटाएँ`)
                          : L(`Forget signature ${i + 1}`, `हस्ताक्षर ${i + 1} मिटाएँ`)
                      }
                      title={L('Remove from this device', 'इस डिवाइस से मिटाएँ')}
                      onClick={() => {
                        void forgetSignature(item.id)
                          .then(() =>
                            undo.push({
                              label: initials
                                ? L('Initials removed', 'आद्याक्षर मिटाए गए')
                                : L('Signature removed', 'हस्ताक्षर मिटाया गया'),
                              undo: async () => void (await saveSignature(item)),
                            }),
                          )
                          .catch(() => undefined)
                      }}
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <SignaturePad key={kind} initials={initials} onSave={take} onEdit={() => onStamp(null)} />
          <DropZone
            compact
            accept="image/*"
            label={L('Or use a photo or picture of it', 'या उसकी फ़ोटो या तस्वीर लगाएँ')}
            onFiles={(files) => void upload(files)}
          />
          <label className="pdf-check">
            <input type="checkbox" checked={paper} onChange={(e) => setPaper(e.target.checked)} />
            <span>{L('Remove the paper behind the ink', 'स्याही के पीछे का काग़ज़ हटाएँ')}</span>
          </label>
          <label className="pdf-check" htmlFor={keepId}>
            <input
              id={keepId}
              type="checkbox"
              checked={keep}
              onChange={(e) => {
                setKeep(e.target.checked)
                if (e.target.checked && stamp && stamp.kind !== 'date') store(stamp.picture, stamp.kind)
              }}
            />
            <span>{L('Keep it on this device for next time', 'अगली बार के लिए इसे इस डिवाइस पर रखें')}</span>
          </label>
          {keep ? (
            <p className="hint">
              {L(
                'Anyone who uses this browser can see it. Leave this off on a shared computer.',
                'इस ब्राउज़र को इस्तेमाल करने वाला कोई भी इसे देख सकता है। साझा कंप्यूटर पर इसे बंद रखें।',
              )}
            </p>
          ) : null}
        </>
      )}
      <ErrorText>{problem}</ErrorText>
      <p className="hint" role="status">
        {working
          ? L('Reading the picture…', 'तस्वीर पढ़ी जा रही है…')
          : ready
            ? `${kept ? L('Kept on this device.', 'इस डिवाइस पर रख लिया।') : ''} ${L('Ready. Press the page where it should go.', 'तैयार है। पेज पर जहाँ चाहिए, वहाँ दबाएँ।')}`.trim()
            : kind === 'date'
              ? L('Choose a date first.', 'पहले तारीख़ चुनें।')
              : L(
                  'Draw it, type it or use a photo. Then press the page.',
                  'बनाएँ, लिखें या फ़ोटो लगाएँ। फिर पेज पर दबाएँ।',
                )}
      </p>
      {ready ? (
        <button type="button" className="btn btn-primary" ref={placing} onClick={onPlace}>
          {L('Put it on the page', 'पेज पर रखें')}
        </button>
      ) : null}
    </div>
  )
}
