import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { destroyPdfJs, isPdfPasswordError, openPdf, warmPdfJs } from '../../lib/pdfJs'
import { PdfPassword } from '../../components/PdfPassword'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { Segmented } from '../../components/Segmented'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { isPageDrawError } from '../../lib/pdfPageCheck'
import { oneOf, useToolSettings } from '../../lib/prefs'
import { useMedia } from '../../lib/useMedia'
import { useHandoff } from '../../lib/useHandoff'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { useI18n } from '../../lib/i18n'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { comparePdfs, forget, type Comparison, type PageDiff, type Picture, type Step } from './run'
import { differs, pageHeading, pageSummary, wordSummary } from './words'
import { WordList } from './WordList'
import './compare.css'

type View = 'pages' | 'words'
type Shown = 'left' | 'right' | 'marked'

const SETTINGS: { view: View; changedOnly: boolean; shown: Shown } = {
  view: 'pages',
  changedOnly: true,
  shown: 'marked',
}

type Side = { file: File; bytes: Uint8Array }

function isPdf(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
}

export default function CompareTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [left, setLeft] = useState<Side | null>(null)
  const [right, setRight] = useState<Side | null>(null)
  const [result, setResult] = useState<Comparison | null>(null)
  const [step, setStep] = useState<Step | null>(null)
  const [stopped, setStopped] = useState(false)
  const [saving, setSaving] = useState(false)
  const run = useRef<AbortController | null>(null)
  const { settings, update } = useToolSettings('compare', SETTINGS, {
    view: oneOf<View>({ pages: 1, words: 1 }),
    shown: oneOf<Shown>({ left: 1, right: 1, marked: 1 }),
  })
  /** Three pages side by side are too small to read here, so one is shown at a time. */
  const narrow = useMedia('(max-width: 800px)')
  const busy = step !== null
  const [error, setError] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [needsPassword, setNeedsPassword] = useState(false)

  const kept = useRef<Comparison | null>(null)
  const show = useCallback((next: Comparison | null) => {
    if (kept.current) forget(kept.current.pages)
    kept.current = next
    setResult(next)
  }, [])
  useEffect(
    () => () => {
      run.current?.abort()
      if (kept.current) forget(kept.current.pages)
    },
    [],
  )
  const clear = () => {
    run.current?.abort()
    setStopped(false)
    show(null)
  }

  const take = async (files: File[]) => {
    const pdfs = files.filter(isPdf)
    if (!pdfs.length) {
      setError(L('That is not a PDF. Choose PDF files.', 'यह PDF नहीं है। PDF फ़ाइलें चुनें।'))
      return
    }
    setError(null)
    const read = async (file: File): Promise<Side> => ({ file, bytes: new Uint8Array(await file.arrayBuffer()) })
    if (pdfs.length >= 2) {
      setLeft(await read(pdfs[0]))
      setRight(await read(pdfs[1]))
    } else if (!left) setLeft(await read(pdfs[0]))
    else setRight(await read(pdfs[0]))
    clear()
  }

  useWarmEngine(warmPdfJs)

  useHandoff((payload) => {
    if (payload.files?.length) void take(payload.files)
  })

  const compare = async () => {
    if (!left || !right) return
    clear()
    const job = new AbortController()
    run.current = job
    setStep({ doing: 'read', done: 0, total: 1 })
    setError(null)
    const docs: PDFDocumentProxy[] = []
    try {
      for (const side of [left, right]) docs.push(await openPdf(side.bytes, password || undefined))
      job.signal.throwIfAborted()
      const next = await comparePdfs(docs[0], docs[1], job.signal, (now) => {
        if (!job.signal.aborted) setStep(now)
      })
      show(next)
      setNeedsPassword(false)
    } catch (err) {
      if (job.signal.aborted) return
      if (isPdfPasswordError(err)) {
        setNeedsPassword(true)
        setError(
          password
            ? L('That password is not right. Try again.', 'यह पासवर्ड सही नहीं है। फिर कोशिश करें।')
            : L('One of these PDFs needs its password to open.', 'इनमें से एक PDF खोलने के लिए पासवर्ड चाहिए।'),
        )
      } else {
        const name = [left, right][docs.length]?.file.name
        setError(
          isPageDrawError(err)
            ? L(
                'This PDF needs a small extra file that could not be downloaded. Connect to the internet and compare again.',
                'इस PDF को पढ़ने के लिए एक छोटी फ़ाइल चाहिए जो डाउनलोड नहीं हो सकी। इंटरनेट से जुड़कर फिर से मिलाएँ।',
              )
            : name
              ? L(`${name} could not be opened. The file may be damaged.`, `${name} नहीं खुली। फ़ाइल ख़राब हो सकती है।`)
              : L('Could not compare those PDFs.', 'ये PDF मिलाई नहीं जा सकीं।'),
        )
      }
    } finally {
      for (const doc of docs) await destroyPdfJs(doc)
      if (run.current === job) setStep(null)
    }
  }

  const save = async () => {
    if (!result || !left || !right) return
    setSaving(true)
    setError(null)
    try {
      const { compareReport } = await import('./report')
      const blob = await compareReport(result, { a: left.file.name, b: right.file.name }, L)
      void downloadNamed(blob, `${right.file.name.replace(/\.pdf$/i, '')}-changes.pdf`)
    } catch {
      setError(L('The report could not be made.', 'रिपोर्ट नहीं बन सकी।'))
    } finally {
      setSaving(false)
    }
  }

  const pages = result?.pages ?? []
  const unsure = pages.filter((page) => page.unsure).map((page) => page.a ?? page.b)
  const changed = pages.filter((page) => differs(page) || page.unsure)
  const listed = settings.changedOnly ? changed : pages
  const readable = result ? result.hasText.a && result.hasText.b : true
  const names: Record<Shown, string> = {
    left: L('Original', 'मूल'),
    right: L('Revised', 'बदली हुई'),
    marked: L('Changes', 'बदलाव'),
  }
  const figure = (page: PageDiff, which: Shown) => {
    const picture: Picture | null = page[which]
    // Nothing to mark on a page without a partner, so on a phone the page itself is shown.
    const seen = picture ?? (narrow && which === 'marked' ? (page.left ?? page.right) : null)
    return (
      <figure key={which}>
        {seen ? (
          <img
            src={seen.url}
            width={seen.width}
            height={seen.height}
            loading="lazy"
            alt={`${pageHeading(page, L)}. ${names[which]}`}
          />
        ) : (
          <div className="cmp-empty">
            {which === 'marked'
              ? page.a === null
                ? L('The whole page was added.', 'पूरा पेज जोड़ा गया।')
                : L('The whole page was removed.', 'पूरा पेज हटाया गया।')
              : L('Not in this file', 'इस फ़ाइल में नहीं')}
          </div>
        )}
        {narrow ? null : <figcaption>{names[which]}</figcaption>}
      </figure>
    )
  }

  return (
    <ToolLayout
      title={L('PDF compare', 'PDF तुलना')}
      lede={L(
        'Two versions of a document, with the changed pages and words marked.',
        'एक दस्तावेज़ के दो रूप, बदले हुए पेजों और शब्दों पर निशान के साथ।',
      )}
    >
      <DropZone
        sample="pdf-pair"
        accept="application/pdf,.pdf"
        multiple
        label={L('Drop the two PDFs here', 'दोनों PDF यहाँ डालें')}
        hint={L(
          'The first file is the original. Add them together, or one after the other.',
          'पहली फ़ाइल मूल मानी जाती है। दोनों साथ डालें, या एक के बाद एक।',
        )}
        onFiles={(files) => void take(files)}
      />
      <section className="panel cmp-bar" aria-label={L('Files to compare', 'मिलाने की फ़ाइलें')}>
        <div className="cmp-slot">
          <span className="field-label">{L('Original', 'मूल')}</span>
          <span className={left ? 'cmp-name' : 'cmp-name muted'} title={left?.file.name}>
            {left ? left.file.name : L('Not chosen', 'नहीं चुनी')}
          </span>
        </div>
        <div className="cmp-slot">
          <span className="field-label">{L('Revised', 'बदली हुई')}</span>
          <span className={right ? 'cmp-name' : 'cmp-name muted'} title={right?.file.name}>
            {right ? right.file.name : L('Not chosen', 'नहीं चुनी')}
          </span>
        </div>
        <div className="row cmp-actions">
          <button
            type="button"
            className="btn"
            disabled={!left || !right || busy}
            onClick={() => {
              setLeft(right)
              setRight(left)
              clear()
            }}
          >
            {L('Swap', 'अदला-बदली')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!left || !right || busy}
            onClick={() => void compare()}
          >
            {busy ? L('Comparing…', 'मिलाया जा रहा है…') : L('Compare', 'मिलाएँ')}
          </button>
        </div>
      </section>
      {needsPassword ? (
        <PdfPassword
          value={password}
          onChange={setPassword}
          busy={busy}
          error={error}
          onUnlock={() => void compare()}
        />
      ) : error ? (
        <ErrorText>{error}</ErrorText>
      ) : null}
      {step ? (
        <JobProgress
          label={
            step.doing === 'read'
              ? L('Reading the words and matching the pages', 'शब्द पढ़े जा रहे हैं और पेज मिलाए जा रहे हैं')
              : L(
                  `Comparing page ${step.done + 1} of ${step.total}`,
                  `${step.total} में से पेज ${step.done + 1} मिलाया जा रहा है`,
                )
          }
          // Drawing takes far longer than reading.
          value={step.doing === 'read' ? (0.15 * step.done) / step.total : 0.15 + (0.85 * step.done) / step.total}
          onStop={() => {
            run.current?.abort()
            run.current = null
            setStep(null)
            setStopped(true)
          }}
        />
      ) : null}
      <StatusText>
        {stopped && !step ? L('Stopped. Nothing was compared.', 'रोक दिया गया। कुछ नहीं मिलाया गया।') : null}
      </StatusText>
      {result ? (
        <div className="cmp-result">
          <p className={changed.length || result.words.changes.length ? 'cmp-summary' : 'status-ok'} role="status">
            {pageSummary(result, L)} {readable ? wordSummary(result, L) : ''}
          </p>
          {unsure.length ? (
            <p className="banner warn" role="status">
              {L(
                `A picture could not be read on page ${unsure.join(', ')}, so changes there may be missing. Compare ${unsure.length === 1 ? 'that page' : 'those pages'} yourself in another program.`,
                `पेज ${unsure.join(', ')} की एक तस्वीर पढ़ी नहीं जा सकी, इसलिए वहाँ के बदलाव छूट सकते हैं। ${unsure.length === 1 ? 'उस पेज' : 'उन पेजों'} को किसी और प्रोग्राम में ख़ुद देख लें।`,
              )}
            </p>
          ) : null}
          <div className="cmp-tools">
            <div className="doc-seg doc-seg-sm">
              <Segmented
                label={L('Compare by', 'किससे मिलाएँ')}
                value={settings.view}
                onChange={(view) => update({ view })}
                options={[
                  { value: 'pages', label: L('How pages look', 'पेज कैसे दिखते हैं') },
                  { value: 'words', label: L('Words', 'शब्द') },
                ]}
              />
            </div>
            {settings.view === 'pages' ? (
              <>
                {narrow ? (
                  <div className="doc-seg doc-seg-sm">
                    <Segmented
                      label={L('Show', 'दिखाएँ')}
                      value={settings.shown}
                      onChange={(shown) => update({ shown })}
                      options={(['left', 'right', 'marked'] as const).map((value) => ({ value, label: names[value] }))}
                    />
                  </div>
                ) : null}
                <label className="cmp-check">
                  <input
                    type="checkbox"
                    checked={settings.changedOnly}
                    onChange={(event) => update({ changedOnly: event.target.checked })}
                  />
                  {L('Changed pages only', 'सिर्फ़ बदले हुए पेज')}
                </label>
              </>
            ) : null}
            <button type="button" className="btn cmp-save" disabled={saving} onClick={() => void save()}>
              {saving ? L('Making the report…', 'रिपोर्ट बन रही है…') : L('Download report', 'रिपोर्ट डाउनलोड करें')}
            </button>
          </div>
          {settings.view === 'words' ? (
            !readable ? (
              <div className="banner warn">
                <div className="stack">
                  <div>
                    {L(
                      'At least one of these PDFs holds no words, only pictures of pages. Read it with OCR first, then compare again.',
                      'इनमें से कम से कम एक PDF में शब्द नहीं, सिर्फ़ पेजों की तस्वीरें हैं। पहले उसे OCR से पढ़ें, फिर मिलाएँ।',
                    )}
                  </div>
                  <div className="row">
                    <Link className="btn" to="/ocr">
                      {L('Open OCR', 'OCR खोलें')}
                    </Link>
                  </div>
                </div>
              </div>
            ) : result.words.changes.length ? (
              <WordList changes={result.words.changes} />
            ) : (
              <p className="hint">
                {L(
                  'Fonts, pictures and layout can still differ. See how the pages look.',
                  'फ़ॉन्ट, तस्वीरें और बनावट फिर भी अलग हो सकती हैं। पेज कैसे दिखते हैं, वह देखें।',
                )}
              </p>
            )
          ) : listed.length ? (
            <div className="compare-list">
              {listed.map((page) => (
                <article key={`${page.a}-${page.b}`} className="panel">
                  <h2>{pageHeading(page, L)}</h2>
                  <div className="compare-row">
                    {narrow
                      ? figure(page, settings.shown)
                      : (['left', 'right', 'marked'] as const).map((which) => figure(page, which))}
                  </div>
                </article>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </ToolLayout>
  )
}
