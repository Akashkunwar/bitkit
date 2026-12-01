import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Download, X } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { decodeImage } from '../../lib/image/compress'
import { downloadNamed } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { zipStore } from '../../lib/zip'
import { canvasToBlob, sourceSize } from '../../lib/canvasPaint'
import { SOCIAL_SIZES, sizeSlug } from '../../lib/socialSizes'
import { drawAvatar, drawFit, type AvatarOptions, type FitOptions, type Source } from './drawFit'

type Loaded = { name: string; image: ImageBitmap | HTMLImageElement; width: number; height: number }

const PLATFORMS = [...new Set(SOCIAL_SIZES.map((s) => s.platform))]

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

/** A small drawing of the source with a draggable focal point. */
function FocusPicker({
  src,
  x,
  y,
  onChange,
  label,
}: {
  src: Source
  x: number
  y: number
  onChange: (x: number, y: number) => void
  label: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const dragging = useRef(false)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const scale = Math.min(1, 640 / Math.max(src.width, src.height))
    canvas.width = Math.max(1, Math.round(src.width * scale))
    canvas.height = Math.max(1, Math.round(src.height * scale))
    canvas.getContext('2d')?.drawImage(src.source, 0, 0, canvas.width, canvas.height)
  }, [src])
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const clamp = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100) / 100
    onChange(clamp((event.clientX - rect.left) / rect.width), clamp((event.clientY - rect.top) / rect.height))
  }
  return (
    <div
      className="soc-focus"
      onPointerDown={(e) => {
        dragging.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
        pick(e)
      }}
      onPointerMove={(e) => {
        if (dragging.current) pick(e)
      }}
      onPointerUp={() => {
        dragging.current = false
      }}
      onPointerCancel={() => {
        dragging.current = false
      }}
    >
      <canvas ref={ref} role="img" aria-label={label} />
      <span className="soc-focus-dot" style={{ left: `${x * 100}%`, top: `${y * 100}%` }} aria-hidden="true" />
    </div>
  )
}

function OutputThumb({
  src,
  w,
  h,
  options,
  label,
}: {
  src: Source
  w: number
  h: number
  options: FitOptions
  label: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    drawFit(canvas, src, w, h, options, Math.min(1, 260 / Math.max(w, h)))
  }, [src, w, h, options])
  return (
    <figure className="soc-thumb">
      <div className="soc-thumb-box">
        <canvas ref={ref} role="img" aria-label={`${label} preview`} />
      </div>
      <figcaption>{label}</figcaption>
    </figure>
  )
}

export default function SocialFitTool() {
  const [mode, setMode] = useState<'resize' | 'avatar'>('resize')
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [chosen, setChosen] = useState<string[]>(['ig-post', 'ig-portrait', 'story'])
  const [fit, setFit] = useState<FitOptions>({
    mode: 'cover',
    focusX: 0.5,
    focusY: 0.5,
    zoom: 1,
    fill: 'blur',
    color: '#ffffff',
    blur: 0.6,
    margin: 0,
  })
  const [format, setFormat] = useState<'jpeg' | 'png'>('jpeg')
  const [avatar, setAvatar] = useState<AvatarOptions>({
    shape: 'circle',
    zoom: 1,
    focusX: 0.5,
    focusY: 0.4,
    ring: 0.04,
    ringGradient: true,
    ringColor: '#f59e0b',
    ringColor2: '#db2777',
    gap: 0.015,
    background: '#ffffff',
  })
  const [avatarSize, setAvatarSize] = useState(800)
  const [progress, setProgress] = useState<string | null>(null)
  const avatarRef = useRef<HTMLCanvasElement>(null)

  const take = async (files: File[]) => {
    const file = files.find((f) => f.type.startsWith('image/'))
    if (!file) {
      setError('Drop an image file.')
      return
    }
    try {
      const image = await decodeImage(file)
      setLoaded({ name: file.name.replace(/\.[^.]+$/, '') || 'photo', image, ...sourceSize(image) })
      setError(null)
      setProgress(null)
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

  const src = useMemo<Source | null>(
    () => (loaded ? { source: loaded.image as CanvasImageSource, width: loaded.width, height: loaded.height } : null),
    [loaded],
  )
  const sizes = SOCIAL_SIZES.filter((s) => chosen.includes(s.id))
  const setF = (patch: Partial<FitOptions>) => setFit((f) => ({ ...f, ...patch }))
  const setA = (patch: Partial<AvatarOptions>) => setAvatar((a) => ({ ...a, ...patch }))

  useEffect(() => {
    const canvas = avatarRef.current
    if (!canvas || !src || mode !== 'avatar') return
    drawAvatar(canvas, src, 400, avatar)
  }, [src, avatar, mode])

  const toggle = (id: string, on: boolean) =>
    setChosen((list) => (on ? [...list, id].filter((v, i, a) => a.indexOf(v) === i) : list.filter((v) => v !== id)))

  const exportResized = async () => {
    if (!src || !loaded || !sizes.length) return
    setError(null)
    const type = format === 'png' ? 'image/png' : 'image/jpeg'
    const ext = format === 'png' ? 'png' : 'jpg'
    try {
      const files: { name: string; data: Uint8Array }[] = []
      for (let i = 0; i < sizes.length; i += 1) {
        const s = sizes[i]
        setProgress(`Drawing ${i + 1} of ${sizes.length}…`)
        await tick()
        const canvas = document.createElement('canvas')
        drawFit(canvas, src, s.width, s.height, fit)
        const blob = await canvasToBlob(canvas, type, 0.9)
        files.push({ name: `${loaded.name}-${sizeSlug(s)}.${ext}`, data: new Uint8Array(await blob.arrayBuffer()) })
      }
      if (files.length === 1) {
        await downloadNamed(new Blob([files[0].data.slice().buffer], { type }), files[0].name)
      } else {
        const zip = zipStore(files)
        await downloadNamed(new Blob([zip.slice().buffer], { type: 'application/zip' }), `${loaded.name}-social.zip`)
      }
      setProgress(`${files.length} ${files.length === 1 ? 'image' : 'images'} saved.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not export the images.')
      setProgress(null)
    }
  }

  const exportAvatar = async () => {
    if (!src || !loaded) return
    try {
      const canvas = document.createElement('canvas')
      drawAvatar(canvas, src, avatarSize, avatar)
      const blob = await canvasToBlob(canvas, 'image/png')
      await downloadNamed(blob, `${loaded.name}-profile-${avatarSize}.png`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not export the picture.')
    }
  }

  const busy = progress?.endsWith('…') ?? false

  return (
    <ToolLayout title="Social resizer" lede="Fit a photo to platform sizes, or cut a round profile picture.">
      <Segmented
        label="Mode"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'resize', label: 'Resize for platforms' },
          { value: 'avatar', label: 'Profile picture' },
        ]}
      />
      {!loaded ? (
        <DropZone
          accept="image/*"
          label="Drop a photo, or paste it"
          hint="Everything is drawn in this tab. Nothing is uploaded."
          buttonLabel="Choose photo"
          onFiles={(files) => void take(files)}
        />
      ) : (
        <div className="toolbar">
          <strong>
            {loaded.name}{' '}
            <span className="muted">
              · {loaded.width} × {loaded.height}
            </span>
          </strong>
          <button type="button" className="btn btn-sm" onClick={() => setLoaded(null)}>
            <X size={15} aria-hidden="true" />
            Remove
          </button>
        </div>
      )}
      {error ? <p className="status-bad">{error}</p> : null}

      {src && mode === 'resize' ? (
        <div className="split">
          <section className="panel stack">
            <h2>Outputs</h2>
            {sizes.length ? (
              <div className="soc-thumbs">
                {sizes.map((s) => (
                  <OutputThumb
                    key={s.id}
                    src={src}
                    w={s.width}
                    h={s.height}
                    options={fit}
                    label={`${s.platform} ${s.label} · ${s.width}×${s.height}`}
                  />
                ))}
              </div>
            ) : (
              <p className="hint">Pick at least one size.</p>
            )}
          </section>
          <aside className="panel stack">
            <h2>Sizes</h2>
            <div className="soc-size-list">
              {PLATFORMS.map((p) => (
                <fieldset key={p} className="soc-fieldset">
                  <legend>{p}</legend>
                  {SOCIAL_SIZES.filter((s) => s.platform === p).map((s) => (
                    <label key={s.id} className="row soc-check">
                      <input
                        type="checkbox"
                        checked={chosen.includes(s.id)}
                        onChange={(e) => toggle(s.id, e.target.checked)}
                      />
                      {s.label} <span className="muted">{`${s.width}×${s.height}`}</span>
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
            <Segmented
              label="Fit"
              value={fit.mode}
              onChange={(m) => setF({ mode: m })}
              block
              options={[
                { value: 'cover', label: 'Fill and crop' },
                { value: 'contain', label: 'Fit whole photo' },
              ]}
            />
            {fit.mode === 'cover' ? (
              <>
                <div className="field">
                  <span>Focal point: click or drag on the photo</span>
                  <FocusPicker
                    src={src}
                    x={fit.focusX}
                    y={fit.focusY}
                    onChange={(focusX, focusY) => setF({ focusX, focusY })}
                    label="Source photo with focal point"
                  />
                </div>
                <label className="field">
                  <span>Across · {Math.round(fit.focusX * 100)}%</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={fit.focusX}
                    onChange={(e) => setF({ focusX: Number(e.target.value) })}
                  />
                </label>
                <label className="field">
                  <span>Down · {Math.round(fit.focusY * 100)}%</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={fit.focusY}
                    onChange={(e) => setF({ focusY: Number(e.target.value) })}
                  />
                </label>
                <label className="field">
                  <span>Zoom · {fit.zoom.toFixed(2)}×</span>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.05}
                    value={fit.zoom}
                    onChange={(e) => setF({ zoom: Number(e.target.value) })}
                  />
                </label>
              </>
            ) : (
              <>
                <Segmented
                  label="Fill the rest with"
                  value={fit.fill}
                  onChange={(fill) => setF({ fill })}
                  block
                  options={[
                    { value: 'blur', label: 'Blurred photo' },
                    { value: 'solid', label: 'Colour' },
                  ]}
                />
                {fit.fill === 'solid' ? (
                  <label className="field soc-color-field">
                    <span>Colour</span>
                    <input type="color" value={fit.color} onChange={(e) => setF({ color: e.target.value })} />
                  </label>
                ) : (
                  <label className="field">
                    <span>Blur · {Math.round(fit.blur * 100)}%</span>
                    <input
                      type="range"
                      min={0.2}
                      max={1}
                      step={0.05}
                      value={fit.blur}
                      onChange={(e) => setF({ blur: Number(e.target.value) })}
                    />
                  </label>
                )}
                <label className="field">
                  <span>Margin · {Math.round(fit.margin * 100)}%</span>
                  <input
                    type="range"
                    min={0}
                    max={0.2}
                    step={0.01}
                    value={fit.margin}
                    onChange={(e) => setF({ margin: Number(e.target.value) })}
                  />
                </label>
              </>
            )}
            <Segmented
              label="File type"
              value={format}
              onChange={setFormat}
              block
              options={[
                { value: 'jpeg', label: 'JPEG' },
                { value: 'png', label: 'PNG' },
              ]}
            />
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={!sizes.length || busy}
              onClick={() => void exportResized()}
            >
              <Download size={16} aria-hidden="true" />
              {sizes.length > 1 ? `Download ${sizes.length} as ZIP` : 'Download'}
            </button>
            {progress ? (
              <p className="hint" role="status">
                {progress}
              </p>
            ) : null}
          </aside>
        </div>
      ) : null}

      {src && mode === 'avatar' ? (
        <div className="split">
          <section className="panel stack">
            <h2>Preview</h2>
            <div className="soc-avatar checker">
              <canvas ref={avatarRef} role="img" aria-label="Profile picture preview" />
            </div>
            <div className="field">
              <span>Centre: click or drag on the photo</span>
              <FocusPicker
                src={src}
                x={avatar.focusX}
                y={avatar.focusY}
                onChange={(focusX, focusY) => setA({ focusX, focusY })}
                label="Source photo with centre point"
              />
            </div>
          </section>
          <aside className="panel stack">
            <Segmented
              label="Shape"
              value={avatar.shape}
              onChange={(shape) => setA({ shape })}
              block
              options={[
                { value: 'circle', label: 'Circle' },
                { value: 'square', label: 'Square' },
              ]}
            />
            <label className="field">
              <span>Zoom · {avatar.zoom.toFixed(2)}×</span>
              <input
                type="range"
                min={1}
                max={4}
                step={0.05}
                value={avatar.zoom}
                onChange={(e) => setA({ zoom: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>Across · {Math.round(avatar.focusX * 100)}%</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={avatar.focusX}
                onChange={(e) => setA({ focusX: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>Down · {Math.round(avatar.focusY * 100)}%</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={avatar.focusY}
                onChange={(e) => setA({ focusY: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>Ring · {Math.round(avatar.ring * 1000) / 10}%</span>
              <input
                type="range"
                min={0}
                max={0.12}
                step={0.005}
                value={avatar.ring}
                onChange={(e) => setA({ ring: Number(e.target.value) })}
              />
            </label>
            {avatar.ring > 0 ? (
              <>
                <label className="row soc-check">
                  <input
                    type="checkbox"
                    checked={avatar.ringGradient}
                    onChange={(e) => setA({ ringGradient: e.target.checked })}
                  />
                  Gradient ring
                </label>
                <div className="soc-inline">
                  <label className="field soc-color-field">
                    <span>{avatar.ringGradient ? 'Ring from' : 'Ring colour'}</span>
                    <input
                      type="color"
                      value={avatar.ringColor}
                      onChange={(e) => setA({ ringColor: e.target.value })}
                    />
                  </label>
                  {avatar.ringGradient ? (
                    <label className="field soc-color-field">
                      <span>Ring to</span>
                      <input
                        type="color"
                        value={avatar.ringColor2}
                        onChange={(e) => setA({ ringColor2: e.target.value })}
                      />
                    </label>
                  ) : null}
                </div>
                <label className="field">
                  <span>Gap · {Math.round(avatar.gap * 1000) / 10}%</span>
                  <input
                    type="range"
                    min={0}
                    max={0.05}
                    step={0.005}
                    value={avatar.gap}
                    onChange={(e) => setA({ gap: Number(e.target.value) })}
                  />
                </label>
              </>
            ) : null}
            <label className="field soc-color-field">
              <span>Background (shows through transparent photos and the gap)</span>
              <input type="color" value={avatar.background} onChange={(e) => setA({ background: e.target.value })} />
            </label>
            <Segmented
              label="Output size"
              value={String(avatarSize)}
              onChange={(v) => setAvatarSize(Number(v))}
              block
              options={[
                { value: '400', label: '400' },
                { value: '800', label: '800' },
                { value: '1080', label: '1080' },
              ]}
            />
            <button type="button" className="btn btn-primary btn-block" onClick={() => void exportAvatar()}>
              <Download size={16} aria-hidden="true" />
              Download PNG
            </button>
            {avatar.shape === 'circle' ? <p className="hint">Corners outside the circle are transparent.</p> : null}
          </aside>
        </div>
      ) : null}
    </ToolLayout>
  )
}
