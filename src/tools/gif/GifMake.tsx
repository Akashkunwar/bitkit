import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Trash2, X } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { SortableGrid } from '../../components/SortableGrid'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { useToolSettings } from '../../lib/prefs'
import { decodeImage } from '../../lib/image/compress'
import { useImageList } from '../../lib/image/useImageList'
import { createGifPaletteBuilder, GifWriter, indexGifFrame, type GifEncodeOptions } from '../../lib/gif'
import {
  estimateGifBytes,
  gifOutputSize,
  msToCs,
  placeImage,
  playsLabel,
  type GifFit,
  type GifShape,
  type Size,
} from '../../lib/gifMaker'

const DEFAULTS = {
  delayMs: 500,
  timing: 'same' as 'same' | 'each',
  plays: 0,
  width: 480,
  shape: 'first' as GifShape,
  fit: 'fit' as GifFit,
  background: '#ffffff',
  transparent: false,
  colors: 256,
  dither: true,
}

type Settings = typeof DEFAULTS
type Source = { width: number; height: number; image: CanvasImageSource }
type Result = { file: File; url: string; frames: number; size: Size }

const MAX_FRAMES = 300
const PREVIEW_EDGE = 360

const tick = () => new Promise<void>((resolve) => window.setTimeout(resolve, 0))

/** Draws one picture into the frame: background (unless transparent), then the picture placed by fit. */
function drawFrame(ctx: CanvasRenderingContext2D, source: Source, size: Size, settings: Settings): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, size.width, size.height)
  if (!settings.transparent) {
    ctx.fillStyle = settings.background
    ctx.fillRect(0, 0, size.width, size.height)
  }
  const rect = placeImage(source, size, settings.fit)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source.image, rect.x, rect.y, rect.width, rect.height)
}

function encodeOptions(settings: Settings): GifEncodeOptions {
  return {
    plays: settings.plays,
    colors: settings.colors,
    dither: settings.dither,
    transparent: settings.transparent,
  }
}

type Props = { incoming: { files: File[]; id: number } | null; onTaken: () => void }

export function GifMake({ incoming, onTaken }: Props) {
  const { items, add, remove, clear, move } = useImageList()
  const { settings, update } = useToolSettings('gif', DEFAULTS)
  const [delays, setDelays] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [stage, setStage] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [estimate, setEstimate] = useState<number | null>(null)
  const sources = useRef(new Map<string, Source>())
  const pending = useRef(new Set<string>())
  const [decoded, setDecoded] = useState(0)
  const [decodeErrors, setDecodeErrors] = useState<Record<string, string>>({})
  const previewRef = useRef<HTMLCanvasElement>(null)
  const cancelRef = useRef(false)

  const addFiles = (files: File[]) => {
    const count = add(files)
    setError(count ? null : 'Those files are not images.')
  }

  useEffect(() => {
    if (!incoming) return
    addFiles(incoming.files)
    onTaken()
    // Only new arrivals matter; addFiles and onTaken are stable enough for this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming])

  // Full-size decodes, one per item, released when the item goes.
  useEffect(() => {
    const cache = sources.current
    return () => {
      for (const source of cache.values()) {
        if ('close' in source.image && typeof source.image.close === 'function') source.image.close()
      }
      cache.clear()
    }
  }, [])

  useEffect(() => {
    const ids = new Set(items.map((item) => item.id))
    for (const [id, source] of sources.current) {
      if (ids.has(id)) continue
      if ('close' in source.image && typeof source.image.close === 'function') source.image.close()
      sources.current.delete(id)
    }
    for (const item of items) {
      if (item.error || decodeErrors[item.id] || sources.current.has(item.id) || pending.current.has(item.id)) continue
      pending.current.add(item.id)
      void decodeImage(item.file)
        .then((image) => {
          const width = 'naturalWidth' in image && image.naturalWidth ? image.naturalWidth : image.width
          const height = 'naturalHeight' in image && image.naturalHeight ? image.naturalHeight : image.height
          sources.current.set(item.id, { width, height, image: image as CanvasImageSource })
          setDecoded((n) => n + 1)
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : 'Could not read this image.'
          setDecodeErrors((current) => ({ ...current, [item.id]: message }))
        })
        .finally(() => pending.current.delete(item.id))
    }
  }, [items, decodeErrors])

  const frames = useMemo(
    () =>
      items
        .map((item) => {
          const source = sources.current.get(item.id)
          if (!source) return null
          const ms = settings.timing === 'each' ? (delays[item.id] ?? settings.delayMs) : settings.delayMs
          return { id: item.id, source, delayCs: msToCs(ms) }
        })
        .filter((f): f is { id: string; source: Source; delayCs: number } => f !== null)
        .slice(0, MAX_FRAMES),
    // `decoded` changes whenever a new source lands in the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, decoded, delays, settings.timing, settings.delayMs],
  )

  const size = frames.length ? gifOutputSize(frames[0].source, settings.width, settings.shape) : null
  const totalMs = frames.reduce((sum, f) => sum + f.delayCs * 10, 0)

  // Animated preview at a small scale. Settings changes restart it.
  useEffect(() => {
    const canvas = previewRef.current
    if (!canvas || !size || !frames.length) return
    const scale = Math.min(1, PREVIEW_EDGE / Math.max(size.width, size.height))
    const view = {
      width: Math.max(1, Math.round(size.width * scale)),
      height: Math.max(1, Math.round(size.height * scale)),
    }
    canvas.width = view.width
    canvas.height = view.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let index = 0
    let timer = 0
    const show = () => {
      const frame = frames[index]
      drawFrame(ctx, frame.source, view, settings)
      index = (index + 1) % frames.length
      if (frames.length > 1) timer = window.setTimeout(show, Math.max(20, frame.delayCs * 10))
    }
    show()
    return () => window.clearTimeout(timer)
    // size is derived from frames and settings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frames, settings])

  // Size estimate: encode up to three frames for real and scale up.
  useEffect(() => {
    if (!size || !frames.length) {
      setEstimate(null)
      return
    }
    let live = true
    const timer = window.setTimeout(() => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = size.width
        canvas.height = size.height
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) return
        const pick = [...new Set([0, Math.floor(frames.length / 2), frames.length - 1])]
        const options = encodeOptions(settings)
        const builder = createGifPaletteBuilder(options, size.width * size.height * pick.length)
        const pixels = pick.map((i) => {
          drawFrame(ctx, frames[i].source, size, settings)
          const data = ctx.getImageData(0, 0, size.width, size.height).data
          builder.add(data)
          return data
        })
        const palette = builder.finish()
        const sizes = pixels.map((rgba) => {
          const writer = new GifWriter(size.width, size.height, palette, { plays: 1 })
          const before = writer.size
          writer.addFrame(indexGifFrame({ ...size, rgba, delayCs: 10 }, palette, options), 10)
          return writer.size - before
        })
        if (live) setEstimate(estimateGifBytes(sizes, frames.length))
      } catch {
        if (live) setEstimate(null)
      }
    }, 450)
    return () => {
      live = false
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frames, settings])

  // A new result replaces the old one; the last one is released on unmount.
  useEffect(() => {
    return () => {
      if (result) URL.revokeObjectURL(result.url)
    }
  }, [result])

  // Any change makes the last GIF stale.
  useEffect(() => {
    setResult(null)
  }, [frames, settings])

  const make = async () => {
    if (!size || !frames.length) return
    setBusy(true)
    setError(null)
    setResult(null)
    setProgress(0)
    cancelRef.current = false
    try {
      const canvas = document.createElement('canvas')
      canvas.width = size.width
      canvas.height = size.height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) throw new Error('Canvas is unavailable in this browser.')
      const options = encodeOptions(settings)
      const render = (i: number) => {
        drawFrame(ctx, frames[i].source, size, settings)
        return ctx.getImageData(0, 0, size.width, size.height).data
      }
      // Pass 1: gather colours from every frame without keeping the pixels.
      setStage('Choosing colours')
      const builder = createGifPaletteBuilder(options, size.width * size.height * frames.length)
      for (let i = 0; i < frames.length; i += 1) {
        builder.add(render(i))
        setProgress((0.3 * (i + 1)) / frames.length)
        await tick()
        if (cancelRef.current) throw new Error('Cancelled.')
      }
      const palette = builder.finish()
      // Pass 2: index and compress one frame at a time.
      setStage('Encoding frames')
      const writer = new GifWriter(size.width, size.height, palette, options)
      for (let i = 0; i < frames.length; i += 1) {
        const rgba = render(i)
        writer.addFrame(
          indexGifFrame({ ...size, rgba, delayCs: frames[i].delayCs }, palette, options),
          frames[i].delayCs,
        )
        setProgress(0.3 + (0.7 * (i + 1)) / frames.length)
        await tick()
        if (cancelRef.current) throw new Error('Cancelled.')
      }
      const bytes = writer.finish()
      const file = new File([bytes.slice().buffer as ArrayBuffer], 'animation.gif', { type: 'image/gif' })
      setResult({ file, url: URL.createObjectURL(file), frames: frames.length, size })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not make the GIF.'
      setError(message === 'Cancelled.' ? null : message)
    } finally {
      setBusy(false)
      setStage('')
    }
  }

  const fileError = items
    .map((item) => item.error ?? decodeErrors[item.id])
    .find((message): message is string => Boolean(message))
  const shownError = error ?? fileError ?? null

  if (!items.length) {
    return (
      <>
        <DropZone
          multiple
          accept="image/*"
          label="Drop the pictures for each frame."
          hint="PNG, JPG, WebP or GIF (first frame). Up to 300 frames; drag to reorder."
          buttonLabel="Choose images"
          onFiles={addFiles}
        />
        {shownError ? (
          <p className="status-bad" role="alert">
            {shownError}
          </p>
        ) : null}
      </>
    )
  }

  return (
    <div className="split">
      <section className="panel">
        <div className="toolbar">
          <div className="toolbar-group">
            <strong>
              {items.length} {items.length === 1 ? 'frame' : 'frames'}
            </strong>
            {size ? (
              <span className="muted">
                · {size.width} × {size.height}px · {(totalMs / 1000).toFixed(2)} s
              </span>
            ) : null}
          </div>
          <button type="button" className="btn btn-sm btn-danger" onClick={clear} disabled={busy}>
            <Trash2 size={15} aria-hidden="true" />
            Clear
          </button>
        </div>
        <h2 className="gifm-title">Preview</h2>
        <div className="preview-frame gifm-stage">
          {frames.length ? (
            <canvas ref={previewRef} role="img" aria-label="Animated preview of the GIF" />
          ) : (
            <span className="spinner" aria-label="Loading images" />
          )}
        </div>
        {items.length > MAX_FRAMES ? <p className="hint">Only the first {MAX_FRAMES} frames are used.</p> : null}

        <h2 className="gifm-title">Frames</h2>
        <SortableGrid
          ariaLabel="Frame order"
          items={items}
          getKey={(item) => item.id}
          getLabel={(item) => item.name}
          onMove={move}
          renderMedia={(item) => (item.thumbUrl ? <img src={item.thumbUrl} alt="" draggable={false} /> : null)}
          renderActions={(item, index) => (
            <>
              {settings.timing === 'each' ? (
                <label className="gifm-delay">
                  <span className="visually-hidden">Delay for frame {index + 1}, milliseconds</span>
                  <input
                    type="number"
                    min={20}
                    max={60000}
                    step={10}
                    value={delays[item.id] ?? settings.delayMs}
                    onChange={(e) => {
                      const value = Number(e.target.value)
                      setDelays((current) => ({ ...current, [item.id]: Number.isFinite(value) ? value : 0 }))
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                  />
                </label>
              ) : null}
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove ${item.name}`}
                onClick={() => remove(item.id)}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </>
          )}
        />
        <div style={{ marginTop: '1rem' }}>
          <DropZone compact multiple accept="image/*" label="Add more frames" buttonLabel="Add" onFiles={addFiles} />
        </div>
      </section>

      <aside className="panel">
        <h2>Timing</h2>
        <Segmented
          label="Delay"
          value={settings.timing}
          onChange={(timing) => update({ timing })}
          block
          options={[
            { value: 'same', label: 'Same for all' },
            { value: 'each', label: 'Per frame' },
          ]}
        />
        <label className="field">
          <span>{settings.timing === 'each' ? 'Default delay' : 'Delay per frame'} (ms)</span>
          <input
            className="text-input"
            type="number"
            min={20}
            max={60000}
            step={10}
            value={settings.delayMs}
            onChange={(e) => update({ delayMs: Math.max(0, Number(e.target.value) || 0) })}
          />
        </label>
        {settings.timing === 'each' ? <p className="hint">Set each frame's delay under its picture.</p> : null}
        <label className="field">
          <span>Playback</span>
          <select value={settings.plays} onChange={(e) => update({ plays: Number(e.target.value) })}>
            {[0, 1, 2, 3, 5, 10].map((n) => (
              <option key={n} value={n}>
                {playsLabel(n)}
              </option>
            ))}
          </select>
        </label>

        <h2>Size</h2>
        <div className="grid-2">
          <label className="field">
            <span>Width (px)</span>
            <input
              className="text-input"
              type="number"
              min={16}
              max={1600}
              step={10}
              value={settings.width}
              onChange={(e) => update({ width: Number(e.target.value) || 16 })}
            />
          </label>
          <label className="field">
            <span>Shape</span>
            <select value={settings.shape} onChange={(e) => update({ shape: e.target.value as GifShape })}>
              <option value="first">Like the first picture</option>
              <option value="1:1">Square</option>
              <option value="4:3">4 : 3</option>
              <option value="3:4">3 : 4</option>
              <option value="16:9">16 : 9</option>
              <option value="9:16">9 : 16</option>
            </select>
          </label>
        </div>
        <Segmented
          label="Pictures in the frame"
          value={settings.fit}
          onChange={(fit) => update({ fit })}
          block
          options={[
            { value: 'fit', label: 'Fit (whole picture)' },
            { value: 'fill', label: 'Fill (crop)' },
          ]}
        />

        <h2>Colour</h2>
        <div className="grid-2">
          <label className="field">
            <span>Colours</span>
            <select value={settings.colors} onChange={(e) => update({ colors: Number(e.target.value) })}>
              {[256, 128, 64, 32, 16].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Background</span>
            <input
              type="color"
              value={settings.background}
              disabled={settings.transparent}
              onChange={(e) => update({ background: e.target.value })}
            />
          </label>
        </div>
        <label className="row">
          <input type="checkbox" checked={settings.dither} onChange={(e) => update({ dither: e.target.checked })} />
          Dither (smoother gradients, larger file)
        </label>
        <label className="row">
          <input
            type="checkbox"
            checked={settings.transparent}
            onChange={(e) => update({ transparent: e.target.checked })}
          />
          Keep transparency
        </label>
        {settings.transparent ? (
          <p className="hint">GIF has no partial transparency: pixels are either fully see-through or solid.</p>
        ) : null}

        {estimate !== null && !result ? <p className="hint">Estimated size: about {formatBytes(estimate)}</p> : null}

        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={!frames.length || busy}
            onClick={() => void make()}
          >
            {busy ? `${stage}… ${Math.round(progress * 100)}%` : 'Make GIF'}
          </button>
          {busy ? (
            <button type="button" className="btn" onClick={() => (cancelRef.current = true)}>
              Cancel
            </button>
          ) : null}
        </div>
        {busy ? (
          <div
            className="meter"
            role="progressbar"
            aria-label="GIF progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
          >
            <div className="meter-fill gifm-fill" style={{ width: `${progress * 100}%` }} />
          </div>
        ) : null}
        {shownError ? (
          <p className="status-bad" role="alert">
            {shownError}
          </p>
        ) : null}

        {result ? (
          <div className="gifm-result">
            <h2>Result</h2>
            <div className="preview-frame">
              <img src={result.url} alt="The finished GIF" />
            </div>
            <p className="hint">
              {result.size.width} × {result.size.height}px · {result.frames} frames · {formatBytes(result.file.size)} ·{' '}
              {playsLabel(settings.plays)}
            </p>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => void downloadNamed(result.file, 'animation.gif')}
            >
              <Download size={16} aria-hidden="true" />
              Download GIF
            </button>
            <SendTo from="gif" files={[result.file]} />
          </div>
        ) : null}
      </aside>
    </div>
  )
}
