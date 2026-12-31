import { useEffect, useMemo, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { NumberSlider } from '../../components/NumberSlider'
import { ErrorText } from '../../components/ErrorText'
import { SendMade } from '../../components/SendMade'
import { downloadNamed } from '../../lib/download'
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
import { useI18n } from '../../lib/i18n'
import { firstError, useDecodedItems, type DecodedItem, type ImageList } from './useDecodedItems'
import { CopyImageButton } from '../../components/CopyImageButton'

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
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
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

  const drawSheet =
    plan && !tooBig
      ? () => {
          const canvas = document.createElement('canvas')
          paint(canvas, plan)
          return encodeCanvas(canvas, 'image/png')
        }
      : null

  const download = async () => {
    if (!plan || !drawSheet) return
    setBusy(true)
    setError(null)
    try {
      const png = await drawSheet()
      const image = `${base}.png`
      const css = spriteCss(plan.frames, { image, sheetW: plan.width, sheetH: plan.height, prefix: base, retina })
      const json = spriteJson(plan.frames, image, plan.width, plan.height)
      const enc = new TextEncoder()
      const zip = zipBlob([
        { name: image, data: await blobBytes(png) },
        { name: `${base}.css`, data: enc.encode(css) },
        { name: `${base}.json`, data: enc.encode(json) },
      ])
      const name = await downloadNamed(zip, `${base}.zip`)
      if (name) setSaved(`${name} · ${formatBytes(zip.size)}`)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : L('The sprite sheet could not be made.', 'स्प्राइट शीट नहीं बन सकी।'),
      )
    } finally {
      setBusy(false)
    }
  }

  if (!list.items.length) {
    return (
      <DropZone
        multiple
        accept="image/*"
        label={L('Drop the icons or frames to pack.', 'पैक करने के लिए आइकन या फ़्रेम डालें।')}
        hint={L(
          'PNG with transparency works best. You get sprite.png, sprite.css, and sprite.json in a ZIP.',
          'पारदर्शी PNG सबसे अच्छी रहती है। ZIP में sprite.png, sprite.css और sprite.json मिलती हैं।',
        )}
        buttonLabel={L('Choose images', 'तस्वीरें चुनें')}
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
            <strong>{L('Sheet', 'शीट')}</strong>
            {plan ? (
              <span className="muted">
                · {plan.width} × {plan.height}px · {plan.frames.length} {L('images', 'तस्वीरें')}
              </span>
            ) : null}
          </div>
          {waiting > 0 ? <span className="muted">{L(`Reading ${waiting}…`, `${waiting} खुल रही हैं…`)}</span> : null}
        </div>
        <div className="preview-frame sht-stage">
          {plan && !tooBig ? (
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={L('Sprite sheet preview', 'स्प्राइट शीट की झलक')}
              className="sht-pixelated"
            />
          ) : tooBig ? (
            <ErrorText>
              {L(
                `The sheet would be larger than ${CANVAS_SAFE_MAX}px. Use fewer or smaller images.`,
                `शीट ${CANVAS_SAFE_MAX}px से बड़ी हो जाएगी। कम या छोटी तस्वीरें लें।`,
              )}
            </ErrorText>
          ) : (
            <span className="spinner" aria-label={L('Loading images', 'तस्वीरें खुल रही हैं')} />
          )}
        </div>
        <ImageOrder list={list} onFiles={onFiles} title={L('Images', 'तस्वीरें')} />
      </section>
      <aside className="panel">
        <Segmented
          label={L('Packing', 'पैकिंग')}
          value={method}
          onChange={setMethod}
          block
          options={[
            { value: 'maxrects', label: L('Tight', 'कसकर') },
            { value: 'shelf', label: L('Rows', 'पंक्तियाँ') },
            { value: 'grid', label: L('Grid', 'ग्रिड') },
          ]}
        />
        <p className="hint">
          {method === 'grid'
            ? L(
                'Every image gets a cell the size of the largest one.',
                'हर तस्वीर को सबसे बड़ी तस्वीर जितना खाना मिलता है।',
              )
            : method === 'shelf'
              ? L('Tallest first, packed in rows.', 'सबसे लंबी पहले, पंक्तियों में।')
              : L('Packs into the smallest sheet it can find.', 'सबसे छोटी शीट में पैक करता है।')}
        </p>
        <Segmented
          label={L('Order', 'क्रम')}
          value={sort}
          onChange={setSort}
          block
          options={[
            { value: 'none', label: L('As listed', 'सूची जैसा') },
            { value: 'name', label: L('Name', 'नाम') },
            { value: 'size', label: L('Size', 'आकार') },
          ]}
        />
        <NumberSlider
          label={L('Padding', 'बीच की जगह')}
          value={padding}
          min={0}
          max={32}
          suffix="px"
          onChange={setPadding}
        />
        <label className="row sht-check">
          <input type="checkbox" checked={trim} onChange={(e) => setTrim(e.target.checked)} />
          {L('Trim transparent borders', 'पारदर्शी किनारे काटें')}
        </label>
        <label className="row sht-check">
          <input type="checkbox" checked={powerOfTwo} onChange={(e) => setPowerOfTwo(e.target.checked)} />
          {L('Power-of-two sheet size', 'शीट का आकार 2 की घात में')}
        </label>
        <label className="row sht-check">
          <input type="checkbox" checked={retina} onChange={(e) => setRetina(e.target.checked)} />
          {L('Images are @2x (CSS at half size)', 'तस्वीरें @2x हैं (CSS में आधा आकार)')}
        </label>
        <label className="field">
          <span>{L('Name and CSS class prefix', 'नाम और CSS क्लास की शुरुआत')}</span>
          <input className="text-input" value={prefix} onChange={(e) => setPrefix(e.target.value)} />
        </label>
        <p className="hint">
          {L('Classes look like', 'क्लास ऐसी दिखती हैं:')}{' '}
          <code>
            .{base}-{entries[0] ? cssClassName(entries[0].name) : 'icon'}
          </code>
          {L(`. Images over ${ITEM_MAX}px are scaled down.`, `। ${ITEM_MAX}px से बड़ी तस्वीरें छोटी की जाती हैं।`)}
        </p>
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={!plan || tooBig || busy}
          onClick={() => void download()}
        >
          <Download size={16} aria-hidden="true" />
          {busy ? L('Packing…', 'पैक हो रही है…') : L('Download ZIP', 'ZIP डाउनलोड करें')}
        </button>
        <CopyImageButton className="btn btn-block" disabled={busy} image={drawSheet} />
        <SendMade from="sheets" name={`${base}.png`} make={drawSheet} />
        {shownError ? <ErrorText>{shownError}</ErrorText> : null}
        {saved ? <p className="hint">{saved}</p> : null}
      </aside>
    </div>
  )
}
