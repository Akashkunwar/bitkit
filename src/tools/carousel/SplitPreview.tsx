import { useEffect, useRef, type PointerEvent } from 'react'
import type { SplitPlan } from '../../lib/carousel'

const GAP = 14

type Props = {
  picture: HTMLCanvasElement
  plan: SplitPlan
  background: string
  /** The number shown on each piece here, by its place in `plan.tiles`. Never part of the files. */
  marks?: number[]
  label: string
  /** Called with how far the picture was pulled, as a share of the room it has. */
  onPull: (dx: number, dy: number) => void
}

/** All pieces side by side, with a gap where they are cut. */
export function SplitPreview({ picture, plan, background, marks, label, onPull }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const held = useRef<{ id: number; x: number; y: number } | null>(null)
  const cols = plan.tiles[plan.tiles.length - 1].col + 1
  const rows = plan.tiles[plan.tiles.length - 1].row + 1

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const scale = Math.min(1, 420 / plan.tileW, 2400 / (cols * plan.tileW), 1800 / (rows * plan.tileH))
    const w = plan.tileW * scale
    const h = plan.tileH * scale
    canvas.width = Math.round(cols * w + (cols - 1) * GAP)
    canvas.height = Math.round(rows * h + (rows - 1) * GAP)
    ctx.imageSmoothingQuality = 'high'
    for (const tile of plan.tiles) {
      const x = tile.col * (w + GAP)
      const y = tile.row * (h + GAP)
      ctx.save()
      ctx.beginPath()
      ctx.rect(x, y, w, h)
      ctx.clip()
      ctx.fillStyle = background
      ctx.fillRect(x, y, w, h)
      const { image } = plan
      ctx.drawImage(
        picture,
        x + (image.x - tile.x) * scale,
        y + (image.y - tile.y) * scale,
        image.w * scale,
        image.h * scale,
      )
      ctx.restore()
      if (!marks) continue
      const r = Math.max(16, Math.min(w, h) * 0.11)
      ctx.fillStyle = 'rgba(0,0,0,0.66)'
      ctx.beginPath()
      ctx.arc(x + r * 1.4, y + r * 1.4, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.font = `700 ${Math.round(r * 1.05)}px system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(marks[tile.index]), x + r * 1.4, y + r * 1.45)
    }
  }, [picture, plan, background, marks, cols, rows])

  const move = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = held.current
    const canvas = ref.current
    if (!from || from.id !== event.pointerId || !canvas) return
    const seen = canvas.getBoundingClientRect().width / plan.width
    const roomX = plan.image.w - plan.width
    const roomY = plan.image.h - plan.height
    // Half the room lies on each side of the middle.
    const dx = Math.abs(roomX) > 1 ? (-2 * (event.clientX - from.x)) / seen / roomX : 0
    const dy = Math.abs(roomY) > 1 ? (-2 * (event.clientY - from.y)) / seen / roomY : 0
    held.current = { id: from.id, x: event.clientX, y: event.clientY }
    onPull(dx, dy)
  }

  return (
    <div className="split-stage" data-long={cols > 4 || undefined}>
      <canvas
        ref={ref}
        role="img"
        aria-label={label}
        style={cols > 4 ? { minWidth: `${cols * 6}rem` } : undefined}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          held.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
        }}
        onPointerMove={move}
        onPointerUp={() => (held.current = null)}
        onPointerCancel={() => (held.current = null)}
      />
    </div>
  )
}
