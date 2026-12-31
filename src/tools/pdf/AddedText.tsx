import { useEffect, useState } from 'react'
import type { TextAnnotation } from '../../lib/pdfEdit'
import { needsUnicodeFont, textShapes, type TextShape } from '../../lib/pdfFonts'

const EM = 1000
const LINE = 1.25

/** The letters as the saved PDF will hold them, or null while the fonts load. Latin text needs none of this. */
function useTextShapes(text: string): TextShape[] | null {
  const [made, setMade] = useState<{ text: string; shapes: TextShape[] } | null>(null)
  useEffect(() => {
    if (!needsUnicodeFont(text)) return
    let left = false
    textShapes(text)
      .then((shapes) => {
        if (!left) setMade({ text, shapes })
      })
      // The browser's own letters stay on screen, and saving says what is wrong.
      .catch(() => undefined)
    return () => {
      left = true
    }
  }, [text])
  return made?.text === text ? made.shapes : null
}

/**
 * Text placed on the page, in points. Hindi and other scripts show in the very
 * shapes that go into the file. `onShapes` tells that they have arrived, since
 * they are not as wide as the letters shown before.
 */
export function AddedText({ ann, onShapes }: { ann: TextAnnotation; onShapes?: () => void }) {
  const shapes = useTextShapes(ann.text)
  useEffect(() => {
    if (shapes) onShapes?.()
  }, [shapes, onShapes])
  const { x, y, size } = ann
  if (!shapes) {
    return (
      <text x={x} y={y + size} fontSize={size} fill={ann.color} fontFamily="Helvetica, Arial, sans-serif">
        {ann.text.split('\n').map((line, i) => (
          <tspan key={i} x={x} dy={i === 0 ? 0 : size * LINE}>
            {line || ' '}
          </tspan>
        ))}
      </text>
    )
  }
  const width = Math.max(...shapes.map((shape) => shape.width)) / EM
  return (
    <g role="img" aria-label={ann.text}>
      {/* Between the strokes is part of the text too, or it would be hard to pick. */}
      <rect
        x={x}
        y={y}
        width={width * size}
        height={(1 + LINE * (shapes.length - 1) + 0.3) * size}
        fill="transparent"
      />
      {shapes.map((shape, i) => (
        <path
          key={i}
          d={shape.path}
          fill={ann.color}
          transform={`translate(${x} ${y + size * (1 + LINE * i)}) scale(${size / EM})`}
        />
      ))}
    </g>
  )
}
