import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { PdfGate } from '../../components/PdfGate'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { setPref } from '../../lib/db'
import { downloadNamed } from '../../lib/download'
import type { FormValues } from '../../lib/formValues'
import { useI18n } from '../../lib/i18n'
import { isLoadFailure } from '../../lib/loadFailure'
import type { CarryNotes } from '../../lib/pdfCarry'
import { carryCaution } from '../../lib/pdfCautions'
import {
  inReadingOrder,
  isFillable,
  refusedValues,
  type FormFieldView,
  type RefusedValue,
} from '../../lib/pdfFormField'
import { destroyPdfJs, openPdf, warmPdfEngines } from '../../lib/pdfJs'
import { loadPdf } from '../../lib/pdfLoad'
import { useToolSettings } from '../../lib/prefs'
import { useTouch } from '../../lib/useMedia'
import { useHandoff } from '../../lib/useHandoff'
import { usePdfGate } from '../../lib/usePdfGate'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { Answers } from './Answers'
import { FieldInput } from './FieldInput'
import { FormPage } from './FormPage'
import { formId, PROGRESS_KEY, useFormProgress } from './useFormProgress'
import { ZOOMS, type SideProps } from './sides'
import { reasonText } from './words'
import { ZoomButtons } from './ZoomButtons'

export type OpenForm = {
  id: string
  name: string
  file: File
  bytes: Uint8Array
  fields: FormFieldView[]
  doc: PDFDocumentProxy | null
}

type Arrival = { arrived: File | null; onArrived: () => void; onMake: (file: File) => void }
type Settings = { view: 'page' | 'list'; keep: boolean }

const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
const KIND: Partial<Record<FormFieldView['type'], [en: string, hi: string]>> = {
  signature: ['signature', 'हस्ताक्षर'],
  button: ['button', 'बटन'],
  other: ['other', 'अन्य'],
}

export function FillForm({ arrived, onArrived, onMake, keepDoc, onWork }: SideProps & Arrival) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { settings, update } = useToolSettings<Settings>(
    'forms',
    { view: 'page', keep: false },
    { view: ['page', 'list'] },
  )
  const [form, setForm] = useState<OpenForm | null>(null)
  const [values, setValues] = useState<FormValues>({})
  const [page, setPage] = useState(0)
  const [zoom, setZoom] = useState(0)
  const [current, setCurrent] = useState<string | null>(null)
  const [flatten, setFlatten] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [caution, setCaution] = useState<string | null>(null)
  const [left, setLeft] = useState<RefusedValue[]>([])
  const [filled, setFilled] = useState<File | null>(null)
  const gate = usePdfGate()
  const touch = useTouch()
  const editor = useRef<HTMLElement>(null)
  const loads = useRef(0)
  useWarmEngine(warmPdfEngines)

  const fields = useMemo(() => form?.fields ?? [], [form])
  const fillable = useMemo(() => fields.filter(({ type }) => isFillable(type)), [fields])
  const others = fields.filter(({ type }) => !isFillable(type))
  const changed = fillable.some(({ name, value }) => (values[name] ?? '') !== value)
  useEffect(() => onWork(changed ? values : null), [onWork, changed, values])
  const progress = useFormProgress(form, fillable, values, settings.keep)
  const refused = useMemo(() => refusedValues(fillable, values), [fillable, values])
  const missing = fillable.filter(
    ({ name, required, type }) => required && (type === 'checkbox' ? values[name] !== 'true' : !values[name]),
  )

  const doc = form?.doc ?? null
  useEffect(() => {
    setFilled(null)
    setLeft([])
  }, [values, flatten, form])

  const load = async (next: File) => {
    const mine = (loads.current += 1)
    setError(null)
    setCaution(null)
    const [opened] = (await gate.open([next])) ?? []
    if (!opened || mine !== loads.current) return
    setBusy(true)
    try {
      await loadPdf(opened.bytes)
      const { listFormFields } = await import('../../lib/pdfForm')
      const listed = inReadingOrder(await listFormFields(opened.bytes))
      const drawn = await openPdf(opened.bytes.slice()).catch((err: unknown) => {
        if (isLoadFailure(err)) throw err
        return null
      })
      if (mine !== loads.current) {
        await destroyPdfJs(drawn)
        return
      }
      // Out of a file that was cut short the library may still make an empty one.
      if (!listed.length && !drawn?.numPages) throw new Error('No pages')
      const first = listed.find(({ type, spots }) => isFillable(type) && spots.length)
      keepDoc(drawn)
      setForm({
        id: await formId(opened.bytes),
        name: opened.file.name,
        file: opened.file,
        bytes: opened.bytes,
        fields: listed,
        doc: drawn,
      })
      setValues(Object.fromEntries(listed.map(({ name, value }) => [name, value])))
      setPage(first?.spots[0].page ?? 0)
      setCurrent(null)
      setZoom(0)
    } catch (err) {
      console.warn('Could not open the form', err)
      setError(
        isLoadFailure(err)
          ? (err as Error).message
          : L(
              `“${next.name}” could not be read as a PDF. It may be damaged, cut short, or another kind of file.`,
              `“${next.name}” को PDF की तरह नहीं पढ़ा जा सका। फ़ाइल ख़राब या अधूरी हो सकती है, या किसी और तरह की।`,
            ),
      )
    } finally {
      if (mine === loads.current) setBusy(false)
    }
  }

  useHandoff((payload) => {
    const pdf = payload.files?.find(isPdf)
    if (pdf) void load(pdf)
  })
  const latest = useRef(load)
  latest.current = load
  useEffect(() => {
    if (!arrived) return
    void latest.current(arrived)
    onArrived()
  }, [arrived, onArrived])

  const change = (name: string, value: string) => setValues((all) => ({ ...all, [name]: value }))
  const open = (name: string) => {
    setCurrent(name)
    const wanted = fillable.find((one) => one.name === name)
    const spot = wanted?.spots[0]
    if (spot && !wanted?.spots.some((one) => one.page === page)) setPage(spot.page)
    if (settings.view === 'page' && (touch || !spot || wanted?.several))
      window.setTimeout(() => editor.current?.focus(), 0)
  }

  const save = async () => {
    if (!form) return
    setBusy(true)
    setError(null)
    try {
      const { fillForm } = await import('../../lib/pdfForm')
      const notes: CarryNotes = { signatures: 0, xfa: false }
      const skipped: RefusedValue[] = []
      const out = await fillForm(form.bytes, values, { flatten, notes, refused: skipped })
      const file = new File([out.slice().buffer as ArrayBuffer], `${form.name.replace(/\.pdf$/i, '')}-filled.pdf`, {
        type: 'application/pdf',
      })
      setCaution(carryCaution(notes, language))
      setLeft(skipped)
      setFilled(file)
      await downloadNamed(file, file.name)
    } catch (err) {
      setError(err instanceof Error ? err.message : L('The form could not be filled.', 'फ़ॉर्म भरा नहीं जा सका।'))
    } finally {
      setBusy(false)
    }
  }

  const count = doc?.numPages ?? 0
  const onPage = settings.view === 'page' && !!doc && fillable.some(({ spots }) => spots.length)
  const field = fillable.find(({ name }) => name === current)
  // Back and Next go only where there is something to do.
  const steps = fillable.filter((one) => !one.locked || one === field)
  const at = field ? steps.indexOf(field) : -1
  const direct = !touch
  // A list with several answers is too small on the page, with a mouse as well.
  const docked = !!field && (!direct || !!field.several)
  const shownRefusals = refused.length ? refused : left

  return (
    <div className="split frm-split">
      <section className="panel">
        <DropZone
          sample="form"
          accept="application/pdf,.pdf"
          label={form ? L('Use another PDF form', 'दूसरा PDF फ़ॉर्म लें') : L('Drop a PDF form.', 'PDF फ़ॉर्म डालें।')}
          compact={!!form}
          onFiles={(files) => files[0] && void load(files[0])}
        />
        <PdfGate gate={gate} />
        <ErrorText>{error}</ErrorText>
        <StatusText busy={busy && !form && L('Opening the form…', 'फ़ॉर्म खुल रहा है…')} />

        {form && !fillable.length ? (
          <div className="banner warn">
            <p role="status">
              {L(
                'This PDF has no fields to fill. It may be a scan, or a form with its fields already made part of the page. You can put fields on it here, or write on it in the PDF editor.',
                'इस PDF में भरने के लिए कोई खाना नहीं है। शायद यह स्कैन है, या इसके खाने पहले ही पेज का हिस्सा बन चुके हैं। यहीं इस पर खाने लगा सकते हैं, या PDF एडिटर में इस पर लिख सकते हैं।',
              )}
            </p>
            <button type="button" className="btn" onClick={() => onMake(form.file)}>
              {L('Put fields on it', 'इस पर खाने लगाएँ')}
            </button>
          </div>
        ) : null}

        {form && progress.offer ? (
          <div className="banner frm-offer">
            <p role="status">{L('You filled in part of this form before.', 'आपने यह फ़ॉर्म पहले कुछ भरा था।')}</p>
            <div className="row">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setValues((all) => ({ ...all, ...progress.offer }))
                  progress.take()
                }}
              >
                {L('Put it back', 'वापस लाएँ')}
              </button>
              <button type="button" className="btn" onClick={() => void progress.forget()}>
                {L('Forget it', 'भूल जाएँ')}
              </button>
            </div>
          </div>
        ) : null}

        {form && fillable.length ? (
          <>
            <div className="frm-top">
              <Segmented
                label={L('Fill in', 'कहाँ भरें')}
                hideLabel
                value={onPage ? 'page' : 'list'}
                options={[
                  { value: 'page', label: L('On the page', 'पेज पर') },
                  { value: 'list', label: L('As a list', 'सूची में') },
                ]}
                onChange={(view) => update({ view })}
              />
              {onPage ? (
                <div className="frm-tools">
                  <ZoomButtons step={zoom} onStep={setZoom} />
                  {count > 1 ? (
                    <div className="frm-pager">
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={L('Previous page', 'पिछला पेज')}
                        disabled={page === 0}
                        onClick={() => setPage(page - 1)}
                      >
                        <ChevronLeft size={18} aria-hidden="true" />
                      </button>
                      <span role="status">{L(`Page ${page + 1} of ${count}`, `${count} में से पेज ${page + 1}`)}</span>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={L('Next page', 'अगला पेज')}
                        disabled={page >= count - 1}
                        onClick={() => setPage(page + 1)}
                      >
                        <ChevronRight size={18} aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            {onPage ? (
              <>
                <div className="frm-dock" data-open={docked}>
                  {!field ? (
                    <p className="hint">
                      {direct
                        ? L(
                            'Type in the fields on the page. Tab goes to the next one.',
                            'पेज के खानों में लिखें। Tab से अगले खाने पर जाएँ।',
                          )
                        : L('Tap a field on the page to fill it.', 'भरने के लिए पेज पर किसी खाने को छुएँ।')}
                    </p>
                  ) : !docked ? (
                    <p className="hint">
                      <strong>{field.label}</strong>
                      {field.required ? ` ${L('(required)', '(ज़रूरी)')}` : ''}
                      {field.longest
                        ? `. ${L(`${field.longest} letters at most`, `ज़्यादा से ज़्यादा ${field.longest} अक्षर`)}`
                        : ''}
                      {field.sums
                        ? `. ${L('Adobe Reader works this out by itself. Here you have to type it', 'Adobe Reader इसे ख़ुद जोड़ता है। यहाँ आपको लिखना होगा')}`
                        : ''}
                    </p>
                  ) : (
                    <FieldInput
                      key={field.name}
                      field={field}
                      value={values[field.name] ?? ''}
                      onChange={(value) => change(field.name, value)}
                      box={editor}
                    />
                  )}
                  {!direct ? (
                    <div className="frm-steps">
                      <button type="button" className="btn" disabled={at <= 0} onClick={() => open(steps[at - 1].name)}>
                        {L('Back', 'पिछला')}
                      </button>
                      <span className="hint">{field ? `${at + 1}/${steps.length}` : ''}</span>
                      <button
                        type="button"
                        className="btn"
                        disabled={at >= steps.length - 1}
                        onClick={() => open(steps[at + 1].name)}
                      >
                        {field ? L('Next field', 'अगला खाना') : L('First field', 'पहला खाना')}
                      </button>
                    </div>
                  ) : null}
                </div>
                <FormPage
                  doc={doc}
                  page={page}
                  fields={fillable}
                  values={values}
                  current={current}
                  onCurrent={(name) => (direct || name !== current ? open(name) : undefined)}
                  onChange={change}
                  direct={direct}
                  zoom={ZOOMS[zoom]}
                />
                {fillable.some(({ spots }) => !spots.length) ? (
                  <p className="hint">
                    {L(
                      'Some fields have no place on a page. You find them in the list.',
                      'कुछ खानों की पेज पर कोई जगह नहीं है। वे सूची में मिलेंगे।',
                    )}
                  </p>
                ) : null}
              </>
            ) : (
              <div className="frm-fields">
                {fillable.map((one) => (
                  <FieldInput
                    key={one.name}
                    field={one}
                    value={values[one.name] ?? ''}
                    onChange={(value) => change(one.name, value)}
                  />
                ))}
              </div>
            )}
            {others.length ? (
              <p className="hint">
                {L('These stay as they are:', 'ये जैसे हैं वैसे ही रहेंगे:')}{' '}
                {others.map(({ label, type }) => `${label} (${L(...(KIND[type] ?? KIND.other!))})`).join(', ')}
                {others.some(({ type }) => type === 'signature')
                  ? `. ${L('To sign, save the form and send it to a signing tool.', 'हस्ताक्षर के लिए फ़ॉर्म सेव करें और हस्ताक्षर वाले टूल में भेजें।')}`
                  : ''}
              </p>
            ) : null}
          </>
        ) : null}
      </section>

      <aside className="panel">
        {form && fillable.length ? (
          <>
            {shownRefusals.length ? (
              <div className="banner warn" role="alert">
                <p>
                  {L(
                    'These answers cannot go into the PDF. The fields keep what they had.',
                    'ये जवाब PDF में नहीं जा सकते। इन खानों में वही रहेगा जो पहले था।',
                  )}
                </p>
                <ul className="frm-problems">
                  {shownRefusals.map((item) => (
                    <li key={item.name}>
                      <button type="button" className="btn btn-ghost" onClick={() => open(item.name)}>
                        {item.label}
                      </button>
                      <span>{reasonText(item, L)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {missing.length ? (
              <p className="hint">
                {L('Required and still empty:', 'ज़रूरी, पर अभी ख़ाली:')} {missing.map(({ label }) => label).join(', ')}
              </p>
            ) : null}
            <label className="frm-tick">
              <input type="checkbox" checked={flatten} onChange={(event) => setFlatten(event.target.checked)} />
              <span>
                {L('Make the answers part of the page', 'जवाबों को पेज का हिस्सा बनाएँ')}
                <span className="hint">
                  {L('Then nobody can change them in the form.', 'फिर फ़ॉर्म में उन्हें कोई बदल नहीं सकता।')}
                </span>
              </span>
            </label>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save()}>
              {busy ? L('Working…', 'काम चल रहा है…') : L('Download filled PDF', 'भरी हुई PDF डाउनलोड करें')}
            </button>
            {caution ? (
              <p className="banner warn" role="status">
                {caution}
              </p>
            ) : null}
            <SendTo from="forms" share={!!filled} files={[filled ?? form.file]} />
            <label className="frm-tick">
              <input
                type="checkbox"
                checked={settings.keep}
                onChange={(event) => {
                  update({ keep: event.target.checked })
                  if (!event.target.checked) void setPref(PROGRESS_KEY, []).catch(() => undefined)
                }}
              />
              <span>
                {L('Keep my answers on this device', 'मेरे जवाब इसी डिवाइस पर रखें')}
                <span className="hint">
                  {settings.keep
                    ? L(
                        'Open this file again within 90 days and you can carry on. Passwords are not kept. Switching this off deletes all kept answers.',
                        '90 दिन के अंदर यही फ़ाइल फिर खोलें और आगे भरें। पासवर्ड नहीं रखे जाते। इसे बंद करने पर रखे हुए सारे जवाब मिट जाते हैं।',
                      )
                    : L(
                        'Off, your answers are gone once you close this tab. Leave it off on a shared device.',
                        'बंद रहने पर यह टैब बंद करते ही जवाब मिट जाते हैं। साझा डिवाइस पर इसे बंद ही रखें।',
                      )}
                </span>
              </span>
            </label>
            <ErrorText>
              {progress.failed ? L('This browser would not store the answers.', 'इस ब्राउज़र ने जवाब नहीं रखे।') : null}
            </ErrorText>
            <Answers form={form} fields={fillable} values={values} flatten={flatten} onValues={setValues} />
          </>
        ) : (
          <p className="hint">
            {L(
              'Choose a PDF with fields. You can fill it in any language, on the page itself or as a list. Forms made only for Adobe Reader (XFA) cannot be filled here.',
              'खानों वाली PDF चुनें। उसे किसी भी भाषा में, पेज पर ही या सूची में भर सकते हैं। सिर्फ़ Adobe Reader के लिए बने फ़ॉर्म (XFA) यहाँ नहीं भरे जा सकते।',
            )}
          </p>
        )}
      </aside>
    </div>
  )
}
