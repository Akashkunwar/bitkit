import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useI18n } from '../../lib/i18n'
import { trimmed, type Picture } from '../../lib/pdfPicture'
import { padFrame, padPoint } from '../../lib/signaturePad'

const INK = '#10201f'
/** Canvas pixels per pixel on screen, so the signature prints cleanly. */
const DENSITY = 3

type Props = {
  /** Changes the words on the buttons. */
  initials?: boolean
  onSave: (picture: Picture | null) => void
  onEdit: () => void
}

export function SignaturePad({ initials, onSave, onEdit }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const [dirty, setDirty] = useState(false)
  const [typed, setTyped] = useState('')

  /** An empty pad takes the shape it is shown at. With ink on it the shape is kept, so turning the phone cannot squash it. */
  const prepare = (canvas: HTMLCanvasElement, keepInk: boolean) => {
    const ctx = canvas.getContext('2d')
    if (!ctx || keepInk) return ctx
    canvas.style.height = ''
    canvas.style.aspectRatio = ''
    canvas.width = Math.max(1, canvas.clientWidth * DENSITY)
    canvas.height = Math.max(1, canvas.clientHeight * DENSITY)
    canvas.style.height = 'auto'
    canvas.style.aspectRatio = `${canvas.offsetWidth} / ${canvas.offsetHeight || 1}`
    return ctx
  }

  const stroke = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget
    const p = padPoint(event, padFrame(canvas), canvas)
    const ctx = canvas.getContext('2d')
    ctx?.lineTo(p.x, p.y)
    ctx?.stroke()
  }

  const commitTyped = () => {
    const text = typed.trim()
    const canvas = canvasRef.current
    if (!text || !canvas) return
    const ctx = prepare(canvas, false)
    if (!ctx) return
    ctx.fillStyle = INK
    ctx.textBaseline = 'middle'
    const family = '"Segoe Script", "Snell Roundhand", "Brush Script MT", cursive'
    const margin = 12 * DENSITY
    const room = canvas.width - margin * 2
    let size = 64 * DENSITY
    // Script letters can start well to the left of where the text begins.
    let overhang = 0
    do {
      ctx.font = `${size}px ${family}`
      const ink = ctx.measureText(text)
      overhang = Math.max(0, ink.actualBoundingBoxLeft)
      if (overhang + Math.max(ink.width, ink.actualBoundingBoxRight) <= room) break
      size -= 2
    } while (size > 12 * DENSITY)
    ctx.fillText(text, margin + overhang, canvas.height / 2, room - overhang)
    setDirty(true)
    onSave(trimmed(canvas))
  }

  const endStroke = () => {
    drawing.current = false
  }

  return (
    <div>
      <canvas
        ref={canvasRef}
        className="signature-pad"
        role="img"
        aria-label={L(
          'Signature pad. Draw with a finger, pen, or mouse.',
          'हस्ताक्षर की जगह। उँगली, पेन या माउस से लिखें।',
        )}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return
          const canvas = event.currentTarget
          const ctx = prepare(canvas, dirty)
          if (!ctx) return
          drawing.current = true
          canvas.setPointerCapture(event.pointerId)
          ctx.strokeStyle = INK
          ctx.lineWidth = 2.2 * DENSITY
          ctx.lineCap = 'round'
          ctx.lineJoin = 'round'
          ctx.beginPath()
          const p = padPoint(event, padFrame(canvas), canvas)
          // Half a pixel to the side, so a tap leaves a dot in every browser.
          ctx.moveTo(p.x - 0.5, p.y)
          stroke(event)
          setDirty(true)
          onEdit()
        }}
        onPointerMove={(event) => {
          if (drawing.current && event.isPrimary) stroke(event)
        }}
        onPointerUp={endStroke}
        onPointerCancel={endStroke}
      />
      <div className="row" style={{ marginTop: '0.5rem' }}>
        <button
          type="button"
          className="btn"
          disabled={!dirty}
          onClick={() => {
            const canvas = canvasRef.current
            if (canvas) onSave(trimmed(canvas))
          }}
        >
          {initials ? L('Use initials', 'आद्याक्षर लगाएँ') : L('Use signature', 'हस्ताक्षर लगाएँ')}
        </button>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => {
            if (canvasRef.current) prepare(canvasRef.current, false)
            setDirty(false)
            setTyped('')
            onEdit()
          }}
        >
          {L('Clear', 'साफ़ करें')}
        </button>
      </div>
      <label className="field" style={{ marginTop: '0.75rem' }}>
        <span>{initials ? L('Or type them', 'या लिखें') : L('Type signature', 'हस्ताक्षर लिखें')}</span>
        <input
          className="text-input"
          value={typed}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setTyped(event.target.value)
            onEdit()
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) commitTyped()
          }}
        />
      </label>
      <button type="button" className="btn" disabled={!typed.trim()} onClick={commitTyped}>
        {initials
          ? L('Use typed initials', 'लिखे हुए आद्याक्षर लगाएँ')
          : L('Use typed signature', 'लिखे हुए हस्ताक्षर लगाएँ')}
      </button>
    </div>
  )
}
