import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlignLeft,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  ListCollapse,
  PenLine,
  SquareCheck,
  TextCursorInput,
  Type,
  type LucideIcon,
} from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { PdfGate } from '../../components/PdfGate'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { useDraft } from '../../lib/drafts'
import { fitField, makeProblem, newField, type MadeField, type MadeKind } from '../../lib/formMake'
import { useI18n } from '../../lib/i18n'
import type { CarryNotes } from '../../lib/pdfCarry'
import { carryCaution } from '../../lib/pdfCautions'
import type { PageOutline } from '../../lib/pdfFormMake'
import { destroyPdfJs, openPdf, warmPdfEngines } from '../../lib/pdfJs'
import { useHandoff } from '../../lib/useHandoff'
import { usePdfGate } from '../../lib/usePdfGate'
import { useRemoval } from '../../lib/useRemoval'
import { useUndo } from '../../lib/undo'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { MadeBox } from './MadeBox'
import { ZOOMS, type SideProps } from './sides'
import { usePagePicture } from './usePagePicture'
import { ZoomButtons } from './ZoomButtons'

type Source = { file: File; bytes: Uint8Array; doc: PDFDocumentProxy; pages: PageOutline[] }
type Sheet = { width: number; height: number }

const SHEETS = { a4: { width: 595, height: 842 }, letter: { width: 612, height: 792 } }
const KINDS: { kind: MadeKind; icon: LucideIcon; name: [en: string, hi: string] }[] = [
  { kind: 'text', icon: TextCursorInput, name: ['Text field', 'टेक्स्ट का खाना'] },
  { kind: 'lines', icon: AlignLeft, name: ['Long answer', 'लंबा जवाब'] },
  { kind: 'tick', icon: SquareCheck, name: ['Tick box', 'टिक वाला खाना'] },
  { kind: 'choice', icon: CircleDot, name: ['One of several', 'कई में से एक'] },
  { kind: 'list', icon: ListCollapse, name: ['Dropdown', 'सूची'] },
  { kind: 'signature', icon: PenLine, name: ['Signature', 'हस्ताक्षर'] },
  { kind: 'words', icon: Type, name: ['Words on the page', 'पेज पर शब्द'] },
]
const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

type Props = SideProps & {
  /** A PDF the other side found no fields in. */
  arrived: File | null
  onArrived: () => void
  onTry: (file: File) => void
}

export function MakeForm({ arrived, onArrived, onTry, keepDoc, onWork }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [source, setSource] = useState<Source | null>(null)
  const [blank, setBlank] = useState<Sheet[]>([])
  const [paper, setPaper] = useState<keyof typeof SHEETS>('a4')
  const [fields, setFields] = useState<MadeField[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const [zoom, setZoom] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [caution, setCaution] = useState<string | null>(null)
  const [made, setMade] = useState<File | null>(null)
  const gate = usePdfGate()
  const takeOut = useRemoval()
  const { push } = useUndo()
  const numbers = useRef(0)
  const loads = useRef(0)
  const labelBox = useRef<HTMLInputElement>(null)
  useWarmEngine(warmPdfEngines)
  useEffect(() => onWork(fields.length ? fields : null), [onWork, fields])
  // Only a form that began on blank pages can be put back, as files are not kept.
  const plan = useMemo(() => (source || !fields.length ? null : { blank, fields }), [source, blank, fields])
  useDraft('forms:make', plan, (kept) => {
    setSource(null)
    setBlank(kept?.blank ?? [])
    setFields(kept?.fields ?? [])
    setSelected(null)
    setPage(0)
  })

  const doc = source?.doc ?? null
  useEffect(() => setMade(null), [fields, blank, source])

  const pages: PageOutline[] = [...(source?.pages ?? []), ...blank.map((sheet) => ({ ...sheet, taken: [] }))]
  const size = pages[page]
  const { canvas, failed } = usePagePicture(doc, page, zoom > 0, true)
  const field = fields.find(({ id }) => id === selected)
  const kindName = (kind: MadeKind) => L(...KINDS.find((entry) => entry.kind === kind)!.name)

  const work = useRef({ source, blank, fields, page })
  work.current = { source, blank, fields, page }

  /** Undoes the choice of another PDF. The old one was closed, so it is opened again. */
  const putBack = async (old: typeof work.current) => {
    const mine = (loads.current += 1)
    const drawn = old.source && (await openPdf(old.source.bytes.slice()))
    if (mine !== loads.current) return destroyPdfJs(drawn)
    keepDoc(drawn)
    setSource(old.source && drawn ? { ...old.source, doc: drawn } : null)
    setBlank(old.blank)
    setFields(old.fields)
    setSelected(null)
    setPage(old.page)
  }

  const load = async (file: File) => {
    const mine = (loads.current += 1)
    setError(null)
    setCaution(null)
    const [opened] = (await gate.open([file])) ?? []
    if (!opened || mine !== loads.current) return
    setBusy(true)
    try {
      const { outlinePages } = await import('../../lib/pdfFormMake')
      const outlines = await outlinePages(opened.bytes)
      const drawn = await openPdf(opened.bytes.slice())
      if (mine !== loads.current) {
        await destroyPdfJs(drawn)
        return
      }
      const old = work.current
      if (old.fields.length)
        push({
          label: L('Another PDF, without your fields', 'दूसरी PDF, आपके खानों के बिना'),
          undo: () => putBack(old),
        })
      keepDoc(drawn)
      setSource({ file: opened.file, bytes: opened.bytes, doc: drawn, pages: outlines })
      setBlank([])
      setFields([])
      setSelected(null)
      setPage(0)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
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

  const freshId = () => {
    do numbers.current += 1
    while (fields.some(({ id }) => id === `f${numbers.current}`))
    return `f${numbers.current}`
  }
  const reveal = (id: string) =>
    window.setTimeout(() => {
      document.getElementById(`made-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      labelBox.current?.focus({ preventScroll: true })
      labelBox.current?.select()
    }, 0)

  const add = (kind: MadeKind) => {
    const id = freshId()
    const options = kind === 'choice' || kind === 'list' ? [L('Yes', 'हाँ'), L('No', 'नहीं')] : undefined
    const label =
      kind === 'words'
        ? L('Title of the form', 'फ़ॉर्म का शीर्षक')
        : `${kindName(kind)} ${fields.filter((one) => one.kind === kind).length + 1}`
    // On a printed form the words are there already.
    const next = newField({ id, kind, page, label, options, print: !source }, size, fields, size.taken)
    setFields([...fields, next])
    setSelected(id)
    reveal(id)
  }
  const change = (next: MadeField) => setFields((all) => all.map((one) => (one.id === next.id ? next : one)))
  const set = (patch: Partial<MadeField>) => field && change(fitField({ ...field, ...patch }, pages[field.page]))
  const remove = (gone: MadeField) => {
    takeOut(
      fields,
      setFields,
      fields.filter(({ id }) => id !== gone.id),
      { name: gone.label },
    )
    setSelected(null)
  }
  const duplicate = () => {
    if (!field) return
    const id = freshId()
    const copy = fitField({ ...field, id, y: field.y + field.h + 24 / size.height }, size)
    setFields([...fields, copy])
    setSelected(id)
    reveal(id)
  }

  const problem = makeProblem(fields)
  const build = async (): Promise<File | null> => {
    setError(null)
    setCaution(null)
    if (problem) {
      const wrong = fields.find(({ id }) => id === problem.id)
      if (wrong) {
        setPage(wrong.page)
        setSelected(wrong.id)
      }
      setError(
        problem.problem === 'none'
          ? L('Add at least one field first.', 'पहले कम से कम एक खाना जोड़ें।')
          : problem.problem === 'label'
            ? L(
                'One field has no label yet. It is selected on the page.',
                'एक खाने का नाम अभी नहीं है। वह पेज पर चुना हुआ है।',
              )
            : L(
                'One field has no answers to choose from. It is selected on the page.',
                'एक खाने में चुनने के लिए कोई जवाब नहीं है। वह पेज पर चुना हुआ है।',
              ),
      )
      return null
    }
    if (made) return made
    setBusy(true)
    try {
      const { makeForm } = await import('../../lib/pdfFormMake')
      const notes: CarryNotes = { signatures: 0, xfa: false }
      const bytes = await makeForm({ source: source?.bytes ?? null, blank, fields }, notes)
      const base = source?.file.name.replace(/\.pdf$/i, '')
      const file = new File([bytes.slice().buffer as ArrayBuffer], base ? `${base}-form.pdf` : 'form.pdf', {
        type: 'application/pdf',
      })
      setCaution(carryCaution(notes, language))
      setMade(file)
      return file
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      return null
    } finally {
      setBusy(false)
    }
  }

  const start = () => {
    setSource(null)
    setBlank([SHEETS[paper]])
    setFields([])
    setSelected(null)
    setPage(0)
    setError(null)
  }

  const paperChoice = (
    <label className="field">
      <span>{L('Paper', 'काग़ज़')}</span>
      <select value={paper} onChange={(event) => setPaper(event.target.value as keyof typeof SHEETS)}>
        <option value="a4">A4</option>
        <option value="letter">Letter</option>
      </select>
    </label>
  )

  return (
    <div className="split frm-split">
      <section className="panel">
        <DropZone
          accept="application/pdf,.pdf"
          sample="pdf"
          label={
            pages.length
              ? L('Use another PDF', 'दूसरी PDF लें')
              : L('Drop the PDF that should become a form.', 'जिस PDF को फ़ॉर्म बनाना है, उसे डालें।')
          }
          compact={pages.length > 0}
          onFiles={(files) => files[0] && void load(files[0])}
        />
        <PdfGate gate={gate} />
        <StatusText busy={busy && !pages.length && L('Opening the PDF…', 'PDF खुल रही है…')} />
        {pages.length ? null : (
          <div className="frm-blank">
            {paperChoice}
            <button type="button" className="btn" onClick={start}>
              {L('Start with a blank page', 'ख़ाली पेज से शुरू करें')}
            </button>
          </div>
        )}
        {size ? (
          <>
            <div className="frm-kinds" role="group" aria-label={L('Add to the page', 'पेज पर जोड़ें')}>
              {KINDS.map(({ kind, icon: Icon }) => (
                <button key={kind} type="button" className="btn" onClick={() => add(kind)}>
                  <Icon size={16} aria-hidden="true" />
                  {kindName(kind)}
                </button>
              ))}
            </div>
            <div className="frm-tools">
              <ZoomButtons step={zoom} onStep={setZoom} />
              {pages.length > 1 ? (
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
                  <span role="status">
                    {L(`Page ${page + 1} of ${pages.length}`, `${pages.length} में से पेज ${page + 1}`)}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={L('Next page', 'अगला पेज')}
                    disabled={page >= pages.length - 1}
                    onClick={() => setPage(page + 1)}
                  >
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                </div>
              ) : null}
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setBlank([...blank, { width: size.width, height: size.height }])
                  setPage(pages.length)
                }}
              >
                {L('Add a blank page', 'ख़ाली पेज जोड़ें')}
              </button>
              {page >= (source?.pages.length ?? 0) && pages.length > 1 ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const place = page - (source?.pages.length ?? 0)
                    const [oldBlank, oldPage] = [blank, page]
                    const rest = fields
                      .filter((one) => one.page !== page)
                      .map((one) => (one.page > page ? { ...one, page: one.page - 1 } : one))
                    takeOut<{ fields: MadeField[]; blank: Sheet[] }>(
                      { fields, blank },
                      (give) => {
                        const next = give({ fields, blank })
                        setFields(next.fields)
                        setBlank(next.blank)
                      },
                      { fields: rest, blank: oldBlank.filter((_, i) => i !== place) },
                      { label: L('Page removed', 'पेज हटाया गया'), restore: () => setPage(oldPage) },
                    )
                    setPage(Math.max(0, page - 1))
                    setSelected(null)
                  }}
                >
                  {L('Remove this page', 'यह पेज हटाएँ')}
                </button>
              ) : null}
            </div>
            <ErrorText>{failed ? L('This page could not be drawn.', 'यह पेज नहीं दिखाया जा सका।') : null}</ErrorText>
            <div className="frm-scroll">
              <div
                className="frm-page"
                data-making="true"
                style={{ width: `${ZOOMS[zoom] * 100}%`, aspectRatio: `${size.width} / ${size.height}` }}
                onPointerDown={() => setSelected(null)}
              >
                <canvas
                  ref={canvas}
                  hidden={page >= (source?.pages.length ?? 0)}
                  role="img"
                  aria-label={L(`Page ${page + 1}`, `पेज ${page + 1}`)}
                />
                {fields
                  .filter((one) => one.page === page)
                  .map((one) => (
                    <MadeBox
                      key={one.id}
                      field={one}
                      size={size}
                      kind={kindName(one.kind)}
                      hint={L(
                        'Arrow keys move it, with Shift they change its size. Delete removes it.',
                        'ऐरो कुंजियाँ इसे खिसकाती हैं, Shift के साथ आकार बदलती हैं। Delete इसे हटाता है।',
                      )}
                      selected={one.id === selected}
                      onSelect={() => setSelected(one.id)}
                      onChange={change}
                      onRemove={() => remove(one)}
                    />
                  ))}
              </div>
            </div>
          </>
        ) : null}
      </section>

      <aside className="panel">
        {field ? (
          <div className="frm-editor" key={field.id}>
            <h2>{kindName(field.kind)}</h2>
            <label className="field">
              <span>
                {field.kind === 'words' ? L('Words', 'शब्द') : L('What to fill in here', 'यहाँ क्या भरना है')}
              </span>
              <input
                ref={labelBox}
                className="text-input"
                autoComplete="off"
                value={field.label}
                onChange={(event) => set({ label: event.target.value })}
              />
            </label>
            {field.kind === 'list' || field.kind === 'choice' ? (
              <OptionsBox
                field={field}
                label={L('Answers, one on each line', 'जवाब, हर लाइन में एक')}
                onChange={(options) => set({ options })}
              />
            ) : null}
            {field.kind === 'words' ? (
              <label className="field">
                <span>{L('Letter size', 'अक्षरों का आकार')}</span>
                <select
                  value={field.size ?? 12}
                  onChange={(event) => {
                    const letters = Number(event.target.value)
                    set({ size: letters, h: Math.max(field.h, (letters * 1.5) / size.height) })
                  }}
                >
                  {[9, 10, 12, 14, 18, 24, 32].map((letters) => (
                    <option key={letters} value={letters}>
                      {letters}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <>
                <label className="frm-tick">
                  <input
                    type="checkbox"
                    checked={field.required}
                    onChange={(event) => set({ required: event.target.checked })}
                  />
                  <span>{L('Has to be filled in', 'भरना ज़रूरी है')}</span>
                </label>
                <label className="frm-tick">
                  <input
                    type="checkbox"
                    checked={field.print}
                    onChange={(event) => set({ print: event.target.checked })}
                  />
                  <span>{L('Write these words on the page too', 'ये शब्द पेज पर भी लिखें')}</span>
                </label>
              </>
            )}
            {field.kind === 'choice' ? (
              <label className="frm-tick">
                <input
                  type="checkbox"
                  checked={field.across}
                  // The box takes the shape of a row, or of a column.
                  onChange={(event) => {
                    const { checked } = event.target
                    const many = Math.max(1, field.options.length)
                    set({
                      across: checked,
                      w: (checked ? 90 * many : 160) / size.width,
                      h: (checked ? 18 : 20 * many) / size.height,
                    })
                  }}
                />
                <span>{L('Answers side by side', 'जवाब एक ही लाइन में')}</span>
              </label>
            ) : null}
            <div className="row">
              <button type="button" className="btn" onClick={duplicate}>
                {L('Make a copy', 'कॉपी बनाएँ')}
              </button>
              <button type="button" className="btn" onClick={() => remove(field)}>
                {L('Remove', 'हटाएँ')}
              </button>
            </div>
          </div>
        ) : (
          <p className="hint">
            {size
              ? fields.length
                ? L(
                    'Drag a field into place. Tap it to change its words.',
                    'खाने को खींचकर सही जगह रखें। शब्द बदलने के लिए उसे छुएँ।',
                  )
                : L(
                    'Choose a kind of field above the page. Then drag it into place.',
                    'पेज के ऊपर से खाने का प्रकार चुनें। फिर उसे खींचकर सही जगह रखें।',
                  )
              : L(
                  'Start from a PDF you have, such as a scan of a printed form, or from a blank page.',
                  'अपनी किसी PDF से शुरू करें, जैसे छपे फ़ॉर्म का स्कैन, या ख़ाली पेज से।',
                )}
          </p>
        )}
        {size ? (
          <div className="frm-save">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void build().then((file) => file && downloadNamed(file, file.name))}
            >
              {busy ? L('Working…', 'काम चल रहा है…') : L('Download the form', 'फ़ॉर्म डाउनलोड करें')}
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void build().then((file) => file && onTry(file))}
            >
              {L('Try filling it in', 'भरकर देखें')}
            </button>
            <ErrorText report={false}>{error}</ErrorText>
            {caution ? (
              <p className="banner warn" role="status">
                {caution}
              </p>
            ) : null}
            <SendTo from="forms" share={!!made} files={made ? [made] : source ? [source.file] : undefined} />
          </div>
        ) : (
          <ErrorText>{error}</ErrorText>
        )}
      </aside>
    </div>
  )
}

/** Keeps the lines as they are typed, while the field gets only those with something on them. */
function OptionsBox({
  field,
  label,
  onChange,
}: {
  field: MadeField
  label: string
  onChange: (options: string[]) => void
}) {
  const [typed, setTyped] = useState(() => field.options.join('\n'))
  return (
    <label className="field">
      <span>{label}</span>
      <textarea
        className="text-input"
        rows={4}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value)
          onChange([
            ...new Set(
              event.target.value
                .split('\n')
                .map((line) => line.trim())
                .filter(Boolean),
            ),
          ])
        }}
      />
    </label>
  )
}
