/**
 * Slides as they look: boxes, words, pictures and tables at their places.
 *
 * PowerPoint and LibreOffice files are read into this model. From it a slide
 * is laid out as HTML, for pages and pictures, or listed as document blocks,
 * for a plain outline.
 */
import type { DocBlock, Run } from './docBlocks'
import { plain } from './docBlocks'
import { imageBlock, addressBytes, type Cut } from './docPicture'
import { joinRuns } from './docxRead'
import type { Outline } from './slideShapes'

export type Fill =
  | { kind: 'color'; color: string }
  /** `angle` in degrees, clockwise from left to right. Null spreads out from the middle. */
  | { kind: 'gradient'; stops: { at: number; color: string }[]; angle: number | null }
  | { kind: 'picture'; src: string }

export type Line = { color: string; width: number; dash?: number[]; start?: boolean; end?: boolean }

export type SlideRun = {
  text: string
  /** In CSS pixels. */
  size: number
  color: string
  font?: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strike?: boolean
  caps?: boolean
  /** Positive above the line, negative below it. */
  raise?: number
  /** Extra room between letters, in pixels. */
  spacing?: number
  href?: string
}

export type SlidePara = {
  runs: SlideRun[]
  align: 'left' | 'center' | 'right' | 'justify'
  rtl: boolean
  level: number
  /** Where the lines start, and how far the first line is from there. In pixels. */
  margin: number
  indent: number
  bullet?: { text: string; color: string; size: number; font?: string }
  /** Room above and below, in pixels. */
  before: number
  after: number
  /** A share of the letter size, or pixels. */
  line: { share: number } | { px: number }
}

export type SlideText = {
  paras: SlidePara[]
  inset: { left: number; top: number; right: number; bottom: number }
  anchor: 'top' | 'middle' | 'bottom'
  wrap: boolean
  /** Letters may get smaller until everything fits. */
  shrink: boolean
  /** The share of their size the letters already have. */
  scale: number
  /** Written from top to bottom, or from bottom to top. */
  upright?: 'down' | 'up'
}

export type SlideCell = {
  paras: SlidePara[]
  fill: Fill | null
  inset: SlideText['inset']
  anchor: SlideText['anchor']
  borders: Partial<Record<'left' | 'right' | 'top' | 'bottom', Line>>
  across: number
  down: number
  /** Covered by a joined cell beside or above it. */
  covered: boolean
}

export type SlideTable = { columns: number[]; rows: { height: number; cells: SlideCell[] }[] }

export type SlideShape = {
  x: number
  y: number
  w: number
  h: number
  /** Degrees, clockwise. */
  turn: number
  flipX: boolean
  flipY: boolean
  outline: Outline | null
  fill: Fill | null
  line: Line | null
  picture?: { src: string; alt: string; cut: Cut; opacity: number }
  text?: SlideText
  table?: SlideTable
  /** What the shape is for, when the slide says so. */
  role?: 'title' | 'subtitle' | 'body' | 'other'
  /** From the design behind the slide, and not part of what it says. */
  behind?: boolean
}

export type Slide = { background: Fill | null; shapes: SlideShape[] }
export type SlideDeck = { width: number; height: number; slides: Slide[] }

export const NO_CUT: Cut = { left: 0, top: 0, right: 0, bottom: 0 }

export const plainShape = (x: number, y: number, w: number, h: number): SlideShape => ({
  ...{ x, y, w, h, turn: 0, flipX: false, flipY: false, outline: null, fill: null, line: null },
})

const paraText = (para: SlidePara) => para.runs.map((run) => run.text).join('')

/** The title of a slide, or its first words. */
export function slideTitle(slide: Slide): string {
  const own = slide.shapes.filter((shape) => !shape.behind && shape.text)
  const shape =
    own.find((one) => one.role === 'title') ?? own.find((one) => one.text!.paras.some((p) => paraText(p).trim()))
  return (shape?.text?.paras ?? []).map(paraText).join(' ').replace(/\s+/g, ' ').trim()
}

const docRuns = (runs: SlideRun[]): Run[] =>
  joinRuns(
    runs.map(({ text, bold, italic, href }) => ({
      text,
      ...(bold ? { bold } : {}),
      ...(italic ? { italic } : {}),
      ...(href ? { href } : {}),
    })),
  )

/**
 * The words of the slides as a document: a heading for each, then its points,
 * tables and pictures. Pictures that are only shown in part are noted in `cuts`,
 * for whoever can redraw them.
 */
export function deckBlocks(
  deck: SlideDeck,
  language: 'en' | 'hi' = 'en',
  cuts: Map<DocBlock, Cut> = new Map(),
): DocBlock[] {
  return deck.slides.flatMap((slide, i): DocBlock[] => {
    const out: DocBlock[] = i ? [{ kind: 'break' }] : []
    const named = slide.shapes.find((shape) => shape.role === 'title' && !shape.behind)
    const title = named ? (named.text?.paras ?? []).map(paraText).join(' ').replace(/\s+/g, ' ').trim() : ''
    out.push({
      kind: 'h',
      level: 2,
      runs: [{ text: title || (language === 'hi' ? `स्लाइड ${i + 1}` : `Slide ${i + 1}`) }],
    })
    for (const shape of slide.shapes) {
      if (shape.behind || (shape === named && title)) continue
      if (shape.picture) {
        const { src, alt, cut } = shape.picture
        const bytes = addressBytes(src)
        const block = bytes && imageBlock(bytes, alt, shape.w, shape.h)
        if (block) {
          if (Object.values(cut).some(Boolean)) cuts.set(block, cut)
          out.push(block)
        } else if (alt) out.push({ kind: 'p', runs: [{ text: `[${alt}]`, italic: true }] })
      }
      if (shape.table) {
        const rich = shape.table.rows.map((row) =>
          row.cells.map((cell) =>
            cell.covered
              ? []
              : joinRuns(cell.paras.flatMap((para, p) => [...(p ? [{ text: '\n' }] : []), ...docRuns(para.runs)])),
          ),
        )
        if (rich.length)
          out.push({ kind: 'table', rows: rich.map((row) => row.map(plain)), header: rich.length > 1, rich })
      }
      for (const para of shape.text?.paras ?? []) {
        const runs = docRuns(para.runs)
        if (!runs.some((run) => run.text.trim())) continue
        if (para.bullet) {
          const marker = /[\p{L}\p{N}]/u.test(para.bullet.text) ? para.bullet.text : '•'
          out.push({ kind: 'li', runs, depth: Math.min(4, para.level), marker })
        } else out.push({ kind: 'p', runs })
      }
    }
    return out
  })
}

const SVG = 'http://www.w3.org/2000/svg'

/** Fonts that few devices have, and the ones closest to them in width. */
const LIKE: [RegExp, string][] = [
  [/calibri|aptos|carlito/i, `Carlito, 'Segoe UI', 'Gill Sans', 'Trebuchet MS'`],
  [
    /cambria|garamond|times|georgia|palatino|book antiqua|baskerville|serif$/i,
    `Georgia, 'Times New Roman', 'Noto Serif', serif`,
  ],
  [/consolas|courier|mono/i, `Menlo, 'Courier New', monospace`],
]

export function fontStack(name: string | undefined): string {
  const own = name?.replace(/[^\p{L}\p{N}\p{M} _-]/gu, '').trim()
  const like = LIKE.find(([known]) => own && known.test(own))?.[1]
  return `${own ? `'${own}', ` : ''}${like ? `${like}, ` : ''}Helvetica, Arial, 'Noto Sans', sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji'`
}

export const SLIDE_CSS = `
.slide { all: initial; display: block; position: relative; overflow: hidden; background: #fff; box-sizing: border-box;
  font-family: Helvetica, Arial, sans-serif; line-height: 1.2; text-rendering: geometricPrecision; -webkit-text-size-adjust: none; text-size-adjust: none; }
.slide * { box-sizing: border-box; }
.slide .shape { position: absolute; }
.slide svg { position: absolute; left: 0; top: 0; overflow: visible; }
.slide .picture { position: absolute; inset: 0; overflow: hidden; }
.slide .picture img { position: absolute; max-width: none; display: block; }
.slide .words { position: absolute; display: flex; flex-direction: column; font-size: 10px; }
.slide .words.free { white-space: pre; }
.slide .lines { flex: 0 0 auto; }
.slide .para { display: block; margin: 0; white-space: pre-wrap; overflow-wrap: break-word; tab-size: 6; }
.slide .words.free .para { white-space: pre; }
.slide .mark { display: inline-block; text-indent: 0; white-space: pre; }
.slide a { color: inherit; text-decoration: inherit; }
.slide .grid { position: absolute; left: 0; top: 0; border-collapse: collapse; table-layout: fixed; }
.slide .grid td { padding: 0; font-size: 10px; }
`

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  if (className) el.className = className
  return el
}

let ids = 0

function svgNode(tag: string, attributes: Record<string, string | number>): SVGElement {
  const el = document.createElementNS(SVG, tag)
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, String(value))
  return el
}

/** Gives the `fill` for a path and puts what it needs into the drawing. */
function paint(svg: SVGElement, fill: Fill | null, w: number, h: number): string {
  if (!fill) return 'none'
  if (fill.kind === 'color') return fill.color
  const id = `slide-paint-${(ids += 1)}`
  if (fill.kind === 'picture') {
    const pattern = svgNode('pattern', { id, patternUnits: 'userSpaceOnUse', width: w, height: h })
    pattern.append(svgNode('image', { href: fill.src, width: w, height: h, preserveAspectRatio: 'none' }))
    svg.append(pattern)
    return `url(#${id})`
  }
  let gradient: SVGElement
  if (fill.angle === null) {
    gradient = svgNode('radialGradient', { id, cx: 0.5, cy: 0.5, r: 0.71 })
  } else {
    const turn = (fill.angle * Math.PI) / 180
    const [dx, dy] = [Math.cos(turn), Math.sin(turn)]
    const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2
    const [cx, cy] = [w / 2, h / 2]
    const ends = { x1: cx - dx * half, y1: cy - dy * half, x2: cx + dx * half, y2: cy + dy * half }
    gradient = svgNode('linearGradient', { id, gradientUnits: 'userSpaceOnUse', ...ends })
  }
  for (const { at, color } of fill.stops) gradient.append(svgNode('stop', { offset: at, 'stop-color': color }))
  svg.append(gradient)
  return `url(#${id})`
}

function arrowHead(svg: SVGElement, line: Line): string {
  const id = `slide-arrow-${(ids += 1)}`
  const marker = svgNode('marker', {
    ...{ id, viewBox: '0 0 10 10', refX: 8, refY: 5, orient: 'auto-start-reverse' },
    ...{ markerWidth: 3.6, markerHeight: 3.6 },
  })
  marker.append(svgNode('path', { d: 'M0 0L10 5L0 10Z', fill: line.color }))
  svg.append(marker)
  return `url(#${id})`
}

function drawing({ w, h, outline, fill, line }: SlideShape): SVGElement | null {
  if (!outline || (!fill && !line)) return null
  const svg = svgNode('svg', { width: Math.max(1, w), height: Math.max(1, h), 'aria-hidden': 'true' })
  const inside = paint(svg, fill, Math.max(1, w), Math.max(1, h))
  for (const { d, fill: filled, line: lined } of outline.paths) {
    const path = svgNode('path', { d, fill: filled ? inside : 'none' })
    if (line && lined) {
      path.setAttribute('stroke', line.color)
      path.setAttribute('stroke-width', String(line.width))
      path.setAttribute('stroke-linejoin', 'round')
      if (line.dash) path.setAttribute('stroke-dasharray', line.dash.map((part) => part * line.width).join(' '))
      if (line.start) path.setAttribute('marker-start', arrowHead(svg, line))
      if (line.end) path.setAttribute('marker-end', arrowHead(svg, line))
    }
    svg.append(path)
  }
  return svg
}

const em = (px: number) => `${Math.round((px / 10) * 1000) / 1000}em`

function paraElement(para: SlidePara): HTMLElement {
  const el = node('div', 'para')
  el.dir = para.rtl ? 'rtl' : 'ltr'
  const { style } = el
  style.textAlign = para.align
  style.lineHeight = 'share' in para.line ? String(Math.round(para.line.share * 120) / 100) : `${para.line.px}px`
  if (para.before) style.paddingTop = em(para.before)
  if (para.after) style.paddingBottom = em(para.after)
  if (para.margin) style.marginInlineStart = `${para.margin}px`
  const { bullet } = para
  if (para.indent) style.textIndent = `${para.indent}px`
  if (bullet) {
    const mark = node('span', 'mark')
    mark.textContent = bullet.text
    mark.style.fontFamily = fontStack(bullet.font)
    mark.style.fontSize = em(bullet.size)
    mark.style.color = bullet.color
    // The words start where the later lines do.
    if (para.indent < 0) mark.style.minWidth = `${-para.indent}px`
    else mark.style.marginInlineEnd = '0.4em'
    el.append(mark)
  }
  for (const run of para.runs) {
    const span = node(run.href ? 'a' : 'span')
    if (run.href) (span as HTMLAnchorElement).href = run.href
    span.textContent = run.text
    span.style.fontFamily = fontStack(run.font)
    span.style.fontSize = em(run.raise ? run.size * 0.66 : run.size)
    span.style.color = run.color
    if (run.bold) span.style.fontWeight = '700'
    if (run.italic) span.style.fontStyle = 'italic'
    if (run.underline || run.strike) {
      span.style.textDecoration = `${run.underline ? 'underline' : ''} ${run.strike ? 'line-through' : ''}`.trim()
    }
    if (run.caps) span.style.textTransform = 'uppercase'
    if (run.spacing) span.style.letterSpacing = `${run.spacing}px`
    if (run.raise) span.style.verticalAlign = run.raise > 0 ? 'super' : 'sub'
    el.append(span)
  }
  return el
}

const PLACE = { top: 'flex-start', middle: 'center', bottom: 'flex-end' } as const

function wordsElement(shape: SlideShape, text: SlideText): HTMLElement {
  const box = shape.outline?.text ?? { x: 0, y: 0, w: shape.w, h: shape.h }
  const words = node('div', text.wrap ? 'words' : 'words free')
  const { style } = words
  const standing = text.upright !== undefined
  const [w, h] = standing ? [box.h, box.w] : [box.w, box.h]
  style.width = `${w}px`
  style.height = `${h}px`
  style.left = `${box.x + (box.w - w) / 2}px`
  style.top = `${box.y + (box.h - h) / 2}px`
  const { left, top, right, bottom } = text.inset
  style.padding = `${top}px ${right}px ${bottom}px ${left}px`
  style.justifyContent = PLACE[text.anchor]
  style.fontSize = `${10 * text.scale}px`
  const turn = (text.upright === 'down' ? 90 : text.upright === 'up' ? -90 : 0) + (shape.flipY ? 180 : 0)
  if (turn) style.transform = `rotate(${turn}deg)`
  if (text.shrink) words.dataset.shrink = ''
  const lines = node('div', 'lines')
  if (!text.wrap) {
    const align = text.paras[0]?.align
    style.alignItems = align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start'
  }
  lines.append(...text.paras.map(paraElement))
  words.append(lines)
  return words
}

function tableElement(table: SlideTable): HTMLElement {
  const grid = node('table', 'grid')
  grid.style.width = `${table.columns.reduce((sum, width) => sum + width, 0)}px`
  const group = node('colgroup')
  for (const width of table.columns) {
    const col = node('col')
    col.style.width = `${width}px`
    group.append(col)
  }
  const body = node('tbody')
  for (const { height, cells } of table.rows) {
    const row = node('tr')
    row.style.height = `${height}px`
    for (const cell of cells) {
      if (cell.covered) continue
      const td = node('td')
      if (cell.across > 1) td.colSpan = cell.across
      if (cell.down > 1) td.rowSpan = cell.down
      const { left, top, right, bottom } = cell.inset
      td.style.padding = `${top}px ${right}px ${bottom}px ${left}px`
      td.style.verticalAlign = cell.anchor
      const { fill } = cell
      if (fill?.kind === 'color') td.style.backgroundColor = fill.color
      else if (fill?.kind === 'gradient') td.style.backgroundColor = fill.stops[0]?.color ?? ''
      for (const [side, line] of Object.entries(cell.borders)) {
        td.style.setProperty(
          `border-${side}`,
          `${Math.max(0.5, line.width)}px ${line.dash ? 'dashed' : 'solid'} ${line.color}`,
        )
      }
      td.append(...cell.paras.map(paraElement))
      row.append(td)
    }
    body.append(row)
  }
  grid.append(group, body)
  return grid
}

function shapeElement(shape: SlideShape): HTMLElement {
  const el = node('div', 'shape')
  const { style } = el
  style.left = `${shape.x}px`
  style.top = `${shape.y}px`
  style.width = `${shape.w}px`
  style.height = `${shape.h}px`
  if (shape.turn) style.transform = `rotate(${shape.turn}deg)`
  const flip = shape.flipX || shape.flipY ? `scale(${shape.flipX ? -1 : 1}, ${shape.flipY ? -1 : 1})` : ''

  if (shape.picture) {
    const { src, alt, cut, opacity } = shape.picture
    const holder = node('div', 'picture')
    const image = node('img')
    image.src = src
    image.alt = alt
    const [wide, high] = [1 - cut.left - cut.right, 1 - cut.top - cut.bottom]
    if (wide > 0.01 && high > 0.01) {
      image.style.width = `${100 / wide}%`
      image.style.height = `${100 / high}%`
      image.style.left = `${(-cut.left / wide) * 100}%`
      image.style.top = `${(-cut.top / high) * 100}%`
    }
    if (opacity < 1) image.style.opacity = String(opacity)
    const first = shape.outline?.paths[0]
    if (first) holder.style.clipPath = `path('${first.d}')`
    if (flip) holder.style.transform = flip
    holder.append(image)
    el.append(holder)
  }
  // A picture hides its own filling, but not the line around it.
  const lines = drawing(shape.picture ? { ...shape, fill: null } : shape)
  if (lines) {
    if (flip) lines.setAttribute('style', `transform: ${flip}; transform-origin: ${shape.w / 2}px ${shape.h / 2}px`)
    el.append(lines)
  }
  if (shape.table) el.append(tableElement(shape.table))
  if (shape.text?.paras.length) el.append(wordsElement(shape, shape.text))
  return el
}

export function slideElement(deck: SlideDeck, slide: Slide): HTMLElement {
  const el = node('div', 'slide')
  el.style.width = `${deck.width}px`
  el.style.height = `${deck.height}px`
  if (slide.background) {
    const path = { d: `M0 0H${deck.width}V${deck.height}H0Z`, fill: true, line: false }
    el.append(
      shapeElement({
        ...plainShape(0, 0, deck.width, deck.height),
        fill: slide.background,
        outline: { paths: [path] },
      }),
    )
  }
  el.append(...slide.shapes.map(shapeElement))
  return el
}

/**
 * Makes letters smaller where a box is too full, once the slide is laid out.
 * The fonts of this device are often wider than the ones the slide was made with.
 */
export function fitSlide(root: HTMLElement): void {
  for (const words of root.querySelectorAll<HTMLElement>('.words')) {
    const lines = words.firstElementChild as HTMLElement | null
    if (!lines) continue
    const style = getComputedStyle(words)
    const room = words.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
    if (room < 8 || lines.offsetHeight <= room + 1) continue
    const start = parseFloat(words.style.fontSize)
    // A box that was too full from the beginning stays nearly as its writer left it.
    const least = words.dataset.shrink === undefined ? 0.88 : 0.4
    let [low, high] = [least, 1]
    for (let i = 0; i < 6; i += 1) {
      const middle = (low + high) / 2
      words.style.fontSize = `${start * middle}px`
      if (lines.offsetHeight <= room + 1) low = middle
      else high = middle
    }
    words.style.fontSize = `${start * low}px`
    if (words.dataset.shrink === undefined && lines.offsetHeight > room + 1) words.style.fontSize = `${start}px`
  }
}
