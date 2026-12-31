import { useEffect, useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import {
  DEFAULT_SVG_OPTIONS,
  inspectSvg,
  makeSvgSafe,
  optimizeSvg,
  savingPercent,
  utf8Bytes,
  type SvgOptions,
} from '../../lib/svgOptimize'
import { useQueryMode } from '../../lib/useQueryMode'
import { useDraft } from '../../lib/drafts'
import { useShareLink } from '../../lib/shareLink'
import { useRemoval } from '../../lib/useRemoval'

const SAMPLE = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!-- Created with an editor -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" width="120" height="120" version="1.1">
  <metadata>
    <rdf>Editor metadata</rdf>
  </metadata>
  <sodipodi:namedview id="namedview1" inkscape:zoom="1.5" />
  <g id="layer1" inkscape:label="Layer 1" inkscape:groupmode="layer">
    <circle cx="60.000000" cy="60.000000" r="48.123456" fill="#FFFFFF" stroke="rgb(28, 94, 65)" stroke-width="8.000" fill-opacity="1" />
    <path d="M 36.5000,62.2500 L 52.0000,76.0000 L 85.7500,42.0000" fill="none" stroke="#1c5e41" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" />
  </g>
  <g></g>
</svg>`

const TABS = ['optimize', 'inspect'] as const
type Tab = (typeof TABS)[number]

const TOGGLES: { key: keyof SvgOptions; label: string }[] = [
  { key: 'comments', label: 'Remove comments' },
  { key: 'metadata', label: 'Remove <metadata>' },
  { key: 'titleDesc', label: 'Remove <title> and <desc>' },
  { key: 'editorData', label: 'Remove editor data' },
  { key: 'emptyContainers', label: 'Remove empty groups and defs' },
  { key: 'unusedIds', label: 'Remove unused ids' },
  { key: 'defaults', label: 'Remove default attribute values' },
  { key: 'whitespace', label: 'Collapse whitespace' },
  { key: 'colors', label: 'Shorten colours' },
  { key: 'xmlDeclaration', label: 'Drop the XML declaration and doctype' },
  { key: 'addViewBox', label: 'Add a viewBox from width and height' },
]

function useSvgUrl(text: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!text) {
      setUrl(null)
      return undefined
    }
    const next = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }))
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [text])
  return url
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  return `${(n / 1024).toFixed(n < 10_240 ? 2 : 1)} KB`
}

export default function SvgToolsTool() {
  const takeOut = useRemoval()
  const [tab, setTab] = useQueryMode<Tab>(TABS, 'optimize')
  const [input, setInput] = useState(SAMPLE)
  useDraft('svgtools', input, setInput)
  const [name, setName] = useState('image.svg')
  const [options, setOptions] = useState<SvgOptions>(DEFAULT_SVG_OPTIONS)
  const { precision, ...switches } = options
  useShareLink({
    input: [input, setInput],
    switches: [switches, (next) => setOptions((now) => ({ ...now, ...next }))],
    precision: [
      precision === null ? 'off' : String(precision),
      (next) => setOptions((now) => ({ ...now, precision: next === 'off' ? null : Number(next) })),
      ['off', '0', '1', '2', '3', '4', '5', '6'],
    ],
  })
  const [note, setNote] = useState<string | null>(null)
  const { copied, copy } = useCopied()

  const load = (files: File[]) => {
    const file = files.find((f) => f.type === 'image/svg+xml' || /\.svg$/i.test(f.name))
    if (!file) {
      setNote('Choose an .svg file.')
      return
    }
    void file.text().then((text) => {
      setInput(text)
      setName(file.name)
      setNote(null)
    })
  }

  useHandoff((payload) => {
    if (payload.files?.length) load(payload.files)
    else if (payload.text?.includes('<svg')) setInput(payload.text)
  })

  const result = useMemo(() => {
    try {
      return { ok: optimizeSvg(input, options), error: null }
    } catch (err) {
      return { ok: null, error: err instanceof Error ? err.message : 'Could not read this SVG.' }
    }
  }, [input, options])

  const report = useMemo(() => {
    try {
      return inspectSvg(input)
    } catch {
      return null
    }
  }, [input])

  const beforeUrl = useSvgUrl(result.ok ? input : null)
  const afterUrl = useSvgUrl(result.ok?.output ?? null)
  const outName = name.replace(/\.svg$/i, '') + '.min.svg'

  const makeSafe = () => {
    try {
      const safe = makeSvgSafe(input)
      setInput(safe)
      setNote('Removed scripts, event handlers, javascript: links, foreignObject, and external references.')
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Could not clean this SVG.')
    }
  }

  return (
    <ToolLayout title="SVG optimizer" lede="Minify an SVG, strip editor clutter, and check it for scripts.">
      <DropZone
        sample="svg"
        accept=".svg,image/svg+xml"
        onFiles={load}
        compact
        label="Drop an SVG here, or paste the markup below."
      />
      <label className="field">
        <span>SVG markup</span>
        <textarea
          className="code-area"
          rows={8}
          spellCheck={false}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
      </label>
      <StatusText tone="quiet">{note}</StatusText>
      <Segmented
        label="View"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'optimize', label: 'Optimizer' },
          {
            value: 'inspect',
            label: report?.issues.length ? `Inspector (${report.issues.length} warnings)` : 'Inspector',
          },
        ]}
      />
      {tab === 'optimize' ? (
        <div className="split">
          <section className="panel stack">
            {result.error ? <ErrorText>{result.error}</ErrorText> : null}
            {result.ok ? (
              <>
                <div className="stat-grid svo-stats">
                  <div className="stat">
                    <span className="stat-label">Before</span>
                    <span className="stat-value">{formatBytes(result.ok.before)}</span>
                  </div>
                  <div className="stat">
                    <span className="stat-label">After</span>
                    <span className="stat-value">{formatBytes(result.ok.after)}</span>
                  </div>
                  <div className="stat">
                    <span className="stat-label">Saved</span>
                    <span className="stat-value">{savingPercent(result.ok.before, result.ok.after)}%</span>
                  </div>
                </div>
                <div className="svo-compare">
                  <figure className="svo-figure">
                    <div className="svo-view checker">
                      {beforeUrl ? <img src={beforeUrl} alt="Original SVG" /> : null}
                    </div>
                    <figcaption className="hint">Original</figcaption>
                  </figure>
                  <figure className="svo-figure">
                    <div className="svo-view checker">
                      {afterUrl ? <img src={afterUrl} alt="Optimized SVG" /> : null}
                    </div>
                    <figcaption className="hint">Optimized</figcaption>
                  </figure>
                </div>
                <label className="field">
                  <span>Optimized markup</span>
                  <textarea className="code-area svo-code" rows={8} readOnly value={result.ok.output} />
                </label>
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() =>
                      result.ok && void downloadNamed(new Blob([result.ok.output], { type: 'image/svg+xml' }), outName)
                    }
                  >
                    Download
                  </button>
                  <button type="button" className="btn" onClick={() => result.ok && void copy(result.ok.output, 'out')}>
                    {copied === 'out' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="hint">
                  Previews load as images, so scripts inside the file never run. Compare both before you ship: rounding
                  can shift very small artwork.
                </p>
              </>
            ) : null}
          </section>
          <aside className="panel stack">
            <h2 className="dz-heading">Passes</h2>
            {TOGGLES.map((toggle) => (
              <label key={toggle.key} className="row svo-check">
                <input
                  type="checkbox"
                  checked={Boolean(options[toggle.key])}
                  onChange={(e) => setOptions((prev) => ({ ...prev, [toggle.key]: e.target.checked }))}
                />
                {toggle.label}
              </label>
            ))}
            <label className="field">
              <span>Round numbers</span>
              <select
                className="text-input"
                value={options.precision === null ? 'off' : String(options.precision)}
                onChange={(e) =>
                  setOptions((prev) => ({
                    ...prev,
                    precision: e.target.value === 'off' ? null : Number(e.target.value),
                  }))
                }
              >
                <option value="off">Leave numbers as they are</option>
                {[0, 1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} decimal{n === 1 ? '' : 's'}
                  </option>
                ))}
              </select>
            </label>
            <p className="hint">
              Editor data means Inkscape, Sodipodi, Sketch, Figma, Serif, and Illustrator attributes and elements.
            </p>
            <button type="button" className="btn" onClick={() => takeOut(options, setOptions, DEFAULT_SVG_OPTIONS)}>
              Reset passes
            </button>
          </aside>
        </div>
      ) : (
        <section className="panel stack">
          {!report ? <ErrorText>{result.error ?? 'Could not read this SVG.'}</ErrorText> : null}
          {report ? (
            <>
              <div className="stat-grid">
                <div className="stat">
                  <span className="stat-label">Width × height</span>
                  <span className="stat-value">
                    {report.width ?? 'auto'} × {report.height ?? 'auto'}
                  </span>
                </div>
                <div className="stat">
                  <span className="stat-label">viewBox</span>
                  <span className="stat-value">{report.viewBox ?? 'none'}</span>
                </div>
                <div className="stat">
                  <span className="stat-label">Size</span>
                  <span className="stat-value">{formatBytes(utf8Bytes(input))}</span>
                </div>
              </div>
              <h2 className="dz-heading">Safety</h2>
              {report.issues.length ? (
                <>
                  <ul className="svo-issues">
                    {report.issues.map((issue, i) => (
                      <li key={i}>
                        <strong>{issue.kind}</strong> <span className="hint">{issue.detail}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="row">
                    <button type="button" className="btn btn-primary" onClick={makeSafe}>
                      Make it safe
                    </button>
                  </div>
                </>
              ) : (
                <p className="hint">No scripts, event handlers, javascript: links, foreignObject, or external files.</p>
              )}
              <h2 className="dz-heading">Elements</h2>
              <div className="table-wrap">
                <table className="simple-table">
                  <thead>
                    <tr>
                      <th scope="col">Tag</th>
                      <th scope="col">Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.counts.map(([tag, n]) => (
                      <tr key={tag}>
                        <td>
                          <code>{tag}</code>
                        </td>
                        <td>{n}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <h2 className="dz-heading">IDs</h2>
              <p className="svo-list">{report.ids.length ? report.ids.join(', ') : 'None'}</p>
              <h2 className="dz-heading">Fonts</h2>
              <p className="svo-list">{report.fonts.length ? report.fonts.join(', ') : 'None referenced'}</p>
              <h2 className="dz-heading">External references</h2>
              <p className="svo-list">{report.external.length ? report.external.join(', ') : 'None'}</p>
            </>
          ) : null}
        </section>
      )}
    </ToolLayout>
  )
}
