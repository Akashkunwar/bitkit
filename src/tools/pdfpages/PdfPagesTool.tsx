import { useMemo, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { NumberSlider } from '../../components/NumberSlider'
import { SendTo } from '../../components/SendTo'
import { PdfGate } from '../../components/PdfGate'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { loadPdfLib } from '../../lib/pdfLib'
import { useHandoff } from '../../lib/useHandoff'
import { usePdfGate, type OpenedPdf } from '../../lib/usePdfGate'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { PAGE_SIZES } from '../../lib/pageLayout'
import {
  N_UP_COUNTS,
  addMarginsPdf,
  autoLandscape,
  interleavePdfs,
  mmToPt,
  nUpCells,
  nUpGrid,
  nUpPdf,
  pageCountOf,
  pickPages,
  resizePdf,
  reverseOrder,
  selectPages,
  sheetSize,
  type NUpCount,
  type NUpOrder,
  type PickMode,
  type SheetOrientation,
  type SheetSize,
} from '../../lib/pdfPageTools'
import { useQueryMode } from '../../lib/useQueryMode'
import { useI18n } from '../../lib/i18n'
import { BlankPanel } from './BlankPanel'
import { HalvePanel, LongPanel, OverlayPanel, PosterPanel } from './LayoutPanels'
import { ResultPages } from './ResultPages'
import { SHEETS, type Loaded, type Work } from './panel'
import './pdfpages.css'

const TABS = [
  'nup',
  'interleave',
  'pick',
  'reverse',
  'resize',
  'margins',
  'blank',
  'halve',
  'poster',
  'long',
  'overlay',
] as const
/** Jobs with a panel and a button of their own. */
const OWN = ['blank', 'halve', 'poster', 'long', 'overlay'] as const
type Tab = (typeof TABS)[number]
type ResizeTarget = 'a4' | 'letter' | 'legal' | 'a3' | 'a5' | 'custom'

function isPdf(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
}

function baseName(name: string): string {
  return name.replace(/\.pdf$/i, '') || 'document'
}

async function readPdf({ file, bytes }: OpenedPdf): Promise<Loaded> {
  return { file, bytes, ...(await pageCountOf(bytes)) }
}

/** A small to-scale drawing of one N-up sheet, numbered in placement order. */
function SheetPreview({
  count,
  sheet,
  landscape,
  order,
  marginMm,
  gutterMm,
}: {
  count: NUpCount
  sheet: SheetSize
  landscape: boolean
  order: NUpOrder
  marginMm: number
  gutterMm: number
}) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const base = sheetSize(sheet)
  const size = landscape ? { width: base.height, height: base.width } : base
  let cells: ReturnType<typeof nUpCells> = []
  try {
    cells = nUpCells(size, nUpGrid(count, landscape), mmToPt(marginMm), mmToPt(gutterMm), order)
  } catch {
    cells = []
  }
  return (
    <svg
      className="ppt-sheet"
      viewBox={`0 0 ${size.width} ${size.height}`}
      role="img"
      aria-label={L(
        `${count} pages per ${landscape ? 'landscape' : 'portrait'} sheet, filled ${order === 'across' ? 'across then down' : 'down then across'}`,
        `${landscape ? 'आड़ी' : 'खड़ी'} शीट पर ${count} पेज, ${order === 'across' ? 'पहले दाईं ओर' : 'पहले नीचे'}`,
      )}
    >
      <rect x="0" y="0" width={size.width} height={size.height} className="ppt-sheet-paper" />
      {cells.map((cell, i) => (
        <g key={i}>
          <rect
            x={cell.x}
            y={size.height - cell.y - cell.height}
            width={cell.width}
            height={cell.height}
            className="ppt-sheet-cell"
          />
          <text
            x={cell.x + cell.width / 2}
            y={size.height - cell.y - cell.height / 2}
            className="ppt-sheet-num"
            fontSize={Math.min(cell.width, cell.height) * 0.35}
          >
            {i + 1}
          </text>
        </g>
      ))}
    </svg>
  )
}

export default function PdfPagesTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [tab, setTab] = useQueryMode<Tab>(TABS, 'nup')
  const [main, setMain] = useState<Loaded | null>(null)
  const [backs, setBacks] = useState<Loaded | null>(null)
  const [layer, setLayer] = useState<{ name: string; bytes: Uint8Array; pages: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [output, setOutput] = useState<File | null>(null)
  const runId = useRef(0)
  const gate = usePdfGate()

  // N-up
  const [count, setCount] = useState<NUpCount>(4)
  const [sheet, setSheet] = useState<SheetSize>('a4')
  const [orientation, setOrientation] = useState<SheetOrientation>('auto')
  const [order, setOrder] = useState<NUpOrder>('across')
  const [marginMm, setMarginMm] = useState(8)
  const [gutterMm, setGutterMm] = useState(4)
  const [borders, setBorders] = useState(false)

  // Interleave
  const [twoFiles, setTwoFiles] = useState<'two' | 'one'>('two')
  const [backsReversed, setBacksReversed] = useState(true)

  // Odd / even
  const [pick, setPick] = useState<PickMode>('odd')
  const [every, setEvery] = useState(2)
  const [startPage, setStartPage] = useState(2)

  // Resize
  const [target, setTarget] = useState<ResizeTarget>('a4')
  const [customW, setCustomW] = useState(210)
  const [customH, setCustomH] = useState(297)
  const [resizeOrient, setResizeOrient] = useState<'match' | 'portrait' | 'landscape'>('match')
  const [resizeMode, setResizeMode] = useState<'fit' | 'box'>('fit')

  // Margins
  const [uniform, setUniform] = useState(true)
  const [all, setAll] = useState(10)
  const [top, setTop] = useState(10)
  const [right, setRight] = useState(10)
  const [bottom, setBottom] = useState(10)
  const [left, setLeft] = useState(10)

  const load = async (files: File[], into: 'main' | 'backs') => {
    const pdfs = files.filter(isPdf)
    if (!pdfs.length) {
      setError(L('That is not a PDF. Choose a PDF file.', 'यह PDF नहीं है। PDF फ़ाइल चुनें।'))
      return
    }
    const token = ++runId.current
    setBusy(false)
    setDone(null)
    setError(null)
    setOutput(null)
    try {
      // Two PDFs dropped at once on the main zone in Interleave: fronts and backs.
      const pair = into === 'main' && tab === 'interleave'
      const opened = await gate.open(pdfs.slice(0, pair ? 2 : 1))
      if (!opened?.length || runId.current !== token) return
      const first = await readPdf(opened[0])
      const second = opened[1] ? await readPdf(opened[1]) : null
      if (runId.current !== token) return
      if (into === 'main') {
        setMain(first)
        if (second) {
          setBacks(second)
          setTwoFiles('two')
        }
      } else setBacks(first)
    } catch (err) {
      if (runId.current !== token) return
      setError(err instanceof Error ? err.message : L('Could not read that PDF.', 'यह PDF पढ़ी नहीं जा सकी।'))
    }
  }

  const loadLayer = async (files: File[]) => {
    const [file] = files
    if (!file) return
    const token = ++runId.current
    setBusy(false)
    setError(null)
    setOutput(null)
    setDone(null)
    try {
      let bytes: Uint8Array
      if (isPdf(file)) {
        const opened = await gate.open([file])
        if (!opened?.length) return
        bytes = opened[0].bytes
      } else {
        const { pictureToPdf } = await import('../../lib/picturePage')
        bytes = await pictureToPdf(file)
      }
      const { pages } = await pageCountOf(bytes)
      if (runId.current === token) setLayer({ name: file.name, bytes, pages })
    } catch (err) {
      if (runId.current !== token) return
      setError(err instanceof Error ? err.message : L('Could not read that file.', 'यह फ़ाइल पढ़ी नहीं जा सकी।'))
    }
  }

  useWarmEngine(loadPdfLib)

  useHandoff((payload) => {
    if (payload.files?.length) void load(payload.files, 'main')
  })

  const pickedCount = useMemo(
    () => (main ? pickPages(main.pages, pick, every, startPage).length : 0),
    [main, pick, every, startPage],
  )

  const landscapePreview =
    orientation === 'auto'
      ? autoLandscape(main?.first ?? sheetSize('a4'), sheetSize(sheet), count, mmToPt(marginMm), mmToPt(gutterMm))
      : orientation === 'landscape'

  const make = async (work: Work) => {
    if (!main) return
    const token = ++runId.current
    setBusy(true)
    setError(null)
    setDone(null)
    setOutput(null)
    // Lets the page show that it is working before the work takes the thread.
    await new Promise((resolve) => setTimeout(resolve, 20))
    try {
      const { bytes, name, told } = await work(main, baseName(main.file.name))
      if (runId.current !== token) return
      const file = new File([bytes as BlobPart], name, { type: 'application/pdf' })
      setOutput(file)
      setDone(
        [
          L(`The new PDF is ready, ${formatBytes(file.size)}.`, `नई PDF तैयार है, ${formatBytes(file.size)}।`),
          told ?? '',
        ].join(' '),
      )
      setBusy(false)
      const saved = await downloadNamed(file, name)
      if (runId.current === token && saved && saved !== name)
        setOutput(new File([file], saved, { type: 'application/pdf' }))
    } catch (err) {
      if (runId.current !== token) return
      setError(err instanceof Error ? err.message : L('That did not work.', 'यह काम नहीं हुआ।'))
    } finally {
      if (runId.current === token) setBusy(false)
    }
  }

  const run = () =>
    make(async (main, base) => {
      let bytes: Uint8Array
      let name: string
      if (tab === 'nup') {
        bytes = await nUpPdf(main.bytes, { count, sheet, orientation, order, marginMm, gutterMm, borders })
        name = `${base}-${count}-up.pdf`
      } else if (tab === 'interleave') {
        if (twoFiles === 'two' && !backs)
          throw new Error(L('Add the PDF of back pages too.', 'पिछले पन्नों की PDF भी डालें।'))
        bytes = await interleavePdfs(main.bytes, twoFiles === 'two' ? (backs?.bytes ?? null) : null, backsReversed)
        name = `${base}-interleaved.pdf`
      } else if (tab === 'pick') {
        const indices = pickPages(main.pages, pick, every, startPage)
        if (!indices.length) throw new Error(L('No pages match that choice.', 'इस चुनाव में कोई पेज नहीं आता।'))
        bytes = await selectPages(main.bytes, indices)
        name = `${base}-${pick === 'nth' ? `every-${every}` : pick}.pdf`
      } else if (tab === 'reverse') {
        bytes = await selectPages(main.bytes, reverseOrder(main.pages))
        name = `${base}-reversed.pdf`
      } else if (tab === 'resize') {
        const [w, h] = target === 'custom' ? [mmToPt(customW), mmToPt(customH)] : PAGE_SIZES[target]
        if (!(w >= 36 && h >= 36))
          throw new Error(
            L('Pages must be at least 13 mm on each side.', 'पेज हर तरफ़ से कम से कम 13 mm का होना चाहिए।'),
          )
        bytes = await resizePdf(main.bytes, {
          size: { width: w, height: h },
          orientation: resizeOrient,
          mode: resizeMode,
        })
        name = `${base}-${target}.pdf`
      } else {
        const sides = uniform ? { top: all, right: all, bottom: all, left: all } : { top, right, bottom, left }
        bytes = await addMarginsPdf(main.bytes, {
          top: mmToPt(sides.top),
          right: mmToPt(sides.right),
          bottom: mmToPt(sides.bottom),
          left: mmToPt(sides.left),
        })
        name = `${base}-margins.pdf`
      }
      return { bytes, name }
    })

  const actionLabel: Partial<Record<Tab, string>> = {
    nup: L(`Make ${count}-up PDF`, `एक शीट पर ${count} पेज वाली PDF बनाएँ`),
    interleave: L('Interleave and download', 'आगे-पीछे मिलाएँ और डाउनलोड करें'),
    pick: L(`Extract ${pickedCount} page${pickedCount === 1 ? '' : 's'}`, `${pickedCount} पेज निकालें`),
    reverse: L('Reverse and download', 'उल्टा क्रम करें और डाउनलोड करें'),
    resize: L('Resize and download', 'आकार बदलें और डाउनलोड करें'),
    margins: L('Add margins and download', 'हाशिया जोड़ें और डाउनलोड करें'),
  }

  const mmField = (label: string, value: number, set: (v: number) => void, max = 100) => (
    <label className="field" key={label}>
      <span>{label}</span>
      <input
        className="text-input"
        type="number"
        inputMode="decimal"
        min={0}
        max={max}
        step={1}
        value={value}
        onChange={(e) => set(Math.max(0, Number(e.target.value) || 0))}
      />
    </label>
  )

  return (
    <ToolLayout
      title={L('PDF page tools', 'PDF पेज टूल')}
      lede={L(
        'Several pages on one sheet, posters, empty pages out, wide scans cut in two, letterheads, new page sizes, margins and more.',
        'एक शीट पर कई पेज, पोस्टर, ख़ाली पेज हटाना, चौड़े स्कैन दो में काटना, लेटरहेड, पेज का नया आकार, हाशिया और बहुत कुछ।',
      )}
    >
      <DropZone
        accept="application/pdf,.pdf"
        multiple={tab === 'interleave'}
        label={
          tab === 'interleave'
            ? L(
                'Drop the PDF of front pages, or both PDFs at once.',
                'सामने के पन्नों की PDF डालें, या दोनों PDF एक साथ।',
              )
            : L('Drop a PDF.', 'PDF यहाँ डालें।')
        }
        hint={L(
          'Pages are copied as they are: text stays text.',
          'पेज जैसे हैं वैसे ही रहते हैं: टेक्स्ट टेक्स्ट ही रहता है।',
        )}
        onFiles={(files) => void load(files, 'main')}
      />

      <PdfGate gate={gate} />

      <div className="split">
        <section className="panel">
          <div className="doc-seg doc-seg-sm">
            <Segmented
              label={L('Job', 'काम')}
              value={tab}
              onChange={(next) => {
                setTab(next)
                setError(null)
                setDone(null)
                setOutput(null)
              }}
              options={[
                { value: 'nup', label: L('N-up', 'एक शीट पर कई') },
                { value: 'interleave', label: L('Interleave', 'आगे-पीछे मिलाएँ') },
                { value: 'pick', label: L('Odd / even', 'विषम / सम') },
                { value: 'reverse', label: L('Reverse', 'उल्टा क्रम') },
                { value: 'resize', label: L('Resize', 'आकार') },
                { value: 'margins', label: L('Margins', 'हाशिया') },
                { value: 'blank', label: L('Empty pages', 'ख़ाली पेज') },
                { value: 'halve', label: L('Cut in two', 'दो में काटें') },
                { value: 'poster', label: L('Poster', 'पोस्टर') },
                { value: 'long', label: L('One long page', 'एक लंबा पेज') },
                { value: 'overlay', label: L('Letterhead', 'लेटरहेड') },
              ]}
            />
          </div>

          {main ? (
            <p className="hint">
              {tab === 'interleave' && twoFiles === 'two' ? L('Fronts: ', 'सामने के पन्ने: ') : ''}
              {main.file.name} · {L(main.pages === 1 ? '1 page' : `${main.pages} pages`, `${main.pages} पेज`)}
            </p>
          ) : (
            <p className="muted">{L('No PDF loaded.', 'अभी कोई PDF नहीं है।')}</p>
          )}

          {tab === 'nup' ? (
            <div className="ppt-nup">
              <div className="ppt-controls">
                <Segmented
                  label={L('Pages per sheet', 'एक शीट पर पेज')}
                  value={String(count)}
                  onChange={(v) => setCount(Number(v) as NUpCount)}
                  options={N_UP_COUNTS.map((n) => ({ value: String(n), label: String(n) }))}
                />
                <div className="grid-2">
                  <label className="field">
                    <span>{L('Sheet', 'शीट')}</span>
                    <select
                      className="text-input"
                      value={sheet}
                      onChange={(e) => setSheet(e.target.value as SheetSize)}
                    >
                      {SHEETS.map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>{L('Orientation', 'दिशा')}</span>
                    <select
                      className="text-input"
                      value={orientation}
                      onChange={(e) => setOrientation(e.target.value as SheetOrientation)}
                    >
                      <option value="auto">{L('Auto (largest pages)', 'अपने आप (सबसे बड़े पेज)')}</option>
                      <option value="portrait">{L('Portrait', 'खड़ा')}</option>
                      <option value="landscape">{L('Landscape', 'आड़ा')}</option>
                    </select>
                  </label>
                </div>
                <div className="doc-seg">
                  <Segmented
                    label={L('Order', 'क्रम')}
                    value={order}
                    onChange={setOrder}
                    options={[
                      { value: 'across', label: L('Across, then down', 'पहले दाईं ओर, फिर नीचे') },
                      { value: 'down', label: L('Down, then across', 'पहले नीचे, फिर दाईं ओर') },
                    ]}
                  />
                </div>
                <div className="grid-2">
                  <NumberSlider
                    label={L('Margin', 'हाशिया')}
                    suffix="mm"
                    value={marginMm}
                    onChange={setMarginMm}
                    min={0}
                    max={30}
                  />
                  <NumberSlider
                    label={L('Gutter', 'पेजों के बीच जगह')}
                    suffix="mm"
                    value={gutterMm}
                    onChange={setGutterMm}
                    min={0}
                    max={20}
                  />
                </div>
                <label className="row">
                  <input type="checkbox" checked={borders} onChange={(e) => setBorders(e.target.checked)} />
                  {L('Draw a thin border round each page', 'हर पेज के चारों ओर पतली रेखा बनाएँ')}
                </label>
              </div>
              <SheetPreview
                count={count}
                sheet={sheet}
                landscape={landscapePreview}
                order={order}
                marginMm={marginMm}
                gutterMm={gutterMm}
              />
            </div>
          ) : null}

          {tab === 'interleave' ? (
            <>
              <Segmented
                label={L('Scans', 'स्कैन')}
                value={twoFiles}
                onChange={setTwoFiles}
                options={[
                  { value: 'two', label: L('Two PDFs: fronts and backs', 'दो PDF: सामने और पीछे') },
                  {
                    value: 'one',
                    label: L('One PDF: backs in the second half', 'एक PDF: पीछे के पन्ने दूसरे हिस्से में'),
                  },
                ]}
              />
              {twoFiles === 'two' ? (
                <>
                  <DropZone
                    compact
                    accept="application/pdf,.pdf"
                    label={L('Drop the backs PDF.', 'पीछे के पन्नों की PDF डालें।')}
                    buttonLabel={L('Choose backs', 'पीछे के पन्ने चुनें')}
                    onFiles={(files) => void load(files, 'backs')}
                  />
                  <p className="hint">
                    {backs
                      ? L(
                          `Backs: ${backs.file.name} · ${backs.pages === 1 ? '1 page' : `${backs.pages} pages`}`,
                          `पीछे के पन्ने: ${backs.file.name} · ${backs.pages} पेज`,
                        )
                      : L('No PDF of back pages yet.', 'पीछे के पन्नों की PDF अभी नहीं है।')}
                  </p>
                </>
              ) : null}
              <label className="row">
                <input type="checkbox" checked={backsReversed} onChange={(e) => setBacksReversed(e.target.checked)} />
                {L(
                  'Backs are in reverse order (the stack was turned over to scan)',
                  'पीछे के पन्ने उल्टे क्रम में हैं (गड्डी पलटकर स्कैन की गई थी)',
                )}
              </label>
              <p className="hint">
                {L(
                  'The result reads front 1, back 1, front 2, back 2… Extra pages on either side go at the end.',
                  'नतीजा ऐसे चलता है: सामने 1, पीछे 1, सामने 2, पीछे 2… बचे हुए पेज आख़िर में जाते हैं।',
                )}
              </p>
            </>
          ) : null}

          {tab === 'pick' ? (
            <>
              <Segmented
                label={L('Keep', 'ये रखें')}
                value={pick}
                onChange={setPick}
                options={[
                  { value: 'odd', label: L('Odd pages', 'विषम पेज') },
                  { value: 'even', label: L('Even pages', 'सम पेज') },
                  { value: 'nth', label: L('Every Nth page', 'हर कुछ पेज बाद') },
                ]}
              />
              {pick === 'nth' ? (
                <div className="grid-2">
                  <label className="field">
                    <span>{L('Every', 'हर')}</span>
                    <input
                      className="text-input"
                      type="number"
                      min={1}
                      value={every}
                      onChange={(e) => setEvery(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                    />
                  </label>
                  <label className="field">
                    <span>{L('Starting at page', 'इस पेज से शुरू')}</span>
                    <input
                      className="text-input"
                      type="number"
                      min={1}
                      value={startPage}
                      onChange={(e) => setStartPage(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                    />
                  </label>
                </div>
              ) : null}
              {main ? (
                <p className="hint">
                  {L(`${pickedCount} of ${main.pages} pages:`, `${main.pages} में से ${pickedCount} पेज:`)}{' '}
                  {pickPages(main.pages, pick, every, startPage)
                    .slice(0, 12)
                    .map((i) => i + 1)
                    .join(', ')}
                  {pickedCount > 12 ? '…' : ''}
                </p>
              ) : null}
            </>
          ) : null}

          {tab === 'reverse' ? (
            <p className="hint">
              {L(
                'The last page becomes the first. Nothing else changes.',
                'आख़िरी पेज पहला बन जाता है। और कुछ नहीं बदलता।',
              )}
            </p>
          ) : null}

          {tab === 'resize' ? (
            <>
              <div className="grid-2">
                <label className="field">
                  <span>{L('New size', 'नया आकार')}</span>
                  <select
                    className="text-input"
                    value={target}
                    onChange={(e) => setTarget(e.target.value as ResizeTarget)}
                  >
                    <option value="a4">A4</option>
                    <option value="letter">Letter</option>
                    <option value="legal">Legal</option>
                    <option value="a3">A3</option>
                    <option value="a5">A5</option>
                    <option value="custom">{L('Custom', 'अपना आकार')}</option>
                  </select>
                </label>
                <label className="field">
                  <span>{L('Orientation', 'दिशा')}</span>
                  <select
                    className="text-input"
                    value={resizeOrient}
                    onChange={(e) => setResizeOrient(e.target.value as typeof resizeOrient)}
                  >
                    <option value="match">{L('Match each page', 'हर पेज जैसा')}</option>
                    <option value="portrait">{L('Portrait', 'खड़ा')}</option>
                    <option value="landscape">{L('Landscape', 'आड़ा')}</option>
                  </select>
                </label>
                {target === 'custom' ? (
                  <>
                    {mmField(L('Width (mm)', 'चौड़ाई (mm)'), customW, setCustomW, 2000)}
                    {mmField(L('Height (mm)', 'ऊँचाई (mm)'), customH, setCustomH, 2000)}
                  </>
                ) : null}
              </div>
              <Segmented
                label={L('How', 'कैसे')}
                value={resizeMode}
                onChange={setResizeMode}
                options={[
                  { value: 'fit', label: L('Scale content to fit', 'सब कुछ आकार में समाएँ') },
                  { value: 'box', label: L('Change the page box only', 'सिर्फ़ पेज का आकार बदलें') },
                ]}
              />
              <p className="hint">
                {resizeMode === 'fit'
                  ? L(
                      'Each page is scaled to fit and centred, keeping its shape. Nothing is cut off. What was typed into a form becomes part of the page, and links stop working.',
                      'हर पेज अपना आकार-अनुपात रखते हुए बीच में समाया जाता है। कुछ कटता नहीं। फ़ॉर्म में लिखा हुआ पेज का हिस्सा बन जाता है और लिंक काम नहीं करते।',
                    )
                  : L(
                      'The page gets the new size around its centre. What is on it keeps its size, so a smaller page trims the edges and a larger one adds white space.',
                      'पेज को बीच से नया आकार मिलता है। उस पर बनी चीज़ें उतनी ही रहती हैं, इसलिए छोटा पेज किनारे काटता है और बड़ा पेज ख़ाली जगह जोड़ता है।',
                    )}
              </p>
            </>
          ) : null}

          {tab === 'margins' ? (
            <>
              <label className="row">
                <input type="checkbox" checked={uniform} onChange={(e) => setUniform(e.target.checked)} />
                {L('Same margin on every side', 'चारों ओर एक जैसा हाशिया')}
              </label>
              {uniform ? (
                <NumberSlider
                  label={L('Margin', 'हाशिया')}
                  suffix="mm"
                  value={all}
                  onChange={setAll}
                  min={0}
                  max={50}
                  typedMax={500}
                />
              ) : (
                <div className="grid-2">
                  {mmField(L('Top (mm)', 'ऊपर (mm)'), top, setTop, 500)}
                  {mmField(L('Right (mm)', 'दाएँ (mm)'), right, setRight, 500)}
                  {mmField(L('Bottom (mm)', 'नीचे (mm)'), bottom, setBottom, 500)}
                  {mmField(L('Left (mm)', 'बाएँ (mm)'), left, setLeft, 500)}
                </div>
              )}
              <p className="hint">
                {L(
                  'The pages get bigger; the content keeps its size and position. Good for binding or notes.',
                  'पेज बड़े हो जाते हैं; उन पर बनी चीज़ें अपनी जगह और आकार में रहती हैं। जिल्द या नोट्स के लिए अच्छा।',
                )}
              </p>
            </>
          ) : null}

          {tab === 'blank' ? (
            <BlankPanel key={main ? `${main.file.name} ${main.file.size}` : ''} main={main} busy={busy} make={make} />
          ) : null}
          {tab === 'halve' ? <HalvePanel main={main} busy={busy} make={make} /> : null}
          {tab === 'poster' ? <PosterPanel main={main} busy={busy} make={make} /> : null}
          {tab === 'long' ? <LongPanel main={main} busy={busy} make={make} /> : null}
          {tab === 'overlay' ? (
            <OverlayPanel
              main={main}
              busy={busy}
              make={make}
              layer={layer}
              onLayer={(files) => void loadLayer(files)}
            />
          ) : null}

          {(OWN as readonly Tab[]).includes(tab) ? null : (
            <div className="row ppt-actions">
              <button type="button" className="btn btn-primary" disabled={!main || busy} onClick={() => void run()}>
                {busy ? L('Working…', 'काम चल रहा है…') : actionLabel[tab]}
              </button>
            </div>
          )}
          <StatusText busy={busy && L('Working on the PDF…', 'PDF पर काम चल रहा है…')}>{done}</StatusText>
          {error ? <ErrorText>{error}</ErrorText> : null}
          {output ? (
            <>
              <button
                type="button"
                className="btn btn-sm ppt-again"
                onClick={() => void downloadNamed(output, output.name)}
              >
                <Download size={15} aria-hidden="true" />
                {L('Download again', 'फिर से डाउनलोड करें')}
              </button>
              <ResultPages file={output} />
              <SendTo from="pdfpages" files={[output]} />
            </>
          ) : null}
        </section>

        <aside className="panel">
          <h2>{L('What each job does', 'हर काम क्या करता है')}</h2>
          <dl className="ppt-help">
            <dt>{L('N-up', 'एक शीट पर कई')}</dt>
            <dd>
              {L(
                'Several pages shrunk onto one sheet, for handouts or saving paper.',
                'कई पेज छोटे करके एक शीट पर, बाँटने या काग़ज़ बचाने के लिए।',
              )}
            </dd>
            <dt>{L('Interleave', 'आगे-पीछे मिलाएँ')}</dt>
            <dd>
              {L(
                'Merges a scan of front sides with a scan of back sides into one double-sided document.',
                'सामने और पीछे के पन्नों के अलग स्कैन को मिलाकर एक दोतरफ़ा दस्तावेज़ बनाता है।',
              )}
            </dd>
            <dt>{L('Odd / even', 'विषम / सम')}</dt>
            <dd>
              {L(
                'Keeps odd pages, even pages, or every Nth page, for manual duplex printing.',
                'विषम, सम या हर कुछ पेज बाद वाले पेज रखता है, हाथ से दोनों तरफ़ छापने के लिए।',
              )}
            </dd>
            <dt>{L('Reverse', 'उल्टा क्रम')}</dt>
            <dd>{L('Turns the page order around.', 'पेजों का क्रम उल्टा करता है।')}</dd>
            <dt>{L('Resize', 'आकार')}</dt>
            <dd>{L('Moves every page onto one paper size.', 'हर पेज को एक ही आकार के काग़ज़ पर लाता है।')}</dd>
            <dt>{L('Margins', 'हाशिया')}</dt>
            <dd>{L('Adds white space round the pages.', 'पेजों के चारों ओर ख़ाली जगह जोड़ता है।')}</dd>
            <dt>{L('Empty pages', 'ख़ाली पेज')}</dt>
            <dd>{L('Finds and takes out the empty backs of a scan.', 'स्कैन के ख़ाली पन्ने ढूँढकर हटाता है।')}</dd>
            <dt>{L('Cut in two', 'दो में काटें')}</dt>
            <dd>{L('Turns one wide scan into two pages.', 'एक चौड़े स्कैन के दो पेज बनाता है।')}</dd>
            <dt>{L('Poster', 'पोस्टर')}</dt>
            <dd>{L('Spreads one page over many sheets.', 'एक पेज को कई शीट पर फैलाता है।')}</dd>
            <dt>{L('One long page', 'एक लंबा पेज')}</dt>
            <dd>{L('Joins all pages under each other.', 'सब पेज एक के नीचे एक जोड़ता है।')}</dd>
            <dt>{L('Letterhead', 'लेटरहेड')}</dt>
            <dd>{L('Lays another PDF or a picture over every page.', 'हर पेज पर दूसरी PDF या तस्वीर लगाता है।')}</dd>
          </dl>
        </aside>
      </div>
    </ToolLayout>
  )
}
