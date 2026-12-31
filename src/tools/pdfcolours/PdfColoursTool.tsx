import { useEffect, useRef, useState } from 'react'
import { NumberSlider } from '../../components/NumberSlider'
import { PdfJobFiles, PdfJobResult } from '../../components/PdfJob'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { plainDigits } from '../../lib/digits'
import { useI18n } from '../../lib/i18n'
import { changesNothing, recolour, type ColourLook, type ColourNote } from '../../lib/pdfColours'
import { destroyPdfJs, openPdf, warmPdfEngines } from '../../lib/pdfJs'
import { inspectPdf, parsePageRange } from '../../lib/pdfPages'
import { renderPageCanvas } from '../../lib/pdfRaster'
import { useHandoff } from '../../lib/useHandoff'
import { usePdfJob } from '../../lib/usePdfJob'
import { useQueryMode } from '../../lib/useQueryMode'
import { useWarmEngine } from '../../lib/useWarmEngine'
import './pdfcolours.css'

const MODES = ['grey', 'invert', 'clear'] as const
type Mode = (typeof MODES)[number]

type Shown = { image: ImageData; page: number; pages: number }

export default function PdfColoursTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode<Mode>(MODES, 'grey')
  const [plain, setPlain] = useState(false)
  const [contrast, setContrast] = useState<Record<Mode, { whiter: number; darker: number }>>({
    grey: { whiter: 0, darker: 0 },
    invert: { whiter: 0, darker: 0 },
    clear: { whiter: 30, darker: 45 },
  })
  const [pictures, setPictures] = useState<'text' | 'pictures'>('text')
  const [range, setRange] = useState('')
  const [page, setPage] = useState(1)
  const [shown, setShown] = useState<Shown | null>(null)
  const before = useRef<HTMLCanvasElement>(null)
  const after = useRef<HTMLCanvasElement>(null)
  const job = usePdfJob<{ pages: number }, ColourNote>(async ({ bytes }) => inspectPdf(bytes))
  useWarmEngine(warmPdfEngines)
  useHandoff((payload) => {
    if (payload.files?.length) void job.take(payload.files)
  })

  const look: ColourLook = { grey: mode === 'grey' || plain, invert: mode === 'invert', ...contrast[mode] }
  const first = job.items[0]
  const pages = first?.info.pages ?? 0
  const typed = plainDigits(range)
  let badRange = false
  try {
    if (typed.trim() && pages) for (const item of job.items) parsePageRange(typed.trim(), item.info.pages)
  } catch {
    badRange = true
  }

  useEffect(() => setPage(1), [first])
  useEffect(() => {
    if (!first) {
      setShown(null)
      return
    }
    let live = true
    void (async () => {
      const doc = await openPdf(first.bytes)
      try {
        const { canvas } = await renderPageCanvas(doc, Math.min(page, doc.numPages), 90)
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (live && ctx)
          setShown({ image: ctx.getImageData(0, 0, canvas.width, canvas.height), page, pages: doc.numPages })
      } finally {
        await destroyPdfJs(doc)
      }
    })().catch(() => live && setShown(null))
    return () => {
      live = false
    }
  }, [first, page])

  const { grey, invert, whiter, darker } = look
  useEffect(() => {
    if (!shown) return
    const { image } = shown
    const copy = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height)
    recolour(copy.data, { grey, invert, whiter, darker })
    for (const [canvas, data] of [
      [before.current, image],
      [after.current, copy],
    ] as const) {
      if (!canvas) continue
      canvas.width = data.width
      canvas.height = data.height
      canvas.getContext('2d')?.putImageData(data, 0, 0)
    }
  }, [shown, grey, invert, whiter, darker])

  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      job.reset()
      set(value)
    }
  const setLevel = (key: 'whiter' | 'darker') =>
    change((value: number) => setContrast((all) => ({ ...all, [mode]: { ...all[mode], [key]: value } })))

  const start = () =>
    job.run(
      async ({ bytes }, { signal, progress }) => {
        const { recolourAsPictures, recolourPdf } = await import('../../lib/pdfColours')
        if (pictures === 'text') return recolourPdf(bytes, look, typed)
        return recolourAsPictures(bytes, look, typed, { open: openPdf, close: destroyPdfJs, signal, progress })
      },
      mode === 'grey' ? 'grayscale' : mode === 'invert' ? 'inverted' : 'clear',
    )

  return (
    <ToolLayout
      title={L('Grayscale, invert or clear up a PDF', 'PDF को बिना रंग, उल्टे रंग या साफ़ करें')}
      lede={L(
        'Take the colour out of a PDF, turn it light on dark, or make faint text dark and grey paper white.',
        'PDF से रंग हटाएँ, गहरे पर हल्का करें, या फीके अक्षर गहरे और मटमैला काग़ज़ सफ़ेद करें।',
      )}
    >
      <div className="split">
        <section className="panel stack">
          <PdfJobFiles
            job={job}
            label={L('Drop the PDFs to change.', 'बदलने वाली PDF डालें।')}
            about={(info) => L(info.pages === 1 ? '1 page' : `${info.pages} pages`, `${info.pages} पेज`)}
          />
          <PdfJobResult
            job={job}
            from="pdfcolours"
            report={({ note }) => (
              <>
                <p>
                  {L(note.pages === 1 ? '1 page changed.' : `${note.pages} pages changed.`, `${note.pages} पेज बदले।`)}
                </p>
                {note.flattened ? (
                  <p className="hint">
                    {L(
                      `Form fields and comments became part of the page, so that they change with it: ${note.flattened}.`,
                      `फ़ॉर्म के खाने और टिप्पणियाँ पेज का हिस्सा बन गईं, ताकि वे भी साथ बदलें: ${note.flattened}।`,
                    )}
                  </p>
                ) : null}
                {note.unlisted ? (
                  <p className="hint">
                    {L(
                      `The words inside ${note.unlisted === 1 ? 'one comment are' : `${note.unlisted} comments are`} not in the new file. Flatten PDF can list them on a page first.`,
                      `${note.unlisted} टिप्पणियों के अंदर के शब्द नई फ़ाइल में नहीं हैं। “PDF फ़्लैट करें” टूल उन्हें पहले एक पेज पर लिख सकता है।`,
                    )}
                  </p>
                ) : null}
                {note.signatures ? (
                  <p className="banner warn">
                    {L(
                      'This had a digital signature. Only its picture is kept, because any change ends such a signature.',
                      'इसमें डिजिटल हस्ताक्षर था। सिर्फ़ उसकी तस्वीर रखी गई है, क्योंकि कोई भी बदलाव ऐसे हस्ताक्षर को ख़त्म कर देता है।',
                    )}
                  </p>
                ) : null}
              </>
            )}
          />
          {shown ? (
            <div>
              <div className="pcl-pages">
                <figure>
                  <figcaption>{L('Before', 'पहले')}</figcaption>
                  <canvas
                    ref={before}
                    role="img"
                    aria-label={L(`Page ${shown.page} before`, `पेज ${shown.page}, पहले`)}
                  />
                </figure>
                <figure>
                  <figcaption>{L('After', 'बाद में')}</figcaption>
                  <canvas
                    ref={after}
                    role="img"
                    aria-label={L(`Page ${shown.page} after`, `पेज ${shown.page}, बाद में`)}
                  />
                </figure>
              </div>
              {shown.pages > 1 ? (
                <div className="row pcl-turn">
                  <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                    {L('Previous', 'पिछला')}
                  </button>
                  <span aria-live="polite">
                    {L(`Page ${page} of ${shown.pages}`, `${shown.pages} में से पेज ${page}`)}
                  </span>
                  <button
                    type="button"
                    className="btn"
                    disabled={page >= shown.pages}
                    onClick={() => setPage(page + 1)}
                  >
                    {L('Next', 'अगला')}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>

        <aside className="panel stack">
          <Segmented
            label={L('What to change', 'क्या बदलना है')}
            value={mode}
            onChange={change(setMode)}
            options={[
              { value: 'grey', label: L('Grayscale', 'बिना रंग') },
              { value: 'invert', label: L('Invert', 'उल्टे रंग') },
              { value: 'clear', label: L('Clearer', 'साफ़') },
            ]}
          />
          {mode === 'grey' ? null : (
            <label className="row">
              <input type="checkbox" checked={plain} onChange={(event) => change(setPlain)(event.target.checked)} />
              {L('Take the colour out too', 'रंग भी हटाएँ')}
            </label>
          )}
          <NumberSlider
            label={L('Whiter paper', 'काग़ज़ ज़्यादा सफ़ेद')}
            suffix="%"
            value={whiter}
            onChange={setLevel('whiter')}
            min={0}
            max={100}
          />
          <NumberSlider
            label={L('Darker text', 'अक्षर ज़्यादा गहरे')}
            suffix="%"
            value={darker}
            onChange={setLevel('darker')}
            min={0}
            max={100}
          />
          <label className="field">
            <span>{L('Pages', 'पेज')}</span>
            <input
              className="text-input"
              inputMode="text"
              value={range}
              placeholder={L('All, or 1-3,7', 'सभी, या 1-3,7')}
              aria-invalid={badRange || undefined}
              onChange={(event) => change(setRange)(event.target.value)}
            />
          </label>
          {badRange ? (
            <p className="status-bad" role="alert">
              {L(
                `Type page numbers from 1 to ${Math.min(...job.items.map((item) => item.info.pages))}, such as 1-3,7.`,
                `1 से ${Math.min(...job.items.map((item) => item.info.pages))} तक के पेज नंबर लिखें, जैसे 1-3,7।`,
              )}
            </p>
          ) : null}
          <Segmented
            label={L('Save the pages as', 'पेज ऐसे सेव करें')}
            value={pictures}
            onChange={change(setPictures)}
            options={[
              { value: 'text', label: L('Sharp text', 'साफ़ टेक्स्ट') },
              { value: 'pictures', label: L('Pictures', 'तस्वीरें') },
            ]}
          />
          <p className="hint">
            {pictures === 'text'
              ? L(
                  'Text stays sharp and can be selected. The old colours are covered, not deleted, and the file keeps its size.',
                  'टेक्स्ट साफ़ रहता है और चुना जा सकता है। पुराने रंग ढक जाते हैं, मिटते नहीं, और फ़ाइल उतनी ही बड़ी रहती है।',
                )
              : L(
                  'Each page becomes a picture, so the old colours are really gone. Use this if a printer or an upload form still finds colour. The words can still be searched.',
                  'हर पेज तस्वीर बन जाता है, इसलिए पुराने रंग सच में हट जाते हैं। अगर प्रिंटर या अपलोड फ़ॉर्म को फिर भी रंग मिले तो यह चुनें। शब्द तब भी खोजे जा सकते हैं।',
                )}
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!first || badRange || changesNothing(look) || Boolean(job.running)}
            onClick={() => void start()}
          >
            {L('Change and download', 'बदलें और डाउनलोड करें')}
          </button>
          {first ? null : <p className="hint">{L('Add a PDF first.', 'पहले PDF डालें।')}</p>}
        </aside>
      </div>
    </ToolLayout>
  )
}
