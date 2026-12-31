import { useEffect, useRef, useState } from 'react'
import { Download, FlipHorizontal2, FlipVertical2, RefreshCcw, RotateCcw, RotateCw, Trash2, X } from 'lucide-react'
import { FolderBatch } from '../../components/FolderBatch'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { triggerDownload } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { oneOf, useToolSettings, type SettingRules } from '../../lib/prefs'
import { zipStore } from '../../lib/zip'
import { decodeImage } from '../../lib/image/compress'
import { useImageList, type ImageItem } from '../../lib/image/useImageList'
import {
  FORMATS,
  canEncode,
  drawTransformed,
  formatForMime,
  outputSize,
  renameFor,
  transformImage,
  type OutputFormat,
} from '../../lib/image/transform'
import { useI18n } from '../../lib/i18n'
import { useUnsavedWork } from '../../lib/unsaved'
import { useRemoval } from '../../lib/useRemoval'
import { CopyImageButton } from '../../components/CopyImageButton'

type Target = 'one' | 'all'
type Format = 'original' | OutputFormat

const DEFAULTS = {
  target: 'all' as Target,
  format: 'original' as Format,
  quality: 0.92,
  angleMode: 'expand' as 'expand' | 'crop',
}

const RULES: SettingRules<typeof DEFAULTS> = {
  target: oneOf<Target>({ one: 1, all: 1 }),
  format: oneOf<Format>({ original: 1, png: 1, jpeg: 1, webp: 1, avif: 1, bmp: 1 }),
  quality: { min: 0.1, max: 1 },
  angleMode: ['expand', 'crop'],
}

function resolveFormat(file: File, format: Format): OutputFormat {
  if (format !== 'original') return format
  return formatForMime(file.type) ?? 'png'
}

/** Live, full-resolution-sourced preview of the active image with its transform. */
function Preview({ item, angle, angleMode }: { item: ImageItem; angle: number; angleMode: 'expand' | 'crop' }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [source, setSource] = useState<{ id: string; bitmap: ImageBitmap | HTMLImageElement } | null>(null)
  const [decodeError, setDecodeError] = useState<{ id: string; message: string } | null>(null)

  useEffect(() => {
    let live = true
    let decoded: ImageBitmap | HTMLImageElement | null = null
    void decodeImage(item.file)
      .then((bitmap) => {
        decoded = bitmap
        if (!live) {
          if ('close' in bitmap) bitmap.close()
          return
        }
        setSource({ id: item.id, bitmap })
        setDecodeError(null)
      })
      .catch((err: unknown) => {
        if (!live) return
        setDecodeError({
          id: item.id,
          message: err instanceof Error ? err.message : 'Could not read this image.',
        })
      })
    return () => {
      live = false
      if (decoded && 'close' in decoded) decoded.close()
    }
  }, [item.id, item.file])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !source || source.id !== item.id) return
    const bitmap = source.bitmap
    const natural =
      'naturalWidth' in bitmap && bitmap.naturalWidth
        ? { width: bitmap.naturalWidth, height: bitmap.naturalHeight }
        : { width: bitmap.width, height: bitmap.height }
    const opts = { rotation: item.rotation, flipX: item.flipX, flipY: item.flipY, angle, angleMode }
    const out = outputSize(natural.width, natural.height, { ...opts, maxSide: 1100 })
    canvas.width = out.width
    canvas.height = out.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, out.width, out.height)
    drawTransformed(ctx, bitmap as CanvasImageSource, natural, out, opts)
  }, [source, item.id, item.rotation, item.flipX, item.flipY, angle, angleMode])

  const decodeMessage = (decodeError?.id === item.id ? decodeError.message : null) ?? item.error ?? null

  return (
    <>
      <div className="preview-frame rotate-stage">
        <canvas ref={canvasRef} aria-label={`Preview of ${item.name}`} role="img" />
      </div>
      {decodeMessage ? <ErrorText>{decodeMessage}</ErrorText> : null}
    </>
  )
}

export default function RotateTool() {
  const takeOut = useRemoval()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { items, add, remove, clear, rotate, rotateAll, update, flipAll } = useImageList()
  const { settings, update: setSettings } = useToolSettings('rotate-flip', DEFAULTS, RULES)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [angles, setAngles] = useState<Record<string, number>>({})
  const turned = items.some((item) => item.rotation || item.flipX || item.flipY)
  useUnsavedWork(turned ? items : Object.values(angles).some(Boolean) ? angles : null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [outputs, setOutputs] = useState<File[]>([])
  const [supported, setSupported] = useState<Record<string, boolean>>({})

  useEffect(() => {
    void Promise.all((['webp', 'avif'] as OutputFormat[]).map(async (f) => [f, await canEncode(f)] as const)).then(
      (pairs) => setSupported(Object.fromEntries(pairs)),
    )
  }, [])

  const active = items.find((item) => item.id === activeId) ?? items[0] ?? null
  const all = settings.target === 'all' || items.length === 1
  const angle = active ? (angles[active.id] ?? 0) : 0

  const addFiles = (files: File[]) => {
    const count = add(files)
    setError(count ? null : 'Those files are not images.')
    setOutputs([])
  }
  useHandoff((payload) => {
    if (payload.files?.length) addFiles(payload.files)
  })
  usePasteFiles(addFiles)

  const turn = (delta: 90 | -90 | 180) => {
    if (!active) return
    if (all) rotateAll(delta)
    else rotate(active.id, delta)
    setOutputs([])
  }

  const flip = (axis: 'x' | 'y') => {
    if (!active) return
    if (all) flipAll(axis)
    else update(active.id, axis === 'x' ? { flipX: !active.flipX } : { flipY: !active.flipY })
    setOutputs([])
  }

  const setAngle = (value: number) => {
    if (!active) return
    const clamped = Math.max(-45, Math.min(45, value))
    setAngles((current) => {
      if (!all) return { ...current, [active.id]: clamped }
      return Object.fromEntries(items.map((item) => [item.id, clamped]))
    })
    setOutputs([])
  }

  const resetAll = () => {
    takeOut(
      angles,
      setAngles,
      {},
      {
        label: L('Turns taken back', 'घुमाव हटाए गए'),
        restore: () => {
          for (const { id, rotation, flipX, flipY } of items) update(id, { rotation, flipX, flipY })
        },
      },
    )
    for (const item of items) update(item.id, { rotation: 0, flipX: false, flipY: false })
    setOutputs([])
  }

  const render = (item: ImageItem, format: OutputFormat) =>
    transformImage(item.file, {
      rotation: item.rotation,
      flipX: item.flipX,
      flipY: item.flipY,
      angle: angles[item.id] ?? 0,
      angleMode: settings.angleMode,
      format,
      quality: settings.quality,
    })

  const exportImages = async (targets: ImageItem[]) => {
    const list = targets.filter((item) => !item.error)
    if (!list.length) return
    setBusy(true)
    setError(null)
    try {
      const files: File[] = []
      for (const item of list) {
        const format = resolveFormat(item.file, settings.format)
        const blob = await render(item, format)
        files.push(new File([blob], renameFor(item.name, format, '-edited'), { type: blob.type }))
      }
      setOutputs(files)
      if (files.length === 1) triggerDownload(files[0], files[0].name)
      else {
        const entries = await Promise.all(
          files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })),
        )
        const zip = zipStore(entries)
        triggerDownload(
          new Blob([zip.slice().buffer as ArrayBuffer], { type: 'application/zip' }),
          'rotated-images.zip',
        )
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the image.')
    } finally {
      setBusy(false)
    }
  }

  const formatOptions: { value: Format; label: string }[] = [
    { value: 'original', label: 'Same' },
    { value: 'png', label: 'PNG' },
    { value: 'jpeg', label: 'JPG' },
    ...(supported.webp ? [{ value: 'webp' as Format, label: 'WebP' }] : []),
  ]

  return (
    <ToolLayout
      title="Rotate & flip"
      lede="Turn images 90°, mirror them left-to-right or top-to-bottom, or straighten a tilted horizon — one image or a whole batch."
    >
      {!items.length || !active ? (
        <DropZone
          multiple
          accept="image/*"
          label="Drop images to rotate or flip"
          hint="One photo, or many at once. For a whole folder, add one first to choose the turn."
          buttonLabel="Choose images"
          onFiles={addFiles}
        />
      ) : (
        <div className="split">
          <section className="panel">
            <div className="toolbar">
              <div className="toolbar-group" style={{ minWidth: 0 }}>
                <strong className="thumb-name" style={{ color: 'var(--ink)', fontSize: '0.9rem' }}>
                  {active.name}
                </strong>
                {active.width ? (
                  <span className="muted">
                    · {active.width} × {active.height}
                  </span>
                ) : null}
              </div>
              <div className="toolbar-group">
                <button type="button" className="btn btn-sm" onClick={resetAll}>
                  <RefreshCcw size={15} aria-hidden="true" />
                  Reset
                </button>
                <button type="button" className="btn btn-sm btn-danger" onClick={() => clear()}>
                  <Trash2 size={15} aria-hidden="true" />
                  Clear
                </button>
              </div>
            </div>

            <Preview item={active} angle={angle} angleMode={settings.angleMode} />

            {items.length > 1 ? (
              <ul className="thumb-strip" aria-label="Images">
                {items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="thumb-strip-item"
                      aria-pressed={item.id === active.id}
                      aria-label={`Edit ${item.name}`}
                      onClick={() => setActiveId(item.id)}
                    >
                      {item.thumbUrl ? <img src={item.thumbUrl} alt="" /> : <span className="spinner" />}
                    </button>
                    <button
                      type="button"
                      className="thumb-strip-remove"
                      aria-label={`Remove ${item.name}`}
                      onClick={() => remove(item.id)}
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            <div style={{ marginTop: '1rem' }}>
              <DropZone
                compact
                multiple
                accept="image/*"
                label="Add more images"
                buttonLabel="Add"
                onFiles={addFiles}
              />
            </div>
          </section>

          <aside className="panel">
            {items.length > 1 ? (
              <Segmented
                label="Apply changes to"
                value={settings.target}
                onChange={(target) => setSettings({ target })}
                block
                options={[
                  { value: 'all', label: `All ${items.length} images` },
                  { value: 'one', label: 'This image' },
                ]}
              />
            ) : null}

            <div className="field">
              <span>Rotate</span>
              <div className="grid-3 rotate-btns">
                <button type="button" className="btn" onClick={() => turn(-90)}>
                  <RotateCcw size={16} aria-hidden="true" />
                  Left
                </button>
                <button type="button" className="btn" onClick={() => turn(90)}>
                  <RotateCw size={16} aria-hidden="true" />
                  Right
                </button>
                <button type="button" className="btn" onClick={() => turn(180)}>
                  180°
                </button>
              </div>
            </div>

            <div className="field">
              <span>Flip</span>
              <div className="grid-2 rotate-btns">
                <button type="button" className="btn" aria-pressed={active.flipX} onClick={() => flip('x')}>
                  <FlipHorizontal2 size={16} aria-hidden="true" />
                  Mirror
                </button>
                <button type="button" className="btn" aria-pressed={active.flipY} onClick={() => flip('y')}>
                  <FlipVertical2 size={16} aria-hidden="true" />
                  Upside down
                </button>
              </div>
              <span className="hint">Mirror swaps left and right; upside down swaps top and bottom.</span>
            </div>

            <label className="field">
              <span>
                Straighten · {angle > 0 ? '+' : ''}
                {angle.toFixed(1)}°
              </span>
              <input
                type="range"
                min={-45}
                max={45}
                step={0.5}
                value={angle}
                onChange={(e) => setAngle(Number(e.target.value))}
                onDoubleClick={() => setAngle(0)}
              />
            </label>
            {angle ? (
              <Segmented
                label="Corners"
                value={settings.angleMode}
                onChange={(angleMode) => setSettings({ angleMode })}
                block
                options={[
                  { value: 'expand', label: 'Keep whole image', title: 'Grow the canvas; corners are transparent' },
                  { value: 'crop', label: 'Crop to fill', title: 'Trim so no empty corners show' },
                ]}
              />
            ) : null}

            <Segmented
              label="Save as"
              value={settings.format}
              onChange={(format) => setSettings({ format })}
              block
              options={formatOptions}
            />
            {settings.format === 'jpeg' ||
            settings.format === 'webp' ||
            (settings.format === 'original' && FORMATS[resolveFormat(active.file, 'original')].lossy) ? (
              <label className="field">
                <span>Quality · {Math.round(settings.quality * 100)}%</span>
                <input
                  type="range"
                  min={0.5}
                  max={1}
                  step={0.01}
                  value={settings.quality}
                  onChange={(e) => setSettings({ quality: Number(e.target.value) })}
                />
              </label>
            ) : null}

            <div className="stack">
              <button
                type="button"
                className="btn btn-primary btn-lg btn-block"
                disabled={busy}
                onClick={() => void exportImages(items.length > 1 && all ? items : [active])}
              >
                {busy ? <span className="spinner" aria-hidden="true" /> : <Download size={18} aria-hidden="true" />}
                {busy ? 'Saving…' : items.length > 1 && all ? `Download all ${items.length} (ZIP)` : 'Download image'}
              </button>
              {items.length > 1 && all ? (
                <button
                  type="button"
                  className="btn btn-block"
                  disabled={busy}
                  onClick={() => void exportImages([active])}
                >
                  Download only this image{' '}
                </button>
              ) : null}
              <CopyImageButton
                className="btn btn-block"
                disabled={busy}
                image={active.error ? null : () => render(active, 'png')}
              />
            </div>
            {error ? <ErrorText>{error}</ErrorText> : null}
            <StatusText busy={busy && L('Saving…', 'सहेजा जा रहा है…')}>
              {outputs.length
                ? L(
                    `Made ${outputs.length} ${outputs.length === 1 ? 'picture' : 'pictures'}, ${formatBytes(outputs.reduce((sum, f) => sum + f.size, 0))}. Location and other hidden details are not copied.`,
                    `${outputs.length} तस्वीरें तैयार हैं, ${formatBytes(outputs.reduce((sum, f) => sum + f.size, 0))}। जगह जैसी छिपी जानकारी कॉपी नहीं होती।`,
                  )
                : null}
            </StatusText>
            <FolderBatch
              extensions={['jpg', 'jpeg', 'png', 'webp', 'avif']}
              outputFolder="turned"
              label={L('Turn a whole folder like this one', 'पूरा फ़ोल्डर ऐसे ही घुमाएँ')}
              process={async (file) => {
                const format = resolveFormat(file, settings.format)
                const { rotation, flipX, flipY } = active
                const blob = await transformImage(file, {
                  rotation,
                  flipX,
                  flipY,
                  angle,
                  angleMode: settings.angleMode,
                  format,
                  quality: settings.quality,
                })
                return { name: renameFor(file.name, format, '-edited'), blob }
              }}
            />
            <SendTo from="rotate-flip" files={outputs} />
          </aside>
        </div>
      )}
    </ToolLayout>
  )
}
