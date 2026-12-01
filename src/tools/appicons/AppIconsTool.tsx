import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Download, X } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { FillControl } from '../../components/FillControl'
import { decodeImage } from '../../lib/image/compress'
import { downloadNamed } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { useCopied } from '../../lib/useCopied'
import { buildIco } from '../../lib/favicon'
import { zipStore, type ZipEntry } from '../../lib/zip'
import { canvasToBlob, FONT_STACKS, fontStack, sourceSize, type Fill, type FontStackId } from '../../lib/canvasPaint'
import {
  ADAPTIVE_DP,
  ANDROID_DENSITIES,
  LAUNCHER_DP,
  adaptiveIconXml,
  androidPixels,
  encodePngRgb,
  headLinks,
  hexToRgb,
  iosContentsJson,
  iosFileName,
  iosPixelSizes,
  manifestIcons,
  textIconSvg,
  type IconShape,
} from '../../lib/appIcons'
import { renderAdaptivePreview, renderIcon, type IconSource, type Variant } from './renderIcon'

type Loaded = { name: string; image: ImageBitmap | HTMLImageElement; width: number; height: number }
type Job = { path: string; size: number; variant: Variant; rgb?: boolean }
type Thumb = { key: string; label: string; size: number; url: string; safe?: 'maskable' | 'adaptive' }

const BG_DEFAULT: Fill = { kind: 'gradient', color: '#1c5e41', stops: ['#06b6d4', '#3b82f6'], angle: 135 }

function iosJobs(): Job[] {
  return iosPixelSizes().map((px) => ({
    path: `ios/AppIcon.appiconset/${iosFileName(px)}`,
    size: px,
    variant: 'square',
    rgb: true,
  }))
}

function androidJobs(): Job[] {
  return [
    ...ANDROID_DENSITIES.flatMap((d) => {
      const dir = `android/res/mipmap-${d.id}`
      const legacy = androidPixels(LAUNCHER_DP, d.scale)
      const layer = androidPixels(ADAPTIVE_DP, d.scale)
      return [
        { path: `${dir}/ic_launcher.png`, size: legacy, variant: 'tile' as const },
        { path: `${dir}/ic_launcher_round.png`, size: legacy, variant: 'round' as const },
        { path: `${dir}/ic_launcher_foreground.png`, size: layer, variant: 'foreground' as const },
        { path: `${dir}/ic_launcher_background.png`, size: layer, variant: 'background' as const },
      ]
    }),
    { path: 'android/playstore-icon.png', size: 512, variant: 'square' },
  ]
}

function webJobs(): Job[] {
  return [
    { path: 'web/apple-touch-icon.png', size: 180, variant: 'square', rgb: true },
    { path: 'web/icon-192.png', size: 192, variant: 'tile' },
    { path: 'web/icon-512.png', size: 512, variant: 'tile' },
    { path: 'web/icon-maskable-512.png', size: 512, variant: 'maskable' },
  ]
}

async function canvasBytes(canvas: HTMLCanvasElement, rgb: boolean, matte: string): Promise<Uint8Array> {
  if (rgb) {
    const ctx = canvas.getContext('2d')
    if (ctx) {
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      return encodePngRgb(data, canvas.width, canvas.height, hexToRgb(matte))
    }
  }
  const blob = await canvasToBlob(canvas, 'image/png')
  return new Uint8Array(await blob.arrayBuffer())
}

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

export default function AppIconsTool() {
  const [mode, setMode] = useState<IconSource['mode']>('letters')
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [text, setText] = useState('B')
  const [emoji, setEmoji] = useState('🚀')
  const [imageFit, setImageFit] = useState<IconSource['imageFit']>('contain')
  const [background, setBackground] = useState<Fill>(BG_DEFAULT)
  const [foreground, setForeground] = useState('#ffffff')
  const [font, setFont] = useState<FontStackId>('sans')
  const [weight, setWeight] = useState(700)
  const [padding, setPadding] = useState(0.14)
  const [shape, setShape] = useState<IconShape>('rounded')
  const [wantIos, setWantIos] = useState(true)
  const [wantAndroid, setWantAndroid] = useState(true)
  const [wantWeb, setWantWeb] = useState(true)
  const [thumbs, setThumbs] = useState<Thumb[]>([])
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { copied, copy } = useCopied()
  const mainRef = useRef<HTMLCanvasElement>(null)

  const take = async (files: File[]) => {
    const file = files.find((f) => f.type.startsWith('image/'))
    if (!file) {
      setError('Drop an image file, such as a PNG or SVG logo.')
      return
    }
    try {
      const image = await decodeImage(file)
      setLoaded({ name: file.name.replace(/\.[^.]+$/, '') || 'icon', image, ...sourceSize(image) })
      setMode('image')
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open that image.')
    }
  }

  useEffect(
    () => () => {
      if (loaded && 'close' in loaded.image) loaded.image.close()
    },
    [loaded],
  )
  useHandoff((payload) => {
    if (payload.files?.length) void take(payload.files)
  })
  usePasteFiles((files) => void take(files))

  const spec = useMemo<IconSource>(
    () => ({
      mode,
      image: loaded ? { source: loaded.image as CanvasImageSource, width: loaded.width, height: loaded.height } : null,
      text: mode === 'emoji' ? emoji : text,
      imageFit,
      background,
      foreground,
      font,
      weight,
      padding,
      shape,
    }),
    [mode, loaded, emoji, text, imageFit, background, foreground, font, weight, padding, shape],
  )

  const ready = mode === 'image' ? !!loaded : spec.text.trim().length > 0

  // Large preview in the chosen shape.
  useEffect(() => {
    const canvas = mainRef.current
    if (!canvas) return
    const icon = renderIcon(spec, 256, 'tile')
    canvas.width = 256
    canvas.height = 256
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, 256, 256)
    ctx.drawImage(icon, 0, 0)
  }, [spec])

  // Small previews of each kind of output, debounced while sliders move.
  useEffect(() => {
    const handle = window.setTimeout(() => {
      const list: Thumb[] = []
      const add = (key: string, label: string, size: number, canvas: HTMLCanvasElement, safe?: Thumb['safe']) =>
        list.push({ key, label, size, url: canvas.toDataURL('image/png'), safe })
      if (wantIos) {
        add('ios-1024', 'iOS 1024 (App Store)', 1024, renderIcon(spec, 128, 'square'))
        add('ios-180', 'iOS 180 (60 pt @3x)', 180, renderIcon(spec, 90, 'square'))
        add('ios-40', 'iOS 40 (20 pt @2x)', 40, renderIcon(spec, 40, 'square'))
      }
      if (wantAndroid) {
        add('and-legacy', 'Android 192 launcher', 192, renderIcon(spec, 96, 'tile'))
        add('and-round', 'Android 192 round', 192, renderIcon(spec, 96, 'round'))
        add('and-adaptive', 'Adaptive, masked', 432, renderAdaptivePreview(spec, 96))
        add('and-fg', 'Adaptive foreground 108 dp', 432, renderIcon(spec, 108, 'foreground'), 'adaptive')
      }
      if (wantWeb) {
        add('web-512', 'icon-512', 512, renderIcon(spec, 128, 'tile'))
        add('web-mask', 'Maskable 512', 512, renderIcon(spec, 128, 'maskable'), 'maskable')
        add('web-180', 'apple-touch-icon 180', 180, renderIcon(spec, 90, 'square'))
        for (const s of [48, 32, 16]) add(`web-${s}`, `favicon ${s}`, s, renderIcon(spec, s, 'tile'))
      }
      setThumbs(list)
    }, 150)
    return () => window.clearTimeout(handle)
  }, [spec, wantIos, wantAndroid, wantWeb])

  const svgFavicon =
    mode === 'image'
      ? null
      : textIconSvg({
          text: spec.text.trim(),
          background,
          foreground,
          fontFamily: fontStack(font),
          fontWeight: weight,
          shape,
          padding,
          emoji: mode === 'emoji',
        })

  const buildZip = async () => {
    if (!ready) return
    setError(null)
    const matte = background.kind === 'solid' ? background.color : (background.stops[0] ?? '#ffffff')
    const jobs = [...(wantIos ? iosJobs() : []), ...(wantAndroid ? androidJobs() : []), ...(wantWeb ? webJobs() : [])]
    const entries: ZipEntry[] = []
    const enc = new TextEncoder()
    try {
      for (let i = 0; i < jobs.length; i += 1) {
        const job = jobs[i]
        setProgress(`Drawing ${i + 1} of ${jobs.length}…`)
        await tick()
        const canvas = renderIcon(spec, job.size, job.variant)
        entries.push({ name: job.path, data: await canvasBytes(canvas, !!job.rgb, matte) })
      }
      if (wantIos) entries.push({ name: 'ios/AppIcon.appiconset/Contents.json', data: enc.encode(iosContentsJson()) })
      if (wantAndroid) {
        entries.push({ name: 'android/res/mipmap-anydpi-v26/ic_launcher.xml', data: enc.encode(adaptiveIconXml()) })
        entries.push({
          name: 'android/res/mipmap-anydpi-v26/ic_launcher_round.xml',
          data: enc.encode(adaptiveIconXml()),
        })
      }
      if (wantWeb) {
        setProgress('Packing favicon.ico…')
        const ico = []
        for (const size of [16, 32, 48]) {
          const blob = await canvasToBlob(renderIcon(spec, size, 'tile'), 'image/png')
          ico.push({ size, bytes: new Uint8Array(await blob.arrayBuffer()) })
        }
        entries.push({ name: 'web/favicon.ico', data: buildIco(ico) })
        if (svgFavicon) entries.push({ name: 'web/favicon.svg', data: enc.encode(svgFavicon) })
        entries.push({ name: 'web/manifest.webmanifest', data: enc.encode(manifestIcons()) })
        entries.push({ name: 'web/head.html', data: enc.encode(`${headLinks(!!svgFavicon)}\n`) })
      }
      setProgress('Zipping…')
      await tick()
      const zip = zipStore(entries)
      const name = `${(loaded && mode === 'image' ? loaded.name : 'app') || 'app'}-icons.zip`
      await downloadNamed(new Blob([zip.slice().buffer], { type: 'application/zip' }), name)
      setProgress(`${entries.length} files packed.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build the icon set.')
      setProgress(null)
    }
  }

  const nothingChosen = !wantIos && !wantAndroid && !wantWeb

  return (
    <ToolLayout title="App icons" lede="iOS, Android, and web app icon sets from a picture, letter, or emoji.">
      <div className="split">
        <section className="panel stack">
          <h2>Preview</h2>
          <div className="soc-icon-hero">
            <div className="soc-icon-main checker">
              <canvas ref={mainRef} width={256} height={256} role="img" aria-label="Icon preview in the chosen shape" />
            </div>
            <p className="hint">
              iOS and the apple-touch icon are square and opaque; the system rounds them. Web icons and the Android
              launcher use the shape you pick.
            </p>
          </div>
          {thumbs.length ? (
            <ul className="soc-icon-grid" aria-label="Output previews">
              {thumbs.map((t) => (
                <li key={t.key}>
                  <span className="soc-icon-thumb checker" data-safe={t.safe}>
                    <img src={t.url} alt="" width={Math.min(96, t.size)} height={Math.min(96, t.size)} />
                  </span>
                  <span className="soc-icon-label">{t.label}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="hint">
            Dashed circles mark the safe zone: 80% for maskable web icons, 66 of 108 dp for Android adaptive icons.
          </p>
          {wantWeb ? (
            <div className="stack">
              <h3>Snippets</h3>
              {[
                { key: 'head', label: 'HTML head', body: headLinks(!!svgFavicon) },
                { key: 'manifest', label: 'manifest.webmanifest icons', body: manifestIcons() },
              ].map((snippet) => (
                <div className="soc-snippet" key={snippet.key}>
                  <div className="toolbar">
                    <span>{snippet.label}</span>
                    <button type="button" className="btn btn-sm" onClick={() => void copy(snippet.body, snippet.key)}>
                      {copied === snippet.key ? (
                        <Check size={15} aria-hidden="true" />
                      ) : (
                        <Copy size={15} aria-hidden="true" />
                      )}
                      {copied === snippet.key ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre>{snippet.body}</pre>
                </div>
              ))}
            </div>
          ) : null}
        </section>

        <aside className="panel stack">
          <h2>Source</h2>
          <Segmented
            label="Make it from"
            value={mode}
            onChange={setMode}
            block
            options={[
              { value: 'letters', label: 'Letters' },
              { value: 'emoji', label: 'Emoji' },
              { value: 'image', label: 'Image' },
            ]}
          />
          {mode === 'image' ? (
            loaded ? (
              <div className="toolbar">
                <span>
                  {loaded.name}{' '}
                  <span className="muted">
                    · {loaded.width} × {loaded.height}
                  </span>
                </span>
                <button type="button" className="btn btn-sm" onClick={() => setLoaded(null)}>
                  <X size={15} aria-hidden="true" />
                  Remove
                </button>
              </div>
            ) : (
              <DropZone
                compact
                accept="image/*"
                label="Drop a logo, or paste it"
                hint="Square, 1024 px or larger, looks best."
                buttonLabel="Choose image"
                onFiles={(files) => void take(files)}
              />
            )
          ) : null}
          {mode === 'image' ? (
            <Segmented
              label="Image fit"
              value={imageFit}
              onChange={setImageFit}
              block
              options={[
                { value: 'contain', label: 'Show all' },
                { value: 'cover', label: 'Fill' },
              ]}
            />
          ) : null}
          {mode === 'letters' ? (
            <>
              <label className="field">
                <span>Letters (1 to 3)</span>
                <input
                  className="text-input"
                  value={text}
                  maxLength={6}
                  onChange={(e) => setText([...e.target.value].slice(0, 3).join(''))}
                />
              </label>
              <label className="field">
                <span>Font</span>
                <select value={font} onChange={(e) => setFont(e.target.value as FontStackId)}>
                  {FONT_STACKS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>
              <Segmented
                label="Weight"
                value={String(weight)}
                onChange={(v) => setWeight(Number(v))}
                block
                options={[
                  { value: '400', label: 'Regular' },
                  { value: '700', label: 'Bold' },
                  { value: '900', label: 'Black' },
                ]}
              />
              <label className="field soc-color-field">
                <span>Letter colour</span>
                <input type="color" value={foreground} onChange={(e) => setForeground(e.target.value)} />
              </label>
            </>
          ) : null}
          {mode === 'emoji' ? (
            <label className="field">
              <span>Emoji</span>
              <input className="text-input" value={emoji} onChange={(e) => setEmoji(e.target.value)} />
            </label>
          ) : null}
          {mode === 'emoji' ? (
            <p className="hint">
              Emoji are drawn with this device’s emoji font, so they look different on other systems.
            </p>
          ) : null}

          <FillControl label="Background" value={background} onChange={setBackground} />
          {background.kind === 'none' ? (
            <p className="hint">Opaque icons (iOS, maskable, Android background layer) go on white instead.</p>
          ) : null}
          <Segmented
            label="Shape"
            value={shape}
            onChange={setShape}
            block
            options={[
              { value: 'square', label: 'Square' },
              { value: 'rounded', label: 'Rounded' },
              { value: 'circle', label: 'Circle' },
            ]}
          />
          <label className="field">
            <span>Padding · {Math.round(padding * 100)}%</span>
            <input
              type="range"
              min={0}
              max={0.35}
              step={0.01}
              value={padding}
              onChange={(e) => setPadding(Number(e.target.value))}
            />
          </label>

          <h2>Outputs</h2>
          <div className="stack soc-checks">
            <label className="row soc-check">
              <input type="checkbox" checked={wantIos} onChange={(e) => setWantIos(e.target.checked)} />
              iOS AppIcon.appiconset
            </label>
            <label className="row soc-check">
              <input type="checkbox" checked={wantAndroid} onChange={(e) => setWantAndroid(e.target.checked)} />
              Android mipmaps and adaptive layers
            </label>
            <label className="row soc-check">
              <input type="checkbox" checked={wantWeb} onChange={(e) => setWantWeb(e.target.checked)} />
              Web: favicon, PWA and apple-touch icons
            </label>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-block"
            disabled={!ready || nothingChosen || (progress !== null && progress.endsWith('…'))}
            onClick={() => void buildZip()}
          >
            <Download size={16} aria-hidden="true" />
            Download ZIP
          </button>
          {progress ? (
            <p className="hint" role="status">
              {progress}
            </p>
          ) : null}
          {!ready ? (
            <p className="hint">{mode === 'image' ? 'Add an image first.' : 'Type a letter or emoji.'}</p>
          ) : null}
          {error ? <p className="status-bad">{error}</p> : null}
          <p className="hint">The 1024 App Store icon is saved without an alpha channel.</p>
        </aside>
      </div>
    </ToolLayout>
  )
}
