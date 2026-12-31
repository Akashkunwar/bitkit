import { useMemo, useRef, useState } from 'react'
import { Download, FileJson, FileText } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { PdfPassword } from '../../components/PdfPassword'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { useHandoff } from '../../lib/useHandoff'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { destroyPdfJs, isPdfPasswordError, openPdf, warmPdfEngines } from '../../lib/pdfJs'
import {
  percentages,
  reportForExport,
  reportToMarkdown,
  textStats,
  type AttachmentInfo,
  type InspectReport,
  type TextStats,
} from '../../lib/pdfInspectReport'
import { showNumber } from '../../lib/numberStyle'

type Loaded = { file: File; bytes: Uint8Array; report: InspectReport }

const SIZE_PARTS: { key: keyof InspectReport['sizes']; label: string }[] = [
  { key: 'images', label: 'Images' },
  { key: 'fonts', label: 'Fonts' },
  { key: 'content', label: 'Page content' },
  { key: 'other', label: 'Other' },
]

function baseName(name: string): string {
  return name.replace(/\.pdf$/i, '') || 'document'
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className="stat-value pin-value">{value}</span>
    </div>
  )
}

export default function PdfInspectTool() {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [text, setText] = useState<TextStats | null>(null)
  const [extraInfo, setExtraInfo] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [needsPassword, setNeedsPassword] = useState(false)
  const runId = useRef(0)

  /** Text layer (and, for encrypted files, metadata) through pdf.js, which can decrypt. */
  const readText = async (bytes: Uint8Array, token: number, pass?: string) => {
    let doc: Awaited<ReturnType<typeof openPdf>> | null = null
    try {
      doc = await openPdf(bytes, pass)
      const pages: string[] = []
      for (let n = 1; n <= doc.numPages; n += 1) {
        const page = await doc.getPage(n)
        const content = await page.getTextContent()
        pages.push(
          content.items
            .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : ''))
            .join('')
            .replace(/[ \t]+/g, ' '),
        )
        page.cleanup()
        if (runId.current !== token) return
        if (n % 10 === 0) setBusy(`Reading text, page ${n} of ${doc.numPages}…`)
      }
      setText(textStats(pages))
      // pdf.js decrypts the Info strings the raw structure scan cannot read.
      const meta = await doc.getMetadata()
      const info = (meta.info ?? {}) as Record<string, unknown>
      const found: Record<string, string> = {}
      for (const key of ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer']) {
        if (typeof info[key] === 'string' && info[key]) found[key] = info[key] as string
      }
      setExtraInfo(found)
      setNeedsPassword(false)
    } catch (err) {
      if (runId.current !== token) return
      if (isPdfPasswordError(err)) {
        setNeedsPassword(true)
        if (pass) setError(err.message)
      } else setError('The text layer could not be read, so words are not counted.')
    } finally {
      await destroyPdfJs(doc)
    }
  }

  const take = async (files: File[]) => {
    const pdf = files.find((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))
    if (!pdf) {
      setError('That is not a PDF. Choose a PDF file.')
      return
    }
    const token = ++runId.current
    setBusy('Reading the file structure…')
    setError(null)
    setText(null)
    setExtraInfo({})
    setNeedsPassword(false)
    setPassword('')
    try {
      const bytes = new Uint8Array(await pdf.arrayBuffer())
      const { inspectPdfBytes } = await import('../../lib/pdfInspect')
      const report = await inspectPdfBytes(bytes)
      if (runId.current !== token) return
      setLoaded({ file: pdf, bytes, report })
      setBusy('Reading text…')
      await readText(bytes, token)
    } catch (err) {
      if (runId.current !== token) return
      setLoaded(null)
      setError(err instanceof Error ? `Could not read that PDF: ${err.message}` : 'Could not read that PDF.')
    } finally {
      if (runId.current === token) setBusy(null)
    }
  }

  useWarmEngine(warmPdfEngines)

  useHandoff((payload) => {
    if (payload.files?.length) void take(payload.files)
  })

  const unlock = async () => {
    if (!loaded) return
    const token = ++runId.current
    setBusy('Reading text…')
    setError(null)
    await readText(loaded.bytes, token, password)
    try {
      const { inspectPdfBytes } = await import('../../lib/pdfInspect')
      const report = await inspectPdfBytes(loaded.bytes, password)
      if (runId.current === token && !report.scrambled) setLoaded({ ...loaded, report })
    } catch (err) {
      console.warn('Could not read the structure again', err)
    }
    if (runId.current === token) setBusy(null)
  }

  const report = useMemo(() => {
    if (!loaded) return null
    // Metadata pdf.js decrypted fills in what the raw scan could not read.
    return { ...loaded.report, info: { ...extraInfo, ...loaded.report.info } }
  }, [loaded, extraInfo])

  const saveAttachment = (a: AttachmentInfo) => {
    if (!a.data) return
    void downloadNamed(
      new Blob([a.data.slice().buffer as ArrayBuffer], { type: a.mime || 'application/octet-stream' }),
      a.name.replace(/[\\/]/g, '-') || 'attachment',
    )
  }

  const exportJson = () => {
    if (!report || !loaded) return
    void downloadNamed(
      new Blob([JSON.stringify(reportForExport(report, text), null, 2)], { type: 'application/json' }),
      `${baseName(loaded.file.name)}-report.json`,
    )
  }

  const exportMd = () => {
    if (!report || !loaded) return
    void downloadNamed(
      new Blob([reportToMarkdown(report, loaded.file.name, text)], { type: 'text/markdown;charset=utf-8' }),
      `${baseName(loaded.file.name)}-report.md`,
    )
  }

  const pct = report ? percentages(report.sizes) : null
  const safety = report?.safety
  const risky = safety ? safety.javascript + safety.launch + safety.importData + safety.submitForm : 0

  return (
    <ToolLayout title="PDF inspector" lede="Version, fonts, page sizes, attachments, and what makes a PDF heavy.">
      <DropZone
        accept="application/pdf,.pdf"
        label="Drop a PDF to inspect."
        hint="Shows what is inside the file. The pages are not drawn."
        onFiles={(files) => void take(files)}
      />
      <StatusText busy={busy}>{report && loaded ? `Read ${loaded.file.name}. The report is below.` : null}</StatusText>
      {error ? <ErrorText>{error}</ErrorText> : null}

      {report && loaded ? (
        <div className="pin">
          <section className="panel">
            <div className="panel-title">
              <h2 className="pin-name">{loaded.file.name}</h2>
              <div className="row">
                <button type="button" className="btn btn-sm" onClick={exportJson}>
                  <FileJson size={15} aria-hidden="true" />
                  JSON
                </button>
                <button type="button" className="btn btn-sm" onClick={exportMd}>
                  <FileText size={15} aria-hidden="true" />
                  Markdown
                </button>
              </div>
            </div>
            <div className="stat-grid pin-stats">
              <Stat label="File size" value={formatBytes(report.fileSize)} />
              <Stat label="PDF version" value={report.version ?? '?'} />
              <Stat label="Pages" value={report.pageCount} />
              <Stat label="Words" value={text ? showNumber(text.words) : '—'} />
              <Stat label="Characters" value={text ? showNumber(text.characters) : '—'} />
              <Stat
                label="Encryption"
                value={report.encryption.encrypted ? (report.encryption.method ?? 'Yes') : 'None'}
              />
            </div>
            <p className="hint">
              {report.catalogVersion ? `The catalog raises the version to ${report.catalogVersion}. ` : ''}
              XMP metadata: {report.xmp ? 'yes' : 'no'} · Tagged for accessibility: {report.tagged ? 'yes' : 'no'} ·
              Bookmarks: {report.outline ? 'yes' : 'no'}
              {text && text.pagesWithText < report.pageCount
                ? ` · ${report.pageCount - text.pagesWithText} page${report.pageCount - text.pagesWithText === 1 ? ' has' : 's have'} no text layer (scans or images).`
                : ''}
            </p>
            {needsPassword ? (
              <>
                <p className="banner warn">
                  This PDF needs a password to read its text and metadata. The structure below is read without it.
                </p>
                <PdfPassword
                  value={password}
                  onChange={setPassword}
                  busy={Boolean(busy)}
                  onUnlock={() => void unlock()}
                />
              </>
            ) : null}
            {report.encryption.encrypted && report.encryption.denied?.length ? (
              <p className="hint">Readers are asked not to allow: {report.encryption.denied.join(', ')}.</p>
            ) : null}
          </section>

          <section className="panel">
            <h2>Size</h2>
            <div className="pin-bars">
              {SIZE_PARTS.map(({ key, label }) => (
                <div className="pin-bar-row" key={key}>
                  <span className="pin-bar-label">{label}</span>
                  <span className="pin-bar-track" aria-hidden="true">
                    <span className="pin-bar-fill" data-part={key} style={{ width: `${pct?.[key] ?? 0}%` }} />
                  </span>
                  <span className="pin-bar-value">
                    {formatBytes(report.sizes[key])} · {(pct?.[key] ?? 0).toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
            <p className="hint">
              Stream bytes as stored in the file. “Other” is everything else: page structure, metadata, cross-reference
              tables, and objects packed into object streams.
            </p>
          </section>

          <div className="grid-2 pin-grid">
            <section className="panel">
              <h2>Page sizes</h2>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Size</th>
                      <th scope="col">mm</th>
                      <th scope="col">Inches</th>
                      <th scope="col">Points</th>
                      <th scope="col">Pages</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.pageSizes.map((g) => (
                      <tr key={`${g.widthPt}x${g.heightPt}`}>
                        <td>
                          {g.name ?? 'Custom'} · {g.orientation}
                        </td>
                        <td>
                          {g.widthMm} × {g.heightMm}
                        </td>
                        <td>
                          {g.widthIn} × {g.heightIn}
                        </td>
                        <td>
                          {g.widthPt} × {g.heightPt}
                        </td>
                        <td title={g.pages.join(', ')}>
                          {g.pages.length}
                          {g.pages.length < report.pageCount && g.pages.length <= 6 ? ` (${g.pages.join(', ')})` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="panel">
              <h2>Metadata</h2>
              {Object.keys(report.info).length ? (
                <dl className="pin-dl">
                  {Object.entries(report.info).map(([key, value]) => (
                    <div key={key}>
                      <dt>{key}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="muted">
                  {report.encryption.encrypted ? 'Hidden by encryption.' : 'No document information dictionary.'}
                </p>
              )}
            </section>
          </div>

          <section className="panel">
            <h2>Fonts ({report.fonts.length})</h2>
            {report.fonts.length ? (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Name</th>
                      <th scope="col">Type</th>
                      <th scope="col">Embedded</th>
                      <th scope="col">Subset</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.fonts.map((f) => (
                      <tr key={`${f.name}|${f.type}|${f.subset}|${f.embedded}`}>
                        <td title={f.name}>
                          {f.name}
                          {f.count > 1 ? ` ×${f.count}` : ''}
                        </td>
                        <td>{f.type}</td>
                        <td>{f.embedded ? 'Yes' : 'No'}</td>
                        <td>{f.subset ? 'Yes' : 'No'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted">No fonts: the pages have no text, or only images.</p>
            )}
            {report.fonts.some((f) => !f.embedded && f.type !== 'Type3') ? (
              <p className="hint">Fonts that are not embedded are drawn with whatever the reader substitutes.</p>
            ) : null}
          </section>

          <section className="panel">
            <h2>Images ({report.images.filter((i) => !i.mask).length})</h2>
            {report.images.length ? (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Pixels</th>
                      <th scope="col">Codec</th>
                      <th scope="col">Colour</th>
                      <th scope="col">Bits</th>
                      <th scope="col">Bytes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.images.map((img, i) => (
                      <tr key={i}>
                        <td>
                          {img.width} × {img.height}
                          {img.mask ? ' (mask)' : ''}
                        </td>
                        <td>{img.codec}</td>
                        <td>{img.colorSpace}</td>
                        <td>{img.bitsPerComponent ?? '—'}</td>
                        <td>{formatBytes(img.bytes)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted">No image objects.</p>
            )}
            <p className="hint">
              Masks hold another image’s transparency. Small inline images drawn in page content are not listed.
            </p>
          </section>

          <div className="grid-2 pin-grid">
            <section className="panel">
              <h2>Attachments ({report.attachments.length})</h2>
              {report.attachments.length ? (
                <ul className="result-list pin-list">
                  {report.attachments.map((a, i) => (
                    <li className="result-row" key={`${a.name}-${i}`}>
                      <code>
                        {a.name} · {formatBytes(a.size)}
                        {a.description ? ` · ${a.description}` : ''}
                      </code>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={!a.data}
                        aria-label={`Download ${a.name}`}
                        onClick={() => saveAttachment(a)}
                      >
                        <Download size={15} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No embedded files.</p>
              )}
              {report.scrambled && report.attachments.length ? (
                <p className="hint">The file is encrypted, so attachments may download scrambled.</p>
              ) : null}
            </section>

            <section className="panel">
              <h2>Colour spaces</h2>
              {report.colorSpaces.length ? (
                <div className="chip-row">
                  {report.colorSpaces.map((cs) => (
                    <span className="chip" key={cs}>
                      {cs}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="muted">None declared.</p>
              )}
              {report.colorSpaces.some((cs) => /CMYK|Separation|DeviceN/.test(cs)) ? (
                <p className="hint">CMYK or spot colours suggest the file was prepared for print.</p>
              ) : null}
            </section>
          </div>

          <section className="panel">
            <h2>Forms and safety</h2>
            {risky ? (
              <p className="banner warn">
                This PDF contains scripts or actions that can run when it opens or when you click. Open it in a reader
                that asks first.
              </p>
            ) : (
              <p className="status-ok">No JavaScript, launch, or form-submit actions found.</p>
            )}
            <ul className="pin-safety">
              <li>
                Form fields: {report.forms.fields}
                {report.forms.signatures ? ` (${report.forms.signatures} signature)` : ''}
                {report.forms.xfa ? ' · XFA form' : ''}
              </li>
              <li>JavaScript: {safety?.javascript ?? 0}</li>
              <li>Runs something on open: {safety?.openAction ? 'yes' : 'no'}</li>
              <li>Event actions (on page open, field change…): {safety?.additionalActions ?? 0}</li>
              <li>Launch an app or file: {safety?.launch ?? 0}</li>
              <li>Web links: {safety?.uri ?? 0}</li>
              <li>Submit or import form data: {(safety?.submitForm ?? 0) + (safety?.importData ?? 0)}</li>
              <li>Links to other files: {safety?.remoteGoTo ?? 0}</li>
            </ul>
          </section>

          <section className="panel">
            <h2>Objects ({showNumber(report.objectTotal)})</h2>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Type</th>
                    <th scope="col">Count</th>
                  </tr>
                </thead>
                <tbody>
                  {report.objects.map((o) => (
                    <tr key={o.type}>
                      <td>{o.type}</td>
                      <td>{showNumber(o.count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {report.notes.map((note) => (
              <p className="hint" key={note}>
                {note}
              </p>
            ))}
          </section>
        </div>
      ) : null}
    </ToolLayout>
  )
}
