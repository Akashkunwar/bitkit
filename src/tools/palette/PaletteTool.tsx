import { useEffect, useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { NumberSlider } from '../../components/NumberSlider'
import { decodeImage } from '../../lib/image/compress'
import { downloadNamed } from '../../lib/download'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { contrastRatio, wcagLevel } from '../../lib/contrast'
import {
  colorString,
  extractPalette,
  paletteCssVars,
  paletteGpl,
  paletteJson,
  paletteScss,
  paletteTailwind,
  sortPalette,
  type ColorFormat,
  type PaletteColor,
  type PaletteSort,
} from '../../lib/paletteExtract'

type Exporter = 'css' | 'tailwind' | 'scss' | 'json' | 'gpl'

const EXPORTS: { value: Exporter; label: string; ext: string; type: string }[] = [
  { value: 'css', label: 'CSS variables', ext: 'css', type: 'text/css' },
  { value: 'tailwind', label: 'Tailwind colors', ext: 'js', type: 'text/javascript' },
  { value: 'scss', label: 'SCSS', ext: 'scss', type: 'text/x-scss' },
  { value: 'json', label: 'JSON', ext: 'json', type: 'application/json' },
  { value: 'gpl', label: 'GIMP palette (.gpl)', ext: 'gpl', type: 'text/plain' },
]

const WHITE = { r: 255, g: 255, b: 255 }
const BLACK = { r: 0, g: 0, b: 0 }

/** Downscales to at most `edge` pixels on the long side and returns RGBA data. */
async function pixelsOf(file: Blob, edge = 200): Promise<Uint8ClampedArray> {
  const source = await decodeImage(file)
  const w = 'naturalWidth' in source ? source.naturalWidth : source.width
  const h = 'naturalHeight' in source ? source.naturalHeight : source.height
  const scale = Math.min(1, edge / Math.max(w || 1, h || 1))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * scale))
  canvas.height = Math.max(1, Math.round(h * scale))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is unavailable in this browser.')
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  if ('close' in source) source.close()
  return ctx.getImageData(0, 0, canvas.width, canvas.height).data
}

function stripPng(colors: PaletteColor[], format: ColorFormat): Promise<Blob> {
  const cell = 200
  const canvas = document.createElement('canvas')
  canvas.width = cell * colors.length
  canvas.height = 260
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.reject(new Error('Canvas is unavailable in this browser.'))
  colors.forEach((color, i) => {
    ctx.fillStyle = color.hex
    ctx.fillRect(i * cell, 0, cell, canvas.height)
    const light = contrastRatio(color, WHITE) >= contrastRatio(color, BLACK)
    ctx.fillStyle = light ? '#ffffff' : '#000000'
    ctx.font = '600 16px system-ui, sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(colorString(color, format).slice(0, 26), i * cell + 14, canvas.height - 40)
    ctx.font = '14px system-ui, sans-serif'
    ctx.fillText(`${Math.round(color.share * 100)}%`, i * cell + 14, canvas.height - 18)
  })
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the PNG.'))), 'image/png'),
  )
}

export default function PaletteTool() {
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [pixels, setPixels] = useState<Uint8ClampedArray | null>(null)
  const [count, setCount] = useState(6)
  const [sort, setSort] = useState<PaletteSort>('share')
  const [format, setFormat] = useState<ColorFormat>('hex')
  const [exporter, setExporter] = useState<Exporter>('css')
  const [error, setError] = useState<string | null>(null)
  const { copied, copy } = useCopied()

  const open = (files: File[]) => {
    const image = files.find((f) => f.type.startsWith('image/') || /\.(heic|heif|avif)$/i.test(f.name))
    if (!image) {
      setError('That is not an image. Try a PNG, JPEG, WebP, or GIF.')
      return
    }
    setError(null)
    setFile(image)
    setUrl((old) => {
      if (old) URL.revokeObjectURL(old)
      return URL.createObjectURL(image)
    })
    pixelsOf(image)
      .then(setPixels)
      .catch((err: unknown) => {
        setPixels(null)
        setError(err instanceof Error ? err.message : 'Could not read this image.')
      })
  }

  usePasteFiles(open)
  useHandoff((payload) => {
    if (payload.files?.length) open(payload.files)
  })

  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )

  const palette = useMemo(() => (pixels ? extractPalette(pixels, count) : []), [pixels, count])
  const sorted = useMemo(() => sortPalette(palette, sort), [palette, sort])

  const exported = useMemo(() => {
    if (!sorted.length) return ''
    if (exporter === 'css') return paletteCssVars(sorted, format)
    if (exporter === 'scss') return paletteScss(sorted, format)
    if (exporter === 'tailwind') return paletteTailwind(sorted, format)
    if (exporter === 'json') return paletteJson(sorted)
    return paletteGpl(sorted, file?.name.replace(/\.[^.]+$/, '') || 'Image palette')
  }, [sorted, exporter, format, file])

  const base = file?.name.replace(/\.[^.]+$/, '') || 'palette'
  const exportMeta = EXPORTS.find((item) => item.value === exporter) ?? EXPORTS[0]

  return (
    <ToolLayout title="Image palette" lede="The main colors in a photo, as CSS, Tailwind, or JSON.">
      <DropZone onFiles={open} label="Drop an image here, or paste one." />
      {error ? <p className="status-bad">{error}</p> : null}
      {url ? (
        <div className="split">
          <section className="panel stack">
            <img className="pal-image" src={url} alt="The image being sampled" />
            <h2 className="dz-heading">Colors</h2>
            <ul className="pal-grid">
              {sorted.map((color) => {
                const value = colorString(color, format)
                const onWhite = contrastRatio(color, WHITE)
                const onBlack = contrastRatio(color, BLACK)
                return (
                  <li key={color.hex} className="pal-card">
                    <button
                      type="button"
                      className="pal-swatch"
                      style={{ background: color.hex }}
                      aria-label={`Copy ${value}`}
                      onClick={() => void copy(value, color.hex)}
                    >
                      <span className="pal-share">
                        {copied === color.hex ? 'Copied' : `${Math.round(color.share * 100)}%`}
                      </span>
                    </button>
                    <code className="pal-value">{value}</code>
                    <span className="pal-contrast">
                      White {onWhite.toFixed(2)} {wcagLevel(onWhite, false)} · Black {onBlack.toFixed(2)}{' '}
                      {wcagLevel(onBlack, false)}
                    </span>
                  </li>
                )
              })}
            </ul>
            <div className="pal-strip" aria-hidden="true">
              {sorted.map((color) => (
                <span key={color.hex} style={{ background: color.hex, flexGrow: Math.max(0.02, color.share) }} />
              ))}
            </div>
            <p className="hint">
              Click a color to copy it. The bar shows each color’s share of the picture. Contrast is the WCAG ratio
              against white and black text.
            </p>
          </section>
          <aside className="panel stack">
            <NumberSlider label="Colors" value={count} min={3} max={12} onChange={setCount} />
            <Segmented
              label="Sort by"
              value={sort}
              onChange={setSort}
              options={[
                { value: 'share', label: 'Share' },
                { value: 'hue', label: 'Hue' },
                { value: 'lightness', label: 'Lightness' },
              ]}
            />
            <Segmented
              label="Format"
              value={format}
              onChange={setFormat}
              options={[
                { value: 'hex', label: 'Hex' },
                { value: 'rgb', label: 'RGB' },
                { value: 'hsl', label: 'HSL' },
                { value: 'oklch', label: 'OKLCH' },
              ]}
            />
            <label className="field">
              <span>Export as</span>
              <select className="text-input" value={exporter} onChange={(e) => setExporter(e.target.value as Exporter)}>
                {EXPORTS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <textarea className="code-area" rows={10} readOnly value={exported} aria-label="Exported palette" />
            <div className="row">
              <button type="button" className="btn btn-primary" onClick={() => void copy(exported, 'export')}>
                {copied === 'export' ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() =>
                  void downloadNamed(
                    new Blob([exported], { type: exportMeta.type }),
                    `${base}-palette.${exportMeta.ext}`,
                  )
                }
              >
                Download
              </button>
              <button
                type="button"
                className="btn"
                onClick={() =>
                  void stripPng(sorted, format)
                    .then((blob) => downloadNamed(blob, `${base}-palette.png`))
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not save the PNG.'))
                }
              >
                Swatch PNG
              </button>
            </div>
            <p className="hint">
              Colors come from k-means clustering in OKLab on a 200 px copy of the image, so the same image always gives
              the same palette.
            </p>
          </aside>
        </div>
      ) : (
        <p className="hint">The image stays in this tab. Transparent pixels are ignored.</p>
      )}
    </ToolLayout>
  )
}
