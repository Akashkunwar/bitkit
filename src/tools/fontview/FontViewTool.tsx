import { useEffect, useMemo, useRef, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { NumberSlider } from '../../components/NumberSlider'
import { ErrorText } from '../../components/ErrorText'
import { SeeOnSite } from '../../components/SeeOnSite'
import { useCopied } from '../../lib/useCopied'
import { useRemoval } from '../../lib/useRemoval'
import { useHandoff } from '../../lib/useHandoff'
import {
  WEIGHT_NAMES,
  WIDTH_NAMES,
  detectFontFormat,
  readFontMeta,
  type FontFormat,
  type FontMeta,
} from '../../lib/fontMeta'
import { useQueryMode } from '../../lib/useQueryMode'
import { showNumber } from '../../lib/numberStyle'

type LoadedFont = {
  id: string
  file: File
  fileName: string
  size: number
  family: string
  format: FontFormat
  face: FontFace | null
  meta: FontMeta | null
  metaNote: string | null
  previewError: string | null
}

const TABS = ['specimen', 'details', 'glyphs', 'compare'] as const
type Tab = (typeof TABS)[number]

const WATERFALL = [12, 14, 16, 20, 24, 32, 40, 56, 72, 96]
const GLYPHS_PER_PAGE = 240
const SYSTEM_STACKS: { value: string; label: string }[] = [
  { value: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", label: 'System UI' },
  { value: 'sans-serif', label: 'Default sans-serif' },
  { value: "Georgia, 'Times New Roman', serif", label: 'Serif' },
  { value: "ui-monospace, Menlo, Consolas, 'Liberation Mono', monospace", label: 'Monospace' },
]
const SAMPLE = 'The quick brown fox jumps over the lazy dog. 0123456789'

const supported = typeof FontFace !== 'undefined' && typeof document !== 'undefined' && 'fonts' in document

let counter = 0

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(2)} MB`
}

function printable(code: number): boolean {
  return !(code < 0x20 || (code >= 0x7f && code <= 0x9f) || (code >= 0xd800 && code <= 0xdfff))
}

export default function FontViewTool() {
  const takeOut = useRemoval()
  const [fonts, setFonts] = useState<LoadedFont[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [tab, setTab] = useQueryMode<Tab>(TABS, 'specimen')
  const [sample, setSample] = useState(SAMPLE)
  const [weight, setWeight] = useState(400)
  const [italic, setItalic] = useState(false)
  const [axes, setAxes] = useState<Record<string, number>>({})
  const [page, setPage] = useState(0)
  const [stack, setStack] = useState(SYSTEM_STACKS[0].value)
  const [compareSize, setCompareSize] = useState(40)
  const [error, setError] = useState<string | null>(null)
  const faces = useRef<FontFace[]>([])
  const { copied, copy } = useCopied()

  useEffect(() => {
    // The array is mutated in place, so the cleanup sees every face added since mount.
    const added = faces.current
    return () => {
      for (const face of added) document.fonts.delete(face)
      added.length = 0
    }
  }, [])

  const open = async (files: File[]) => {
    const picked = files.filter((f) => /\.(ttf|otf|woff2?)$/i.test(f.name) || /font/.test(f.type))
    if (!picked.length) {
      setError('Choose a .ttf, .otf, .woff, or .woff2 file.')
      return
    }
    setError(null)
    for (const file of picked) {
      const buffer = await file.arrayBuffer()
      counter += 1
      const family = `bitkit-preview-${counter}`
      const format = detectFontFormat(new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength)))
      let face: FontFace | null = null
      let previewError: string | null = null
      try {
        face = new FontFace(family, buffer.slice(0))
        await face.load()
        document.fonts.add(face)
        faces.current.push(face)
      } catch {
        face = null
        previewError = 'The browser could not load this font for preview.'
      }
      let meta: FontMeta | null = null
      let metaNote: string | null = null
      try {
        meta = await readFontMeta(buffer)
      } catch (err) {
        metaNote = err instanceof Error ? err.message : 'Could not read the font tables.'
      }
      const font: LoadedFont = {
        id: family,
        file,
        fileName: file.name,
        size: file.size,
        family,
        format,
        face,
        meta,
        metaNote,
        previewError,
      }
      setFonts((prev) => [...prev, font])
      setSelected((cur) => cur ?? font.id)
    }
  }

  useHandoff((payload) => {
    if (payload.files?.length) void open(payload.files)
  })

  const remove = (id: string) => {
    const font = fonts.find((f) => f.id === id)
    if (!font) return
    if (font.face) {
      document.fonts.delete(font.face)
      const at = faces.current.indexOf(font.face)
      if (at >= 0) faces.current.splice(at, 1)
    }
    const rest = fonts.filter((f) => f.id !== id)
    takeOut(fonts, setFonts, rest, {
      name: font.fileName,
      restore: () => {
        if (font.face) {
          document.fonts.add(font.face)
          faces.current.push(font.face)
        }
        setSelected(selected)
      },
    })
    if (selected === id) setSelected(rest[0]?.id ?? null)
  }

  const current = fonts.find((f) => f.id === selected) ?? null
  const meta = current?.meta ?? null

  const variation = useMemo(() => {
    if (!meta?.axes.length) return undefined
    return meta.axes.map((axis) => `"${axis.tag}" ${axes[`${current?.id}:${axis.tag}`] ?? axis.default}`).join(', ')
  }, [meta, axes, current])

  const style = current
    ? {
        fontFamily: `'${current.family}', ${stack}`,
        fontWeight: weight,
        fontStyle: italic ? 'italic' : 'normal',
        fontVariationSettings: variation,
      }
    : undefined

  const glyphs = useMemo(() => (meta ? meta.codePoints.filter(printable) : []), [meta])
  const pages = Math.max(1, Math.ceil(glyphs.length / GLYPHS_PER_PAGE))
  const safePage = Math.min(page, pages - 1)
  const pageGlyphs = glyphs.slice(safePage * GLYPHS_PER_PAGE, (safePage + 1) * GLYPHS_PER_PAGE)

  const fontName = meta?.names.fullName || meta?.names.family || current?.fileName

  if (!supported) {
    return (
      <ToolLayout title="Font preview" lede="Open a font file to see its names, glyphs, and a type specimen.">
        <ErrorText>
          This browser cannot load font files from a page. Try a current Chrome, Edge, Firefox, or Safari.
        </ErrorText>
      </ToolLayout>
    )
  }

  return (
    <ToolLayout title="Font preview" lede="Open a font file to see its names, glyphs, and a type specimen.">
      <DropZone
        accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
        multiple
        compact={fonts.length > 0}
        label="Drop font files here."
        hint="TTF, OTF, WOFF, and WOFF2. Fonts load into this tab only and are removed when you leave."
        onFiles={(files) => void open(files)}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
      {fonts.length ? (
        <ul className="fv-list">
          {fonts.map((font) => (
            <li key={font.id} className="fv-item" data-on={font.id === selected}>
              <button
                type="button"
                className="fv-pick"
                aria-pressed={font.id === selected}
                onClick={() => setSelected(font.id)}
              >
                <span
                  className="fv-pick-name"
                  style={font.face ? { fontFamily: `'${font.family}', sans-serif` } : undefined}
                >
                  {font.meta?.names.fullName || font.fileName}
                </span>
                <span className="hint">
                  {font.format.toUpperCase()} · {formatBytes(font.size)}
                </span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                aria-label={`Remove ${font.fileName}`}
                onClick={() => remove(font.id)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {current ? (
        <>
          <Segmented
            label="View"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'specimen', label: 'Specimen' },
              { value: 'details', label: 'Details' },
              { value: 'glyphs', label: 'Glyphs' },
              { value: 'compare', label: 'Compare' },
            ]}
          />
          {current.previewError ? <ErrorText>{current.previewError}</ErrorText> : null}
          {tab === 'specimen' ? (
            <div className="split">
              <section className="panel stack">
                <h2 className="dz-heading">{fontName}</h2>
                <div className="fv-waterfall">
                  {WATERFALL.map((size) => (
                    <div key={size} className="fv-row">
                      <span className="fv-size">{size}</span>
                      <p className="fv-text" style={{ ...style, fontSize: size }}>
                        {sample || SAMPLE}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
              <aside className="panel stack">
                <label className="field">
                  <span>Sample text</span>
                  <textarea
                    className="text-input"
                    rows={3}
                    value={sample}
                    onChange={(e) => setSample(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Weight</span>
                  <select className="text-input" value={weight} onChange={(e) => setWeight(Number(e.target.value))}>
                    {Object.entries(WEIGHT_NAMES).map(([value, label]) => (
                      <option key={value} value={value}>
                        {value} · {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="row">
                  <input type="checkbox" checked={italic} onChange={(e) => setItalic(e.target.checked)} />
                  Italic
                </label>
                <p className="hint">
                  A static font has one weight and style. Other choices are faked by the browser unless the font is
                  variable.
                </p>
                {meta?.axes.length ? (
                  <>
                    <h3 className="dz-heading">Variable axes</h3>
                    {meta.axes.map((axis) => {
                      const key = `${current.id}:${axis.tag}`
                      return (
                        <NumberSlider
                          key={axis.tag}
                          label={`${axis.name} (${axis.tag})`}
                          value={axes[key] ?? axis.default}
                          min={axis.min}
                          max={axis.max}
                          step={axis.max - axis.min > 20 ? 1 : 0.1}
                          onChange={(value) => setAxes((prev) => ({ ...prev, [key]: value }))}
                        />
                      )
                    })}
                    <button
                      type="button"
                      className="btn"
                      onClick={() => void copy(`font-variation-settings: ${variation};`, 'fvs')}
                    >
                      {copied === 'fvs' ? 'Copied' : 'Copy font-variation-settings'}
                    </button>
                  </>
                ) : null}
                {current.face ? <SeeOnSite from="fontview" files={[current.file]} /> : null}
              </aside>
            </div>
          ) : null}
          {tab === 'details' ? (
            <section className="panel stack">
              {current.metaNote ? <p className="hint">{current.metaNote}</p> : null}
              {meta ? (
                <div className="table-wrap">
                  <table className="simple-table fv-table">
                    <tbody>
                      {(
                        [
                          ['Family', meta.names.typographicFamily || meta.names.family],
                          ['Style', meta.names.typographicSubfamily || meta.names.subfamily],
                          ['Full name', meta.names.fullName],
                          ['PostScript name', meta.names.postscriptName],
                          ['Version', meta.names.version],
                          ['Designer', meta.names.designer],
                          ['Maker', meta.names.manufacturer],
                          ['Format', meta.format.toUpperCase()],
                          ['File size', formatBytes(current.size)],
                          ['Glyphs', meta.glyphCount === null ? undefined : showNumber(meta.glyphCount)],
                          ['Characters mapped', showNumber(meta.codePoints.length)],
                          ['Units per em', meta.unitsPerEm?.toString()],
                          [
                            'Weight class',
                            meta.weightClass !== null
                              ? `${meta.weightClass}${WEIGHT_NAMES[meta.weightClass] ? ` · ${WEIGHT_NAMES[meta.weightClass]}` : ''}`
                              : undefined,
                          ],
                          [
                            'Width class',
                            meta.widthClass !== null
                              ? `${meta.widthClass}${WIDTH_NAMES[meta.widthClass] ? ` · ${WIDTH_NAMES[meta.widthClass]}` : ''}`
                              : undefined,
                          ],
                          ['Italic', meta.italic ? 'Yes' : 'No'],
                          [
                            'Variable axes',
                            meta.axes.length
                              ? meta.axes.map((a) => `${a.tag} ${a.min}–${a.max} (default ${a.default})`).join(', ')
                              : 'None',
                          ],
                          ['License', meta.names.license],
                          ['License URL', meta.names.licenseUrl],
                          ['Copyright', meta.names.copyright],
                          ['Tables', meta.tables.join(', ')],
                        ] as [string, string | undefined][]
                      )
                        .filter(([, value]) => value)
                        .map(([label, value]) => (
                          <tr key={label}>
                            <th scope="row">{label}</th>
                            <td>{value}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          ) : null}
          {tab === 'glyphs' ? (
            <section className="panel stack">
              {!meta ? <p className="hint">{current.metaNote ?? 'No character map was read for this font.'}</p> : null}
              {meta ? (
                <>
                  <div className="row">
                    <button
                      type="button"
                      className="btn"
                      disabled={safePage === 0}
                      onClick={() => setPage(Math.max(0, safePage - 1))}
                    >
                      Previous
                    </button>
                    <span className="hint">
                      Page {safePage + 1} of {pages} · {showNumber(glyphs.length)} characters
                    </span>
                    <button
                      type="button"
                      className="btn"
                      disabled={safePage >= pages - 1}
                      onClick={() => setPage(Math.min(pages - 1, safePage + 1))}
                    >
                      Next
                    </button>
                  </div>
                  <ul className="fv-glyphs">
                    {pageGlyphs.map((code) => {
                      const char = String.fromCodePoint(code)
                      const hex = `U+${code.toString(16).toUpperCase().padStart(4, '0')}`
                      return (
                        <li key={code}>
                          <button
                            type="button"
                            className="fv-glyph"
                            title={`Copy ${hex}`}
                            aria-label={`Copy ${hex}`}
                            onClick={() => void copy(char, hex)}
                          >
                            <span className="fv-glyph-char" style={{ fontFamily: `'${current.family}', ${stack}` }}>
                              {char}
                            </span>
                            <span className="fv-glyph-code">{copied === hex ? 'Copied' : hex}</span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </>
              ) : null}
            </section>
          ) : null}
          {tab === 'compare' ? (
            <div className="split">
              <section className="panel stack">
                <figure className="fv-compare">
                  <figcaption className="hint">{fontName}</figcaption>
                  <p className="fv-text" style={{ ...style, fontSize: compareSize }}>
                    {sample || SAMPLE}
                  </p>
                </figure>
                <figure className="fv-compare">
                  <figcaption className="hint">
                    {SYSTEM_STACKS.find((s) => s.value === stack)?.label ?? 'System'}
                  </figcaption>
                  <p
                    className="fv-text"
                    style={{
                      fontFamily: stack,
                      fontSize: compareSize,
                      fontWeight: weight,
                      fontStyle: italic ? 'italic' : 'normal',
                    }}
                  >
                    {sample || SAMPLE}
                  </p>
                </figure>
              </section>
              <aside className="panel stack">
                <label className="field">
                  <span>Compare with</span>
                  <select className="text-input" value={stack} onChange={(e) => setStack(e.target.value)}>
                    {SYSTEM_STACKS.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
                <NumberSlider
                  label="Size"
                  value={compareSize}
                  min={10}
                  max={120}
                  suffix="px"
                  onChange={setCompareSize}
                />
                <label className="field">
                  <span>Sample text</span>
                  <textarea
                    className="text-input"
                    rows={3}
                    value={sample}
                    onChange={(e) => setSample(e.target.value)}
                  />
                </label>
                <p className="hint">The comparison stack is also the fallback for characters your font lacks.</p>
              </aside>
            </div>
          ) : null}
        </>
      ) : (
        <p className="hint">Metadata is read for TTF, OTF, and WOFF; WOFF2 gets a preview only.</p>
      )}
    </ToolLayout>
  )
}
