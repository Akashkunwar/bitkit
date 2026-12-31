/**
 * An SVG as a PDF. Plain shapes stay shapes, sharp at any size. When the SVG
 * uses something this does not draw (text, gradients, filters, masks), the
 * page holds a large picture of it instead, and the result says so.
 */
import type { PDFOperator } from '@cantoo/pdf-lib'
import { parseColour } from './colourText'
import { rgbToHex } from './contrast'
import { loadPdfLib } from './pdfLib'
import { makeSvgSafe } from './svgOptimize'
import { readPath } from './svgPath'
import { drawSvg, type SvgSource } from './svgRender'

type Paint = { r: number; g: number; b: number; a: number }
export type PdfShape = {
  d: string
  matrix: [number, number, number, number, number, number]
  fill: Paint | null
  evenOdd: boolean
  stroke: (Paint & { width: number; cap: number; join: number; miter: number; dash: number[]; offset: number }) | null
}

const SKIP = new Set(['defs', 'title', 'desc', 'metadata', 'style', 'symbol', 'clipPath', 'mask', 'marker', 'pattern'])
const SKIP_ALSO = new Set(['linearGradient', 'radialGradient', 'filter', 'script'])
const GROUPS = new Set(['svg', 'g', 'a', 'switch'])

/** The outline of a basic shape as path data. Null when it is not one. */
export function shapePath(name: string, get: (attr: string) => number, points: string, d: string): string | null {
  const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
    rx > 0 && ry > 0 // Starts at three o'clock and turns clockwise, as SVG says, so that dashes fall in the same places.
      ? `M${cx + rx} ${cy}A${rx} ${ry} 0 1 1 ${cx - rx} ${cy}A${rx} ${ry} 0 1 1 ${cx + rx} ${cy}Z`
      : ''
  switch (name) {
    case 'path':
      return d
    case 'circle':
      return ellipse(get('cx'), get('cy'), get('r'), get('r'))
    case 'ellipse':
      return ellipse(get('cx'), get('cy'), get('rx'), get('ry'))
    case 'line':
      return `M${get('x1')} ${get('y1')}L${get('x2')} ${get('y2')}`
    case 'polyline':
    case 'polygon': {
      const n = (points.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi) ?? []).map(Number)
      if (n.length < 4) return ''
      let text = `M${n[0]} ${n[1]}`
      for (let i = 2; i + 1 < n.length; i += 2) text += `L${n[i]} ${n[i + 1]}`
      return name === 'polygon' ? `${text}Z` : text
    }
    case 'rect': {
      const [x, y, w, h] = [get('x'), get('y'), get('width'), get('height')]
      if (!(w > 0 && h > 0)) return ''
      let [rx, ry] = [get('rx'), get('ry')]
      // One radius given counts for both.
      if (!Number.isFinite(rx)) rx = Number.isFinite(ry) ? ry : 0
      if (!Number.isFinite(ry)) ry = rx
      rx = Math.min(Math.max(0, rx), w / 2)
      ry = Math.min(Math.max(0, ry), h / 2)
      if (!rx || !ry) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`
      const arc = `A${rx} ${ry} 0 0 1`
      return `M${x + rx} ${y}H${x + w - rx}${arc} ${x + w} ${y + ry}V${y + h - ry}${arc} ${x + w - rx} ${y + h}H${x + rx}${arc} ${x} ${y + h - ry}V${y + ry}${arc} ${x + rx} ${y}Z`
    }
    default:
      return null
  }
}

/** Reads every shape with its final colours and place. Null when something in it cannot be drawn as a shape. */
function readShapes(source: SvgSource): PdfShape[] | null {
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  // Nothing of the page's look may come in: an SVG that says "currentColor" is black, as in a picture of it.
  // The colour is named too, as in dark mode the browser's own first colour is white.
  host.style.cssText =
    'all:initial;color:#000;color-scheme:light;position:fixed;left:-99999px;top:0;width:0;height:0;overflow:hidden'
  // A shadow root keeps the styles of the file away from the page.
  const shadow = host.attachShadow({ mode: 'closed' })
  const doc = new DOMParser().parseFromString(makeSvgSafe(source.text), 'image/svg+xml')
  const root = document.importNode(doc.documentElement, true) as unknown as SVGSVGElement
  shadow.append(root)
  document.body.append(host)
  try {
    if (root.querySelector('use, animate, animateTransform, animateMotion, set, svg')) return null
    const shapes: PdfShape[] = []
    const walk = (el: SVGGraphicsElement, seeThrough: number): boolean => {
      const name = el.localName
      if (SKIP.has(name) || SKIP_ALSO.has(name)) return true
      const style = getComputedStyle(el)
      if (style.display === 'none') return true
      const plain = (value: string | undefined, none = 'none') => !value || value === none
      if (
        !plain(style.filter) ||
        !plain(style.clipPath) ||
        !plain(style.maskImage) ||
        !plain(el.getAttribute('mask') ?? undefined) ||
        !plain(style.mixBlendMode, 'normal') ||
        !plain(style.markerStart) ||
        !plain(style.markerMid) ||
        !plain(style.markerEnd)
      )
        return false
      const opacity = Number(style.opacity)
      if (GROUPS.has(name)) {
        // Overlapping shapes in a see-through group would show through each other.
        if (opacity * seeThrough < 1 && el.children.length > 1) return false
        return [...el.children].every((child) => walk(child as SVGGraphicsElement, seeThrough * opacity))
      }
      const px = (attr: string) => {
        const raw = style.getPropertyValue(attr) || el.getAttribute(attr) || ''
        if (attr === 'rx' || attr === 'ry') {
          const own = parseFloat(raw)
          return Number.isFinite(own) && !raw.includes('%') ? own : NaN
        }
        const animated = (el as unknown as Record<string, SVGAnimatedLength | undefined>)[attr]
        return animated?.baseVal?.value ?? (parseFloat(raw) || 0)
      }
      const d = shapePath(name, px, el.getAttribute('points') ?? '', el.getAttribute('d') ?? '')
      if (d === null) return false
      if (!d || style.visibility !== 'visible') return true
      const paint = (value: string, alpha: string): Paint | null | false => {
        if (value === 'none') return null
        const colour = parseColour(value)
        if (!colour) return false
        return {
          r: colour.r / 255,
          g: colour.g / 255,
          b: colour.b / 255,
          a: colour.alpha * Number(alpha) * opacity * seeThrough,
        }
      }
      const fill = paint(style.fill, style.fillOpacity)
      const stroke = paint(style.stroke, style.strokeOpacity)
      const width = parseFloat(style.strokeWidth)
      const matrix = el.getCTM()
      if (fill === false || stroke === false || !matrix) return false
      const stroked = stroke && width > 0
      // Fill and line overlap by half the line, which shows when they are see-through together.
      if (fill && stroked && opacity * seeThrough < 1) return false
      if (stroked && style.vectorEffect && style.vectorEffect !== 'none') return false
      if (stroked && style.paintOrder && !/^(normal|fill\b)/.test(style.paintOrder)) return false
      if (stroked && style.strokeWidth.includes('%')) return false
      const dash = style.strokeDasharray === 'none' ? [] : style.strokeDasharray.split(/[\s,]+/).map(parseFloat)
      shapes.push({
        d,
        matrix: [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f],
        fill: fill && fill.a > 0 && name !== 'line' ? fill : null,
        evenOdd: style.fillRule === 'evenodd',
        stroke:
          stroked && stroke.a > 0
            ? {
                ...stroke,
                width,
                cap: ['butt', 'round', 'square'].indexOf(style.strokeLinecap),
                join: ['miter', 'round', 'bevel'].indexOf(style.strokeLinejoin),
                miter: parseFloat(style.strokeMiterlimit) || 4,
                dash: dash.some((n) => n > 0) ? (dash.length % 2 ? [...dash, ...dash] : dash) : [],
                offset: parseFloat(style.strokeDashoffset) || 0,
              }
            : null,
      })
      return true
    }
    return walk(root as unknown as SVGGraphicsElement, 1) ? shapes : null
  } finally {
    host.remove()
  }
}

/** Longest side of the picture used when the shapes cannot be kept. */
const PICTURE_SIDE = 4096
/** The longest page Acrobat opens. */
const PAGE_SIDE = 14_400

export async function svgToPdf(
  source: SvgSource,
  width: number,
  height: number,
  background: string | null,
): Promise<{ blob: Blob; shapes: boolean }> {
  const lib = await loadPdfLib()
  const pdf = await lib.PDFDocument.create()
  // 96 pixels are one inch, which is 72 points.
  const scale = Math.min(0.75, PAGE_SIDE / Math.max(width, height))
  const [w, h] = [Math.max(3, width * scale), Math.max(3, height * scale)]
  const page = pdf.addPage([w, h])
  const back = background ? parseColour(background) : null
  if (back)
    page.drawRectangle({ x: 0, y: 0, width: w, height: h, color: lib.rgb(back.r / 255, back.g / 255, back.b / 255) })

  const shapes = readShapes(source)
  if (!shapes) {
    const grow = Math.min(PICTURE_SIDE / Math.max(width, height), Math.max(2, 2048 / Math.max(width, height)))
    const canvas = await drawSvg(
      source,
      Math.max(1, Math.round(width * grow)),
      Math.max(1, Math.round(height * grow)),
      back ? rgbToHex(back) : null,
    )
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!png) throw new Error('The browser could not encode this image.')
    const image = await pdf.embedPng(new Uint8Array(await png.arrayBuffer()))
    page.drawImage(image, { x: 0, y: 0, width: w, height: h })
  } else {
    const states = new Map<string, ReturnType<typeof page.node.newExtGState>>()
    const seeThrough = (fill: number, stroke: number): PDFOperator[] => {
      if (fill >= 1 && stroke >= 1) return []
      const key = `${fill.toFixed(3)} ${stroke.toFixed(3)}`
      let name = states.get(key)
      if (!name) {
        name = page.node.newExtGState('GS', pdf.context.obj({ Type: 'ExtGState', ca: fill, CA: stroke }))
        states.set(key, name)
      }
      return [lib.setGraphicsState(name)]
    }
    const move = lib.concatTransformationMatrix
    const outline = (d: string) =>
      readPath(d).map((step) => {
        if (step.type === 'Z') return lib.closePath()
        if (step.type === 'C') return lib.appendBezierCurve(step.x1, step.y1, step.x2, step.y2, step.x, step.y)
        return step.type === 'M' ? lib.moveTo(step.x, step.y) : lib.lineTo(step.x, step.y)
      })
    const root = Math.min(w / source.width, h / source.height)
    page.pushOperators(
      lib.pushGraphicsState(),
      // The SVG counts down from the top, the PDF up from the bottom.
      move(root, 0, 0, -root, (w - source.width * root) / 2, h - (h - source.height * root) / 2),
      lib.rectangle(0, 0, source.width, source.height),
      lib.clip(),
      lib.endPath(),
    )
    for (const { d, matrix, fill, evenOdd, stroke } of shapes) {
      const operators: PDFOperator[] = [lib.pushGraphicsState(), move(...matrix)]
      operators.push(...seeThrough(fill?.a ?? 1, stroke?.a ?? 1))
      if (fill) {
        operators.push(lib.setFillingRgbColor(fill.r, fill.g, fill.b), ...outline(d))
        operators.push(evenOdd ? lib.fillEvenOdd() : lib.fill())
      }
      if (stroke) {
        operators.push(
          lib.setStrokingRgbColor(stroke.r, stroke.g, stroke.b),
          lib.setLineWidth(stroke.width),
          lib.setLineCap(Math.max(0, stroke.cap)),
          lib.setLineJoin(Math.max(0, stroke.join)),
          lib.PDFOperator.of(lib.PDFOperatorNames.SetLineMiterLimit, [lib.PDFNumber.of(stroke.miter)]),
          ...(stroke.dash.length ? [lib.setDashPattern(stroke.dash, stroke.offset)] : []),
          ...outline(d),
          lib.stroke(),
        )
      }
      operators.push(lib.popGraphicsState())
      page.pushOperators(...operators)
    }
    page.pushOperators(lib.popGraphicsState())
  }
  const bytes = await pdf.save()
  return { blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }), shapes: !!shapes }
}
