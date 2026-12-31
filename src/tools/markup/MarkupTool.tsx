import { Download, Eraser, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { triggerDownload } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { decodeImage } from '../../lib/image/compress'
import { CAPPED_HINT } from '../../lib/image/safeCanvas'
import { sourcePixelSize, stageDownscale } from '../../lib/image/limits'
import { useI18n } from '../../lib/i18n'
import { useUndo } from '../../lib/undo'
import { MarkupPainter, normalizeRect, type Mark } from '../../lib/markup'
import { useUnsavedWork } from '../../lib/unsaved'
import { CopyImageButton } from '../../components/CopyImageButton'
import { canvasPicture } from '../../lib/copyImage'
import './markup.css'

type Tool = Mark['kind']

/** Hiding comes first, and Redact is what a new picture starts with. */
const TOOLS: { value: Tool; en: string; hi: string }[] = [
  { value: 'redact', en: 'Redact', hi: 'छिपाएँ' },
  { value: 'blur', en: 'Blur', hi: 'धुंधला' },
  { value: 'pixel', en: 'Pixelate', hi: 'पिक्सेल' },
  { value: 'arrow', en: 'Arrow', hi: 'तीर' },
  { value: 'box', en: 'Box', hi: 'बॉक्स' },
  { value: 'highlight', en: 'Highlight', hi: 'हाइलाइट' },
  { value: 'number', en: 'Number', hi: 'नंबर' },
  { value: 'text', en: 'Text', hi: 'टेक्स्ट' },
]

/** Browsers refuse a canvas longer than this. */
const LONGEST_SIDE = 16384

type Loaded = { name: string; painter: MarkupPainter; width: number; height: number; capped: boolean }
type Point = { x: number; y: number }

function rectMark(id: string, tool: Tool, start: Point, end: Point, color: string): Mark | null {
  if (tool === 'number' || tool === 'text') return null
  // An arrow keeps its direction: it starts where the drag began and points where it ended.
  if (tool === 'arrow')
    return { id, kind: 'arrow', x: start.x, y: start.y, w: end.x - start.x, h: end.y - start.y, color }
  const rect = normalizeRect(start.x, start.y, end.x, end.y)
  if (tool === 'redact' || tool === 'blur' || tool === 'pixel') return { id, kind: tool, ...rect }
  return { id, kind: tool, ...rect, color }
}

export default function MarkupTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const undo = useUndo()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [tool, setTool] = useState<Tool>('redact')
  const [color, setColor] = useState('#e23d2b')
  const [label, setLabel] = useState('Note')
  const [marks, setMarks] = useState<Mark[]>([])
  useUnsavedWork(marks)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [output, setOutput] = useState<File | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ pointer: number; start: Point; end: Point } | null>(null)
  const frame = useRef(0)
  /** Counts changes to the picture, so a slow save cannot hand on an out-of-date file. */
  const version = useRef(0)
  /** Counts pictures asked for, so a large one that opens late cannot replace a newer one. */
  const asked = useRef(0)

  const paint = (dragged?: Mark | null) => {
    const ctx = canvasRef.current?.getContext('2d')
    if (ctx) loaded?.painter.paint(ctx, dragged)
  }

  useEffect(() => {
    loaded?.painter.commit(marks)
    paint()
    // paint reads the latest picture; the marks on it are the dependency that matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, marks])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  /** Every change to the marks drops the last download, so "Send to" can never pass on a picture without them. */
  const changeMarks = (next: (current: Mark[]) => Mark[]) => {
    version.current += 1
    setOutput(null)
    setMarks(next)
  }

  /** Adds a mark. An older "put it back" offer ends here, because taking it now would throw this mark away. */
  const place = (make: (current: Mark[]) => Mark) => {
    undo.dismiss()
    changeMarks((current) => [...current, make(current)])
  }

  /** Puts a picture and its marks on screen, or neither. */
  const show = (picture: Loaded | null, its: Mark[]) => {
    drag.current = null
    changeMarks(() => its)
    setLoaded(picture)
  }

  /** Swaps the picture, with a way back when marks would be lost. */
  const swap = (picture: Loaded | null) => {
    const before = loaded && marks.length ? { loaded, marks } : null
    show(picture, [])
    if (!before) return
    undo.push({
      label: L('Put the marked picture away', 'निशान वाली तस्वीर हटाई'),
      undo: () => show(before.loaded, before.marks),
    })
  }

  const take = async (files: File[]) => {
    const file = files.find(
      (item) => item.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(item.name),
    )
    if (!file) {
      setError(
        L(
          'That is not a picture. Choose a screenshot or a photo.',
          'यह तस्वीर नहीं है। कोई स्क्रीनशॉट या फ़ोटो डालें।',
        ),
      )
      return
    }
    setError(null)
    asked.current += 1
    const token = asked.current
    try {
      const image = await decodeImage(file)
      if (asked.current !== token) return
      const full = sourcePixelSize(image)
      const size = stageDownscale(full.width, full.height, LONGEST_SIDE)
      const painter = new MarkupPainter(image, size.width, size.height)
      swap({ name: file.name, painter, ...size, capped: size.width !== full.width })
    } catch (err) {
      if (asked.current !== token) return
      setError(
        err instanceof Error && language !== 'hi'
          ? err.message
          : L('Could not read that picture.', 'यह तस्वीर खुल नहीं पाई।'),
      )
    }
  }

  useHandoff((payload) => {
    if (payload.files?.length) void take(payload.files)
  })
  usePasteFiles((files) => void take(files))

  const point = (event: React.PointerEvent<HTMLCanvasElement>): Point | null => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    }
  }

  const down = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const at = point(event)
    // A right click opens the browser's menu, which can swallow the release. A second finger must not take over a drag.
    if (!at || event.button !== 0 || (drag.current && drag.current.pointer !== event.pointerId)) return
    if (tool === 'number') {
      // Numbers follow what is on the picture, so undo and clear keep the sequence right.
      place((current) => ({
        id: crypto.randomUUID(),
        kind: 'number',
        x: at.x,
        y: at.y,
        n: current.filter((mark) => mark.kind === 'number').length + 1,
        color,
      }))
      return
    }
    if (tool === 'text') {
      const text = label.trim()
      if (!text) return
      place(() => ({ id: crypto.randomUUID(), kind: 'text', x: at.x, y: at.y, text, color }))
      return
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { pointer: event.pointerId, start: at, end: at }
  }

  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const dragging = drag.current
    const at = point(event)
    if (!dragging || dragging.pointer !== event.pointerId || !at) return
    dragging.end = at
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => paint(rectMark('draft', tool, dragging.start, dragging.end, color)))
  }

  const stop = (event: React.PointerEvent<HTMLCanvasElement>, keep: boolean) => {
    const dragging = drag.current
    if (!dragging || dragging.pointer !== event.pointerId) return
    drag.current = null
    cancelAnimationFrame(frame.current)
    const end = point(event) ?? dragging.end
    const rect = normalizeRect(dragging.start.x, dragging.start.y, end.x, end.y)
    // A flat swipe is a fine arrow, but as a box it would hide a hairline and count as a mark.
    const enough = tool === 'arrow' ? Math.max(rect.w, rect.h) : Math.min(rect.w, rect.h)
    const mark = keep && enough >= 4 ? rectMark(crypto.randomUUID(), tool, dragging.start, end, color) : null
    if (mark) place(() => mark)
    else paint()
  }

  const download = async () => {
    if (!loaded || saving) return
    const { canvas } = loaded.painter
    const saved = version.current
    setSaving(true)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    setSaving(false)
    if (!blob) {
      setError(L('Could not save the picture. Try a smaller one.', 'तस्वीर सहेजी नहीं जा सकी। छोटी तस्वीर आज़माएँ।'))
      return
    }
    setError(null)
    const name = `${loaded.name.replace(/\.[^.]+$/, '')}-marked.png`
    const file = new File([blob], name, { type: 'image/png' })
    if (version.current === saved) setOutput(file)
    triggerDownload(file, name)
  }

  const toSend = useMemo(() => (output ? [output] : []), [output])
  const covers = tool === 'redact' || tool === 'blur' || tool === 'pixel'

  return (
    <ToolLayout title="Screenshot markup" lede="Black out private details, then add arrows, numbers and highlights.">
      {!loaded ? (
        <DropZone
          label={L('Drop a screenshot.', 'स्क्रीनशॉट यहाँ डालें।')}
          accept="image/*,.heic,.heif"
          hint={L('Paste works too.', 'पेस्ट भी कर सकते हैं।')}
          buttonLabel={L('Choose file', 'फ़ाइल चुनें')}
          onFiles={(files) => void take(files)}
        />
      ) : (
        <div className="split">
          <section className="panel">
            <canvas
              ref={canvasRef}
              width={loaded.width}
              height={loaded.height}
              className="markup-canvas"
              role="img"
              aria-label={L(
                `Your picture with ${marks.length} ${marks.length === 1 ? 'mark' : 'marks'}`,
                `आपकी तस्वीर, ${marks.length} निशान के साथ`,
              )}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={(event) => stop(event, true)}
              onPointerCancel={(event) => stop(event, false)}
            />
            <p className="hint markup-hint">
              {tool === 'number' || tool === 'text'
                ? L('Tap the picture to place it.', 'रखने के लिए तस्वीर पर टैप करें।')
                : covers
                  ? L('Drag across what you want to hide.', 'जो छिपाना है, उस पर खींचें।')
                  : L('Drag across the picture to draw.', 'बनाने के लिए तस्वीर पर खींचें।')}
            </p>
            {loaded.capped ? (
              <p className="hint markup-hint">
                {L(CAPPED_HINT, 'यह तस्वीर इस ब्राउज़र के लिए बहुत बड़ी थी, इसलिए BitKit ने इसे छोटा किया है।')}
              </p>
            ) : null}
          </section>
          <aside className="panel markup-tools">
            <div className="img-seg-grid markup-seg">
              <Segmented
                label={L('Mark', 'निशान')}
                value={tool}
                options={TOOLS.map((item) => ({ value: item.value, label: L(item.en, item.hi) }))}
                onChange={setTool}
                block
              />
            </div>
            {tool === 'redact' ? (
              <p className="hint">
                {L(
                  'A solid black box. Use it for names, numbers, emails and any other text. What is under it is not in the saved picture.',
                  'ठोस काला बॉक्स। नाम, नंबर, ईमेल और हर तरह के टेक्स्ट के लिए यही चुनें। इसके नीचे की चीज़ सहेजी गई तस्वीर में नहीं रहती।',
                )}
              </p>
            ) : covers ? (
              <p className="hint">
                {L(
                  'Good for faces and backgrounds. For text, use Redact: a blurred or pixelated word can sometimes be worked out.',
                  'चेहरों और पृष्ठभूमि के लिए अच्छा है। टेक्स्ट के लिए "छिपाएँ" चुनें, क्योंकि धुंधला या पिक्सेल किया शब्द कभी-कभी पहचाना जा सकता है।',
                )}
              </p>
            ) : (
              <label className="field">
                <span>{L('Colour', 'रंग')}</span>
                <input type="color" value={color} onChange={(event) => setColor(event.target.value)} />
              </label>
            )}
            {tool === 'text' ? (
              <label className="field">
                <span>{L('Text', 'टेक्स्ट')}</span>
                <input className="text-input" value={label} onChange={(event) => setLabel(event.target.value)} />
              </label>
            ) : null}
            <div className="markup-edit">
              <button
                type="button"
                className="btn"
                disabled={!marks.length}
                onClick={() => changeMarks((current) => current.slice(0, -1))}
              >
                <Undo2 size={15} aria-hidden="true" />
                {L('Undo', 'पिछला हटाएँ')}
              </button>
              <button
                type="button"
                className="btn"
                disabled={!marks.length}
                onClick={() => {
                  const before = { loaded, marks }
                  changeMarks(() => [])
                  undo.push({
                    label: L('Cleared all marks', 'सभी निशान हटाए'),
                    // The picture comes back too: by then another one may be open, and these marks are not for it.
                    undo: () => show(before.loaded, before.marks),
                  })
                }}
              >
                <Eraser size={15} aria-hidden="true" />
                {L('Clear all', 'सब हटाएँ')}
              </button>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={saving}
              onClick={() => void download()}
            >
              <Download size={15} aria-hidden="true" />
              {saving ? L('Saving…', 'सहेज रहे हैं…') : L('Download PNG', 'PNG डाउनलोड करें')}{' '}
            </button>
            <CopyImageButton
              className="btn btn-block"
              disabled={saving}
              image={() => canvasPicture(loaded.painter.canvas)}
            />
            <button type="button" className="btn-ghost btn-block markup-swap" onClick={() => swap(null)}>
              {L('Use a different image', 'दूसरी तस्वीर चुनें')}
            </button>
            {error ? <ErrorText>{error}</ErrorText> : null}
            <SendTo from="markup" files={toSend} />
          </aside>
        </div>
      )}
      {error && !loaded ? <ErrorText>{error}</ErrorText> : null}
    </ToolLayout>
  )
}
