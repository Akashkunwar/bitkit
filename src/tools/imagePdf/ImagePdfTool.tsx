import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  ArrowUpDown,
  Download,
  FileDown,
  FilePlus2,
  ImagePlus,
  RotateCcw,
  RotateCw,
  ScanLine,
  Scan,
  Trash2,
  X,
} from 'lucide-react'
import { PdfGate } from '../../components/PdfGate'
import { PresetBar } from '../../components/PresetBar'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { SortableGrid } from '../../components/SortableGrid'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { JobProgress } from '../../components/JobProgress'
import { downloadNamed, triggerDownload } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { loadPdfLib } from '../../lib/pdfLib'
import { usePdfGate } from '../../lib/usePdfGate'
import { useHandoff } from '../../lib/useHandoff'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { isColour, oneOf, useToolSettings, type SettingRules } from '../../lib/prefs'
import { imagesToPdf } from '../../lib/imagePdf'
import { PER_PAGE, cardCell, groupSheets, sheetFor, type PerPage } from '../../lib/pictureSheets'
import { useImageList, type ImageItem, type SortMode } from '../../lib/image/useImageList'
import {
  MARGINS,
  PAGE_SIZE_LABELS,
  placeImage,
  rotatedSize,
  type ImageFit,
  type Margin,
  type Orientation,
  type PageSize,
} from '../../lib/pageLayout'
import { useUnsavedWork } from '../../lib/unsaved'
import { useI18n } from '../../lib/i18n'
import type { ScanSource } from './scanPage'
import './imagePdf.css'

const ScanDialog = lazy(() => import('./ScanDialog'))

type Quality = 'small' | 'balanced' | 'best' | 'original'

const QUALITY: Record<Quality, { dpi: number | null; jpeg: number }> = {
  small: { dpi: 150, jpeg: 0.75 },
  balanced: { dpi: 220, jpeg: 0.85 },
  best: { dpi: 300, jpeg: 0.92 },
  original: { dpi: null, jpeg: 0.95 },
}

const ACCEPT = 'image/*,.heic,.heif,.avif,application/pdf,.pdf'

/** A PDF in the list. Its card shows the first page. */
type PdfPart = { name: string; bytes: Uint8Array; pages: number; size: number }

const DEFAULTS = {
  pageSize: 'a4' as PageSize,
  orientation: 'auto' as Orientation,
  fit: 'contain' as ImageFit,
  margin: 'small' as Margin,
  background: '#ffffff',
  quality: 'balanced' as Quality,
  perPage: 1 as PerPage,
  card: false,
}

const RULES: SettingRules<typeof DEFAULTS> = {
  pageSize: Object.keys(PAGE_SIZE_LABELS) as PageSize[],
  orientation: oneOf<Orientation>({ auto: 1, portrait: 1, landscape: 1 }),
  fit: oneOf<ImageFit>({ contain: 1, cover: 1, stretch: 1 }),
  margin: Object.keys(MARGINS) as Margin[],
  background: isColour,
  quality: Object.keys(QUALITY) as Quality[],
  perPage: PER_PAGE,
}

const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

/** The first page as a picture, for the card in the list. */
async function firstPage({ name, bytes, lastModified }: { name: string; bytes: Uint8Array; lastModified: number }) {
  const [{ destroyPdfJs, openPdf }, { renderPageCanvas }] = await Promise.all([
    import('../../lib/pdfJs'),
    import('../../lib/pdfRaster'),
  ])
  const doc = await openPdf(bytes)
  try {
    const { canvas } = await renderPageCanvas(doc, 1, 60)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('Preview encode failed.')
    return { thumb: new File([blob], name, { type: 'image/png', lastModified }), pages: doc.numPages }
  } finally {
    await destroyPdfJs(doc)
  }
}

type Result = { file: File; url: string }

/** A to-scale sketch of the first page with pictures on it. */
function PagePreview({ items, number, settings }: { items: ImageItem[]; number: number; settings: typeof DEFAULTS }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  if (items.some((item) => !item.width || !item.thumbUrl)) return null
  const shapes = items.map((item) => rotatedSize(item.width, item.height, item.rotation))
  const sheet = sheetFor(shapes, { ...settings, margin: MARGINS[settings.margin] })
  const pct = (value: number, total: number) => `${(value / total) * 100}%`
  return (
    <figure className="page-preview">
      <div
        className="page-preview-sheet"
        style={{ aspectRatio: `${sheet.width} / ${sheet.height}`, background: settings.background }}
      >
        {items.map((item, slot) => {
          const { width, height } = shapes[slot]
          const cell = settings.card ? cardCell(sheet.cells[slot], shapes[slot]) : sheet.cells[slot]
          const { dest } = placeImage(width, height, cell.width, cell.height, 0, settings.fit)
          return (
            <img
              key={item.id}
              src={item.thumbUrl ?? ''}
              alt=""
              style={{
                left: pct(cell.x + dest.x, sheet.width),
                // PDF y runs up from the bottom; CSS top runs down.
                top: pct(sheet.height - cell.y - dest.y - dest.height, sheet.height),
                width: pct(dest.width, sheet.width),
                height: pct(dest.height, sheet.height),
                objectFit: settings.fit === 'cover' ? 'cover' : 'fill',
              }}
            />
          )
        })}
      </div>
      <figcaption>
        {L(`Page ${number}`, `पेज ${number}`)} · {Math.round((sheet.width / 72) * 25.4)} ×{' '}
        {Math.round((sheet.height / 72) * 25.4)} mm
      </figcaption>
    </figure>
  )
}

export default function ImagePdfTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const list = useImageList()
  useUnsavedWork(list.items.length > 1 ? list.items : null)
  const { items, add, remove, clear, move, sort, reverse, rotate, rotateAll, replace } = list
  const { settings, update } = useToolSettings('image-pdf', DEFAULTS, RULES)
  const [name, setName] = useState('images')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)

  const gate = usePdfGate()
  /** The PDFs of the list, by the picture that stands for them. */
  const pdfs = useRef(new WeakMap<File, PdfPart>())
  /** What a scanned page was made from, by its file. */
  const scans = useRef(new WeakMap<File, ScanSource>())
  const [reading, setReading] = useState<string | null>(null)
  const [scan, setScan] = useState<{ photos?: File[]; again?: { id: string; source: ScanSource } } | null>(null)

  const pdfOf = (item: ImageItem) => pdfs.current.get(item.file)
  const ready = items.filter((item) => !item.error)
  const totalSize = items.reduce((sum, item) => sum + (pdfOf(item)?.size ?? item.size), 0)
  const groups = groupSheets(ready, (item) => !pdfOf(item), settings.perPage)
  const pagesOf = (group: ImageItem[]) => pdfOf(group[0])?.pages ?? 1
  const pageCount = groups.reduce((sum, group) => sum + pagesOf(group), 0)
  const firstGroup = groups.findIndex((group) => !pdfOf(group[0]))
  const firstNumber = groups.slice(0, Math.max(0, firstGroup)).reduce((sum, group) => sum + pagesOf(group), 1)
  const several = settings.perPage > 1
  // Several pictures need paper of a fixed size.
  const paper = several && settings.pageSize === 'fit' ? 'a4' : settings.pageSize
  const setup = { ...settings, pageSize: paper, card: settings.card && paper !== 'fit' }

  const sizes: Record<PageSize, string> = { ...PAGE_SIZE_LABELS, fit: L('Same as image', 'तस्वीर जितना') }
  const qualities: Record<Quality, string> = {
    small: L('Smaller', 'छोटी'),
    balanced: L('Balanced', 'संतुलित'),
    best: L('High', 'ऊँची'),
    original: L('Original', 'मूल'),
  }

  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url)
    },
    [result],
  )

  // What was made no longer fits once the list or a setting changes.
  const recipe = JSON.stringify([ready.map(({ id, rotation }) => [id, rotation]), settings])
  useEffect(() => setResult(null), [recipe])

  const addFiles = async (files: File[]) => {
    setResult(null)
    setError(null)
    if (items.length === 0 && files[0]?.name) setName(files[0].name.replace(/\.[^.]+$/, '') || 'images')
    const failed: string[] = []
    const next: File[] = []
    try {
      for (const file of files) {
        if (!isPdf(file)) {
          next.push(file)
          continue
        }
        setReading(file.name)
        const opened = await gate.open([file], { add: true })
        if (!opened) return
        const [pdf] = opened
        if (!pdf) continue
        try {
          const { thumb, pages } = await firstPage({
            name: file.name,
            bytes: pdf.bytes,
            lastModified: file.lastModified,
          })
          pdfs.current.set(thumb, { name: file.name, bytes: pdf.bytes, pages, size: file.size })
          next.push(thumb)
        } catch {
          failed.push(file.name)
        }
      }
    } finally {
      setReading(null)
    }
    const added = add(next)
    if (failed.length) {
      setError(
        L(
          `Could not open ${failed.join(', ')}. The file may be damaged.`,
          `${failed.join(', ')} नहीं खुली। फ़ाइल ख़राब हो सकती है।`,
        ),
      )
    } else if (!added && next.length) {
      setError(
        L(
          'Those files are not pictures or PDFs. Choose JPG, PNG, WebP, GIF, BMP, AVIF, HEIC or PDF.',
          'ये फ़ाइलें तस्वीर या PDF नहीं हैं। JPG, PNG, WebP, GIF, BMP, AVIF, HEIC या PDF चुनें।',
        ),
      )
    }
  }

  const takePage = (page: File, source: ScanSource) => {
    scans.current.set(page, source)
    setResult(null)
    if (scan?.again) replace(scan.again.id, page)
    else {
      if (!items.length) setName('scan')
      add([page])
    }
  }

  const straighten = (item: ImageItem) => {
    const source = scans.current.get(item.file)
    if (source) return setScan({ again: { id: item.id, source } })
    setScan({
      again: {
        id: item.id,
        source: { photo: item.file, quad: null, look: 'colour' },
      },
    })
  }

  useWarmEngine(loadPdfLib)

  useHandoff((payload) => {
    if (payload.files?.length) void addFiles(payload.files)
  })
  usePasteFiles((files) => void addFiles(files))

  const build = async () => {
    if (!ready.length) return
    setBusy(true)
    setError(null)
    setProgress(0)
    try {
      const quality = QUALITY[settings.quality]
      const bytes = await imagesToPdf(
        ready.map((item) => {
          const pdf = pdfOf(item)
          return pdf
            ? { pdf: pdf.bytes, name: pdf.name.replace(/\.pdf$/i, ''), rotation: item.rotation }
            : { file: item.file, rotation: item.rotation }
        }),
        {
          pageSize: paper,
          orientation: settings.orientation,
          fit: settings.fit,
          margin: settings.margin,
          background: settings.background,
          perPage: settings.perPage,
          card: setup.card,
          keep: settings.quality === 'original',
          dpi: quality.dpi,
          quality: quality.jpeg,
          title: name,
          onProgress: (done, total) => setProgress(done / total),
        },
      )
      const filename = `${name.trim() || 'images'}.pdf`
      const file = new File([bytes.slice().buffer as ArrayBuffer], filename, { type: 'application/pdf' })
      setResult({ file, url: URL.createObjectURL(file) })
      await downloadNamed(file, filename)
    } catch (err) {
      setError(err instanceof Error ? err.message : L('Could not build the PDF.', 'PDF नहीं बन सकी।'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ToolLayout
      title={L('Images to PDF', 'तस्वीरों से PDF')}
      lede={L(
        'Turn photos, paper and screenshots into one PDF. Scan pages with the camera, put them in order, and add PDFs in between.',
        'फ़ोटो, काग़ज़ और स्क्रीनशॉट से एक PDF बनाएँ। कैमरे से पेज स्कैन करें, क्रम लगाएँ और बीच में PDF भी जोड़ें।',
      )}
    >
      {scan ? (
        <Suspense fallback={null}>
          <ScanDialog photos={scan.photos} again={scan.again?.source} onPage={takePage} onClose={() => setScan(null)} />
        </Suspense>
      ) : null}
      {!items.length ? (
        <>
          <DropZone
            camera
            multiple
            accept={ACCEPT}
            sample="photo"
            label={L(
              'Drop pictures or PDFs here, or paste a picture.',
              'तस्वीरें या PDF यहाँ छोड़ें, या तस्वीर पेस्ट करें।',
            )}
            hint={L(
              'JPG, PNG, WebP, GIF, BMP, AVIF, HEIC or PDF, as many as you like.',
              'JPG, PNG, WebP, GIF, BMP, AVIF, HEIC या PDF, जितनी चाहें।',
            )}
            buttonLabel={L('Choose files', 'फ़ाइलें चुनें')}
            onFiles={(files) => void addFiles(files)}
          />
          <div className="imgpdf-scan">
            <button type="button" className="btn btn-lg" onClick={() => setScan({})}>
              <ScanLine size={18} aria-hidden="true" />
              {L('Scan paper with the camera', 'कैमरे से काग़ज़ स्कैन करें')}
            </button>
          </div>
          <PdfGate gate={gate} />
          {reading ? (
            <p className="hint" role="status">
              {L(`Opening ${reading}…`, `${reading} खुल रही है…`)}
            </p>
          ) : null}
          {error ? <ErrorText>{error}</ErrorText> : null}
        </>
      ) : (
        <div className="split">
          <section className="panel">
            <div className="toolbar">
              <div className="toolbar-group">
                <strong>
                  {L(
                    `${items.length} ${items.length === 1 ? 'item' : 'items'}, ${pageCount === 1 ? '1 page' : `${pageCount} pages`}`,
                    `${items.length} चीज़ें, ${pageCount} पेज`,
                  )}
                </strong>
                <span className="muted">· {formatBytes(totalSize)}</span>
              </div>
              <div className="toolbar-group">
                <label className="visually-hidden" htmlFor="img-pdf-sort">
                  {L('Sort images', 'तस्वीरों का क्रम')}
                </label>
                <select
                  id="img-pdf-sort"
                  className="select-inline"
                  value=""
                  onChange={(event) => {
                    if (event.target.value) sort(event.target.value as SortMode)
                  }}
                >
                  <option value="">{L('Sort…', 'क्रम…')}</option>
                  <option value="name-asc">{L('Name A → Z', 'नाम A → Z')}</option>
                  <option value="name-desc">{L('Name Z → A', 'नाम Z → A')}</option>
                  <option value="date-asc">{L('Oldest first', 'पुरानी पहले')}</option>
                  <option value="date-desc">{L('Newest first', 'नई पहले')}</option>
                </select>
                <button type="button" className="btn btn-sm" onClick={reverse}>
                  <ArrowUpDown size={15} aria-hidden="true" />
                  {L('Reverse', 'उल्टा करें')}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => rotateAll(90)}>
                  <RotateCw size={15} aria-hidden="true" />
                  {L('Rotate all', 'सब घुमाएँ')}
                </button>
                <button type="button" className="btn btn-sm btn-danger" onClick={() => clear()}>
                  <Trash2 size={15} aria-hidden="true" />
                  {L('Clear', 'सब हटाएँ')}
                </button>
              </div>
            </div>

            <SortableGrid
              ariaLabel={L('Pages, in order', 'पेज, क्रम से')}
              items={items}
              getKey={(item) => item.id}
              getLabel={(item) => {
                const pdf = pdfOf(item)
                return pdf
                  ? L(
                      `${item.name}, ${pdf.pages === 1 ? '1 page' : `${pdf.pages} pages`}`,
                      `${item.name}, ${pdf.pages} पेज`,
                    )
                  : item.name
              }}
              onMove={(from, to) => {
                move(from, to)
                setResult(null)
              }}
              cardProps={(item) => ({ 'data-excluded': Boolean(item.error) })}
              renderMedia={(item) =>
                item.error ? (
                  <p className="hint" role="alert" style={{ textAlign: 'center', padding: '0 0.5rem' }}>
                    {item.error}
                  </p>
                ) : item.thumbUrl ? (
                  <>
                    <img src={item.thumbUrl} alt="" draggable={false} />
                    {pdfOf(item) ? <span className="imgpdf-tag">PDF</span> : null}
                  </>
                ) : (
                  <span className="spinner" aria-label={L('Loading preview', 'झलक बन रही है')} />
                )
              }
              renderActions={(item) => (
                <>
                  {pdfOf(item) || item.error ? null : (
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={L(`Straighten ${item.name}`, `${item.name} सीधी करें`)}
                      title={L('Straighten a photo of paper', 'काग़ज़ की फ़ोटो सीधी करें')}
                      onClick={() => straighten(item)}
                    >
                      <Scan size={15} aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={L(`Rotate ${item.name} left`, `${item.name} बाएँ घुमाएँ`)}
                    title={L('Rotate left', 'बाएँ घुमाएँ')}
                    onClick={() => rotate(item.id, -90)}
                  >
                    <RotateCcw size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={L(`Rotate ${item.name} right`, `${item.name} दाएँ घुमाएँ`)}
                    title={L('Rotate right', 'दाएँ घुमाएँ')}
                    onClick={() => rotate(item.id, 90)}
                  >
                    <RotateCw size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={L(`Remove ${item.name}`, `${item.name} हटाएँ`)}
                    title={L('Remove', 'हटाएँ')}
                    onClick={() => remove(item.id)}
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                </>
              )}
            />

            <p className="hint" style={{ marginTop: '0.9rem' }}>
              {L(
                'Drag a picture to move it, or pick a new number from its badge.',
                'तस्वीर को खींचकर आगे-पीछे करें, या उसके नंबर से नई जगह चुनें।',
              )}{' '}
              <span className="for-keys">
                {L('With a keyboard, use Alt and the arrow keys.', 'कीबोर्ड से Alt और तीर वाली कुंजियाँ दबाएँ।')}
              </span>
            </p>

            <div style={{ marginTop: '1rem' }}>
              <DropZone
                camera
                compact
                multiple
                accept={ACCEPT}
                sample="photo"
                label={L('Add more pictures or PDFs', 'और तस्वीरें या PDF जोड़ें')}
                buttonLabel={L('Add files', 'फ़ाइलें जोड़ें')}
                onFiles={(files) => void addFiles(files)}
              />
              <button type="button" className="btn imgpdf-more" onClick={() => setScan({})}>
                <ScanLine size={16} aria-hidden="true" />
                {L('Scan paper', 'काग़ज़ स्कैन करें')}
              </button>
              <PdfGate gate={gate} />
              {reading ? (
                <p className="hint" role="status">
                  {L(`Opening ${reading}…`, `${reading} खुल रही है…`)}
                </p>
              ) : null}
            </div>
          </section>

          <aside className="panel">
            <div className="panel-title">
              <h2>{L('Page setup', 'पेज की सेटिंग')}</h2>
            </div>

            {firstGroup >= 0 ? <PagePreview items={groups[firstGroup]} number={firstNumber} settings={setup} /> : null}

            <Segmented
              label={L('Pictures on a page', 'एक पेज पर तस्वीरें')}
              value={String(settings.perPage)}
              onChange={(perPage) => update({ perPage: Number(perPage) as PerPage })}
              block
              options={PER_PAGE.map((count) => ({ value: String(count), label: String(count) }))}
            />

            <label className="field">
              <span>{L('Page size', 'पेज का आकार')}</span>
              <select value={paper} onChange={(e) => update({ pageSize: e.target.value as PageSize })}>
                {(Object.keys(sizes) as PageSize[])
                  .filter((size) => !several || size !== 'fit')
                  .map((size) => (
                    <option key={size} value={size}>
                      {sizes[size]}
                    </option>
                  ))}
              </select>
            </label>

            {paper !== 'fit' ? (
              <>
                <Segmented
                  label={L('Orientation', 'दिशा')}
                  value={settings.orientation}
                  onChange={(orientation) => update({ orientation })}
                  block
                  options={[
                    {
                      value: 'auto',
                      label: L('Auto', 'अपने आप'),
                      title: L('Landscape pages for wide images', 'चौड़ी तस्वीरों के लिए आड़े पेज'),
                    },
                    { value: 'portrait', label: L('Portrait', 'खड़ा') },
                    { value: 'landscape', label: L('Landscape', 'आड़ा') },
                  ]}
                />
                <Segmented
                  label={L('Image on page', 'पेज पर तस्वीर')}
                  value={settings.fit}
                  onChange={(fit) => update({ fit })}
                  block
                  options={[
                    { value: 'contain', label: L('Fit', 'पूरी दिखे'), title: L('The whole picture', 'पूरी तस्वीर') },
                    { value: 'cover', label: L('Fill', 'जगह भरे'), title: L('Cuts the edges', 'किनारे कटते हैं') },
                    {
                      value: 'stretch',
                      label: L('Stretch', 'खींचकर'),
                      title: L('Changes the shape', 'आकार बदल जाता है'),
                    },
                  ]}
                />
              </>
            ) : null}

            <Segmented
              label={L('Margin', 'हाशिया')}
              value={settings.margin}
              onChange={(margin) => update({ margin })}
              block
              options={[
                { value: 'none', label: L('None', 'नहीं') },
                { value: 'small', label: L('Small', 'छोटा') },
                { value: 'medium', label: L('Medium', 'मध्यम') },
                { value: 'large', label: L('Large', 'बड़ा') },
              ]}
            />

            <div className="doc-seg">
              <Segmented
                label={L('Quality', 'क्वालिटी')}
                value={settings.quality}
                onChange={(quality) => update({ quality })}
                block
                options={(Object.keys(QUALITY) as Quality[]).map((q) => ({
                  value: q,
                  label: qualities[q],
                  title: QUALITY[q].dpi ? `${QUALITY[q].dpi} dpi` : L('Every pixel', 'हर पिक्सेल'),
                }))}
              />
            </div>

            {settings.quality === 'original' ? (
              <p className="hint">
                {L(
                  'JPG photos go in unchanged, without the place they were taken. Cropped ones are saved again.',
                  'JPG फ़ोटो जैसी हैं वैसी जाती हैं, बस खींचने की जगह की जानकारी हट जाती है। कटी हुई फ़ोटो फिर से सेव होती हैं।',
                )}
              </p>
            ) : null}
            {paper !== 'fit' ? (
              <label className="row imgpdf-check">
                <input type="checkbox" checked={settings.card} onChange={(e) => update({ card: e.target.checked })} />
                {L('Real size of an ID card, 86 × 54 mm', 'पहचान पत्र का असली आकार, 86 × 54 mm')}
              </label>
            ) : null}

            <div className="grid-2">
              <label className="field">
                <span>{L('Page colour', 'पेज का रंग')}</span>
                <input
                  type="color"
                  value={settings.background}
                  onChange={(e) => update({ background: e.target.value })}
                />
              </label>
              <label className="field">
                <span>{L('File name', 'फ़ाइल का नाम')}</span>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="images" />
              </label>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-lg btn-block"
              disabled={!ready.length || busy || reading !== null}
              onClick={() => void build()}
            >
              {busy ? <span className="spinner" aria-hidden="true" /> : <FileDown size={18} aria-hidden="true" />}
              {busy
                ? L(`Building… ${Math.round(progress * 100)}%`, `बन रही है… ${Math.round(progress * 100)}%`)
                : L(
                    `Create PDF (${pageCount === 1 ? '1 page' : `${pageCount} pages`})`,
                    `PDF बनाएँ (${pageCount} पेज)`,
                  )}
            </button>
            {busy ? <JobProgress label={L('Building the PDF', 'PDF बन रही है')} value={progress} /> : null}
            <StatusText>
              {result && !busy
                ? L(
                    `Made ${result.file.name}, ${formatBytes(result.file.size)}. Ready to save.`,
                    `${result.file.name} बन गई, ${formatBytes(result.file.size)}। सहेजने के लिए तैयार।`,
                  )
                : null}
            </StatusText>
            {error ? <ErrorText>{error}</ErrorText> : null}

            {result ? (
              <div className="result-card">
                <div>
                  <strong>{result.file.name}</strong>
                  <span>{formatBytes(result.file.size)}</span>
                </div>
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => triggerDownload(result.file, result.file.name)}
                  >
                    <Download size={15} aria-hidden="true" />
                    {L('Download again', 'फिर से डाउनलोड करें')}
                  </button>
                  <a className="btn btn-sm" href={result.url} target="_blank" rel="noreferrer">
                    {L('Open', 'खोलें')}
                  </a>
                </div>
              </div>
            ) : null}

            <PresetBar
              toolId="image-pdf"
              example={L('Homework scans, A4', 'होमवर्क स्कैन, A4')}
              fields={{
                // Kept apart, so that settings saved before these two existed still open.
                settings: [
                  (({ pageSize, orientation, fit, margin, background, quality }) => ({
                    pageSize,
                    orientation,
                    fit,
                    margin,
                    background,
                    quality,
                  }))(settings),
                  update,
                ],
                sheet: [{ perPage: settings.perPage, card: settings.card }, update],
              }}
            />
            <SendTo from="image-pdf" files={result ? [result.file] : []} />
          </aside>
        </div>
      )}

      {!items.length ? (
        <div className="feature-strip">
          <div>
            <ScanLine size={18} aria-hidden="true" />
            <span>
              {L(
                'The camera finds the edges of paper, lays the page flat and takes the shadows off.',
                'कैमरा काग़ज़ के किनारे ढूँढता है, पेज सीधा करता है और परछाईं हटाता है।',
              )}
            </span>
          </div>
          <div>
            <ImagePlus size={18} aria-hidden="true" />
            <span>
              {L(
                'Two, four or six pictures on a page, for ID cards and receipts.',
                'पहचान पत्र और रसीदों के लिए एक पेज पर दो, चार या छह तस्वीरें।',
              )}
            </span>
          </div>
          <div>
            <FilePlus2 size={18} aria-hidden="true" />
            <span>
              {L('Put a PDF you already have between the pictures.', 'तस्वीरों के बीच अपनी कोई PDF भी रखें।')}
            </span>
          </div>
        </div>
      ) : null}
    </ToolLayout>
  )
}
