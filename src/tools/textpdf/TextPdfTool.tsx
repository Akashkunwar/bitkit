import { useEffect, useMemo, useRef, useState } from 'react'
import { FileDown, FolderOpen, Printer } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { PaperPreview } from '../../components/PaperPreview'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import { useHandoff } from '../../lib/useHandoff'
import { sanitizeHtml } from '../../lib/markdown'
import { printPageCss } from '../../lib/markdownDoc'
import { decoratePages, pagesToPdf, renderHtmlPages } from '../../lib/docRender'
import { DOC_THEMES, PAPER_PX, docThemeCss, mmToPx, type DocThemeId, type Paper } from '../../lib/docThemes'
import {
  buildTextPdf,
  pageLabel,
  previewText,
  type TextFont,
  type TextLayout,
  type TextPaper,
  type TextPdfOptions,
} from '../../lib/textPdf'
import { startsFromRight } from '../../lib/pdfFonts'
import { useQueryMode } from '../../lib/useQueryMode'
import { useDraft } from '../../lib/drafts'
import { useShareLink, within } from '../../lib/shareLink'

const MODE_IDS = ['text', 'html'] as const
type Mode = (typeof MODE_IDS)[number]

const SAMPLE_TEXT = `Meeting notes

Agenda
\t1. Budget for the next quarter
\t2. Hiring plan
\t3. Anything else

Long lines wrap at the margin, and a very long word such as https://example.com/a/really/long/path/that/would/otherwise/run/off/the/page is broken across lines.
`

const SAMPLE_HTML = `<h1>Price list</h1>
<p>Paste or open an HTML file. Scripts, forms, style sheets, and remote images are removed before anything is drawn.</p>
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

/** A web page is laid out on these papers only. */
const RASTER_PAPER: Record<TextPaper, Paper> = { a4: 'a4', letter: 'letter', legal: 'legal', a3: 'a4', a5: 'a4' }

function safeName(text: string, fallback: string): string {
  const first =
    text
      .split('\n')
      .find((line) => line.trim())
      ?.trim() ?? ''
  return (
    first
      .replace(/<[^>]+>/g, '')
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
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
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'text')
  const [text, setText] = useState(SAMPLE_TEXT)
  const [html, setHtml] = useState(SAMPLE_HTML)
  useDraft('textpdf', { text, html }, (saved) => {
    setText(saved.text)
    setHtml(saved.html)
  })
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
  useShareLink({
    text: [text, setText],
    html: [html, setHtml],
    header: [header, setHeader],
    paper: [paper, setPaper, ['a4', 'letter', 'legal', 'a3', 'a5']],
    landscape: [landscape, setLandscape],
    margin: [marginMm, setMarginMm, within(0, 60)],
    font: [font, setFont, ['helvetica', 'times', 'courier']],
    fontSize: [fontSize, setFontSize, within(5, 48)],
    lineHeight: [lineHeight, setLineHeight, within(1, 3)],
    tabSize: [tabSize, setTabSize, (n) => Number.isInteger(n) && within(1, 16)(n)],
    pageNumbers: [pageNumbers, setPageNumbers],
    theme: [theme, setTheme, ['github', 'modern', 'academic', 'minimal']],
  })
  const [layout, setLayout] = useState<{ value: TextLayout | null; error: string | null }>({ value: null, error: null })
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

  const options: TextPdfOptions = useMemo(
    () => ({ paper, landscape, marginMm, font, fontSize, lineHeight, tabSize, header, pageNumbers }),
    [paper, landscape, marginMm, font, fontSize, lineHeight, tabSize, header, pageNumbers],
  )

  useEffect(() => {
    if (mode !== 'text') return
    let live = true
    // Wait for a pause in the typing: a long text takes a moment to lay out.
    const timer = setTimeout(() => {
      previewText(text, options).then(
        (value) => live && setLayout({ value, error: null }),
        (err: unknown) => live && setLayout({ value: null, error: err instanceof Error ? err.message : String(err) }),
      )
    }, 150)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [mode, text, options])

  const rasterPaper = RASTER_PAPER[paper]
  const cleanHtml = useMemo(() => (mode === 'html' ? sanitizeHtml(html) : ''), [mode, html])
  const themeCss = useMemo(() => docThemeCss(theme), [theme])
  const htmlPaper: Paper = rasterPaper
  const paperPx = PAPER_PX[htmlPaper]
  const textPage = layout.value
  const previewWidth = mode === 'html' ? paperPx.width : (textPage?.pageWidth ?? 595)
  const { ref: previewRef, zoom } = useFitZoom(previewWidth)

  const exactPdf = async (bodyHtml: string, docTheme: DocThemeId, title: string) => {
    const scale = 2
    const rendered = await renderHtmlPages(bodyHtml, {
      scale,
      paper: rasterPaper,
      marginMm,
      theme: docTheme,
      onProgress: (done, total) =>
        setBusy(L(`Drawing part ${done} of ${total}…`, `${total} में से हिस्सा ${done} बन रहा है…`)),
    })
    decoratePages(rendered.pages, { header: header.trim(), pageNumbers: false, scale, marginPx: mmToPx(marginMm) })
    if (pageNumbers) numberPages(rendered.pages, scale, mmToPx(marginMm))
    return pagesToPdf(rendered.pages, rendered.pageWidth, rendered.pageHeight, { title })
  }

  const download = async () => {
    setBusy(L('Making the PDF…', 'PDF बन रही है…'))
    setError(null)
    try {
      let bytes: Uint8Array
      let name: string
      if (mode === 'html') {
        if (!cleanHtml.trim()) {
          throw new Error(L('There is nothing to print in that HTML.', 'इस HTML में छापने लायक कुछ नहीं है।'))
        }
        name = `${safeName(cleanHtml, 'page')}.pdf`
        bytes = await exactPdf(cleanHtml, theme, name.replace(/\.pdf$/, ''))
      } else {
        name = `${safeName(text, 'text')}.pdf`
        bytes = (await buildTextPdf(text, { ...options, title: name.replace(/\.pdf$/, '') })).bytes
      }
      const blob = new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/pdf' })
      const saved = await downloadNamed(blob, name)
      if (saved) setOutput(new File([blob], saved, { type: 'application/pdf' }))
    } catch (err) {
      setError(err instanceof Error ? err.message : L('The PDF could not be made.', 'PDF नहीं बन सकी।'))
    } finally {
      setBusy(null)
    }
  }

  const printSetup = { paper: htmlPaper, marginMm, header: header.trim(), pageNumbers }

  return (
    <ToolLayout
      title={L('Text to PDF', 'टेक्स्ट से PDF')}
      lede={L('Turn plain text or HTML into a PDF with pages.', 'सादे टेक्स्ट या HTML से पेजों वाली PDF बनाएँ।')}
    >
      {mode === 'html' ? <style>{`${themeCss}\n@media print { ${printPageCss(printSetup)} }`}</style> : null}

      <section className="panel tpf-bar no-print">
        <Segmented
          label={L('Input', 'इनपुट')}
          value={mode}
          onChange={(next) => {
            setMode(next)
            setError(null)
          }}
          options={[
            { value: 'text', label: L('Plain text', 'सादा टेक्स्ट') },
            { value: 'html', label: 'HTML' },
          ]}
        />
        <div className="row">
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
            <FolderOpen size={16} aria-hidden="true" />
            {mode === 'html'
              ? L('Open an HTML file', 'HTML फ़ाइल खोलें')
              : L('Open a text file', 'टेक्स्ट फ़ाइल खोलें')}
          </button>
          {mode === 'html' ? (
            <button type="button" className="btn" onClick={() => window.print()}>
              <Printer size={16} aria-hidden="true" />
              {L('Print', 'प्रिंट करें')}
            </button>
          ) : null}
          <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => void download()}>
            {busy ? <span className="spinner" aria-hidden="true" /> : <FileDown size={16} aria-hidden="true" />}
            {busy ?? L('Download PDF', 'PDF डाउनलोड करें')}
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          hidden
          accept=".txt,.text,.log,.md,.csv,.html,.htm,text/plain,text/html"
          aria-label={L('Open a text or HTML file', 'टेक्स्ट या HTML फ़ाइल खोलें')}
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void openFile(file)
          }}
        />
      </section>

      <StatusText className="no-print" busy={busy}>
        {output
          ? L(
              `Made ${output.name}, ${formatBytes(output.size)}.`,
              `${output.name} तैयार है, ${formatBytes(output.size)}।`,
            )
          : null}
      </StatusText>
      {error ? <ErrorText className="no-print">{error}</ErrorText> : null}

      <div className="split">
        <div className="tpf-main">
          <section className="panel tpf-editor no-print">
            <label className="field">
              <span>{mode === 'html' ? 'HTML' : L('Text', 'टेक्स्ट')}</span>
              <textarea
                className="code-area tpf-text"
                dir="auto"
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
              layout.error ? (
                <ErrorText>{layout.error}</ErrorText>
              ) : (
                <p className="hint">
                  {textPage
                    ? L(
                        `${textPage.pages.length} page${textPage.pages.length === 1 ? '' : 's'}, up to ${textPage.linesPerPage} lines on each`,
                        `${textPage.pages.length} पेज, हर पेज पर ज़्यादा से ज़्यादा ${textPage.linesPerPage} लाइनें`,
                      )
                    : L('Counting pages…', 'पेज गिने जा रहे हैं…')}
                </p>
              )
            ) : null}
          </section>

          <section
            className={`panel tpf-preview${mode === 'html' ? ' print-root' : ' no-print'}`}
            aria-label={L('Preview', 'प्रीव्यू')}
            ref={previewRef}
          >
            {mode === 'html' ? (
              <PaperPreview
                title={L('Page preview', 'पेज का प्रीव्यू')}
                html={cleanHtml}
                theme={theme}
                paper={htmlPaper}
                marginMm={marginMm}
                zoom={zoom}
              />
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
                  {textPage.pages[0].map((line, index) => (
                    <span key={index} dir={startsFromRight(line) ? 'rtl' : 'ltr'}>
                      {line || ' '}
                    </span>
                  ))}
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
          <h2>{L('Page', 'पेज')}</h2>
          <div className="grid-2">
            <label className="field">
              <span>{L('Paper', 'काग़ज़')}</span>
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
                <span>{L('Orientation', 'दिशा')}</span>
                <select
                  className="text-input"
                  value={landscape ? 'landscape' : 'portrait'}
                  onChange={(e) => setLandscape(e.target.value === 'landscape')}
                >
                  <option value="portrait">{L('Portrait', 'खड़ा')}</option>
                  <option value="landscape">{L('Landscape', 'आड़ा')}</option>
                </select>
              </label>
            ) : (
              <label className="field">
                <span>{L('Style', 'शैली')}</span>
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
              <span>{L('Margins (mm)', 'हाशिया (mm)')}</span>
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
              <h2 className="tpf-sub">{L('Type', 'अक्षर')}</h2>
              <div className="grid-2">
                <label className="field">
                  <span>{L('Font', 'फ़ॉन्ट')}</span>
                  <select className="text-input" value={font} onChange={(e) => setFont(e.target.value as TextFont)}>
                    <option value="helvetica">Helvetica</option>
                    <option value="times">Times</option>
                    <option value="courier">Courier</option>
                  </select>
                </label>
                <label className="field">
                  <span>{L('Size (pt)', 'आकार (pt)')}</span>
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
                  <span>{L('Line height', 'लाइन की ऊँचाई')}</span>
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
                  <span>{L('Tab width', 'टैब की चौड़ाई')}</span>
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

          <h2 className="tpf-sub">{L('Header and numbers', 'हेडर और नंबर')}</h2>
          <label className="field">
            <span>{L('Header text', 'ऊपर का टेक्स्ट')}</span>
            <input
              className="text-input"
              value={header}
              placeholder={L('Shown at the top of every page', 'हर पेज के ऊपर दिखेगा')}
              onChange={(e) => setHeader(e.target.value)}
            />
          </label>
          <label className="row">
            <input type="checkbox" checked={pageNumbers} onChange={(e) => setPageNumbers(e.target.checked)} />
            {L('Page numbers (1 / 10)', 'पेज नंबर (1 / 10)')}
          </label>

          <p className="hint">
            {mode === 'html'
              ? L(
                  'The downloaded PDF looks exactly like the preview, but its pages are pictures. To keep text you can select, use Print and save as PDF there.',
                  'डाउनलोड की गई PDF बिल्कुल प्रीव्यू जैसी दिखती है, पर उसके पेज तस्वीर होते हैं। चुनने लायक टेक्स्ट चाहिए तो “प्रिंट करें” से PDF सहेजें।',
                )
              : L(
                  'The text can be selected and searched in the PDF, in any language. Hindi, Urdu, Chinese and others use the Noto Sans font.',
                  'PDF में टेक्स्ट किसी भी भाषा में चुना और खोजा जा सकता है। हिंदी, उर्दू, चीनी जैसी भाषाओं के लिए Noto Sans फ़ॉन्ट लगता है।',
                )}
          </p>
          {output ? (
            <>
              <p className="hint">
                {L('Last PDF:', 'पिछली PDF:')} {output.name} · {formatBytes(output.size)}
              </p>
              <SendTo from="textpdf" files={[output]} />
            </>
          ) : null}
        </aside>
      </div>
    </ToolLayout>
  )
}
