import { useEffect, useMemo, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { NumberSlider } from '../../components/NumberSlider'
import { triggerDownload } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { CANVAS_SAFE_MAX } from '../../lib/image/limits'
import { blobBytes, encodeCanvas, zipBlob } from '../../lib/imagePixels'
import {
  cssClassName,
  orderIndices,
  pack,
  spriteCss,
  spriteJson,
  type PackMethod,
  type Rect,
  type SpriteFrame,
} from '../../lib/sheets'
import { ImageOrder } from './ImageOrder'
import { firstError, useDecodedItems, type DecodedItem, type ImageList } from './useDecodedItems'

/** Sprites are icons; anything bigger is scaled down to keep the sheet sane. */
const ITEM_MAX = 2048

type Plan = {
  width: number
  height: number
  frames: SpriteFrame[]
  draws: { canvas: HTMLCanvasElement; from: Rect; to: Rect }[]
}

function buildPlan(
  entries: { name: string; item: DecodedItem }[],
  method: PackMethod,
  padding: number,
  powerOfTwo: boolean,
  trim: boolean,
  sort: 'none' | 'name' | 'size',
): Plan {
  const seen = new Map<string, number>()
  const shaped = entries.map(({ name: raw, item }) => {
    // Frame names are JSON keys, so a repeated file name gets a suffix.
    const count = (seen.get(raw) ?? 0) + 1
    seen.set(raw, count)
    const name = count === 1 ? raw : raw.replace(/(\.[^.]+)?$/, `-${count}$1`)
    const from = trim && item.trim ? item.trim : { x: 0, y: 0, w: item.width, h: item.height }
    return { name, item, from, w: from.w, h: from.h }
  })
  const ordered = orderIndices(shaped, sort).map((i) => shaped[i])
  const packed = pack(
    ordered.map((s) => ({ w: s.w, h: s.h })),
    method,
    padding,
    powerOfTwo,
  )
  const frames: SpriteFrame[] = ordered.map((s, i) => ({
    name: s.name,
    ...packed.rects[i],
    sourceW: s.item.width,
    sourceH: s.item.height,
    offsetX: s.from.x,
    offsetY: s.from.y,
  }))
  const draws = ordered.map((s, i) => ({ canvas: s.item.canvas, from: s.from, to: packed.rects[i] }))
  return { width: packed.width, height: packed.height, frames, draws }
}

function paint(canvas: HTMLCanvasElement, plan: Plan): void {
  canvas.width = Math.max(1, plan.width)
  canvas.height = Math.max(1, plan.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingEnabled = false
  for (const d of plan.draws) {
    ctx.drawImage(d.canvas, d.from.x, d.from.y, d.from.w, d.from.h, d.to.x, d.to.y, d.to.w, d.to.h)
  }
}

export function SpritePanel({ list, onFiles }: { list: ImageList; onFiles: (files: File[]) => void }) {
  const { decoded, errors } = useDecodedItems(list.items, ITEM_MAX, true)
  const [method, setMethod] = useState<PackMethod>('maxrects')
  const [padding, setPadding] = useState(2)
  const [powerOfTwo, setPowerOfTwo] = useState(false)
  const [trim, setTrim] = useState(true)
  const [sort, setSort] = useState<'none' | 'name' | 'size'>('none')
  const [prefix, setPrefix] = useState('sprite')
  const [retina, setRetina] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const entries = useMemo(
    () => list.items.filter((item) => decoded[item.id]).map((item) => ({ name: item.name, item: decoded[item.id] })),
    [list.items, decoded],
  )
  const plan = useMemo(
    () => (entries.length ? buildPlan(entries, method, padding, powerOfTwo, trim, sort) : null),
    [entries, method, padding, powerOfTwo, trim, sort],
  )
  const tooBig = plan ? Math.max(plan.width, plan.height) > CANVAS_SAFE_MAX : false
  const waiting = list.items.length - entries.length - Object.keys(errors).length

  useEffect(() => {
    if (canvasRef.current && plan && !tooBig) paint(canvasRef.current, plan)
    setSaved(null)
  }, [plan, tooBig])

  const base = cssClassName(prefix || 'sprite')

  const download = async () => {
    if (!plan || tooBig) return
    setBusy(true)
    setError(null)
    try {
      const canvas = document.createElement('canvas')
      paint(canvas, plan)
      const png = await encodeCanvas(canvas, 'image/png')
      const image = `${base}.png`
      const css = spriteCss(plan.frames, { image, sheetW: plan.width, sheetH: plan.height, prefix: base, retina })
      const json = spriteJson(plan.frames, image, plan.width, plan.height)
      const enc = new TextEncoder()
      const zip = zipBlob([
        { name: image, data: await blobBytes(png) },
        { name: `${base}.css`, data: enc.encode(css) },
        { name: `${base}.json`, data: enc.encode(json) },
      ])
      triggerDownload(zip, `${base}.zip`)
      setSaved(`${base}.zip · ${formatBytes(zip.size)}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build the sprite sheet.')
    } finally {
      setBusy(false)
    }
  }

  if (!list.items.length) {
    return (
      <DropZone
        multiple
        accept="image/*"
        label="Drop the icons or frames to pack."
        hint="PNG with transparency works best. You get sprite.png, sprite.css, and sprite.json in a ZIP."
        buttonLabel="Choose images"
        onFiles={onFiles}
      />
    )
  }

  const shownError = error ?? firstError(list.items, errors)

  return (
    <div className="split">
      <section className="panel">
        <div className="toolbar">
          <div className="toolbar-group">
            <strong>Sheet</strong>
            {plan ? (
              <span className="muted">
                · {plan.width} × {plan.height}px · {plan.frames.length} images
              </span>
            ) : null}
          </div>
          {waiting > 0 ? <span className="muted">Reading {waiting}…</span> : null}
        </div>
        <div className="preview-frame sht-stage">
          {plan && !tooBig ? (
            <canvas ref={canvasRef} role="img" aria-label="Sprite sheet preview" className="sht-pixelated" />
          ) : tooBig ? (
            <p className="status-bad">
              The sheet would be larger than {CANVAS_SAFE_MAX}px. Use fewer or smaller images.
            </p>
          ) : (
            <span className="spinner" aria-label="Loading images" />
          )}
        </div>
        <ImageOrder list={list} onFiles={onFiles} title="Images" />
      </section>
      <aside className="panel">
        <Segmented
          label="Packing"
          value={method}
          onChange={setMethod}
          block
          options={[
            { value: 'maxrects', label: 'Tight' },
            { value: 'shelf', label: 'Rows' },
            { value: 'grid', label: 'Grid' },
          ]}
        />
        <p className="hint">
          {method === 'grid'
            ? 'Every image gets a cell the size of the largest one.'
            : method === 'shelf'
              ? 'Tallest first, packed in rows.'
              : 'Packs into the smallest sheet it can find.'}
        </p>
        <Segmented
          label="Order"
          value={sort}
          onChange={setSort}
          block
          options={[
            { value: 'none', label: 'As listed' },
            { value: 'name', label: 'Name' },
            { value: 'size', label: 'Size' },
          ]}
        />
        <NumberSlider label="Padding" value={padding} min={0} max={32} suffix="px" onChange={setPadding} />
        <label className="row sht-check">
          <input type="checkbox" checked={trim} onChange={(e) => setTrim(e.target.checked)} />
          Trim transparent borders
        </label>
        <label className="row sht-check">
          <input type="checkbox" checked={powerOfTwo} onChange={(e) => setPowerOfTwo(e.target.checked)} />
          Power-of-two sheet size
        </label>
        <label className="row sht-check">
          <input type="checkbox" checked={retina} onChange={(e) => setRetina(e.target.checked)} />
          Images are @2x (CSS at half size)
        </label>
        <label className="field">
          <span>Name and CSS class prefix</span>
          <input className="text-input" value={prefix} onChange={(e) => setPrefix(e.target.value)} />
        </label>
        <p className="hint">
          Classes look like{' '}
          <code>
            .{base}-{entries[0] ? cssClassName(entries[0].name) : 'icon'}
          </code>
          . Images over {ITEM_MAX}px are scaled down.
        </p>
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={!plan || tooBig || busy}
          onClick={() => void download()}
        >
          <Download size={16} aria-hidden="true" />
          {busy ? 'Packing…' : 'Download ZIP'}
        </button>
        {shownError ? (
          <p className="status-bad" role="alert">
            {shownError}
          </p>
        ) : null}
        {saved ? <p className="hint">{saved}</p> : null}
      </aside>
    </div>
  )
}
