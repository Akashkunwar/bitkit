import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useI18n } from '../../lib/i18n'
import type { Quad } from '../../lib/paperEdges'

const STEPS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

const ZOOM = 3
const LENS = 112

type Props = {
  /** Object URL of the photo. */
  url: string
  width: number
  height: number
  quad: Quad
  onChange: (quad: Quad) => void
}

/** The photo with the outline of the sheet on it. The corners move by finger, mouse or arrow keys. */
export function CornerEditor({ url, width, height, quad, onChange }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const box = useRef<HTMLDivElement>(null)
  const [held, setHeld] = useState<number | null>(null)
  /** From the finger to the corner, so that a corner does not jump when it is touched. */
  const grip = useRef({ x: 0, y: 0 })

  const names = [
    L('Top left corner', 'ऊपर बायाँ कोना'),
    L('Top right corner', 'ऊपर दायाँ कोना'),
    L('Bottom right corner', 'नीचे दायाँ कोना'),
    L('Bottom left corner', 'नीचे बायाँ कोना'),
  ]

  const put = (index: number, x: number, y: number) => {
    const next = [...quad] as Quad
    next[index] = { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) }
    onChange(next)
  }

  const at = (event: PointerEvent) => {
    const rect = box.current!.getBoundingClientRect()
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height }
  }

  const key = (event: KeyboardEvent, index: number) => {
    const step = STEPS[event.key]
    if (!step) return
    event.preventDefault()
    const far = event.shiftKey ? 0.03 : 0.004
    put(index, quad[index].x + step[0] * far, quad[index].y + step[1] * far)
  }

  const lens = held === null ? null : quad[held]
  const shown = box.current?.getBoundingClientRect()

  return (
    <div className="scan-frame">
      <div
        ref={box}
        className="scan-photo"
        style={{ aspectRatio: `${width} / ${height}`, ['--shape' as string]: width / height }}
      >
        <img src={url} alt={L('Your photo', 'आपकी फ़ोटो')} draggable={false} />
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
          <path
            className="scan-outside"
            fillRule="evenodd"
            d={`M0 0H1V1H0Z M${quad.map(({ x, y }) => `${x} ${y}`).join('L')}Z`}
          />
          <polygon className="scan-outline" points={quad.map(({ x, y }) => `${x},${y}`).join(' ')} />
        </svg>
        {quad.map(({ x, y }, index) => (
          <button
            key={index}
            type="button"
            className="scan-corner"
            data-held={held === index}
            style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
            aria-label={`${names[index]}, ${L(
              `${Math.round(x * 100)}% across, ${Math.round(y * 100)}% down`,
              `बाएँ से ${Math.round(x * 100)}%, ऊपर से ${Math.round(y * 100)}%`,
            )}`}
            onKeyDown={(event) => key(event, index)}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId)
              const point = at(event)
              grip.current = { x: x - point.x, y: y - point.y }
              setHeld(index)
            }}
            onPointerMove={(event) => {
              if (held !== index) return
              const point = at(event)
              put(index, point.x + grip.current.x, point.y + grip.current.y)
            }}
            onPointerUp={() => setHeld(null)}
            onPointerCancel={() => setHeld(null)}
          />
        ))}
        {lens && shown ? (
          <div
            className="scan-lens"
            aria-hidden="true"
            // On the side the finger is not on.
            data-side={lens.x < 0.5 ? 'right' : 'left'}
            style={{
              width: LENS,
              height: LENS,
              backgroundImage: `url("${url}")`,
              backgroundSize: `${shown.width * ZOOM}px ${shown.height * ZOOM}px`,
              backgroundPosition: `${LENS / 2 - lens.x * shown.width * ZOOM}px ${LENS / 2 - lens.y * shown.height * ZOOM}px`,
            }}
          />
        ) : null}
      </div>
    </div>
  )
}
