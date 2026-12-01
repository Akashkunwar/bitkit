import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, X } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { FillControl } from '../../components/FillControl'
import { decodeImage } from '../../lib/image/compress'
import { downloadNamed } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { canvasToBlob, FONT_STACKS, sourceSize, type FontStackId } from '../../lib/canvasPaint'
import { SOCIAL_SIZES, sizeById, sizeSlug } from '../../lib/socialSizes'
import { TEMPLATES, type TemplateId } from '../../lib/socialImage'
import { drawGuides, drawSocial, type SocialDesign, type TextStyle } from './drawSocial'

type Loaded = { name: string; image: ImageBitmap | HTMLImageElement; width: number; height: number }

const PLATFORMS = [...new Set(SOCIAL_SIZES.map((s) => s.platform))]

const INITIAL: SocialDesign = {
  template: 'center',
  font: 'sans',
  background: { kind: 'gradient', color: '#111827', stops: ['#0f172a', '#334155'], angle: 135 },
  bgMode: 'fill',
  blur: 0,
  darken: 0.3,
  focusX: 0.5,
  focusY: 0.5,
  accent: '#0d8a78',
  heading: {
    text: 'Make the headline count',
    size: 16,
    weight: 800,
    color: '#ffffff',
    lineHeight: 1.08,
    align: 'auto',
  },
  sub: {
    text: 'A short line that says what this is about.',
    size: 5,
    weight: 400,
    color: '#e5e7eb',
    lineHeight: 1.35,
    align: 'auto',
  },
  label: { text: '@yourhandle', size: 3.6, weight: 600, color: '#c9f150', lineHeight: 1.2, align: 'auto' },
  labelPlace: 'above',
  logoCorner: 'br',
  logoSize: 0.12,
}

function useDecoded() {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(
    () => () => {
      if (loaded && 'close' in loaded.image) loaded.image.close()
    },
    [loaded],
  )
  const take = async (files: File[]) => {
    const file = files.find((f) => f.type.startsWith('image/'))
    if (!file) {
      setError('That is not an image.')
      return
    }
    try {
      const image = await decodeImage(file)
      setLoaded({ name: file.name.replace(/\.[^.]+$/, '') || 'image', image, ...sourceSize(image) })
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open that image.')
    }
  }
  return { loaded, setLoaded, error, take }
}

function TextControls({
  title,
  value,
  onChange,
  multiline,
  maxSize,
}: {
  title: string
  value: TextStyle
  onChange: (next: TextStyle) => void
  multiline?: boolean
  maxSize: number
}) {
  const set = (patch: Partial<TextStyle>) => onChange({ ...value, ...patch })
  return (
    <fieldset className="soc-fieldset stack">
      <legend>{title}</legend>
      <label className="field">
        <span>Text</span>
        {multiline ? (
          <textarea
            className="text-input"
            rows={2}
            value={value.text}
            onChange={(e) => set({ text: e.target.value })}
          />
        ) : (
          <input className="text-input" value={value.text} onChange={(e) => set({ text: e.target.value })} />
        )}
      </label>
      <label className="field">
        <span>
          {multiline && title === 'Heading' ? 'Largest size' : 'Size'} · {value.size}
        </span>
        <input
          type="range"
          min={2}
          max={maxSize}
          step={0.2}
          value={value.size}
          onChange={(e) => set({ size: Number(e.target.value) })}
        />
      </label>
      <div className="soc-inline">
        <label className="field">
          <span>Weight</span>
          <select value={value.weight} onChange={(e) => set({ weight: Number(e.target.value) })}>
            <option value={400}>Regular</option>
            <option value={600}>Semibold</option>
            <option value={700}>Bold</option>
            <option value={800}>Heavy</option>
          </select>
        </label>
        <label className="field">
          <span>Align</span>
          <select value={value.align} onChange={(e) => set({ align: e.target.value as TextStyle['align'] })}>
            <option value="auto">Template</option>
            <option value="left">Left</option>
            <option value="center">Centre</option>
            <option value="right">Right</option>
          </select>
        </label>
        <label className="field soc-color-field">
          <span>Colour</span>
          <input type="color" value={value.color} onChange={(e) => set({ color: e.target.value })} />
        </label>
      </div>
      <label className="field">
        <span>Line height · {value.lineHeight.toFixed(2)}</span>
        <input
          type="range"
          min={0.8}
          max={2}
          step={0.02}
          value={value.lineHeight}
          onChange={(e) => set({ lineHeight: Number(e.target.value) })}
        />
      </label>
    </fieldset>
  )
}

export default function SocialImageTool() {
  const [sizeId, setSizeId] = useState('ig-post')
  const [design, setDesign] = useState<SocialDesign>(INITIAL)
  const [guides, setGuides] = useState(true)
  const [format, setFormat] = useState<'png' | 'jpeg'>('png')
  const [status, setStatus] = useState<{ headingSize: number; overflow: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bg = useDecoded()
  const logo = useDecoded()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const size = sizeById(sizeId)
  const set = (patch: Partial<SocialDesign>) => setDesign((d) => ({ ...d, ...patch }))

  useHandoff((payload) => {
    if (payload.files?.length) {
      void bg.take(payload.files)
      set({ bgMode: 'image' })
    }
  })

  const picture = useMemo(
    () =>
      bg.loaded
        ? { source: bg.loaded.image as CanvasImageSource, width: bg.loaded.width, height: bg.loaded.height }
        : null,
    [bg.loaded],
  )
  const logoPicture = useMemo(
    () =>
      logo.loaded
        ? { source: logo.loaded.image as CanvasImageSource, width: logo.loaded.width, height: logo.loaded.height }
        : null,
    [logo.loaded],
  )

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const scale = Math.min(1, 1100 / Math.max(size.width, size.height))
    canvas.width = Math.round(size.width * scale)
    canvas.height = Math.round(size.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    const result = drawSocial(ctx, size, design, picture, logoPicture)
    if (guides && size.guides.length) drawGuides(ctx, size.guides, scale)
    setStatus(result)
  }, [size, design, picture, logoPicture, guides])

  const exportImage = async () => {
    setBusy(true)
    setError(null)
    try {
      const canvas = document.createElement('canvas')
      canvas.width = size.width
      canvas.height = size.height
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('This browser could not make a canvas.')
      drawSocial(ctx, size, design, picture, logoPicture)
      const blob = await canvasToBlob(canvas, format === 'png' ? 'image/png' : 'image/jpeg', 0.92)
      await downloadNamed(blob, `${sizeSlug(size)}.${format === 'png' ? 'png' : 'jpg'}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not export the image.')
    } finally {
      setBusy(false)
    }
  }

  const usesImage = design.bgMode === 'image'

  return (
    <ToolLayout
      title="Social image maker"
      lede="Posts, stories, banners, and thumbnails at each platform’s exact size."
    >
      <div className="split">
        <section className="panel stack">
          <div className="soc-inline">
            <label className="field">
              <span>Format</span>
              <select value={sizeId} onChange={(e) => setSizeId(e.target.value)}>
                {PLATFORMS.map((p) => (
                  <optgroup key={p} label={p}>
                    {SOCIAL_SIZES.filter((s) => s.platform === p).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} · {s.width}×{s.height}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Layout</span>
              <select value={design.template} onChange={(e) => set({ template: e.target.value as TemplateId })}>
                {TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="preview-frame soc-stage">
            <canvas ref={canvasRef} role="img" aria-label={`${size.platform} ${size.label} preview`} />
          </div>
          {size.guides.length ? (
            <label className="row soc-check">
              <input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} />
              Show safe-area guides (never exported)
            </label>
          ) : null}
          {size.guides.some((g) => g.role === 'safe') ? (
            <p className="hint">Text stays inside the tightest safe area for this format.</p>
          ) : null}
          {status?.overflow ? (
            <p className="status-bad">The heading is too long to fit even at its smallest size. Shorten it.</p>
          ) : null}
          <div className="soc-inline">
            <Segmented
              label="File type"
              value={format}
              onChange={setFormat}
              options={[
                { value: 'png', label: 'PNG' },
                { value: 'jpeg', label: 'JPEG' },
              ]}
            />
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void exportImage()}>
              <Download size={16} aria-hidden="true" />
              {busy ? 'Drawing…' : `Download ${size.width}×${size.height}`}
            </button>
          </div>
          {error ? <p className="status-bad">{error}</p> : null}
        </section>

        <aside className="panel stack">
          <h2>Background</h2>
          <Segmented
            label="Fill with"
            value={design.bgMode}
            onChange={(bgMode) => set({ bgMode })}
            block
            options={[
              { value: 'fill', label: 'Colour' },
              { value: 'image', label: 'Image' },
            ]}
          />
          <FillControl
            label={usesImage ? 'Behind the image' : 'Colour'}
            value={design.background}
            onChange={(background) => set({ background })}
            allowNone={false}
          />
          {usesImage ? (
            <>
              {bg.loaded ? (
                <div className="toolbar">
                  <span>{bg.loaded.name}</span>
                  <button type="button" className="btn btn-sm" onClick={() => bg.setLoaded(null)}>
                    <X size={15} aria-hidden="true" />
                    Remove
                  </button>
                </div>
              ) : (
                <DropZone
                  compact
                  accept="image/*"
                  label="Drop a background photo"
                  buttonLabel="Choose image"
                  onFiles={(files) => void bg.take(files)}
                />
              )}
              {bg.error ? <p className="status-bad">{bg.error}</p> : null}
              {design.template !== 'split' ? (
                <>
                  <label className="field">
                    <span>Blur · {Math.round(design.blur * 100)}%</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={design.blur}
                      onChange={(e) => set({ blur: Number(e.target.value) })}
                    />
                  </label>
                </>
              ) : null}
              <label className="field">
                <span>Darken · {Math.round(design.darken * 100)}%</span>
                <input
                  type="range"
                  min={0}
                  max={0.85}
                  step={0.05}
                  value={design.darken}
                  onChange={(e) => set({ darken: Number(e.target.value) })}
                />
              </label>
              <label className="field">
                <span>Horizontal focus · {Math.round(design.focusX * 100)}%</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={design.focusX}
                  onChange={(e) => set({ focusX: Number(e.target.value) })}
                />
              </label>
              <label className="field">
                <span>Vertical focus · {Math.round(design.focusY * 100)}%</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={design.focusY}
                  onChange={(e) => set({ focusY: Number(e.target.value) })}
                />
              </label>
            </>
          ) : null}
          {design.template === 'split' || design.template === 'bar' || design.template === 'quote' ? (
            <label className="field soc-color-field">
              <span>
                {design.template === 'split' ? 'Panel colour' : design.template === 'bar' ? 'Bar colour' : 'Quote mark'}
              </span>
              <input type="color" value={design.accent} onChange={(e) => set({ accent: e.target.value })} />
            </label>
          ) : null}

          <h2>Text</h2>
          <label className="field">
            <span>Font</span>
            <select value={design.font} onChange={(e) => set({ font: e.target.value as FontStackId })}>
              {FONT_STACKS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <TextControls
            title="Heading"
            value={design.heading}
            onChange={(heading) => set({ heading })}
            multiline
            maxSize={30}
          />
          <p className="hint">The heading shrinks on its own until it fits. Now {status?.headingSize ?? 0} px.</p>
          <TextControls title="Subheading" value={design.sub} onChange={(sub) => set({ sub })} multiline maxSize={12} />
          <TextControls title="Label or handle" value={design.label} onChange={(label) => set({ label })} maxSize={8} />
          <Segmented
            label="Label goes"
            value={design.labelPlace}
            onChange={(labelPlace) => set({ labelPlace })}
            block
            options={[
              { value: 'above', label: 'Above heading' },
              { value: 'below', label: 'At the end' },
            ]}
          />

          <h2>Logo</h2>
          {logo.loaded ? (
            <div className="toolbar">
              <span>{logo.loaded.name}</span>
              <button type="button" className="btn btn-sm" onClick={() => logo.setLoaded(null)}>
                <X size={15} aria-hidden="true" />
                Remove
              </button>
            </div>
          ) : (
            <DropZone
              compact
              accept="image/*"
              label="Drop a logo (optional)"
              buttonLabel="Choose logo"
              onFiles={(files) => void logo.take(files)}
            />
          )}
          {logo.error ? <p className="status-bad">{logo.error}</p> : null}
          {logo.loaded ? (
            <>
              <label className="field">
                <span>Corner</span>
                <select
                  value={design.logoCorner}
                  onChange={(e) => set({ logoCorner: e.target.value as SocialDesign['logoCorner'] })}
                >
                  <option value="tl">Top left</option>
                  <option value="tr">Top right</option>
                  <option value="bl">Bottom left</option>
                  <option value="br">Bottom right</option>
                </select>
              </label>
              <label className="field">
                <span>Logo size · {Math.round(design.logoSize * 100)}%</span>
                <input
                  type="range"
                  min={0.04}
                  max={0.4}
                  step={0.01}
                  value={design.logoSize}
                  onChange={(e) => set({ logoSize: Number(e.target.value) })}
                />
              </label>
            </>
          ) : null}
        </aside>
      </div>
    </ToolLayout>
  )
}
