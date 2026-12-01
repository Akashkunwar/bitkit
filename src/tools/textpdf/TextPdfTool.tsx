import { useEffect, useMemo, useRef, useState } from 'react'
import { FileDown, FolderOpen, Printer } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { useHandoff } from '../../lib/useHandoff'
import { sanitizeHtml } from '../../lib/markdown'
import { printPageCss } from '../../lib/markdownDoc'
import { decoratePages, pagesToPdf, renderHtmlPages } from '../../lib/docRender'
import { DOC_THEMES, PAPER_PX, docThemeCss, mmToPx, type DocThemeId, type Paper } from '../../lib/docThemes'
import {
  buildTextPdf,
  layoutText,
  pageLabel,
  standardMeasure,
  unsupportedChars,
  type TextFont,
  type TextPaper,
  type TextPdfOptions,
} from '../../lib/textPdf'

type Mode = 'text' | 'html'

const SAMPLE_TEXT = `Meeting notes

Agenda
\t1. Budget for the next quarter
\t2. Hiring plan
\t3. Anything else

Long lines wrap at the margin, and a very long word such as https://example.com/a/really/long/path/that/would/otherwise/run/off/the/page is broken across lines.
`

const SAMPLE_HTML = `<h1>Price list</h1>
<p>Paste or open an HTML file. Scripts, forms, and remote images are removed before anything is drawn.</p>
<table>
  <thead><tr><th>Item</th><th>Price</th></tr></thead>
  <tbody><tr><td>Tea</td><td>₹40</td></tr><tr><td>Coffee</td><td>₹60</td></tr></tbody>
</table>
`

const FONT_CSS: Record<TextFont, string> = {
  helvetica: "Helvetica, Arial, 'Noto Sans', sans-serif",
  times: "'Times New Roman', Times, 'Noto Serif', serif",
  courier: "'Courier New', Courier, ui-monospace, monospace",
}

/** The exact-look route lays out on these papers only. */
const RASTER_PAPER: Record<TextPaper, Paper> = { a4: 'a4', letter: 'letter', legal: 'legal', a3: 'a4', a5: 'a4' }

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function safeName(text: string, fallback: string): string {
  const first =
    text
      .split('\n')
      .find((line) => line.trim())
      ?.trim() ?? ''
  return (
    first
      .replace(/<[^>]+>/g, '')
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || fallback
  )
}

/** "n / N" centred in the bottom margin of each rendered page. */
function numberPages(pages: HTMLCanvasElement[], scale: number, marginPx: number): void {
  const size = 9.5 * (96 / 72) * scale
  pages.forEach((page, index) => {
    const ctx = page.getContext('2d')
    if (!ctx) return
    ctx.save()
    ctx.font = `${size}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif`
    ctx.fillStyle = '#6b7280'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(
      pageLabel(index + 1, pages.length),
      page.width / 2,
      page.height - Math.max(size, (marginPx * scale) / 2),
    )
    ctx.restore()
  })
}

/** Scales a fixed-width page preview to its column. */
function useFitZoom(pageWidth: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(0.5)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      setZoom(Math.min(1, Math.max(0.2, (entry.contentRect.width - 24) / pageWidth)))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [pageWidth])
  return { ref, zoom }
}

export default function TextPdfTool() {
  const [mode, setMode] = useState<Mode>('text')
  const [text, setText] = useState(SAMPLE_TEXT)
  const [html, setHtml] = useState(SAMPLE_HTML)
  const [paper, setPaper] = useState<TextPaper>('a4')
  const [landscape, setLandscape] = useState(false)
  const [marginMm, setMarginMm] = useState(20)
  const [font, setFont] = useState<TextFont>('helvetica')
  const [fontSize, setFontSize] = useState(11)
  const [lineHeight, setLineHeight] = useState(1.4)
  const [tabSize, setTabSize] = useState(4)
  const [header, setHeader] = useState('')
  const [pageNumbers, setPageNumbers] = useState(true)
  const [theme, setTheme] = useState<DocThemeId>('modern')
  const [measure, setMeasure] = useState<{ key: string; fn: (s: string) => number } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [output, setOutput] = useState<File | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useHandoff((payload) => {
    if (payload.text) {
      setMode('text')
      setText(payload.text)
    } else if (payload.files?.[0]) void openFile(payload.files[0])
  })

  async function openFile(file: File) {
    setError(null)
    const content = await file.text()
    if (/\.html?$/i.test(file.name) || file.type === 'text/html') {
      setMode('html')
      setHtml(content)
    } else {
      setMode('text')
      setText(content)
    }
  }

  const measureKey = `${font}:${fontSize}`
  useEffect(() => {
    let live = true
    void standardMeasure(font, fontSize).then((fn) => {
      if (live) setMeasure({ key: `${font}:${fontSize}`, fn })
    })
    return () => {
      live = false
    }
  }, [font, fontSize])

  const options: TextPdfOptions = useMemo(
    () => ({ paper, landscape, marginMm, font, fontSize, lineHeight, tabSize, header, pageNumbers }),
    [paper, landscape, marginMm, font, fontSize, lineHeight, tabSize, header, pageNumbers],
  )

  const layout = useMemo(() => {
    if (!measure || measure.key !== measureKey) return null
    try {
      return { value: layoutText(text, options, measure.fn), error: null }
    } catch (err) {
      return { value: null, error: err instanceof Error ? err.message : 'Those settings do not fit a page.' }
    }
  }, [measure, measureKey, text, options])

  const unsupported = useMemo(() => unsupportedChars(text), [text])
  const exactRoute = mode === 'html' || unsupported.length > 0
  const rasterPaper = RASTER_PAPER[paper]
  const cleanHtml = useMemo(() => (mode === 'html' ? sanitizeHtml(html) : ''), [mode, html])
  const themeCss = useMemo(() => docThemeCss(theme), [theme])
  const htmlPaper: Paper = rasterPaper
  const paperPx = PAPER_PX[htmlPaper]
  const textPage = layout?.value
  const previewWidth = mode === 'html' ? paperPx.width : (textPage?.pageWidth ?? 595)
  const { ref: previewRef, zoom } = useFitZoom(previewWidth)

  const exactPdf = async (bodyHtml: string, docTheme: DocThemeId, title: string) => {
    const scale = 2
    const rendered = await renderHtmlPages(bodyHtml, {
      scale,
      paper: rasterPaper,
      marginMm,
      theme: docTheme,
      onProgress: (done, total) => setBusy(`Drawing part ${done} of ${total}…`),
    })
    decoratePages(rendered.pages, { header: header.trim(), pageNumbers: false, scale, marginPx: mmToPx(marginMm) })
    if (pageNumbers) numberPages(rendered.pages, scale, mmToPx(marginMm))
    return pagesToPdf(rendered.pages, rendered.pageWidth, rendered.pageHeight, { title })
  }

  const download = async () => {
    setBusy('Building PDF…')
    setError(null)
    try {
      let bytes: Uint8Array
      let name: string
      if (mode === 'html') {
        if (!cleanHtml.trim()) throw new Error('There is nothing left to draw after cleaning that HTML.')
        name = `${safeName(cleanHtml, 'page')}.pdf`
        bytes = await exactPdf(cleanHtml, theme, name.replace(/\.pdf$/, ''))
      } else if (unsupported.length) {
        const pre =
          `<pre style="white-space:pre-wrap;overflow-wrap:anywhere;margin:0;padding:0;border:0;background:none;color:#111;` +
          `font-family:${FONT_CSS[font]};font-size:${fontSize}pt;line-height:${lineHeight};tab-size:${tabSize}">` +
          `${escapeHtml(text.replace(/\r\n?/g, '\n'))}</pre>`
        name = `${safeName(text, 'text')}.pdf`
        bytes = await exactPdf(pre, 'minimal', name.replace(/\.pdf$/, ''))
      } else {
        name = `${safeName(text, 'text')}.pdf`
        bytes = (await buildTextPdf(text, { ...options, title: name.replace(/\.pdf$/, '') })).bytes
      }
      const blob = new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/pdf' })
      const saved = await downloadNamed(blob, name)
      if (saved) setOutput(new File([blob], saved, { type: 'application/pdf' }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF export failed.')
    } finally {
      setBusy(null)
    }
  }

  const printSetup = { paper: htmlPaper, marginMm, header: header.trim(), pageNumbers }

  return (
    <ToolLayout title="Text to PDF" lede="Plain text or HTML into a paginated PDF.">
      {mode === 'html' ? <style>{`${themeCss}\n@media print { ${printPageCss(printSetup)} }`}</style> : null}

      <section className="panel tpf-bar no-print">
        <Segmented
          label="Input"
          value={mode}
          onChange={(next) => {
            setMode(next)
            setError(null)
          }}
          options={[
            { value: 'text', label: 'Plain text' },
            { value: 'html', label: 'HTML' },
          ]}
        />
        <div className="row">
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
            <FolderOpen size={16} aria-hidden="true" />
            Open {mode === 'html' ? '.html' : '.txt'}
          </button>
          {mode === 'html' ? (
            <button type="button" className="btn" onClick={() => window.print()}>
              <Printer size={16} aria-hidden="true" />
              Print
            </button>
          ) : null}
          <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => void download()}>
            {busy ? <span className="spinner" aria-hidden="true" /> : <FileDown size={16} aria-hidden="true" />}
            {busy ?? 'Download PDF'}
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          hidden
          accept=".txt,.text,.log,.md,.csv,.html,.htm,text/plain,text/html"
          aria-label="Open a text or HTML file"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void openFile(file)
          }}
        />
      </section>

      {mode === 'text' && unsupported.length ? (
        <p className="banner warn no-print">
          This text uses characters the standard PDF fonts cannot draw ({unsupported.slice(0, 8).join(' ')}). The PDF
          will use the exact-look route instead: pages are drawn by the browser, so every script and emoji comes out
          right, but the text is part of the image and cannot be selected.
          {paper !== rasterPaper || landscape
            ? ' That route lays out portrait A4, Letter, or Legal only, so A4 portrait is used.'
            : ''}
        </p>
      ) : null}
      {error ? (
        <p className="status-bad no-print" role="alert">
          {error}
        </p>
      ) : null}

      <div className="split">
        <div className="tpf-main">
          <section className="panel tpf-editor no-print">
            <label className="field">
              <span>{mode === 'html' ? 'HTML' : 'Text'}</span>
              <textarea
                className="code-area tpf-text"
                value={mode === 'html' ? html : text}
                spellCheck={mode === 'text'}
                onChange={(e) => (mode === 'html' ? setHtml(e.target.value) : setText(e.target.value))}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes('Files')) e.preventDefault()
                }}
                onDrop={(e) => {
                  const file = e.dataTransfer.files[0]
                  if (!file) return
                  e.preventDefault()
                  void openFile(file)
                }}
              />
            </label>
            {mode === 'text' ? (
              <p className="hint">
                {layout?.error ??
                  (textPage
                    ? `${textPage.pages.length} page${textPage.pages.length === 1 ? '' : 's'} · ${textPage.linesPerPage} lines per page`
                    : 'Measuring…')}
              </p>
            ) : null}
          </section>

          <section
            className={`panel tpf-preview${mode === 'html' ? ' print-root' : ' no-print'}`}
            aria-label="Preview"
            ref={previewRef}
          >
            {mode === 'html' ? (
              <div className="tpf-paper-wrap" style={{ zoom }}>
                <article
                  className="doc-page tpf-paper"
                  style={{ width: paperPx.width, minHeight: paperPx.height, padding: `${mmToPx(marginMm)}px` }}
                  dangerouslySetInnerHTML={{ __html: cleanHtml }}
                />
              </div>
            ) : textPage ? (
              <div
                className="tpf-sheet"
                style={{
                  width: textPage.pageWidth * zoom,
                  height: textPage.pageHeight * zoom,
                  padding: textPage.margin * zoom,
                }}
              >
                {header.trim() ? (
                  <span
                    className="tpf-sheet-meta tpf-sheet-head"
                    style={{ fontSize: Math.min(9, fontSize) * zoom, left: textPage.margin * zoom }}
                  >
                    {header}
                  </span>
                ) : null}
                <pre
                  style={{
                    fontFamily: FONT_CSS[font],
                    fontSize: fontSize * zoom,
                    lineHeight: `${textPage.lineStep * zoom}px`,
                  }}
                >
                  {textPage.pages[0].join('\n')}
                </pre>
                {pageNumbers ? (
                  <span className="tpf-sheet-meta tpf-sheet-foot" style={{ fontSize: Math.min(9, fontSize) * zoom }}>
                    {pageLabel(1, textPage.pages.length)}
                  </span>
                ) : null}
              </div>
            ) : null}
          </section>
        </div>

        <aside className="panel no-print">
          <h2>Page</h2>
          <div className="grid-2">
            <label className="field">
              <span>Paper</span>
              <select className="text-input" value={paper} onChange={(e) => setPaper(e.target.value as TextPaper)}>
                <option value="a4">A4</option>
                <option value="letter">Letter</option>
                <option value="legal">Legal</option>
                {mode === 'text' ? <option value="a3">A3</option> : null}
                {mode === 'text' ? <option value="a5">A5</option> : null}
              </select>
            </label>
            {mode === 'text' ? (
              <label className="field">
                <span>Orientation</span>
                <select
                  className="text-input"
                  value={landscape ? 'landscape' : 'portrait'}
                  onChange={(e) => setLandscape(e.target.value === 'landscape')}
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </label>
            ) : (
              <label className="field">
                <span>Style</span>
                <select className="text-input" value={theme} onChange={(e) => setTheme(e.target.value as DocThemeId)}>
                  {DOC_THEMES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="field">
              <span>Margins (mm)</span>
              <input
                className="text-input"
                type="number"
                min={0}
                max={60}
                value={marginMm}
                onChange={(e) => setMarginMm(Math.min(60, Math.max(0, Number(e.target.value) || 0)))}
              />
            </label>
          </div>

          {mode === 'text' ? (
            <>
              <h2 className="tpf-sub">Type</h2>
              <div className="grid-2">
                <label className="field">
                  <span>Font</span>
                  <select className="text-input" value={font} onChange={(e) => setFont(e.target.value as TextFont)}>
                    <option value="helvetica">Helvetica</option>
                    <option value="times">Times</option>
                    <option value="courier">Courier</option>
                  </select>
                </label>
                <label className="field">
                  <span>Size (pt)</span>
                  <input
                    className="text-input"
                    type="number"
                    min={5}
                    max={48}
                    step={0.5}
                    value={fontSize}
                    onChange={(e) => setFontSize(Math.min(48, Math.max(5, Number(e.target.value) || 11)))}
                  />
                </label>
                <label className="field">
                  <span>Line height</span>
                  <input
                    className="text-input"
                    type="number"
                    min={1}
                    max={3}
                    step={0.05}
                    value={lineHeight}
                    onChange={(e) => setLineHeight(Math.min(3, Math.max(1, Number(e.target.value) || 1.4)))}
                  />
                </label>
                <label className="field">
                  <span>Tab width</span>
                  <input
                    className="text-input"
                    type="number"
                    min={1}
                    max={16}
                    value={tabSize}
                    onChange={(e) => setTabSize(Math.min(16, Math.max(1, Math.floor(Number(e.target.value) || 4))))}
                  />
                </label>
              </div>
            </>
          ) : null}

          <h2 className="tpf-sub">Header and numbers</h2>
          <label className="field">
            <span>Header text</span>
            <input
              className="text-input"
              value={header}
              placeholder="Shown at the top of every page"
              onChange={(e) => setHeader(e.target.value)}
            />
          </label>
          <label className="row">
            <input type="checkbox" checked={pageNumbers} onChange={(e) => setPageNumbers(e.target.checked)} />
            Page numbers (n / N)
          </label>

          <p className="hint">
            {mode === 'html'
              ? 'Download PDF matches the preview exactly, but the text is part of the page image. Print → Save as PDF keeps the text selectable; its header and numbers need Chromium 131 or later.'
              : exactRoute
                ? 'Exact-look route: any script, text not selectable.'
                : 'Standard PDF fonts: real, selectable text and a small file. Long words are broken to fit.'}
          </p>
          {output ? (
            <>
              <p className="hint">
                Last PDF: {output.name} · {formatBytes(output.size)}
              </p>
              <SendTo from="textpdf" files={[output]} />
            </>
          ) : null}
        </aside>
      </div>
    </ToolLayout>
  )
}
