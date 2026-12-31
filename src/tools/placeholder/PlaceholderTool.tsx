import { useEffect, useMemo, useRef, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { NumberSlider } from '../../components/NumberSlider'
import { ErrorText } from '../../components/ErrorText'
import { downloadNamed } from '../../lib/download'
import { useCopied } from '../../lib/useCopied'
import { parseHex } from '../../lib/contrast'
import { gradientSvg, type GradientState } from '../../lib/gradient'
import { mulberry32 } from '../../lib/paletteExtract'
import {
  PATTERN_KINDS,
  PLACEHOLDER_PRESETS,
  WALLPAPER_PRESETS,
  clampSide,
  defaultLabel,
  drawPlaceholder,
  noisePixels,
  patternCssSnippet,
  patternFillSvg,
  patternTileSvg,
  placeholderSvg,
  svgDataUri,
  type NoiseOptions,
  type PatternKind,
  type PatternOptions,
  type PlaceholderOptions,
} from '../../lib/textures'
import { useQueryMode } from '../../lib/useQueryMode'
import { isColour } from '../../lib/prefs'
import { useRemembered } from '../../lib/useRemembered'
import { within } from '../../lib/shareLink'
import { CopyImageButton } from '../../components/CopyImageButton'

const TABS = ['placeholder', 'noise', 'pattern', 'wallpaper'] as const
type Tab = (typeof TABS)[number]
type RasterType = 'png' | 'jpeg' | 'webp' | 'svg'

function canvasBlob(canvas: HTMLCanvasElement, type = 'image/png', quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The browser could not encode this image.'))),
      type,
      quality,
    ),
  )
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable in this browser.')
  return [canvas, ctx]
}

function loadSvg(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not draw this SVG.'))
    }
    img.src = url
  })
}

async function svgToPng(svg: string, width: number, height: number): Promise<Blob> {
  const img = await loadSvg(svg)
  const [canvas, ctx] = makeCanvas(width, height)
  ctx.drawImage(img, 0, 0, width, height)
  return canvasBlob(canvas)
}

function SizeFields({
  width,
  height,
  onWidth,
  onHeight,
}: {
  width: number
  height: number
  onWidth: (n: number) => void
  onHeight: (n: number) => void
}) {
  return (
    <div className="row">
      <label className="field tx-size">
        <span>Width</span>
        <input
          className="text-input"
          type="number"
          min={1}
          max={8192}
          value={width}
          onChange={(e) => onWidth(clampSide(Number(e.target.value)))}
        />
      </label>
      <label className="field tx-size">
        <span>Height</span>
        <input
          className="text-input"
          type="number"
          min={1}
          max={8192}
          value={height}
          onChange={(e) => onHeight(clampSide(Number(e.target.value)))}
        />
      </label>
    </div>
  )
}

function PlaceholderPane() {
  const [width, setWidth] = useState(1200)
  const [height, setHeight] = useState(630)
  const [background, setBackground] = useState('#d9d6cc')
  const [foreground, setForeground] = useState('#4a4840')
  const [label, setLabel] = useState('')
  const [autoSize, setAutoSize] = useState(true)
  const [fontSize, setFontSize] = useState(64)
  const [type, setType] = useState<RasterType>('png')
  const [error, setError] = useState<string | null>(null)
  useRemembered('placeholder', {
    width: [width, setWidth, within(1, 8192)],
    height: [height, setHeight, within(1, 8192)],
    background: [background, setBackground, isColour],
    foreground: [foreground, setForeground, isColour],
    label: [label, setLabel],
    autoSize: [autoSize, setAutoSize],
    fontSize: [fontSize, setFontSize, within(0, 400)],
    type: [type, setType, ['png', 'jpeg', 'webp', 'svg']],
  })

  const options: PlaceholderOptions = {
    width,
    height,
    background,
    foreground,
    label,
    fontSize: autoSize ? 0 : fontSize,
  }
  const svg = placeholderSvg(options)

  const render = (mime: string) => {
    const [canvas, ctx] = makeCanvas(width, height)
    drawPlaceholder(ctx, options)
    return canvasBlob(canvas, mime)
  }

  const save = async () => {
    try {
      const name = `placeholder-${width}x${height}.${type === 'jpeg' ? 'jpg' : type}`
      if (type === 'svg') {
        await downloadNamed(new Blob([svg], { type: 'image/svg+xml' }), name)
        return
      }
      await downloadNamed(await render(`image/${type}`), name)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the image.')
    }
  }

  return (
    <div className="split">
      <section className="panel stack">
        <div className="tx-preview checker">
          <img src={svgDataUri(svg)} alt={`Placeholder preview, ${width} by ${height}`} />
        </div>
        <div className="row">
          <Segmented
            label="Format"
            value={type}
            onChange={setType}
            options={[
              { value: 'png', label: 'PNG' },
              { value: 'jpeg', label: 'JPEG' },
              { value: 'webp', label: 'WebP' },
              { value: 'svg', label: 'SVG' },
            ]}
          />
          <button type="button" className="btn btn-primary" onClick={() => void save()}>
            Save {type.toUpperCase()}
          </button>
          <CopyImageButton image={() => render('image/png')} />
        </div>
        {error ? <ErrorText>{error}</ErrorText> : null}
      </section>
      <aside className="panel stack">
        <label className="field">
          <span>Size preset</span>
          <select
            className="text-input"
            value=""
            onChange={(e) => {
              const preset = PLACEHOLDER_PRESETS[Number(e.target.value)]
              if (preset) {
                setWidth(preset.width)
                setHeight(preset.height)
              }
            }}
          >
            <option value="">Choose a size…</option>
            {PLACEHOLDER_PRESETS.map((preset, i) => (
              <option key={preset.label} value={i}>
                {preset.label} · {preset.width} × {preset.height}
              </option>
            ))}
          </select>
        </label>
        <SizeFields width={width} height={height} onWidth={setWidth} onHeight={setHeight} />
        <div className="grid-2 ph-colours">
          <label className="field">
            <span>Background</span>
            <input type="color" value={background} onChange={(e) => setBackground(e.target.value)} />
          </label>
          <label className="field">
            <span>Text</span>
            <input type="color" value={foreground} onChange={(e) => setForeground(e.target.value)} />
          </label>
        </div>
        <label className="field">
          <span>Label</span>
          <input
            className="text-input"
            placeholder={defaultLabel(width, height)}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>
        <label className="row">
          <input type="checkbox" checked={autoSize} onChange={(e) => setAutoSize(e.target.checked)} />
          Fit the label to the image
        </label>
        {!autoSize ? (
          <NumberSlider label="Font size" value={fontSize} min={8} max={400} suffix="px" onChange={setFontSize} />
        ) : null}
      </aside>
    </div>
  )
}

function NoisePane() {
  const [size, setSize] = useState(256)
  const [color, setColor] = useState(false)
  const [intensity, setIntensity] = useState(0.6)
  const [opacity, setOpacity] = useState(0.35)
  const [scale, setScale] = useState(1)
  const [seamless, setSeamless] = useState(true)
  const [transparent, setTransparent] = useState(true)
  const [base, setBase] = useState('#e8e4da')
  const [seed, setSeed] = useState(1)
  useRemembered('placeholder:noise', {
    size: [size, setSize, within(16, 2048)],
    color: [color, setColor],
    intensity: [intensity, setIntensity, within(0, 1)],
    opacity: [opacity, setOpacity, within(0, 1)],
    scale: [scale, setScale, within(1, 32)],
    seamless: [seamless, setSeamless],
    transparent: [transparent, setTransparent],
    base: [base, setBase, isColour],
    seed: [seed, setSeed],
  })
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const options: NoiseOptions = useMemo(
    () => ({
      width: size,
      height: size,
      color,
      intensity,
      opacity,
      scale,
      seamless,
      seed,
      base: transparent ? null : parseHex(base),
    }),
    [size, color, intensity, opacity, scale, seamless, seed, transparent, base],
  )

  const tile = useMemo(() => {
    // The preview tile is capped; the export uses the full size.
    const previewSize = Math.min(size, 512)
    const data = noisePixels({ ...options, width: previewSize, height: previewSize })
    return { data, size: previewSize }
  }, [options, size])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const [tileCanvas, tileCtx] = makeCanvas(tile.size, tile.size)
    tileCtx.putImageData(new ImageData(new Uint8ClampedArray(tile.data), tile.size, tile.size), 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const pattern = ctx.createPattern(tileCanvas, 'repeat')
    if (!pattern) return
    ctx.fillStyle = pattern
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }, [tile])

  const render = () => {
    const [canvas, ctx] = makeCanvas(size, size)
    ctx.putImageData(new ImageData(new Uint8ClampedArray(noisePixels(options)), size, size), 0, 0)
    return canvasBlob(canvas)
  }

  const save = async () => downloadNamed(await render(), `noise-${size}.png`)

  return (
    <div className="split">
      <section className="panel stack">
        <div className="tx-preview checker">
          <canvas ref={canvasRef} width={640} height={400} className="tx-canvas" aria-label="Noise preview, tiled" />
        </div>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => void save()}>
            Save PNG tile
          </button>
          <CopyImageButton image={render} />
          <button type="button" className="btn" onClick={() => setSeed((s) => s + 1)}>
            New grain
          </button>
        </div>
        <p className="hint">The preview repeats the tile so you can check the seams.</p>
      </section>
      <aside className="panel stack">
        <NumberSlider label="Tile size" value={size} min={32} max={1024} step={16} suffix="px" onChange={setSize} />
        <Segmented
          label="Grain"
          value={color ? 'color' : 'mono'}
          onChange={(v) => setColor(v === 'color')}
          options={[
            { value: 'mono', label: 'Mono' },
            { value: 'color', label: 'Colour' },
          ]}
        />
        <NumberSlider label="Intensity" value={intensity} min={0} max={1} step={0.01} onChange={setIntensity} />
        <NumberSlider label="Opacity" value={opacity} min={0} max={1} step={0.01} onChange={setOpacity} />
        <NumberSlider label="Scale" value={scale} min={1} max={32} suffix="px" onChange={setScale} />
        <label className="row">
          <input type="checkbox" checked={seamless} onChange={(e) => setSeamless(e.target.checked)} />
          Seamless tile
        </label>
        <label className="row">
          <input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} />
          Transparent background
        </label>
        {!transparent ? (
          <label className="field">
            <span>Base colour</span>
            <input type="color" value={base} onChange={(e) => setBase(e.target.value)} />
          </label>
        ) : null}
      </aside>
    </div>
  )
}

function PatternPane() {
  const [kind, setKind] = useState<PatternKind>('dots')
  const [size, setSize] = useState(24)
  const [foreground, setForeground] = useState('#1c5e41')
  const [background, setBackground] = useState('#f4f3ee')
  const [transparent, setTransparent] = useState(false)
  const [thickness, setThickness] = useState(3)
  const [fill, setFill] = useState(1024)
  useRemembered('placeholder:pattern', {
    kind: [kind, setKind, PATTERN_KINDS.map((item) => item.value)],
    size: [size, setSize, within(4, 400)],
    foreground: [foreground, setForeground, isColour],
    background: [background, setBackground, isColour],
    transparent: [transparent, setTransparent],
    thickness: [thickness, setThickness, within(0, 200)],
    fill: [fill, setFill, within(16, 8192)],
  })
  const { copied, copy } = useCopied()

  const options: PatternOptions = {
    kind,
    size,
    foreground,
    background: transparent ? 'transparent' : background,
    thickness,
  }
  const css = patternCssSnippet(options)

  const saveTile = async () => {
    const scale = 2
    const blob = await svgToPng(patternTileSvg(options), size * scale, size * scale)
    await downloadNamed(blob, `pattern-${kind}-tile@2x.png`)
  }

  const renderFill = () => svgToPng(patternFillSvg(options, fill, fill), fill, fill)

  const saveFill = async () => {
    await downloadNamed(await renderFill(), `pattern-${kind}-${fill}.png`)
  }

  return (
    <div className="split">
      <section className="panel stack">
        <div
          className="tx-pattern checker"
          role="img"
          aria-label={`${kind} pattern preview`}
          style={{
            backgroundColor: transparent ? undefined : background,
            backgroundImage: `url("${svgDataUri(patternTileSvg({ ...options, background: 'transparent' }))}")`,
            backgroundSize: `${size}px ${size}px`,
          }}
        />
        <label className="field">
          <span>CSS</span>
          <textarea className="code-area" rows={5} readOnly value={css} />
        </label>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => void copy(css, 'css')}>
            {copied === 'css' ? 'Copied' : 'Copy CSS'}
          </button>
          <button type="button" className="btn" onClick={() => void saveTile()}>
            Tile PNG
          </button>
          <button type="button" className="btn" onClick={() => void saveFill()}>
            {fill} px PNG{' '}
          </button>
          <CopyImageButton image={renderFill} />
          <button
            type="button"
            className="btn"
            onClick={() =>
              void downloadNamed(
                new Blob([patternTileSvg(options)], { type: 'image/svg+xml' }),
                `pattern-${kind}-tile.svg`,
              )
            }
          >
            Tile SVG
          </button>
        </div>
        <p className="hint">The tile PNG is saved at 2x for sharp screens.</p>
      </section>
      <aside className="panel stack">
        <label className="field">
          <span>Pattern</span>
          <select className="text-input" value={kind} onChange={(e) => setKind(e.target.value as PatternKind)}>
            {PATTERN_KINDS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <NumberSlider label="Tile size" value={size} min={4} max={160} suffix="px" onChange={setSize} />
        <NumberSlider
          label="Thickness"
          value={thickness}
          min={0.5}
          max={40}
          step={0.5}
          suffix="px"
          onChange={setThickness}
        />
        <div className="grid-2 ph-colours">
          <label className="field">
            <span>Foreground</span>
            <input type="color" value={foreground} onChange={(e) => setForeground(e.target.value)} />
          </label>
          <label className="field">
            <span>Background</span>
            <input
              type="color"
              value={background}
              disabled={transparent}
              onChange={(e) => setBackground(e.target.value)}
            />
          </label>
        </div>
        <label className="row">
          <input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} />
          Transparent background
        </label>
        <NumberSlider
          label="Filled PNG size"
          value={fill}
          min={128}
          max={4096}
          step={64}
          suffix="px"
          onChange={setFill}
        />
      </aside>
    </div>
  )
}

type WallStyle = 'linear' | 'mesh'

function wallpaperState(style: WallStyle, colors: string[], base: string, angle: number, seed: number): GradientState {
  const rand = mulberry32(seed)
  return {
    type: style,
    angle,
    radialShape: 'circle',
    radialPosition: 'center',
    stops: colors.map((color, i) => ({ id: `s${i}`, color, position: Math.round((i / (colors.length - 1)) * 100) })),
    meshBackground: base,
    meshBlobs: colors.map((color, i) => ({
      id: `b${i}`,
      color,
      x: Math.round(10 + rand() * 80),
      y: Math.round(10 + rand() * 80),
      radius: Math.round(45 + rand() * 30),
    })),
  }
}

async function renderWallpaper(
  state: GradientState,
  width: number,
  height: number,
  grain: number,
  scale: number,
): Promise<HTMLCanvasElement> {
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  const img = await loadSvg(gradientSvg(state, width, height))
  const [canvas, ctx] = makeCanvas(w, h)
  ctx.drawImage(img, 0, 0, w, h)
  if (grain > 0) {
    const tileSize = 256
    const data = noisePixels({
      width: tileSize,
      height: tileSize,
      color: false,
      intensity: 1,
      opacity: grain,
      scale: 1,
      seamless: true,
      seed: 3,
      base: null,
    })
    const [tile, tileCtx] = makeCanvas(tileSize, tileSize)
    tileCtx.putImageData(new ImageData(new Uint8ClampedArray(data), tileSize, tileSize), 0, 0)
    const pattern = ctx.createPattern(tile, 'repeat')
    if (pattern) {
      ctx.globalCompositeOperation = 'overlay'
      ctx.fillStyle = pattern
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'source-over'
    }
  }
  return canvas
}

function WallpaperPane() {
  const [preset, setPreset] = useState(3)
  const [width, setWidth] = useState(1920)
  const [height, setHeight] = useState(1080)
  const [style, setStyle] = useState<WallStyle>('mesh')
  const [colors, setColors] = useState(['#1c5e41', '#7c3aed', '#f97316'])
  const [base, setBase] = useState('#0d1413')
  const [angle, setAngle] = useState(135)
  const [grain, setGrain] = useState(0.12)
  const [seed, setSeed] = useState(4)
  useRemembered('placeholder:wallpaper', {
    preset: [preset, setPreset, within(-1, WALLPAPER_PRESETS.length - 1)],
    width: [width, setWidth, within(1, 8192)],
    height: [height, setHeight, within(1, 8192)],
    style: [style, setStyle, ['linear', 'mesh']],
    colors: [colors, setColors, (list) => list.length > 0 && list.length <= 8 && list.every(isColour)],
    base: [base, setBase, isColour],
    angle: [angle, setAngle, within(0, 360)],
    grain: [grain, setGrain, within(0, 1)],
    seed: [seed, setSeed],
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const state = useMemo(() => wallpaperState(style, colors, base, angle, seed), [style, colors, base, angle, seed])

  useEffect(() => {
    let cancelled = false
    const scale = Math.min(1, 480 / Math.max(width, height))
    renderWallpaper(state, width, height, grain, scale)
      .then((rendered) => {
        const canvas = canvasRef.current
        const ctx = canvas?.getContext('2d')
        if (cancelled || !canvas || !ctx) return
        canvas.width = rendered.width
        canvas.height = rendered.height
        ctx.drawImage(rendered, 0, 0)
      })
      .catch(() => {
        if (!cancelled) setError('Could not draw the preview in this browser.')
      })
    return () => {
      cancelled = true
    }
  }, [state, width, height, grain])

  const save = async () => {
    setBusy(true)
    try {
      const canvas = await renderWallpaper(state, width, height, grain, 1)
      await downloadNamed(await canvasBlob(canvas), `wallpaper-${width}x${height}.png`)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the wallpaper.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="split">
      <section className="panel stack">
        <div className="tx-preview checker">
          <canvas
            ref={canvasRef}
            className="tx-canvas tx-wall"
            aria-label={`Wallpaper preview, ${width} by ${height}`}
          />
        </div>
        <div className="row">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save()}>
            {busy ? 'Rendering…' : `Save ${width} × ${height} PNG`}
          </button>
          <CopyImageButton image={async () => canvasBlob(await renderWallpaper(state, width, height, grain, 1))} />
          {style === 'mesh' ? (
            <button type="button" className="btn" onClick={() => setSeed((s) => s + 1)}>
              Shuffle
            </button>
          ) : null}
        </div>
        {error ? <ErrorText>{error}</ErrorText> : null}
        <p className="hint">The preview is scaled down. The saved PNG is full size.</p>
      </section>
      <aside className="panel stack">
        <label className="field">
          <span>Size</span>
          <select
            className="text-input"
            value={preset}
            onChange={(e) => {
              const index = Number(e.target.value)
              setPreset(index)
              const item = WALLPAPER_PRESETS[index]
              if (item) {
                setWidth(item.width)
                setHeight(item.height)
              }
            }}
          >
            {WALLPAPER_PRESETS.map((item, i) => (
              <option key={item.label} value={i}>
                {item.label} · {item.width} × {item.height}
              </option>
            ))}
            <option value={-1}>Custom</option>
          </select>
        </label>
        {preset === -1 ? <SizeFields width={width} height={height} onWidth={setWidth} onHeight={setHeight} /> : null}
        <Segmented
          label="Style"
          value={style}
          onChange={setStyle}
          options={[
            { value: 'mesh', label: 'Mesh' },
            { value: 'linear', label: 'Linear' },
          ]}
        />
        <div className="row">
          {colors.map((color, i) => (
            <label key={i} className="field">
              <span>Colour {i + 1}</span>
              <input
                type="color"
                value={color}
                onChange={(e) => setColors((prev) => prev.map((c, j) => (j === i ? e.target.value : c)))}
              />
            </label>
          ))}
          {style === 'mesh' ? (
            <label className="field">
              <span>Base</span>
              <input type="color" value={base} onChange={(e) => setBase(e.target.value)} />
            </label>
          ) : null}
        </div>
        {style === 'linear' ? (
          <NumberSlider label="Angle" value={angle} min={0} max={360} suffix="°" onChange={setAngle} />
        ) : null}
        <NumberSlider label="Grain" value={grain} min={0} max={0.6} step={0.01} onChange={setGrain} />
      </aside>
    </div>
  )
}

export default function PlaceholderTool() {
  const [tab, setTab] = useQueryMode<Tab>(TABS, 'placeholder')
  return (
    <ToolLayout
      title="Placeholders & textures"
      lede="Placeholder images, noise, patterns, and gradient wallpapers as PNG."
    >
      <Segmented
        label="Make"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'placeholder', label: 'Placeholder' },
          { value: 'noise', label: 'Noise' },
          { value: 'pattern', label: 'Pattern' },
          { value: 'wallpaper', label: 'Wallpaper' },
        ]}
      />
      {tab === 'placeholder' ? <PlaceholderPane /> : null}
      {tab === 'noise' ? <NoisePane /> : null}
      {tab === 'pattern' ? <PatternPane /> : null}
      {tab === 'wallpaper' ? <WallpaperPane /> : null}
    </ToolLayout>
  )
}
