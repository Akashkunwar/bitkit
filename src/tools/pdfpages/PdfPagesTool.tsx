import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { NumberSlider } from '../../components/NumberSlider'
import { SendTo } from '../../components/SendTo'
import { downloadNamed } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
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

type Tab = 'nup' | 'interleave' | 'pick' | 'reverse' | 'resize' | 'margins'
type Loaded = {
  file: File
  bytes: Uint8Array
  pages: number
  encrypted: boolean
  first: { width: number; height: number } | null
}
type ResizeTarget = 'a4' | 'letter' | 'legal' | 'a3' | 'a5' | 'custom'

const SHEETS: [SheetSize, string][] = [
  ['a4', 'A4'],
  ['letter', 'Letter'],
  ['a3', 'A3'],
  ['legal', 'Legal'],
]

function isPdf(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
}

function baseName(name: string): string {
  return name.replace(/\.pdf$/i, '') || 'document'
}

async function readPdf(file: File): Promise<Loaded> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const { pages, encrypted, first } = await pageCountOf(bytes)
  return { file, bytes, pages, encrypted, first }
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
      aria-label={`${count} pages per ${landscape ? 'landscape' : 'portrait'} sheet, filled ${order === 'across' ? 'across then down' : 'down then across'}`}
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
  const [tab, setTab] = useState<Tab>('nup')
  const [main, setMain] = useState<Loaded | null>(null)
  const [backs, setBacks] = useState<Loaded | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [output, setOutput] = useState<File | null>(null)
  const runId = useRef(0)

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
      setError('Drop a PDF file.')
      return
    }
    const token = ++runId.current
    setBusy(false)
    setError(null)
    setOutput(null)
    try {
      const first = await readPdf(pdfs[0])
      // Two PDFs dropped at once on the main zone in Interleave: fronts and backs.
      const second = into === 'main' && tab === 'interleave' && pdfs[1] ? await readPdf(pdfs[1]) : null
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
      setError(err instanceof Error ? `Could not read that PDF: ${err.message}` : 'Could not read that PDF.')
    }
  }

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

  const locked = [main, tab === 'interleave' && twoFiles === 'two' ? backs : null].find((f) => f?.encrypted)

  const run = async () => {
    if (!main) return
    if (locked) {
      setError(`${locked.file.name} is encrypted. Remove its password first, then come back.`)
      return
    }
    const token = ++runId.current
    setBusy(true)
    setError(null)
    try {
      const base = baseName(main.file.name)
      let bytes: Uint8Array
      let name: string
      if (tab === 'nup') {
        bytes = await nUpPdf(main.bytes, { count, sheet, orientation, order, marginMm, gutterMm, borders })
        name = `${base}-${count}-up.pdf`
      } else if (tab === 'interleave') {
        if (twoFiles === 'two' && !backs) throw new Error('Add the PDF of back pages too.')
        bytes = await interleavePdfs(main.bytes, twoFiles === 'two' ? (backs?.bytes ?? null) : null, backsReversed)
        name = `${base}-interleaved.pdf`
      } else if (tab === 'pick') {
        const indices = pickPages(main.pages, pick, every, startPage)
        if (!indices.length) throw new Error('No pages match that choice.')
        bytes = await selectPages(main.bytes, indices)
        name = `${base}-${pick === 'nth' ? `every-${every}` : pick}.pdf`
      } else if (tab === 'reverse') {
        bytes = await selectPages(main.bytes, reverseOrder(main.pages))
        name = `${base}-reversed.pdf`
      } else if (tab === 'resize') {
        const [w, h] = target === 'custom' ? [mmToPt(customW), mmToPt(customH)] : PAGE_SIZES[target]
        if (!(w >= 36 && h >= 36)) throw new Error('Pages must be at least 13 mm on each side.')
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
      if (runId.current !== token) return
      const blob = new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/pdf' })
      const saved = await downloadNamed(blob, name)
      if (runId.current !== token) return
      if (saved) setOutput(new File([blob], saved, { type: 'application/pdf' }))
    } catch (err) {
      if (runId.current !== token) return
      setError(err instanceof Error ? err.message : 'That did not work.')
    } finally {
      if (runId.current === token) setBusy(false)
    }
  }

  const actionLabel: Record<Tab, string> = {
    nup: `Make ${count}-up PDF`,
    interleave: 'Interleave and download',
    pick: `Extract ${pickedCount} page${pickedCount === 1 ? '' : 's'}`,
    reverse: 'Reverse and download',
    resize: 'Resize and download',
    margins: 'Add margins and download',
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
    <ToolLayout title="PDF page tools" lede="N-up, interleave scans, odd or even pages, reverse, resize, and margins.">
      <DropZone
        accept="application/pdf,.pdf"
        multiple={tab === 'interleave'}
        label={tab === 'interleave' ? 'Drop the fronts PDF, or both PDFs at once.' : 'Drop a PDF.'}
        hint="Pages are copied as they are: text stays text. Nothing is uploaded."
        onFiles={(files) => void load(files, 'main')}
      />

      <div className="split">
        <section className="panel">
          <Segmented
            label="Job"
            value={tab}
            onChange={(next) => {
              setTab(next)
              setError(null)
            }}
            options={[
              { value: 'nup', label: 'N-up' },
              { value: 'interleave', label: 'Interleave' },
              { value: 'pick', label: 'Odd / even' },
              { value: 'reverse', label: 'Reverse' },
              { value: 'resize', label: 'Resize' },
              { value: 'margins', label: 'Margins' },
            ]}
          />

          {main ? (
            <p className="hint">
              {tab === 'interleave' && twoFiles === 'two' ? 'Fronts: ' : ''}
              {main.file.name} · {main.pages} page{main.pages === 1 ? '' : 's'}
              {main.encrypted ? ' · encrypted' : ''}
            </p>
          ) : (
            <p className="muted">No PDF loaded.</p>
          )}

          {tab === 'nup' ? (
            <div className="ppt-nup">
              <div className="ppt-controls">
                <Segmented
                  label="Pages per sheet"
                  value={String(count)}
                  onChange={(v) => setCount(Number(v) as NUpCount)}
                  options={N_UP_COUNTS.map((n) => ({ value: String(n), label: String(n) }))}
                />
                <div className="grid-2">
                  <label className="field">
                    <span>Sheet</span>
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
                    <span>Orientation</span>
                    <select
                      className="text-input"
                      value={orientation}
                      onChange={(e) => setOrientation(e.target.value as SheetOrientation)}
                    >
                      <option value="auto">Auto (largest pages)</option>
                      <option value="portrait">Portrait</option>
                      <option value="landscape">Landscape</option>
                    </select>
                  </label>
                </div>
                <Segmented
                  label="Order"
                  value={order}
                  onChange={setOrder}
                  options={[
                    { value: 'across', label: 'Across, then down' },
                    { value: 'down', label: 'Down, then across' },
                  ]}
                />
                <div className="grid-2">
                  <NumberSlider label="Margin" suffix="mm" value={marginMm} onChange={setMarginMm} min={0} max={30} />
                  <NumberSlider label="Gutter" suffix="mm" value={gutterMm} onChange={setGutterMm} min={0} max={20} />
                </div>
                <label className="row">
                  <input type="checkbox" checked={borders} onChange={(e) => setBorders(e.target.checked)} />
                  Draw a thin border round each page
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
                label="Scans"
                value={twoFiles}
                onChange={setTwoFiles}
                options={[
                  { value: 'two', label: 'Two PDFs: fronts and backs' },
                  { value: 'one', label: 'One PDF: backs in the second half' },
                ]}
              />
              {twoFiles === 'two' ? (
                <>
                  <DropZone
                    compact
                    accept="application/pdf,.pdf"
                    label="Drop the backs PDF."
                    buttonLabel="Choose backs"
                    onFiles={(files) => void load(files, 'backs')}
                  />
                  <p className="hint">
                    {backs
                      ? `Backs: ${backs.file.name} · ${backs.pages} page${backs.pages === 1 ? '' : 's'}${backs.encrypted ? ' · encrypted' : ''}`
                      : 'No backs PDF yet.'}
                  </p>
                </>
              ) : null}
              <label className="row">
                <input type="checkbox" checked={backsReversed} onChange={(e) => setBacksReversed(e.target.checked)} />
                Backs are in reverse order (the stack was turned over to scan)
              </label>
              <p className="hint">
                The result reads front 1, back 1, front 2, back 2… Extra pages on either side go at the end.
              </p>
            </>
          ) : null}

          {tab === 'pick' ? (
            <>
              <Segmented
                label="Keep"
                value={pick}
                onChange={setPick}
                options={[
                  { value: 'odd', label: 'Odd pages' },
                  { value: 'even', label: 'Even pages' },
                  { value: 'nth', label: 'Every Nth page' },
                ]}
              />
              {pick === 'nth' ? (
                <div className="grid-2">
                  <label className="field">
                    <span>Every</span>
                    <input
                      className="text-input"
                      type="number"
                      min={1}
                      value={every}
                      onChange={(e) => setEvery(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                    />
                  </label>
                  <label className="field">
                    <span>Starting at page</span>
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
                  {pickedCount} of {main.pages} pages:{' '}
                  {pickPages(main.pages, pick, every, startPage)
                    .slice(0, 12)
                    .map((i) => i + 1)
                    .join(', ')}
                  {pickedCount > 12 ? '…' : ''}
                </p>
              ) : null}
            </>
          ) : null}

          {tab === 'reverse' ? <p className="hint">The last page becomes the first. Nothing else changes.</p> : null}

          {tab === 'resize' ? (
            <>
              <div className="grid-2">
                <label className="field">
                  <span>New size</span>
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
                    <option value="custom">Custom</option>
                  </select>
                </label>
                <label className="field">
                  <span>Orientation</span>
                  <select
                    className="text-input"
                    value={resizeOrient}
                    onChange={(e) => setResizeOrient(e.target.value as typeof resizeOrient)}
                  >
                    <option value="match">Match each page</option>
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </label>
                {target === 'custom' ? (
                  <>
                    {mmField('Width (mm)', customW, setCustomW, 2000)}
                    {mmField('Height (mm)', customH, setCustomH, 2000)}
                  </>
                ) : null}
              </div>
              <Segmented
                label="How"
                value={resizeMode}
                onChange={setResizeMode}
                options={[
                  { value: 'fit', label: 'Scale content to fit' },
                  { value: 'box', label: 'Change the page box only' },
                ]}
              />
              <p className="hint">
                {resizeMode === 'fit'
                  ? 'Each page is scaled to fit and centred, keeping its shape. Nothing is cut off. Links and form fields do not carry over.'
                  : 'The page gets the new size around its centre. Content is not scaled, so a smaller box trims the edges and a larger one adds white space.'}
              </p>
            </>
          ) : null}

          {tab === 'margins' ? (
            <>
              <label className="row">
                <input type="checkbox" checked={uniform} onChange={(e) => setUniform(e.target.checked)} />
                Same margin on every side
              </label>
              {uniform ? (
                <NumberSlider
                  label="Margin"
                  suffix="mm"
                  value={all}
                  onChange={setAll}
                  min={0}
                  max={50}
                  typedMax={500}
                />
              ) : (
                <div className="grid-2">
                  {mmField('Top (mm)', top, setTop, 500)}
                  {mmField('Right (mm)', right, setRight, 500)}
                  {mmField('Bottom (mm)', bottom, setBottom, 500)}
                  {mmField('Left (mm)', left, setLeft, 500)}
                </div>
              )}
              <p className="hint">
                The pages get bigger; the content keeps its size and position. Good for binding or notes.
              </p>
            </>
          ) : null}

          <div className="row ppt-actions">
            <button type="button" className="btn btn-primary" disabled={!main || busy} onClick={() => void run()}>
              {busy ? 'Working…' : actionLabel[tab]}
            </button>
          </div>
          {locked ? (
            <p className="banner warn">
              {locked.file.name} is encrypted. <Link to="/pdf-password">Remove its password</Link> first.
            </p>
          ) : null}
          {error ? (
            <p className="status-bad" role="alert">
              {error}
            </p>
          ) : null}
          {output ? <SendTo from="pdfpages" files={[output]} /> : null}
        </section>

        <aside className="panel">
          <h2>What each job does</h2>
          <dl className="ppt-help">
            <dt>N-up</dt>
            <dd>Several pages shrunk onto one sheet, for handouts or saving paper.</dd>
            <dt>Interleave</dt>
            <dd>Merges a scan of front sides with a scan of back sides into one double-sided document.</dd>
            <dt>Odd / even</dt>
            <dd>Keeps odd pages, even pages, or every Nth page, for manual duplex printing.</dd>
            <dt>Reverse</dt>
            <dd>Turns the page order around.</dd>
            <dt>Resize</dt>
            <dd>Moves every page onto one paper size.</dd>
            <dt>Margins</dt>
            <dd>Adds white space round the pages.</dd>
          </dl>
        </aside>
      </div>
    </ToolLayout>
  )
}
