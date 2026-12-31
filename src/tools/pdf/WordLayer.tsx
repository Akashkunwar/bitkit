import type { PageViewport } from 'pdfjs-dist'
import { viewBox } from '../../lib/pdfFind'
import type { PageText, TextUnit } from '../../lib/pdfGlyphs'
import { textAfter, type NewSpan, type TextEdit } from '../../lib/pdfTextEdit'
import type { Say } from './types'

type Props = {
  text: PageText
  viewport: PageViewport
  edits: readonly TextEdit[] | undefined
  spans: Map<number, NewSpan> | undefined
  L: Say
  onPick: (unit: TextUnit) => void
}

/** Every line of text that is on the page already, ready to be pressed and changed. */
export function WordLayer({ text, viewport, edits, spans, L, onPick }: Props) {
  return (
    <g className="pdf-words">
      {text.units.map((unit) => {
        const words = textAfter(unit, edits)
        const span = spans?.get(unit.id)
        // A line that was emptied keeps its place, so it can be written again.
        const [from, to] = span && span.to - span.from > unit.em * 0.3 ? [span.from, span.to] : [unit.from, unit.to]
        const box = viewBox(unit, viewport, from, to)
        if (!unit.run.visible || box.w < 0.5 || box.h < 0.5) return null
        return (
          <rect
            key={unit.id}
            className="pdf-word"
            x={box.x - 1}
            y={box.y}
            width={box.w + 2}
            height={box.h}
            rx={1.5}
            data-changed={words !== unit.text || undefined}
            data-fixed={!unit.editable || undefined}
            data-tight={span?.tight || undefined}
            role="button"
            tabIndex={0}
            aria-label={
              unit.editable
                ? `${L('Change', 'बदलें')}: ${words || L('(empty)', '(ख़ाली)')}`
                : `${L('Cannot be changed', 'बदला नहीं जा सकता')}: ${words}`
            }
            onClick={() => onPick(unit)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              onPick(unit)
            }}
          />
        )
      })}
    </g>
  )
}
