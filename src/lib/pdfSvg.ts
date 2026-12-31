/**
 * A PDF page as an SVG drawing: lines, shapes and letters stay sharp at any
 * size, and pictures are kept inside as they are.
 *
 * pdf.js hands over the list of things a page draws, and this writes each of
 * them down. Everything is placed in the points of the page itself, so a clip,
 * a mask or a gradient means the same wherever it is used. Letters become
 * shapes, because the fonts inside a PDF work nowhere else.
 *
 * A few effects have no counterpart in SVG. `NotDrawable` is thrown for those,
 * and the caller puts in a picture of the page instead.
 */
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import { pdfjs } from './pdfjsRuntime'
import { toRgba, type RawImage } from './pdfExtract'

export class NotDrawable extends Error {}

type Matrix = readonly number[]
type Operators = { fnArray: ArrayLike<number>; argsArray: ArrayLike<unknown[] | null> }
type Store = PDFPageProxy['objs']
type Paint = { colour: string } | { pattern: unknown[] }

type Font = {
  loadedName: string
  fontMatrix?: number[]
  isType3Font?: boolean
  missingFile?: boolean
  fallbackName?: string
  bold?: boolean
  italic?: boolean
  vertical?: boolean
  defaultVMetrics?: number[]
  charProcOperatorList?: Record<string, Operators>
}
type Glyph = {
  fontChar: string
  unicode: string
  width: number
  isSpace: boolean
  isInFont: boolean
  vmetric?: number[]
  accent?: { fontChar: string; offset: { x: number; y: number } }
  operatorListId?: string
}
type Group = {
  matrix?: number[]
  bbox?: number[]
  isGray?: boolean
  knockout?: boolean
  smask?: { subtype: string; backdrop?: string | null; transferMap?: ArrayLike<number> | null }
}
type PageImage = RawImage & { interpolate?: boolean }
type StencilImage = Omit<PageImage, 'data'> & { data?: string | Uint8Array | null }

type State = {
  ctm: Matrix
  fill: Paint
  stroke: Paint
  fillAlpha: number
  strokeAlpha: number
  blend: string
  clip: string
  mask: string
  lineWidth: number
  cap: number
  join: number
  miter: number
  dash: number[]
  dashAt: number
  font: Font | null
  size: number
  direction: 1 | -1
  charSpace: number
  wordSpace: number
  across: number
  leading: number
  rise: number
  render: number
}

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]
const FONT_MATRIX = [0.001, 0, 0, 0.001, 0, 0]
const CAPS = ['butt', 'round', 'square']
const JOINS = ['miter', 'round', 'bevel']
/** What pdf.js does with a path once it has been laid out. */
const { OPS } = pdfjs

/** `m` applied after `inner`. */
export function times(m: Matrix, inner: Matrix): Matrix {
  return [
    m[0] * inner[0] + m[2] * inner[1],
    m[1] * inner[0] + m[3] * inner[1],
    m[0] * inner[2] + m[2] * inner[3],
    m[1] * inner[2] + m[3] * inner[3],
    m[0] * inner[4] + m[2] * inner[5] + m[4],
    m[1] * inner[4] + m[3] * inner[5] + m[5],
  ]
}

/** Short numbers. Three places of a point are finer than any printer. */
export function short(value: number, places = 3): string {
  if (!Number.isFinite(value)) return '0'
  const text = value.toFixed(places)
  return places && text.includes('.') ? text.replace(/\.?0+$/, '').replace(/^-0$/, '0') : text
}

const matrixText = (m: Matrix) => `matrix(${m.map((value, i) => short(value, i < 4 ? 6 : 3)).join(' ')})`

/** Turns the packed path of pdf.js into the letters of an SVG path, moved by `m`. */
export function pathText(data: ArrayLike<number> | null | undefined, m: Matrix, places = 3): string {
  if (!data) return ''
  let out = ''
  const point = (x: number, y: number) =>
    `${short(m[0] * x + m[2] * y + m[4], places)} ${short(m[1] * x + m[3] * y + m[5], places)}`
  for (let i = 0; i < data.length;) {
    const step = data[i]
    i += 1
    if (step === 0) out += `M${point(data[i], data[i + 1])}`
    else if (step === 1) out += `L${point(data[i], data[i + 1])}`
    else if (step === 2)
      out += `C${point(data[i], data[i + 1])} ${point(data[i + 2], data[i + 3])} ${point(data[i + 4], data[i + 5])}`
    else if (step === 3) out += `Q${point(data[i], data[i + 1])} ${point(data[i + 2], data[i + 3])}`
    else if (step === 4) out += 'Z'
    else throw new NotDrawable('path')
    i += step === 0 || step === 1 ? 2 : step === 2 ? 6 : step === 3 ? 4 : 0
  }
  return out
}

const boxPath = ([x0, y0, x1, y1]: ArrayLike<number> & Iterable<number>, m: Matrix) =>
  pathText([0, x0, y0, 1, x1, y0, 1, x1, y1, 1, x0, y1, 4], m)

const safe = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')

async function pictureUrl(draw: (ctx: CanvasRenderingContext2D) => void, width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new NotDrawable('canvas')
  try {
    draw(ctx)
    const { data } = ctx.getImageData(0, 0, width, height)
    let solid = true
    for (let i = 3; solid && i < data.length; i += 4) solid = data[i] === 255
    const png = canvas.toDataURL('image/png')
    if (!solid || png.length < 400_000) return png
    // A photo is many times smaller this way, and looks the same.
    const jpeg = canvas.toDataURL('image/jpeg', 0.92)
    return jpeg.length * 2 < png.length ? jpeg : png
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

/** One picture or drawing being written, with the shared parts at the top. */
class Writer {
  readonly defs: string[] = []
  private names = 0
  private readonly known = new Map<string, string>()

  constructor(
    readonly page: PDFPageProxy,
    readonly isShown: (layer: unknown) => boolean,
    /** Keeps names apart when several drawings end up in one web page. */
    readonly prefix: string,
  ) {}

  name(): string {
    this.names += 1
    return `${this.prefix}${this.names.toString(36)}`
  }

  /** Writes a shared part once, and gives its name. */
  shared(key: string, write: (name: string) => string): string {
    const found = this.known.get(key)
    if (found) return found
    const name = this.name()
    this.known.set(key, name)
    this.defs.push(write(name))
    return name
  }

  store(id: string): Store {
    return id.startsWith('g_') ? this.page.commonObjs : this.page.objs
  }

  object<T>(id: string): Promise<T | null> {
    const store = this.store(id)
    return new Promise((resolve) => store.get(id, (found: unknown) => resolve((found as T) ?? null)))
  }
}

type Sheet = { parts: string[]; open: string }

class Drawing {
  private state: State
  private readonly stack: State[] = []
  private readonly bases: Matrix[] = []
  private sheet: Sheet = { parts: [], open: '' }
  private readonly sheets: { sheet: Sheet; attributes: string; group: Group; key: string }[] = []
  private readyMask = ''
  private textMatrix: Matrix = IDENTITY
  private at = { x: 0, y: 0, lineX: 0, lineY: 0 }
  private clipNext: '' | 'nonzero' | 'evenodd' = ''
  private textClip: string | null = null
  private readonly shown: boolean[] = []

  constructor(
    private readonly writer: Writer,
    private base: Matrix,
    private readonly box: readonly number[],
  ) {
    this.state = Drawing.fresh(base)
  }

  static fresh(ctm: Matrix): State {
    return {
      ...{ ctm, fill: { colour: '#000000' }, stroke: { colour: '#000000' }, fillAlpha: 1, strokeAlpha: 1 },
      ...{ blend: 'normal', clip: '', mask: '', lineWidth: 1, cap: 0, join: 0, miter: 10, dash: [], dashAt: 0 },
      ...{ font: null, size: 0, direction: 1, charSpace: 0, wordSpace: 0, across: 1, leading: 0, rise: 0, render: 0 },
    }
  }

  /** Whether what is drawn now belongs to a layer that is switched on. */
  private get visible() {
    return !this.shown.includes(false)
  }

  finish(): string {
    this.close()
    return this.sheet.parts.join('')
  }

  // ---- writing

  private close() {
    if (this.sheet.open) this.sheet.parts.push('</g>'.repeat(this.sheet.open.split('<g').length - 1))
    this.sheet.open = ''
  }

  /** Adds something to the page, inside the clip and the mask that hold now. */
  private add(text: string) {
    if (!this.visible) return
    const { clip, mask } = this.state
    if (clip === 'none') return
    const open = (mask ? `<g mask="url(#${mask})">` : '') + (clip ? `<g clip-path="url(#${clip})">` : '')
    if (open !== this.sheet.open) {
      this.close()
      this.sheet.parts.push(open)
      this.sheet.open = open
    }
    this.sheet.parts.push(text)
  }

  private look(): string {
    const { blend } = this.state
    return blend === 'normal' ? '' : ` style="mix-blend-mode:${blend}"`
  }

  private async paint(kind: 'fill' | 'stroke'): Promise<string> {
    const paint = this.state[kind]
    const alpha = kind === 'fill' ? this.state.fillAlpha : this.state.strokeAlpha
    const see = alpha < 1 ? ` ${kind}-opacity="${short(alpha)}"` : ''
    if ('pattern' in paint) return ` ${kind}="url(#${await this.pattern(paint.pattern)})"${see}`
    return paint.colour === 'transparent' ? ` ${kind}="none"` : ` ${kind}="${safe(paint.colour)}"${see}`
  }

  private clipTo(d: string, rule: '' | 'nonzero' | 'evenodd' = '') {
    const { clip } = this.state
    if (clip === 'none') return
    if (!d) {
      this.state.clip = 'none'
      return
    }
    const how = rule === 'evenodd' ? ' clip-rule="evenodd"' : ''
    this.state.clip = this.writer.shared(
      `clip ${clip} ${how} ${d}`,
      (name) => `<clipPath id="${name}"${clip ? ` clip-path="url(#${clip})"` : ''}><path d="${d}"${how}/></clipPath>`,
    )
  }

  // ---- colours that are more than a colour

  private async pattern(args: unknown[]): Promise<string> {
    if (args[0] === 'TilingPattern') return this.tiles(args)
    const [, id, matrix] = args as [string, string, Matrix | null]
    const m = matrix ? times(this.base, matrix) : this.base
    return this.gradient(id, m)
  }

  private async gradient(id: string, m: Matrix): Promise<string> {
    const shading = await this.writer.object<unknown[]>(id)
    if (shading?.[0] !== 'RadialAxial') throw new NotDrawable('shading')
    const [, type, , stops, p0, p1, r0, r1] = shading as [
      ...[string, string, number[] | null, [number, string][]],
      ...[number[], number[], number, number],
    ]
    const marks = stops
      .map(([offset, colour]) => {
        const none = colour === 'transparent'
        return `<stop offset="${short(offset, 4)}" stop-color="${none ? '#fff' : safe(colour)}"${none ? ' stop-opacity="0"' : ''}/>`
      })
      .join('')
    const how = `gradientUnits="userSpaceOnUse" gradientTransform="${matrixText(m)}"`
    if (type === 'axial') {
      const ends = `x1="${short(p0[0])}" y1="${short(p0[1])}" x2="${short(p1[0])}" y2="${short(p1[1])}"`
      return this.writer.shared(
        `line ${how} ${ends} ${marks}`,
        (name) => `<linearGradient id="${name}" ${how} ${ends}>${marks}</linearGradient>`,
      )
    }
    // SVG wants the small circle inside the big one. The other way round, the colours are turned about.
    const outward = r1 >= r0
    const [small, big] = outward ? [p0, p1] : [p1, p0]
    const [inner, outer] = outward ? [r0, r1] : [r1, r0]
    if (Math.hypot(small[0] - big[0], small[1] - big[1]) + inner > outer * 1.001 || !outer)
      throw new NotDrawable('cone')
    const turned = outward
      ? marks
      : [...stops]
          .reverse()
          .map(([offset, colour]) => `<stop offset="${short(1 - offset, 4)}" stop-color="${safe(colour)}"/>`)
          .join('')
    const ends = `cx="${short(big[0])}" cy="${short(big[1])}" r="${short(outer)}" fx="${short(small[0])}" fy="${short(small[1])}" fr="${short(inner)}"`
    return this.writer.shared(
      `ring ${how} ${ends} ${turned}`,
      (name) => `<radialGradient id="${name}" ${how} ${ends}>${turned}</radialGradient>`,
    )
  }

  private async tiles(args: unknown[]): Promise<string> {
    const [, colour, operators, matrix, bbox, stepX, stepY, paintType] = args as [
      ...[string, string | null, Operators, Matrix | null, number[], number, number, number],
    ]
    const [wide, high] = [Math.abs(stepX), Math.abs(stepY)]
    if (!(wide > 0) || !(high > 0)) throw new NotDrawable('tiles')
    const inner = new Drawing(this.writer, IDENTITY, bbox)
    if (paintType === 2 && colour) inner.state.fill = inner.state.stroke = { colour }
    inner.clipTo(boxPath(bbox as number[], IDENTITY))
    await inner.run(operators)
    const drawn = inner.finish()
    // A tile that is larger than its step reaches into its neighbours.
    const [overX, overY] = [bbox[2] - bbox[0] > wide * 1.001, bbox[3] - bbox[1] > high * 1.001]
    const copies = (overX ? [-1, 0, 1] : [0]).flatMap((x) =>
      (overY ? [-1, 0, 1] : [0]).map((y) => [x * wide, y * high]),
    )
    const body =
      copies.length === 1
        ? drawn
        : copies.map(([x, y]) => `<g transform="translate(${short(x)} ${short(y)})">${drawn}</g>`).join('')
    const m = matrix ? times(this.base, matrix) : this.base
    const how = `patternUnits="userSpaceOnUse" x="${short(bbox[0])}" y="${short(bbox[1])}" width="${short(wide)}" height="${short(high)}" patternTransform="${matrixText(m)}"`
    return this.writer.shared(`tiles ${how} ${body}`, (name) => `<pattern id="${name}" ${how}>${body}</pattern>`)
  }

  // ---- shapes

  private async fillPath(d: string, rule = '') {
    if (!d || !this.visible) return
    this.add(`<path d="${d}"${await this.paint('fill')}${rule}${this.look()}/>`)
  }

  /**
   * The pen. A page can be stretched one way only, and then the pen is too: such
   * a line keeps its own measure. `unit` is one step of the pen in that of `data`.
   */
  private async strokePath(data: ArrayLike<number> | null, m: Matrix, unit = 1) {
    if (!data?.length || !this.visible) return
    const { cap, join, miter, dash, dashAt, lineWidth } = this.state
    const [a, b, c, d] = m
    const scale = Math.sqrt(Math.abs(a * d - b * c))
    const even =
      Math.abs(Math.hypot(a, b) - Math.hypot(c, d)) < 1e-3 * scale && Math.abs(a * c + b * d) < 1e-3 * scale * scale
    const by = even ? scale * unit : unit
    // The thinnest line a printer can draw is asked for with a width of zero.
    const pen = Math.max(lineWidth * by, even ? 0.25 : 0.25 / (scale || 1))
    const pattern =
      dash.length && dash.some((part) => part > 0)
        ? ` stroke-dasharray="${dash.map((part) => short(part * by)).join(' ')}"${dashAt ? ` stroke-dashoffset="${short(dashAt * by)}"` : ''}`
        : ''
    this.add(
      `<path d="${pathText(data, even ? m : IDENTITY)}"${even ? '' : ` transform="${matrixText(m)}"`} fill="none"${await this.paint('stroke')} stroke-width="${short(pen)}"` +
        (cap ? ` stroke-linecap="${CAPS[cap]}"` : '') +
        (join ? ` stroke-linejoin="${JOINS[join]}"` : miter === 4 ? '' : ` stroke-miterlimit="${short(miter)}"`) +
        `${pattern}${this.look()}/>`,
    )
  }

  private async path(op: number, data: ArrayLike<number> | null) {
    const { ctm } = this.state
    const d = pathText(data, ctm)
    const fills = ([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke] as number[])
      .concat(OPS.closeEOFillStroke, OPS.rawFillPath)
      .includes(op)
    const evenOdd = op === OPS.eoFill || op === OPS.eoFillStroke || op === OPS.closeEOFillStroke
    const strokes = op !== OPS.fill && op !== OPS.eoFill && op !== OPS.endPath && op !== OPS.rawFillPath
    if (fills) await this.fillPath(d, evenOdd ? ' fill-rule="evenodd"' : '')
    if (strokes) await this.strokePath(data, ctm)
    if (this.clipNext) {
      this.clipTo(d, this.clipNext)
      this.clipNext = ''
    }
  }

  // ---- letters

  private glyph(font: Font, character: string): { data: ArrayLike<number> | null; key: string } {
    const key = `${font.loadedName}_path_${character}`
    const { commonObjs } = this.writer.page
    if (!commonObjs.has(key)) return { data: null, key }
    return { data: (commonObjs.get(key) as { path?: ArrayLike<number> } | null)?.path ?? null, key }
  }

  private async letter(font: Font, character: string, m: Matrix, unit: number) {
    const { render, fill } = this.state
    const { data, key } = this.glyph(font, character)
    if (!data?.length) return
    const mode = render & 3
    if (mode === 0 || mode === 2) {
      if ('pattern' in fill) await this.fillPath(pathText(data, m))
      else {
        // Each letter is kept once, a thousand units high, and used wherever it stands.
        const name = this.writer.shared(
          `letter ${key}`,
          (id) => `<path id="${id}" d="${pathText(data, [1000, 0, 0, 1000, 0, 0], 0)}"/>`,
        )
        const place = times(m, [0.001, 0, 0, 0.001, 0, 0])
        if (this.visible)
          this.add(`<use href="#${name}" transform="${matrixText(place)}"${await this.paint('fill')}${this.look()}/>`)
      }
    }
    if (mode === 1 || mode === 2) await this.strokePath(data, m, unit)
    if (render & 4) this.textClip = (this.textClip ?? '') + pathText(data, m)
  }

  /** A letter whose font is not in the file. It stays text, and the reader's own font draws it. */
  private async written(font: Font, character: string, m: Matrix) {
    const { render } = this.state
    if (!character.trim() || (render & 3) === 3) return
    if (render & 3 || render & 4) throw new NotDrawable('font')
    const place = matrixText(times(m, [0.01, 0, 0, -0.01, 0, 0]))
    const face = `font-family="${safe(font.fallbackName ?? 'sans-serif')}"${font.bold ? ' font-weight="bold"' : ''}${font.italic ? ' font-style="italic"' : ''}`
    this.add(
      `<text transform="${place}" font-size="100" ${face}${await this.paint('fill')}${this.look()}>${safe(character)}</text>`,
    )
  }

  private async text(glyphs: (Glyph | number)[]) {
    const { state, at } = this
    const { font, size, direction, charSpace, wordSpace } = state
    if (!font || !size) return
    if (font.isType3Font) return this.drawnText(glyphs)
    const across = state.across * direction
    const advance = size * (font.fontMatrix ?? FONT_MATRIX)[0]
    const line = times(times(state.ctm, this.textMatrix), [across, 0, 0, direction, at.x, at.y + state.rise])
    const stretch = Math.hypot(this.textMatrix[0], this.textMatrix[1]) || 1
    const unit = 1 / stretch / size
    let x = 0
    for (const glyph of glyphs) {
      if (typeof glyph === 'number') {
        x += ((font.vertical ? 1 : -1) * glyph * size) / 1000
        continue
      }
      const spacing = (glyph.isSpace ? wordSpace : 0) + charSpace
      let { width } = glyph
      let [left, up] = [x, 0]
      if (font.vertical) {
        const metric = glyph.vmetric ?? font.defaultVMetrics ?? [-1000, 500, 880]
        left = -(glyph.vmetric ? metric[1] : width * 0.5) * advance
        up = -(x + metric[2] * advance)
        width = -metric[0]
      }
      if (font.missingFile) await this.written(font, glyph.fontChar, times(line, [size, 0, 0, size, left, up]))
      else if (glyph.isInFont) {
        await this.letter(font, glyph.fontChar, times(line, [size, 0, 0, size, left, up]), unit)
        if (glyph.accent) {
          const { offset, fontChar } = glyph.accent
          await this.letter(
            font,
            fontChar,
            times(line, [size, 0, 0, size, left + size * offset.x, up + size * offset.y]),
            unit,
          )
        }
      }
      x += width * advance + (font.vertical ? -1 : 1) * spacing * direction
    }
    if (font.vertical) at.y -= x
    else at.x += x * across
  }

  /** Letters that are little drawings of their own. */
  private async drawnText(glyphs: (Glyph | number)[]) {
    const { state, at } = this
    const { size, direction, charSpace, wordSpace } = state
    const font = state.font!
    if ((state.render & 3) === 3) return
    const matrix = font.fontMatrix ?? FONT_MATRIX
    const across = state.across * direction
    for (const glyph of glyphs) {
      if (typeof glyph === 'number') {
        at.x += ((-glyph * size) / 1000) * across
        continue
      }
      const drawn = font.charProcOperatorList?.[glyph.operatorListId ?? '']
      if (drawn) {
        this.save()
        const line = times(times(this.state.ctm, this.textMatrix), [across, 0, 0, direction, at.x, at.y + state.rise])
        this.state.ctm = times(times(line, [size, 0, 0, size, 0, 0]), matrix)
        const keep = { ...at }
        const kept = this.textMatrix
        await this.run(drawn)
        this.at = Object.assign(at, keep)
        this.textMatrix = kept
        this.restore()
      }
      const spacing = (glyph.isSpace ? wordSpace : 0) + charSpace
      at.x += (glyph.width * matrix[0] * size + spacing) * across
    }
  }

  // ---- pictures

  private async picture(image: PageImage | null, key: string, places: Matrix[]) {
    if (!image) throw new NotDrawable('picture')
    if (!this.visible) return
    const { width, height } = image
    const url = await pictureUrl(
      (ctx) => {
        if (image.bitmap) ctx.drawImage(image.bitmap, 0, 0)
        else ctx.putImageData(new ImageData(toRgba(image), width, height), 0, 0)
      },
      width,
      height,
    )
    this.place(url, key, width, height, places, image.interpolate)
  }

  private place(url: string, key: string, width: number, height: number, places: Matrix[], smooth = false) {
    const name = this.writer.shared(
      key ? `picture ${key}` : `picture ${url}`,
      (id) => `<image id="${id}" width="${width}" height="${height}" preserveAspectRatio="none" href="${url}"/>`,
    )
    const { ctm, fillAlpha } = this.state
    const see = fillAlpha < 1 ? ` opacity="${short(fillAlpha)}"` : ''
    for (const place of places) {
      const m = times(times(ctm, place), [1 / width, 0, 0, -1 / height, 0, 1])
      // A small picture drawn large keeps its squares, as in a PDF reader.
      const coarse =
        !smooth && Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) > 1.5 ? ' image-rendering="pixelated"' : ''
      this.add(`<use href="#${name}" transform="${matrixText(m)}"${see}${coarse}${this.look()}/>`)
    }
  }

  /** A picture of one colour with holes in it. */
  private async stencil(given: StencilImage, places: Matrix[]) {
    const { fill } = this.state
    if ('pattern' in fill) throw new NotDrawable('stencil')
    const image = typeof given.data === 'string' ? await this.writer.object<StencilImage>(given.data) : given
    if (!image) throw new NotDrawable('picture')
    if (!this.visible || fill.colour === 'transparent') return
    const { width, height } = image
    const url = await pictureUrl(
      (ctx) => {
        if (image.bitmap) ctx.drawImage(image.bitmap, 0, 0)
        else {
          const bits = image.data as Uint8Array
          const row = (width + 7) >> 3
          const dots = new ImageData(width, height)
          for (let y = 0, o = 3; y < height; y += 1)
            for (let x = 0; x < width; x += 1, o += 4)
              dots.data[o] = bits[y * row + (x >> 3)] & (0x80 >> (x & 7)) ? 0 : 255
          ctx.putImageData(dots, 0, 0)
        }
        ctx.globalCompositeOperation = 'source-in'
        ctx.fillStyle = fill.colour
        ctx.fillRect(0, 0, width, height)
      },
      width,
      height,
    )
    this.place(url, '', width, height, places, image.interpolate)
  }

  // ---- groups

  private beginGroup(group: Group) {
    if (group.knockout) throw new NotDrawable('knockout')
    this.save()
    const { state } = this
    const { fillAlpha, blend, clip, mask } = state
    const attributes =
      (mask ? ` mask="url(#${mask})"` : '') +
      (clip && clip !== 'none' ? ` clip-path="url(#${clip})"` : '') +
      (fillAlpha < 1 ? ` opacity="${short(fillAlpha)}"` : '') +
      (blend === 'normal' ? '' : ` style="mix-blend-mode:${blend}"`)
    // Read before the group sets out, because a mask is drawn on its own.
    this.sheets.push({ sheet: this.sheet, attributes, group, key: clip })
    this.sheet = { parts: [], open: '' }
    if (clip !== 'none') state.clip = ''
    Object.assign(state, { fillAlpha: 1, strokeAlpha: 1, blend: 'normal', mask: '' })
    if (group.bbox) this.clipTo(boxPath(group.bbox, group.matrix ? times(state.ctm, group.matrix) : state.ctm))
  }

  private endGroup() {
    const opened = this.sheets.pop()
    if (!opened) return
    const body = this.finish()
    this.sheet = opened.sheet
    this.restore()
    const { group, attributes, key } = opened
    if (!group.smask) {
      if (!body || key === 'none' || !this.visible) return
      this.close()
      this.sheet.parts.push(`<g${attributes}${attributes ? '' : ' style="isolation:isolate"'}>${body}</g>`)
      return
    }
    const { subtype, backdrop, transferMap } = group.smask
    const plain = !transferMap || Array.from(transferMap).every((value, i) => Math.abs(value - i) < 2)
    if (!plain) throw new NotDrawable('mask')
    const [x0, y0, x1, y1] = this.box
    const area = `x="${short(x0)}" y="${short(y0)}" width="${short(x1 - x0)}" height="${short(y1 - y0)}"`
    const behind = subtype === 'Luminosity' && backdrop ? `<rect ${area} fill="${safe(backdrop)}"/>` : ''
    // A mask is measured in the shades of the screen, not in those of light.
    const type = subtype === 'Alpha' ? 'alpha' : 'luminance'
    const name = this.writer.name()
    this.writer.defs.push(
      `<mask id="${name}" maskUnits="userSpaceOnUse" ${area} style="mask-type:${type}" color-interpolation="sRGB">${behind}${body}</mask>`,
    )
    this.readyMask = name
  }

  // ---- the rest

  private save() {
    this.stack.push(this.state)
    this.state = { ...this.state }
  }

  private restore() {
    const before = this.stack.pop()
    if (before) this.state = before
    this.clipNext = ''
  }

  private setting(key: string, value: unknown) {
    const { state } = this
    if (key === 'LW') state.lineWidth = value as number
    else if (key === 'LC') state.cap = value as number
    else if (key === 'LJ') state.join = value as number
    else if (key === 'ML') state.miter = value as number
    else if (key === 'D') [state.dash, state.dashAt] = value as [number[], number]
    else if (key === 'Font') this.setFont(...(value as [string, number]))
    else if (key === 'CA') state.strokeAlpha = value as number
    else if (key === 'ca') state.fillAlpha = value as number
    else if (key === 'BM') state.blend = value === 'source-over' ? 'normal' : (value as string)
    else if (key === 'SMask') {
      state.mask = value ? this.readyMask : ''
      this.readyMask = ''
    } else if (key === 'TR' && value) throw new NotDrawable('transfer')
  }

  private setFont(name: string, size: number) {
    this.state.font = this.writer.page.commonObjs.get(name) as Font
    this.state.size = Math.abs(size)
    this.state.direction = size < 0 ? -1 : 1
  }

  private move(x: number, y: number) {
    const { at } = this
    at.x = at.lineX += x
    at.y = at.lineY += y
  }

  /** Pictures that stand several times, each at its own place. */
  private static spread([a, b, c, d]: number[], positions: ArrayLike<number>): Matrix[] {
    return Array.from({ length: positions.length / 2 }, (_, i) => [a, b, c, d, positions[i * 2], positions[i * 2 + 1]])
  }

  async run({ fnArray, argsArray }: Operators): Promise<void> {
    const { writer } = this
    for (let i = 0; i < fnArray.length; i += 1) {
      if (i % 2000 === 1999) await new Promise((resolve) => setTimeout(resolve))
      const args = (argsArray[i] ?? []) as never[]
      const { state } = this
      switch (fnArray[i]) {
        case OPS.save:
          this.save()
          break
        case OPS.restore:
          this.restore()
          break
        case OPS.transform:
          state.ctm = times(state.ctm, args as Matrix)
          break
        case OPS.setLineWidth:
          state.lineWidth = args[0]
          break
        case OPS.setLineCap:
          state.cap = args[0]
          break
        case OPS.setLineJoin:
          state.join = args[0]
          break
        case OPS.setMiterLimit:
          state.miter = args[0]
          break
        case OPS.setDash:
          state.dash = args[0]
          state.dashAt = args[1]
          break
        case OPS.setGState:
          for (const [key, value] of args[0] as [string, unknown][]) this.setting(key, value)
          break
        case OPS.constructPath:
          await this.path(args[0], (args[1] as (ArrayLike<number> | null)[])[0])
          break
        case OPS.clip:
          this.clipNext = 'nonzero'
          break
        case OPS.eoClip:
          this.clipNext = 'evenodd'
          break
        case OPS.beginText:
          this.textMatrix = IDENTITY
          this.at = { x: 0, y: 0, lineX: 0, lineY: 0 }
          break
        case OPS.endText:
          if (this.textClip !== null) this.clipTo(this.textClip)
          this.textClip = null
          break
        case OPS.setCharSpacing:
          state.charSpace = args[0]
          break
        case OPS.setWordSpacing:
          state.wordSpace = args[0]
          break
        case OPS.setHScale:
          state.across = args[0] / 100
          break
        case OPS.setLeading:
          state.leading = -args[0]
          break
        case OPS.setFont:
          this.setFont(args[0], args[1])
          break
        case OPS.setTextRenderingMode:
          state.render = args[0]
          break
        case OPS.setTextRise:
          state.rise = args[0]
          break
        case OPS.setLeadingMoveText:
          state.leading = args[1]
          this.move(args[0], args[1])
          break
        case OPS.moveText:
          this.move(args[0], args[1])
          break
        case OPS.setTextMatrix:
          this.textMatrix = args[0]
          this.at = { x: 0, y: 0, lineX: 0, lineY: 0 }
          break
        case OPS.nextLine:
          this.move(0, state.leading)
          break
        case OPS.showText:
          await this.text(args[0])
          break
        case OPS.setCharWidthAndBounds:
          this.clipTo(boxPath(args.slice(2, 6), state.ctm))
          break
        case OPS.setStrokeColorN:
          state.stroke = { pattern: args }
          break
        case OPS.setFillColorN:
          state.fill = { pattern: args }
          break
        case OPS.setStrokeRGBColor:
          state.stroke = { colour: args[0] }
          break
        case OPS.setFillRGBColor:
          state.fill = { colour: args[0] }
          break
        case OPS.setStrokeTransparent:
          state.stroke = { colour: 'transparent' }
          break
        case OPS.setFillTransparent:
          state.fill = { colour: 'transparent' }
          break
        case OPS.shadingFill: {
          const [x0, y0, x1, y1] = this.box
          const name = await this.gradient(args[0], state.ctm)
          const see = state.fillAlpha < 1 ? ` fill-opacity="${short(state.fillAlpha)}"` : ''
          this.add(`<path d="${boxPath([x0, y0, x1, y1], IDENTITY)}" fill="url(#${name})"${see}${this.look()}/>`)
          break
        }
        case OPS.paintFormXObjectBegin:
          this.save()
          this.bases.push(this.base)
          if (args[0]) this.state.ctm = times(this.state.ctm, args[0])
          this.base = this.state.ctm
          if (args[1]) this.clipTo(boxPath(args[1], this.state.ctm))
          break
        case OPS.paintFormXObjectEnd:
          this.restore()
          this.base = this.bases.pop() ?? this.base
          break
        case OPS.beginGroup:
          this.beginGroup(args[0])
          break
        case OPS.endGroup:
          this.endGroup()
          break
        case OPS.beginAnnotation: {
          const [, rect, transform, matrix] = args as unknown as [string, number[] | null, Matrix, Matrix]
          this.save()
          this.bases.push(this.base)
          this.state = Drawing.fresh(this.base)
          if (rect) this.clipTo(boxPath(rect, this.base))
          this.state.ctm = times(times(this.base, transform), matrix)
          this.base = this.state.ctm
          break
        }
        case OPS.endAnnotation:
          this.restore()
          this.base = this.bases.pop() ?? this.base
          break
        case OPS.paintImageXObject:
          await this.picture(await writer.object<PageImage>(args[0]), args[0], [IDENTITY])
          break
        case OPS.paintImageXObjectRepeat:
          await this.picture(
            await writer.object<PageImage>(args[0]),
            args[0],
            Drawing.spread([args[1], 0, 0, args[2]], args[3]),
          )
          break
        case OPS.paintInlineImageXObject:
          await this.picture(args[0], '', [IDENTITY])
          break
        case OPS.paintInlineImageXObjectGroup:
          // Several small pictures glued into one big one, which SVG can only cut apart again.
          throw new NotDrawable('glued pictures')
        case OPS.paintImageMaskXObject:
          await this.stencil(args[0], [IDENTITY])
          break
        case OPS.paintImageMaskXObjectRepeat:
          await this.stencil(args[0], Drawing.spread([args[1], args[2], args[3], args[4]], args[5]))
          break
        case OPS.paintImageMaskXObjectGroup:
          for (const image of args[0] as (StencilImage & { transform: Matrix })[])
            await this.stencil(image, [image.transform])
          break
        case OPS.paintSolidColorImageMask:
          await this.fillPath(boxPath([0, 0, 1, 1], state.ctm))
          break
        case OPS.beginMarkedContent:
          this.shown.push(true)
          break
        case OPS.beginMarkedContentProps:
          this.shown.push(args[0] !== 'OC' || writer.isShown(args[1]))
          break
        case OPS.endMarkedContent:
          this.shown.pop()
          break
        case OPS.dependency:
        case OPS.setCharWidth:
        case OPS.setRenderingIntent:
        case OPS.setFlatness:
        case OPS.markPoint:
        case OPS.markPointProps:
        case OPS.beginCompat:
        case OPS.endCompat:
          break
        default:
          throw new NotDrawable(`operator ${fnArray[i]}`)
      }
    }
  }
}

/** Opens a file so that its letters arrive as shapes. Close it with destroyPdfJs. */
export async function openForSvg(bytes: Uint8Array, password?: string): Promise<PDFDocumentProxy> {
  return pdfjs.getDocument({ data: bytes.slice(), password, disableFontFace: true, fontExtraProperties: true }).promise
}

/** Wraps what was drawn into a file. The size is that of the page, so that it prints as large as it was. */
export function svgFile(width: number, height: number, body: string, defs = ''): string {
  const [w, h] = [short(width), short(height)]
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}pt" height="${h}pt" viewBox="0 0 ${w} ${h}">` +
    `${defs ? `<defs>${defs}</defs>` : ''}<rect width="${w}" height="${h}" fill="#fff"/>${body}</svg>\n`
  )
}

export async function pageToSvg(doc: PDFDocumentProxy, pageNumber: number): Promise<string> {
  const page = await doc.getPage(pageNumber)
  const { width, height, transform } = page.getViewport({ scale: 1 })
  const layers = await doc.getOptionalContentConfig()
  const writer = new Writer(page, (layer) => layers.isVisible(layer as never), `p${pageNumber}-`)
  const drawing = new Drawing(writer, transform, [0, 0, width, height])
  await drawing.run((await page.getOperatorList()) as unknown as Operators)
  return svgFile(width, height, drawing.finish(), writer.defs.join(''))
}
