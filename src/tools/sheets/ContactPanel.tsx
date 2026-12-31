import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { NumberSlider } from '../../components/NumberSlider'
import { ErrorText } from '../../components/ErrorText'
import { SendMade } from '../../components/SendMade'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { parseHex, relativeLuminance } from '../../lib/contrast'
import { blobBytes, encodeCanvas, nextFrame, zipBlob } from '../../lib/imagePixels'
import { fitContain, layoutContact, type ContactPage } from '../../lib/sheets'
import { ImageOrder } from './ImageOrder'
import { useI18n } from '../../lib/i18n'
import { firstError, useDecodedItems, type DecodedItem, type ImageList } from './useDecodedItems'
import { CopyImageButton } from '../../components/CopyImageButton'

/** Thumbnails are decoded at this size once, not at full resolution. */
const THUMB_DECODE = 800

type Cell = { name: string; size: number; item: DecodedItem }

type Settings = {
  columns: number
  thumb: number
  gap: number
  background: string
  captions: boolean
  details: boolean
  title: string
  rowsPerPage: number
}

function fontSize(thumb: number): number {
  return Math.max(11, Math.round(thumb * 0.075))
}

function captionHeight(s: Settings): number {
  if (!s.captions && !s.details) return 0
  const lines = (s.captions ? 1 : 0) + (s.details ? 1 : 0)
  return Math.round(fontSize(s.thumb) * (0.6 + lines * 1.4))
}

function headerHeight(s: Settings): number {
  return s.title.trim() ? Math.round(fontSize(s.thumb) * 3.2) : 0
}

function fitText(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text
  let lo = 0
  let hi = text.length
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= max) lo = mid
    else hi = mid - 1
  }
  return `${text.slice(0, lo)}…`
}

function paintPage(
  canvas: HTMLCanvasElement,
  page: ContactPage,
  cells: Cell[],
  s: Settings,
  pageNo: number,
  pages: number,
) {
  canvas.width = page.width
  canvas.height = page.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const bg = parseHex(s.background) ?? { r: 255, g: 255, b: 255 }
  const dark = relativeLuminance(bg) < 0.4
  const ink = dark ? '#f2f2f2' : '#1a1a1a'
  const soft = dark ? '#b8b8b8' : '#5a5a5a'
  ctx.fillStyle = s.background
  ctx.fillRect(0, 0, page.width, page.height)
  const size = fontSize(s.thumb)
  const pad = s.gap
  if (s.title.trim()) {
    ctx.fillStyle = ink
    ctx.font = `600 ${Math.round(size * 1.5)}px system-ui, sans-serif`
    ctx.textBaseline = 'middle'
    const label = pages > 1 ? `${s.title.trim()}  ·  ${pageNo} / ${pages}` : s.title.trim()
    ctx.fillText(fitText(ctx, label, page.width - pad * 2), pad, pad + headerHeight(s) / 2)
  }
  ctx.imageSmoothingQuality = 'high'
  for (const slot of page.cells) {
    const cell = cells[slot.index]
    if (!cell) continue
    const box = fitContain(cell.item.width, cell.item.height, slot)
    ctx.drawImage(cell.item.canvas, box.x, box.y, box.w, box.h)
    ctx.textBaseline = 'top'
    ctx.textAlign = 'center'
    let y = slot.captionY + size * 0.5
    if (s.captions) {
      ctx.fillStyle = ink
      ctx.font = `500 ${size}px system-ui, sans-serif`
      ctx.fillText(fitText(ctx, cell.name, slot.w), slot.x + slot.w / 2, y)
      y += size * 1.4
    }
    if (s.details) {
      ctx.fillStyle = soft
      ctx.font = `400 ${Math.round(size * 0.9)}px system-ui, sans-serif`
      const text = `${cell.item.fullWidth} × ${cell.item.fullHeight} · ${formatBytes(cell.size)}`
      ctx.fillText(fitText(ctx, text, slot.w), slot.x + slot.w / 2, y)
    }
    ctx.textAlign = 'start'
  }
}

export function ContactPanel({ list, onFiles }: { list: ImageList; onFiles: (files: File[]) => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { decoded, errors } = useDecodedItems(list.items, THUMB_DECODE, false)
  const [settings, setSettings] = useState<Settings>({
    columns: 4,
    thumb: 240,
    gap: 24,
    background: '#ffffff',
    captions: true,
    details: false,
    title: '',
    rowsPerPage: 5,
  })
  const [format, setFormat] = useState<'jpeg' | 'png'>('jpeg')
  const [pageIndex, setPageIndex] = useState(0)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const update = (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch }))

  const cells = useMemo(
    () =>
      list.items
        .filter((item) => decoded[item.id])
        .map((item) => ({ name: item.name, size: item.size, item: decoded[item.id] })),
    [list.items, decoded],
  )
  const pages = useMemo(
    () =>
      layoutContact({
        count: cells.length,
        columns: settings.columns,
        thumb: settings.thumb,
        gap: settings.gap,
        padding: settings.gap,
        caption: captionHeight(settings),
        header: headerHeight(settings),
        rowsPerPage: settings.rowsPerPage,
      }),
    [cells.length, settings],
  )
  const page = pages[Math.min(pageIndex, pages.length - 1)]
  const shownPage = Math.min(pageIndex, Math.max(0, pages.length - 1))
  const waiting = list.items.length - cells.length - Object.keys(errors).length

  useEffect(() => {
    if (canvasRef.current && page) paintPage(canvasRef.current, page, cells, settings, shownPage + 1, pages.length)
    setSaved(null)
  }, [page, cells, settings, shownPage, pages.length])

  const mime = format === 'png' ? 'image/png' : 'image/jpeg'
  const sheetName = (index: number) =>
    `contact-sheet${pages.length > 1 ? `-${index + 1}` : ''}.${format === 'png' ? 'png' : 'jpg'}`

  const drawSheets = async (): Promise<File[]> => {
    try {
      const sheets: File[] = []
      for (let i = 0; i < pages.length; i += 1) {
        setBusy(L(`Drawing sheet ${i + 1} of ${pages.length}…`, `${pages.length} में से शीट ${i + 1} बन रही है…`))
        await nextFrame()
        const canvas = document.createElement('canvas')
        paintPage(canvas, pages[i], cells, settings, i + 1, pages.length)
        sheets.push(
          new File([await encodeCanvas(canvas, mime, 0.9, settings.background)], sheetName(i), { type: mime }),
        )
      }
      return sheets
    } finally {
      setBusy(null)
    }
  }

  const download = async () => {
    if (!pages.length) return
    setError(null)
    try {
      const sheets = await drawSheets()
      if (sheets.length === 1) {
        const name = await downloadNamed(sheets[0], sheets[0].name)
        if (name) setSaved(`${name} · ${formatBytes(sheets[0].size)}`)
      } else {
        const entries = await Promise.all(
          sheets.map(async (file) => ({ name: file.name, data: await blobBytes(file) })),
        )
        const zip = zipBlob(entries)
        const name = await downloadNamed(zip, 'contact-sheets.zip')
        if (name) setSaved(`${name} · ${sheets.length} ${L('sheets', 'शीट')} · ${formatBytes(zip.size)}`)
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : L('The contact sheet could not be drawn.', 'कॉन्टैक्ट शीट नहीं बन सकी।'),
      )
    } finally {
      setBusy(null)
    }
  }

  if (!list.items.length) {
    return (
      <DropZone
        multiple
        accept="image/*"
        label={L('Drop the photos for the contact sheet.', 'कॉन्टैक्ट शीट के लिए फ़ोटो डालें।')}
        hint={L(
          'Each photo gets a thumbnail and its file name. Many photos are split across several sheets.',
          'हर फ़ोटो की छोटी तस्वीर और फ़ाइल का नाम आता है। ज़्यादा फ़ोटो कई शीट में बँट जाती हैं।',
        )}
        buttonLabel={L('Choose photos', 'फ़ोटो चुनें')}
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
            <strong>
              {L(
                `Sheet ${pages.length ? shownPage + 1 : 0} of ${pages.length}`,
                `${pages.length} में से शीट ${pages.length ? shownPage + 1 : 0}`,
              )}
            </strong>
            {page ? (
              <span className="muted">
                · {page.width} × {page.height}px
              </span>
            ) : null}
            {waiting > 0 ? (
              <span className="muted">· {L(`reading ${waiting}…`, `${waiting} खुल रही हैं…`)}</span>
            ) : null}
          </div>
          {pages.length > 1 ? (
            <div className="toolbar-group">
              <button
                type="button"
                className="icon-btn"
                aria-label={L('Previous sheet', 'पिछली शीट')}
                disabled={shownPage === 0}
                onClick={() => setPageIndex(shownPage - 1)}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={L('Next sheet', 'अगली शीट')}
                disabled={shownPage >= pages.length - 1}
                onClick={() => setPageIndex(shownPage + 1)}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>
        <div className="preview-frame sht-stage">
          {page ? (
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={L(`Contact sheet ${shownPage + 1} preview`, `कॉन्टैक्ट शीट ${shownPage + 1} की झलक`)}
            />
          ) : (
            <span className="spinner" aria-label={L('Loading photos', 'फ़ोटो खुल रही हैं')} />
          )}
        </div>
        <ImageOrder list={list} onFiles={onFiles} title={L('Photos', 'फ़ोटो')} />
      </section>
      <aside className="panel">
        <label className="field">
          <span>{L('Title (optional)', 'शीर्षक (ज़रूरी नहीं)')}</span>
          <input
            className="text-input"
            value={settings.title}
            placeholder={L('Shoot, client, or date', 'शूट, ग्राहक या तारीख')}
            onChange={(e) => update({ title: e.target.value })}
          />
        </label>
        <NumberSlider
          label={L('Columns', 'कॉलम')}
          value={settings.columns}
          min={1}
          max={10}
          onChange={(v) => update({ columns: Math.max(1, v) })}
        />
        <NumberSlider
          label={L('Rows per sheet', 'हर शीट में पंक्तियाँ')}
          value={settings.rowsPerPage}
          min={1}
          max={20}
          onChange={(v) => update({ rowsPerPage: Math.max(1, v) })}
        />
        <NumberSlider
          label={L('Thumbnail size', 'छोटी तस्वीर का आकार')}
          value={settings.thumb}
          min={80}
          max={600}
          step={10}
          suffix="px"
          onChange={(v) => update({ thumb: Math.max(40, v) })}
        />
        <NumberSlider
          label={L('Gap', 'बीच की जगह')}
          value={settings.gap}
          min={0}
          max={80}
          suffix="px"
          onChange={(v) => update({ gap: v })}
        />
        <label className="field">
          <span>{L('Background', 'पृष्ठभूमि')}</span>
          <input type="color" value={settings.background} onChange={(e) => update({ background: e.target.value })} />
        </label>
        <label className="row sht-check">
          <input type="checkbox" checked={settings.captions} onChange={(e) => update({ captions: e.target.checked })} />
          {L('File names', 'फ़ाइलों के नाम')}
        </label>
        <label className="row sht-check">
          <input type="checkbox" checked={settings.details} onChange={(e) => update({ details: e.target.checked })} />
          {L('Dimensions and file size', 'नाप और फ़ाइल का आकार')}
        </label>
        <Segmented
          label={L('Save as', 'फ़ॉर्मैट')}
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
          disabled={!pages.length || !!busy}
          onClick={() => void download()}
        >
          <Download size={16} aria-hidden="true" />
          {pages.length > 1
            ? L(`Download ${pages.length} sheets (ZIP)`, `${pages.length} शीट डाउनलोड करें (ZIP)`)
            : L('Download sheet', 'शीट डाउनलोड करें')}
        </button>
        <CopyImageButton
          className="btn btn-block"
          disabled={!!busy}
          image={
            page
              ? () => {
                  const canvas = document.createElement('canvas')
                  paintPage(canvas, page, cells, settings, shownPage + 1, pages.length)
                  return encodeCanvas(canvas, 'image/png', 1, settings.background)
                }
              : null
          }
        />
        <SendMade
          from="sheets"
          name={sheetName(0)}
          type={mime}
          count={pages.length}
          make={pages.length ? drawSheets : null}
        />
        {busy ? (
          <p className="hint" role="status">
            {busy}
          </p>
        ) : null}
        {shownError ? <ErrorText>{shownError}</ErrorText> : null}
        {saved ? <p className="hint">{saved}</p> : null}
      </aside>
    </div>
  )
}
