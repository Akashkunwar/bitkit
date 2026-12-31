import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { NumberSlider } from '../../components/NumberSlider'
import { ErrorText } from '../../components/ErrorText'
import { SeeOnSite } from '../../components/SeeOnSite'
import { SendMade } from '../../components/SendMade'
import { useI18n } from '../../lib/i18n'
import { usePreviewUrl } from '../../lib/image/usePreviewUrl'
import { useRemembered } from '../../lib/useRemembered'
import { within } from '../../lib/shareLink'
import { decodeImage } from '../../lib/image/compress'
import { downloadNamed } from '../../lib/download'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { contrastRatio, wcagLevel } from '../../lib/contrast'
import { CopyImageButton } from '../../components/CopyImageButton'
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
  { value: 'tailwind', label: 'Tailwind colours', ext: 'js', type: 'text/javascript' },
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
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [file, setFile] = useState<File | null>(null)
  const { url } = usePreviewUrl(file)
  const [pixels, setPixels] = useState<Uint8ClampedArray | null>(null)
  const [count, setCount] = useState(6)
  const [sort, setSort] = useState<PaletteSort>('share')
  const [format, setFormat] = useState<ColorFormat>('hex')
  const [exporter, setExporter] = useState<Exporter>('css')
  const [error, setError] = useState<string | null>(null)
  const { copied, copy } = useCopied()
  useRemembered('palette', {
    count: [count, setCount, within(3, 12)],
    sort: [sort, setSort, ['share', 'hue', 'lightness']],
    format: [format, setFormat, ['hex', 'rgb', 'hsl', 'oklch']],
    exporter: [exporter, setExporter, EXPORTS.map((item) => item.value)],
  })

  const open = (files: File[]) => {
    const image = files.find((f) => f.type.startsWith('image/') || /\.(heic|heif|avif)$/i.test(f.name))
    if (!image) {
      setError(L('That is not a picture. Try a PNG or JPG.', 'यह तस्वीर नहीं है। PNG या JPG आज़माएँ।'))
      return
    }
    setError(null)
    setFile(image)
    pixelsOf(image)
      .then(setPixels)
      .catch(() => {
        setPixels(null)
        setFile(null)
        setError(
          L('This picture could not be opened. Try a PNG or JPG.', 'यह तस्वीर नहीं खुल सकी। PNG या JPG आज़माएँ।'),
        )
      })
  }

  usePasteFiles(open)
  useHandoff((payload) => {
    if (payload.files?.length) open(payload.files)
  })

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

  const level = (ratio: number) => {
    const found = wcagLevel(ratio, false)
    return found === 'fail' ? L('fails', 'फ़ेल') : found
  }

  const base = file?.name.replace(/\.[^.]+$/, '') || 'palette'
  const exportMeta = EXPORTS.find((item) => item.value === exporter) ?? EXPORTS[0]

  return (
    <ToolLayout title="Image palette" lede="The main colours in a photo, as CSS, Tailwind, or JSON.">
      <DropZone
        accept="image/*,.heic,.heif,.avif"
        compact={Boolean(file)}
        onFiles={open}
        label={
          file
            ? L('Use another picture', 'दूसरी तस्वीर चुनें')
            : L('Drop a picture here, or paste one', 'तस्वीर यहाँ डालें या पेस्ट करें')
        }
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
      {file ? (
        <div className="split">
          <section className="panel stack">
            {url ? <img className="pal-image" src={url} alt={L('Your picture', 'आपकी तस्वीर')} /> : null}
            <h2 className="dz-heading">{L('Colours', 'रंग')}</h2>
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
                      aria-label={L(`Copy ${value}`, `${value} कॉपी करें`)}
                      onClick={() => void copy(value, color.hex)}
                    >
                      <span className="pal-share">
                        {copied === color.hex ? L('Copied', 'कॉपी हो गया') : `${Math.round(color.share * 100)}%`}
                      </span>
                    </button>
                    <code className="pal-value">{value}</code>
                    <span className="pal-contrast">
                      {L('White', 'सफ़ेद')} {onWhite.toFixed(2)} {level(onWhite)} · {L('Black', 'काला')}{' '}
                      {onBlack.toFixed(2)} {level(onBlack)}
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
              {L(
                'Press a colour to copy it. The bar shows how much of the picture each one fills, and the numbers say how easy it is to read next to white and black.',
                'कॉपी करने के लिए रंग दबाएँ। पट्टी बताती है कि हर रंग तस्वीर में कितना है, और अंक बताते हैं कि सफ़ेद और काले के साथ वह कितना साफ़ दिखता है।',
              )}
            </p>
          </section>
          <aside className="panel stack">
            <NumberSlider label={L('Colours', 'रंग')} value={count} min={3} max={12} onChange={setCount} />
            <Segmented
              label={L('Sort by', 'क्रम')}
              value={sort}
              onChange={setSort}
              options={[
                { value: 'share', label: L('Share', 'मात्रा') },
                { value: 'hue', label: L('Hue', 'रंग') },
                { value: 'lightness', label: L('Lightness', 'हल्कापन') },
              ]}
            />
            <Segmented
              label={L('Format', 'लिखने का तरीका')}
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
              <span>{L('Export as', 'किस रूप में')}</span>
              <select className="text-input" value={exporter} onChange={(e) => setExporter(e.target.value as Exporter)}>
                {EXPORTS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <textarea
              className="code-area"
              rows={10}
              readOnly
              value={exported}
              aria-label={L('Your palette', 'आपका पैलेट')}
            />
            <div className="row">
              <button type="button" className="btn btn-primary" onClick={() => void copy(exported, 'export')}>
                {copied === 'export' ? L('Copied', 'कॉपी हो गया') : L('Copy', 'कॉपी करें')}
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
                {L('Download', 'डाउनलोड करें')}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() =>
                  void stripPng(sorted, format)
                    .then((blob) => downloadNamed(blob, `${base}-palette.png`))
                    .catch(() => setError(L('The picture could not be made.', 'तस्वीर नहीं बन सकी।')))
                }
              >
                {L('Colours as PNG', 'रंग PNG में')}
              </button>
              <CopyImageButton image={() => stripPng(sorted, format)} />
            </div>
            <SeeOnSite from="palette" text={paletteCssVars(sorted)} />
            <SendMade from="palette" name={`${base}-palette.png`} make={() => stripPng(sorted, format)} />
          </aside>
        </div>
      ) : (
        <p className="hint">{L('See-through parts are left out.', 'पारदर्शी हिस्से नहीं गिने जाते।')}</p>
      )}
    </ToolLayout>
  )
}
