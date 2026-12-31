import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { SendTo } from '../../components/SendTo'
import { PdfPassword } from '../../components/PdfPassword'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { setHandoff } from '../../lib/handoff'
import { useHandoff } from '../../lib/useHandoff'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { destroyPdfJs, isPdfPasswordError, openPdf, warmPdfJs } from '../../lib/pdfJs'
import { blocksToStandaloneHtml, extractPdfText, type ExtractOptions } from '../../lib/pdfText'
import { buildDocx } from '../../lib/docx'
import { blocksToMarkdown, blocksToText, countWords, documentTitle, type DocBlock } from '../../lib/docBlocks'

type Result = { name: string; blocks: DocBlock[]; pages: string[] }

function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, '') || 'document'
}

export default function PdfTextTool() {
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [source, setSource] = useState<File | null>(null)
  const { language } = useI18n()
  const [result, setResult] = useState<Result | null>(null)
  const [headings, setHeadings] = useState(true)
  const [pageBreaks, setPageBreaks] = useState(true)
  const [dropRunningHeads, setDropRunningHeads] = useState(true)
  const [htmlSections, setHtmlSections] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [noText, setNoText] = useState(false)
  const [password, setPassword] = useState('')
  const [needsPassword, setNeedsPassword] = useState(false)

  const options: ExtractOptions = { headings, pageBreaks, dropRunningHeads }

  const run = async (file: File, pass = password) => {
    setBusy(true)
    setError(null)
    setNoText(false)
    setProgress('')
    try {
      const data = new Uint8Array(await file.arrayBuffer())
      const doc = await openPdf(data, pass || undefined)
      try {
        const extract = await extractPdfText(doc, options, (page, total) =>
          setProgress(L(`Reading page ${page} of ${total}…`, `${total} में से पेज ${page} पढ़ रहे हैं…`)),
        )
        if (!extract.hasTextLayer) {
          setResult(null)
          setNoText(true)
          return
        }
        setResult({ name: file.name, blocks: extract.blocks, pages: extract.pages })
        setNeedsPassword(false)
      } finally {
        await destroyPdfJs(doc)
      }
    } catch (err) {
      if (isPdfPasswordError(err)) {
        setNeedsPassword(true)
        setError(err.message)
      } else {
        setResult(null)
        setError(err instanceof Error ? err.message : 'Could not read that PDF.')
      }
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  const take = (files: File[]) => {
    const pdf = files.find((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))
    if (!pdf) {
      setError('That is not a PDF. Choose a PDF file.')
      return
    }
    setSource(pdf)
    setResult(null)
    void run(pdf)
  }

  useWarmEngine(warmPdfJs)

  useHandoff((payload) => {
    if (payload.files?.length) take(payload.files)
  })

  const markdown = useMemo(() => (result ? blocksToMarkdown(result.blocks) : ''), [result])
  const text = useMemo(() => (result ? blocksToText(result.blocks) : ''), [result])
  const words = useMemo(() => (result ? countWords(result.blocks) : 0), [result])

  const saveDocx = () => {
    if (!result) return
    const bytes = buildDocx(result.blocks)
    void downloadNamed(
      new Blob([bytes.slice().buffer as ArrayBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }),
      `${baseName(result.name)}.docx`,
    )
  }

  const saveHtml = () => {
    if (!result) return
    const html = blocksToStandaloneHtml(result.blocks, {
      title: documentTitle(result.blocks, baseName(result.name)),
      sections: htmlSections && pageBreaks,
    })
    void downloadNamed(new Blob([html], { type: 'text/html;charset=utf-8' }), `${baseName(result.name)}.html`)
  }

  const saveText = (kind: 'md' | 'txt') => {
    if (!result) return
    void downloadNamed(
      new Blob([kind === 'md' ? markdown : text], { type: 'text/plain;charset=utf-8' }),
      `${baseName(result.name)}.${kind}`,
    )
  }

  return (
    <ToolLayout
      title="PDF to Word & text"
      lede="Pull the text layer out of a PDF as .docx, Markdown, HTML, or plain text."
    >
      <DropZone
        accept="application/pdf,.pdf"
        label="Drop a PDF."
        hint="Headings, paragraphs, and lists are rebuilt from the text layer. Images and exact layout are not."
        onFiles={take}
      />

      <StatusText busy={busy && (progress || L('Reading…', 'पढ़ रहे हैं…'))}>
        {result
          ? L(
              `Read ${result.pages.length} ${result.pages.length === 1 ? 'page' : 'pages'}.`,
              `${result.pages.length} पेज पढ़े गए।`,
            )
          : null}
      </StatusText>
      {error ? <ErrorText>{error}</ErrorText> : null}
      {noText ? (
        <div className="banner warn">
          <div className="stack">
            <div role="status">
              {L(
                'This PDF holds no text. Its pages are scans or pictures. OCR can read them and save the text for Word.',
                'इस PDF में टेक्स्ट नहीं है, इसके पेज स्कैन या तस्वीरें हैं। OCR इन्हें पढ़कर टेक्स्ट Word के लिए सेव कर सकता है।',
              )}
            </div>
            <div className="row">
              <Link
                className="btn"
                to="/ocr"
                state={{ handoff: 1 }}
                onClick={() => source && setHandoff({ files: [source], from: 'pdf-text' })}
              >
                {L('Read it with OCR', 'OCR से पढ़ें')}
              </Link>
            </div>
          </div>
        </div>
      ) : null}
      {needsPassword ? (
        <PdfPassword
          value={password}
          onChange={setPassword}
          busy={busy}
          onUnlock={() => source && void run(source, password)}
        />
      ) : null}

      <div className="split">
        <section className="panel">
          <span className="field-label">Extracted text</span>
          <textarea
            className="code-area editor ptx-text"
            readOnly
            value={markdown}
            placeholder={busy ? 'Reading…' : 'The text of your PDF shows here, as Markdown.'}
            aria-label="Extracted text"
          />
        </section>
        <aside className="panel">
          <span className="field-label">Reconstruction</span>
          <div className="ptx-checks">
            <label className="row">
              <input type="checkbox" checked={headings} onChange={(e) => setHeadings(e.target.checked)} />
              Treat larger type as headings
            </label>
            <label className="row">
              <input type="checkbox" checked={pageBreaks} onChange={(e) => setPageBreaks(e.target.checked)} />
              Keep a break between pages
            </label>
            <label className="row">
              <input
                type="checkbox"
                checked={dropRunningHeads}
                onChange={(e) => setDropRunningHeads(e.target.checked)}
              />
              Drop repeated headers and footers
            </label>
          </div>
          <div className="row">
            {source ? (
              <button type="button" className="btn" disabled={busy} onClick={() => source && void run(source)}>
                Re-read with these settings
              </button>
            ) : null}
          </div>
          {result ? (
            <>
              <p className="hint ptx-meta">
                {result.pages.length} page{result.pages.length === 1 ? '' : 's'} · {words} words ·{' '}
                {result.blocks.length} blocks
              </p>
              <div className="row">
                <button type="button" className="btn btn-primary" onClick={saveDocx}>
                  Download .docx
                </button>
                <button type="button" className="btn" onClick={() => saveText('md')}>
                  Download .md
                </button>
                <button type="button" className="btn" onClick={() => saveText('txt')}>
                  Download .txt
                </button>
                <button type="button" className="btn" onClick={saveHtml}>
                  Download .html
                </button>
              </div>
              <label className="row ptx-html">
                <input
                  type="checkbox"
                  checked={htmlSections}
                  disabled={!pageBreaks}
                  onChange={(e) => setHtmlSections(e.target.checked)}
                />
                HTML: one section per PDF page (uses the page breaks kept above)
              </label>
              <p className="hint">
                A PDF stores glyphs at coordinates, not paragraphs, so this is a careful reconstruction of the words —
                not a rebuild of the original Word file.
              </p>
              <SendTo from="pdf-text" text={markdown} />
            </>
          ) : null}
        </aside>
      </div>
    </ToolLayout>
  )
}
