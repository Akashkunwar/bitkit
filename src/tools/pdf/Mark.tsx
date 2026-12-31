import { hexToRgb, type Annotation } from '../../lib/pdfEdit'
import { linkAddress } from '../../lib/linkAddress'
import { arrowHead, NOTE_SIZE } from '../../lib/pdfMarks'
import { AddedText } from './AddedText'

/** One mark, drawn in points inside an SVG that has the size of the page. `broken` is for a link whose page is gone. */
export function Mark({ ann, onShapes, broken }: { ann: Annotation; onShapes?: () => void; broken?: boolean }) {
  switch (ann.kind) {
    case 'pen':
      return (
        <path
          d={ann.points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('')}
          fill="none"
          stroke={ann.color}
          strokeWidth={ann.width}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )
    case 'whiteout':
    case 'highlight':
    case 'redact':
      return (
        <rect
          x={ann.x}
          y={ann.y}
          width={ann.w}
          height={ann.h}
          fill={ann.color}
          fillOpacity={ann.opacity}
          stroke={ann.kind === 'highlight' ? 'none' : 'rgba(0,0,0,0.35)'}
          vectorEffect="non-scaling-stroke"
        />
      )
    case 'shape': {
      const look = { fill: ann.fill ?? 'transparent', stroke: ann.color, strokeWidth: ann.width }
      return ann.shape === 'box' ? (
        <rect x={ann.x} y={ann.y} width={ann.w} height={ann.h} {...look} />
      ) : (
        <ellipse cx={ann.x + ann.w / 2} cy={ann.y + ann.h / 2} rx={ann.w / 2} ry={ann.h / 2} {...look} />
      )
    }
    case 'line':
      return (
        <g>
          {ann.lines.map(([from, to], i) => {
            const head = ann.style === 'arrow' ? arrowHead(from, to, ann.width) : null
            const end = head ? head.neck : to
            const spot = { x1: from.x, y1: from.y, x2: end.x, y2: end.y }
            return (
              <g key={i}>
                {/* A thin line is hard to hit, so a wide one that cannot be seen lies under it. */}
                <line {...spot} stroke="transparent" strokeWidth={Math.max(10, ann.width)} />
                <line
                  {...spot}
                  stroke={ann.color}
                  strokeWidth={ann.width}
                  strokeLinecap={ann.style === 'line' || head ? 'round' : 'butt'}
                />
                {head ? <polygon points={head.points.map((p) => `${p.x},${p.y}`).join(' ')} fill={ann.color} /> : null}
              </g>
            )
          })}
        </g>
      )
    case 'text':
      return (
        <g transform={ann.turn ? `rotate(${ann.turn} ${ann.x} ${ann.y})` : undefined}>
          <AddedText ann={ann} onShapes={onShapes} />
        </g>
      )
    case 'link': {
      const leads = ann.page !== undefined ? !broken : linkAddress(ann.url) !== null
      return (
        <rect
          x={ann.x}
          y={ann.y}
          width={ann.w}
          height={ann.h}
          fill={leads ? 'rgb(20 110 200 / 0.12)' : 'rgb(200 40 40 / 0.12)'}
          stroke={leads ? 'rgb(20 110 200)' : 'rgb(200 40 40)'}
          strokeDasharray="4 3"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        >
          {ann.url && ann.page === undefined ? <title>{ann.url}</title> : null}
        </rect>
      )
    }
    case 'note': {
      const { red, green, blue } = hexToRgb(ann.color)
      const ink = 0.299 * red + 0.587 * green + 0.114 * blue > 0.6 ? '#262626' : '#ffffff'
      return (
        // The same sign as `addComment` puts in the file.
        <g transform={`translate(${ann.x} ${ann.y + NOTE_SIZE}) scale(1 -1)`} strokeLinejoin="round">
          <title>{ann.text}</title>
          <rect width={NOTE_SIZE} height={NOTE_SIZE} fill="transparent" />
          <path d="M3 7V17.5H17V7H10L6 3V7Z" fill={ann.color} stroke="#404040" strokeWidth={0.8} />
          <path d="M6 14H14M6 10.7H12" stroke={ink} strokeWidth={1.2} strokeLinecap="round" />
        </g>
      )
    }
    case 'image':
      return (
        <image
          transform={ann.turn ? `rotate(${ann.turn} ${ann.x} ${ann.y})` : undefined}
          href={ann.dataUrl}
          x={ann.x}
          y={ann.y}
          width={ann.w}
          height={ann.h}
          preserveAspectRatio="none"
        />
      )
  }
}
