import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { useI18n } from '../../lib/i18n'
import { boxBetween, drawTurned, fitCrop, turnedSize, type Box, type PhotoEdit, type Size } from '../../lib/photoEdit'

type Corner = 'tl' | 'tr' | 'bl' | 'br'
type Drag = { kind: 'move'; dx: number; dy: number } | { kind: 'draw'; from: { x: number; y: number } }

const CORNERS: { id: Corner; en: string; hi: string }[] = [
  { id: 'tl', en: 'Top left corner', hi: 'ऊपर बायाँ कोना' },
  { id: 'tr', en: 'Top right corner', hi: 'ऊपर दायाँ कोना' },
  { id: 'bl', en: 'Bottom left corner', hi: 'नीचे बायाँ कोना' },
  { id: 'br', en: 'Bottom right corner', hi: 'नीचे दायाँ कोना' },
]

const STEP: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

/** The turned picture with the crop on top. Drag, or focus a corner and press the arrow keys. */
export function CropStage({
  source,
  full,
  edit,
  shape,
  onCrop,
}: {
  source: HTMLCanvasElement
  full: Size
  edit: PhotoEdit
  /** Width divided by height when the crop has to keep a shape. */
  shape?: number
  onCrop: (crop: Box | null) => void
}) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<Drag | null>(null)
  const { turn, flipX, flipY } = edit
  const { width, height } = turnedSize(full, turn)
  const box = edit.crop ?? { x: 0, y: 0, width, height }

  useEffect(() => {
    if (!canvas.current) return
    const size = turnedSize(source, turn)
    canvas.current.width = size.width
    canvas.current.height = size.height
    drawTurned(
      canvas.current,
      source,
      { turn, flipX, flipY },
      { width: source.width, height: source.height },
      {
        x: 0,
        y: 0,
        ...size,
      },
    )
  }, [source, turn, flipX, flipY])

  const at = (event: PointerEvent) => {
    const rect = stage.current!.getBoundingClientRect()
    const inside = (value: number, most: number) => Math.min(most, Math.max(0, value))
    return {
      x: inside(((event.clientX - rect.left) / rect.width) * width, width),
      y: inside(((event.clientY - rect.top) / rect.height) * height, height),
    }
  }
  const cornerAt = (corner: Corner) => ({
    x: corner.endsWith('l') ? box.x : box.x + box.width,
    y: corner.startsWith('t') ? box.y : box.y + box.height,
  })
  const across = (corner: Corner) => ({
    x: corner.endsWith('l') ? box.x + box.width : box.x,
    y: corner.startsWith('t') ? box.y + box.height : box.y,
  })

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button) return
    const corner = (event.target as HTMLElement).dataset.corner as Corner | undefined
    const now = at(event)
    event.currentTarget.setPointerCapture(event.pointerId)
    const within =
      now.x >= box.x && now.x <= box.x + box.width && now.y >= box.y && now.y <= box.y + box.height && edit.crop
    drag.current = corner
      ? { kind: 'draw', from: across(corner) }
      : within
        ? { kind: 'move', dx: now.x - box.x, dy: now.y - box.y }
        : { kind: 'draw', from: now }
  }
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const { current } = drag
    if (!current) return
    const now = at(event)
    const next =
      current.kind === 'move'
        ? { ...box, x: now.x - current.dx, y: now.y - current.dy }
        : boxBetween(current.from, now, { width, height }, shape)
    // A tap, or a slip of a few pixels, does not count as a crop.
    if (current.kind === 'draw' && (next.width < width / 100 || next.height < height / 100)) return
    onCrop(fitCrop(next, { width, height }))
  }

  const keys = (event: KeyboardEvent, corner?: Corner) => {
    const step = STEP[event.key]
    if (!step) return
    event.preventDefault()
    const far = (event.shiftKey ? 0.1 : 0.01) * Math.max(width, height)
    const [dx, dy] = [step[0] * far, step[1] * far]
    if (!corner) return onCrop(fitCrop({ ...box, x: box.x + dx, y: box.y + dy }, { width, height }))
    const from = across(corner)
    const old = cornerAt(corner)
    let to = { x: old.x + dx, y: old.y + dy }
    if (shape) {
      // One arrow then changes both sides: outwards makes the crop bigger, inwards smaller.
      const [right, bottom] = [corner.endsWith('l') ? -1 : 1, corner.startsWith('t') ? -1 : 1]
      const grow = dx * right + dy * bottom
      to = { x: old.x + grow * right, y: old.y + (grow * bottom) / shape }
    }
    const next = boxBetween(from, to, { width, height }, shape)
    if (next.width >= 1 && next.height >= 1) onCrop(fitCrop(next, { width, height }))
  }

  const percent = (value: number, of: number) => `${(value / of) * 100}%`
  const place = {
    left: percent(box.x, width),
    top: percent(box.y, height),
    width: percent(box.width, width),
    height: percent(box.height, height),
  }
  return (
    <div
      ref={stage}
      className="crop-stage photo-crop"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <canvas ref={canvas} role="img" aria-label={L('Your photo, before cropping', 'आपकी फ़ोटो, काटने से पहले')} />
      <div className="photo-crop-shade" aria-hidden="true">
        <div style={place} />
      </div>
      <div className="photo-crop-box" style={place}>
        <button
          type="button"
          className="photo-crop-move"
          aria-label={L('Move the crop with the arrow keys', 'तीर वाले बटन से क्रॉप खिसकाएँ')}
          onKeyDown={(event) => keys(event)}
        />
        {CORNERS.map((corner) => (
          <button
            key={corner.id}
            type="button"
            className="photo-crop-corner"
            data-corner={corner.id}
            aria-label={L(corner.en, corner.hi)}
            onKeyDown={(event) => keys(event, corner.id)}
          />
        ))}
      </div>
    </div>
  )
}
