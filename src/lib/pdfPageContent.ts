/**
 * What is on a PDF page: its words with their places and style, its thin lines
 * and its pictures. `pdfLayout.ts` puts paragraphs and tables together from it.
 *
 * All places are in points from the top left corner of the page as it is seen,
 * so a page that is turned in the file reads like any other.
 */
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import type { ImageBlock } from './docBlocks'
import type { OcrWord } from './ocr'
import { safeHref } from './pageLinks'

export type Box = { x0: number; y0: number; x1: number; y1: number }

export type Piece = {
  text: string
  x0: number
  x1: number
  /** Where the letters stand. */
  y: number
  size: number
  bold?: boolean
  italic?: boolean
  mono?: boolean
  href?: string
}

export type PlacedPicture = Box & { block: ImageBlock; key: string }

export type PageContent = {
  width: number
  height: number
  pieces: Piece[]
  /** Straight lines, across or down, such as those around the cells of a table. */
  rules: Box[]
  pictures: PlacedPicture[]
  /** Words that stand on their side, such as a mark in the margin. */
  aside: string[]
  /** Only a picture of a page, without words that could be taken out. */
  scan: boolean
  /** Letters came out in pieces, because the file does not say which ones they are. Common for Hindi. */
  broken: boolean
  /** The words were read by OCR. */
  read?: boolean
}

type Matrix = [number, number, number, number, number, number]
const multiply = (m: number[], n: number[]): Matrix => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
]
const apply = (m: number[], x: number, y: number): [number, number] => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
]

function boxOf(m: number[], x0: number, y0: number, x1: number, y1: number): Box {
  const corners = [apply(m, x0, y0), apply(m, x1, y0), apply(m, x0, y1), apply(m, x1, y1)]
  const xs = corners.map(([x]) => x)
  const ys = corners.map(([, y]) => y)
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }
}

type TextItemLike = { str: string; transform: number[]; width: number; height: number; fontName?: string }
type Style = { bold?: boolean; italic?: boolean; mono?: boolean }

const wait = <T>(store: unknown, id: string) =>
  new Promise<T | null>((resolve) => {
    ;(store as { get: (id: string, use: (value: T | null) => void) => void }).get(id, resolve)
  })

/** The style is not said anywhere: it has to be read from the name of the font. */
async function styleOf(page: PDFPageProxy, id: string): Promise<Style> {
  const font = await wait<{ name?: string; bold?: boolean; black?: boolean; italic?: boolean; fallbackName?: string }>(
    page.commonObjs,
    id,
  )
  const name = (font?.name ?? '').replace(/^[A-Z]{6}\+/, '')
  const style: Style = {}
  if (font?.bold || font?.black || /bold|black|heavy|semibold|demi|\bCMBX/i.test(name)) style.bold = true
  if (font?.italic || /italic|oblique|slanted|\bCMTI/i.test(name)) style.italic = true
  if (font?.fallbackName === 'monospace' || /courier|mono|consol|menlo|\bCMTT/i.test(name)) style.mono = true
  return style
}

/** Cuts a piece where a wide row of spaces stands in it, as programs do that line up columns with the space bar. */
function* parts(text: string): Generator<{ text: string; from: number; to: number }> {
  const gap = /\s{3,}/g
  let from = 0
  for (let found = gap.exec(text); found; found = gap.exec(text)) {
    if (found.index > from) yield { text: text.slice(from, found.index), from, to: found.index }
    from = found.index + found[0].length
  }
  if (from < text.length) yield { text: text.slice(from), from, to: text.length }
}

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/

type Link = Box & { href: string }

/** Cuts a piece where a link starts or ends. Letters are taken as equally wide, and the cut is moved to a space. */
function linked(piece: Piece, links: Link[]): Piece[] {
  const middle = piece.y - piece.size * 0.3
  const link = links.find((l) => middle > l.y0 && middle < l.y1 && piece.x1 > l.x0 + 1 && piece.x0 < l.x1 - 1)
  if (!link) return [piece]
  const each = (piece.x1 - piece.x0) / piece.text.length
  if (RTL.test(piece.text)) return [{ ...piece, href: link.href }]
  const cut = (x: number): number => {
    const at = Math.round((x - piece.x0) / each)
    if (at <= 1) return 0
    if (at >= piece.text.length - 1) return piece.text.length
    for (let off = 0; off < 5; off += 1) {
      for (const i of [at - off, at + off]) {
        if (/\s/.test(piece.text[i - 1] ?? '') !== /\s/.test(piece.text[i] ?? '')) return i
      }
    }
    return at
  }
  const from = cut(link.x0)
  const to = Math.max(from, cut(link.x1))
  const take = (a: number, b: number): Piece => ({
    ...piece,
    text: piece.text.slice(a, b),
    x0: piece.x0 + a * each,
    x1: piece.x0 + b * each,
  })
  const rest = links.filter((other) => other !== link)
  return [
    ...(from > 0 ? linked(take(0, from), rest) : []),
    ...(to > from ? [{ ...take(from, to), href: link.href }] : []),
    ...(to < piece.text.length ? linked(take(to, piece.text.length), rest) : []),
  ]
}

/** Shorter or thinner than this is no line of a table, and wider is a coloured field. */
const THIN = 3

/** The straight lines of one drawn shape. */
function* linesIn(path: Float32Array | number[], m: Matrix, filled: boolean): Generator<Box> {
  if (filled) {
    // A thin filled box is how most programs draw a line.
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
    const boxes: Box[] = []
    const close = () => {
      if (x1 >= x0) boxes.push(boxOf(m, x0, y0, x1, y1))
      ;[x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
    }
    for (let i = 0; i < path.length;) {
      const op = path[i++]
      if (op === 0) close()
      if (op === 4) continue
      const count = op === 2 ? 6 : op === 3 ? 4 : 2
      for (let k = 0; k < count; k += 2) {
        x0 = Math.min(x0, path[i + k])
        x1 = Math.max(x1, path[i + k])
        y0 = Math.min(y0, path[i + k + 1])
        y1 = Math.max(y1, path[i + k + 1])
      }
      i += count
    }
    close()
    yield* boxes
    return
  }
  let start: [number, number] = [0, 0]
  let pen: [number, number] = [0, 0]
  const to = (x: number, y: number): Box => {
    const [x0, y0] = pen
    pen = [x, y]
    return { x0: Math.min(x0, x), y0: Math.min(y0, y), x1: Math.max(x0, x), y1: Math.max(y0, y) }
  }
  for (let i = 0; i < path.length;) {
    const op = path[i++]
    if (op === 4) {
      yield to(...start)
      continue
    }
    if (op === 2 || op === 3) {
      i += op === 2 ? 6 : 4
      pen = apply(m, path[i - 2], path[i - 1])
      continue
    }
    const point = apply(m, path[i], path[i + 1])
    i += 2
    if (op === 0) start = pen = point
    else yield to(...point)
  }
}

type Seen = {
  fonts: Set<string>
  rules: Box[]
  /** Small shapes, which may be the signs in front of a list. */
  dots: Box[]
  images: { id: string | null; image: unknown; m: Matrix }[]
  any: boolean
}

/** Follows the drawing instructions of a page for what the list of words does not tell. */
async function drawings(page: PDFPageProxy, base: Matrix): Promise<Seen> {
  const { OPS } = (await import('./pdfjsRuntime')).pdfjs
  const { fnArray, argsArray } = await page.getOperatorList()
  const seen: Seen = { fonts: new Set(), rules: [], dots: [], images: [], any: false }
  const strokes = new Set<number>([OPS.stroke, OPS.closeStroke])
  const fills = new Set<number>([OPS.fill, OPS.eoFill])
  const both = new Set<number>([OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke])
  let m = base
  const stack: Matrix[] = []
  for (let i = 0; i < fnArray.length; i += 1) {
    const args = argsArray[i] as unknown[]
    switch (fnArray[i]) {
      case OPS.save:
      case OPS.beginGroup:
        stack.push(m)
        break
      case OPS.restore:
      case OPS.endGroup:
      case OPS.paintFormXObjectEnd:
      case OPS.endAnnotation:
        m = stack.pop() ?? m
        break
      case OPS.transform:
        m = multiply(args as number[], m)
        break
      case OPS.paintFormXObjectBegin:
        stack.push(m)
        if (args[0]) m = multiply(args[0] as number[], m)
        break
      case OPS.beginAnnotation:
        stack.push(m)
        m = base
        if (args[2]) m = multiply(args[2] as number[], m)
        if (args[3]) m = multiply(args[3] as number[], m)
        break
      case OPS.setFont:
        seen.fonts.add(String(args[0]))
        break
      case OPS.constructPath: {
        const kind = args[0] as number
        const path = (args[1] as (Float32Array | null)[] | undefined)?.[0]
        if (!path || path.length > 4000 || seen.rules.length > 20_000) break
        const stroked = strokes.has(kind) || both.has(kind)
        if (!stroked && !fills.has(kind)) break
        if (path.length < 80 && seen.dots.length < 5000) {
          for (const shape of linesIn(path, m, true)) {
            const wide = shape.x1 - shape.x0
            const high = shape.y1 - shape.y0
            if (wide > 1.4 && wide < 9 && Math.abs(wide - high) < wide * 0.3) seen.dots.push(shape)
          }
        }
        for (const line of linesIn(path, m, !stroked)) {
          const wide = line.x1 - line.x0
          const high = line.y1 - line.y0
          if (Math.min(wide, high) <= THIN && Math.max(wide, high) > THIN * 2) seen.rules.push(line)
        }
        break
      }
      case OPS.paintImageXObject:
        seen.any = true
        seen.images.push({ id: String(args[0]), image: null, m })
        break
      case OPS.paintInlineImageXObject:
        seen.any = true
        seen.images.push({ id: null, image: args[0], m })
        break
      case OPS.paintImageMaskXObject:
        seen.any = true
        break
    }
  }
  return seen
}

/** Shapes that stand just in front of a line, as the signs of a list do. */
function signs(dots: Box[], pieces: Piece[]): Piece[] {
  const out: Piece[] = []
  for (const dot of dots) {
    const middle = (dot.y0 + dot.y1) / 2
    const onLine = pieces.filter(({ y, size }) => middle < y && middle > y - size * 0.75)
    const next = onLine.find(
      ({ x0, size }) => x0 - dot.x1 > 1 && x0 - dot.x1 < size * 2.2 && dot.x1 - dot.x0 < size * 0.7,
    )
    if (!next || onLine.some(({ x0, x1 }) => x0 < dot.x0 && x1 > dot.x0 - next.size * 3)) continue
    out.push({ text: '•', x0: dot.x0, x1: dot.x1, y: next.y, size: next.size })
  }
  return out
}

/** Signs that a vowel stands alone after a space, or that letters are only known to the font of the file. */
export function isBroken(text: string): boolean {
  const letters = text.match(/\p{L}/gu)?.length ?? 0
  // eslint-disable-next-line no-control-regex
  const unknown = text.match(/[\ufffd\ue000-\uefff\u0001-\u0008]/g)?.length ?? 0
  const lost =
    (text.match(
      /(?:^|\s)[\u0900-\u0903\u093a-\u094f\u0980-\u0983\u09be-\u09cd\u0abe-\u0acd\u0bbe-\u0bcd\u0c3e-\u0c4d]/gm,
    )?.length ?? 0) + unknown
  return lost > 3 && lost > letters * 0.02
}

/** A picture this small is a dot, a line or an icon. */
const SMALLEST = 14
/** Sharp enough for print, and small enough that a file with a hundred of them still opens. */
const LONGEST = 1600
const CSS_PER_POINT = 96 / 72

type RawPicture = { width: number; height: number; bitmap?: ImageBitmap | null; ref?: string }

/** Draws a picture the way it lies on the page: turned, mirrored or stretched. */
async function pictureFrom(raw: RawPicture, m: Matrix, box: Box): Promise<ImageBlock | null> {
  const { toRgba } = await import('./pdfExtract')
  const wide = box.x1 - box.x0
  const high = box.y1 - box.y0
  const fine = Math.max(raw.width / Math.hypot(m[0], m[1]), raw.height / Math.hypot(m[2], m[3]))
  const scale = Math.min(fine, LONGEST / Math.max(wide, high))
  const own = document.createElement('canvas')
  const out = document.createElement('canvas')
  try {
    let source: CanvasImageSource
    if (raw.bitmap) source = raw.bitmap
    else {
      own.width = raw.width
      own.height = raw.height
      own.getContext('2d')!.putImageData(new ImageData(toRgba(raw as never), raw.width, raw.height), 0, 0)
      source = own
    }
    out.width = Math.max(1, Math.round(wide * scale))
    out.height = Math.max(1, Math.round(high * scale))
    const ctx = out.getContext('2d', { willReadFrequently: true })!
    const [a, b, c, d, e, f] = m.map((value) => value * scale)
    ctx.setTransform(a, b, c, d, e - box.x0 * scale, f - box.y0 * scale)
    ctx.imageSmoothingQuality = 'high'
    // A picture fills the square from 0 to 1, with its top at 1.
    ctx.transform(1, 0, 0, -1, 0, 1)
    ctx.drawImage(source, 0, 0, 1, 1)
    const { data } = ctx.getImageData(0, 0, out.width, out.height)
    let clear = false
    const colours = new Set<number>()
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 250) clear = true
      if (colours.size < 300) colours.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
    }
    // One flat colour is a background and not a picture.
    if (colours.size === 1) return null
    const photo = !clear && colours.size >= 300
    return {
      kind: 'image',
      src: photo ? out.toDataURL('image/jpeg', 0.9) : out.toDataURL('image/png'),
      alt: '',
      width: wide * CSS_PER_POINT,
      height: high * CSS_PER_POINT,
    }
  } finally {
    own.width = own.height = out.width = out.height = 0
  }
}

/** Fewer letters than this on a page that is one large picture are the stamp of a scanning app. */
const REAL_TEXT = 100

export type ReadOptions = {
  /** Fonts, links, table lines and pictures as well. Takes longer. */
  rich?: boolean
  pictures?: boolean
}

export async function readPageContent(
  doc: PDFDocumentProxy,
  pageNumber: number,
  { rich = false, pictures = rich }: ReadOptions = {},
): Promise<PageContent> {
  const page = await doc.getPage(pageNumber)
  const { items } = await page.getTextContent()
  const texts = (items as TextItemLike[]).filter((item) => typeof item.str === 'string' && item.str.trim())
  // Some stand-ins for a page only know its words.
  const view = typeof page.getViewport === 'function' ? page.getViewport({ scale: 1 }) : null
  let base = (view?.transform ?? [1, 0, 0, -1, 0, 0]) as Matrix
  let [width, height] = [view?.width ?? 0, view?.height ?? 0]

  // A table that lies on its side is turned upright first, going by most of the letters.
  const turns = [0, 0, 0, 0]
  const turnOf = (m: number[]) => (Math.round(Math.atan2(m[1], m[0]) / (Math.PI / 2)) + 4) % 4
  for (const item of texts) turns[turnOf(multiply(item.transform, base))] += item.str.length
  const turn = turns.indexOf(Math.max(...turns))
  if (turn && turns[turn]) {
    const back: Matrix[] = [
      [1, 0, 0, 1, 0, 0],
      [0, -1, 1, 0, 0, width],
      [-1, 0, 0, -1, width, height],
      [0, 1, -1, 0, height, 0],
    ]
    base = multiply(base, back[turn])
    if (turn % 2) [width, height] = [height, width]
  }

  const styles = new Map<string, Style>()
  const links: Link[] = []
  let seen: Seen | null = null
  const placed: PlacedPicture[] = []
  if (rich) {
    seen = await drawings(page, base)
    await Promise.all(
      [...seen.fonts].map(async (id) => {
        styles.set(id, await styleOf(page, id))
      }),
    )
    for (const note of (await page.getAnnotations()) as { subtype?: string; rect?: number[]; url?: string }[]) {
      const href = note.subtype === 'Link' && note.rect ? safeHref(note.url) : null
      if (href) links.push({ ...boxOf(base, note.rect![0], note.rect![1], note.rect![2], note.rect![3]), href })
    }
  }

  const pieces: Piece[] = []
  const aside: string[] = []
  let letters = 0
  for (const item of texts) {
    const m = multiply(item.transform, base)
    letters += item.str.replace(/\s/g, '').length
    if (Math.abs(m[1]) > Math.abs(m[0]) * 0.3 || m[0] <= 0) {
      aside.push(item.str.trim())
      continue
    }
    const size = Math.hypot(m[2], m[3]) || item.height || 10
    const text = item.str
    const each = (item.width || 0) / text.length
    const whole = RTL.test(text) ? [{ text, from: 0, to: text.length }] : [...parts(text)]
    for (const part of whole) {
      const piece: Piece = {
        text: part.text,
        x0: m[4] + part.from * each,
        x1: m[4] + part.to * each,
        y: m[5],
        size,
        ...styles.get(item.fontName ?? ''),
      }
      pieces.push(...(links.length ? linked(piece, links) : [piece]))
    }
  }

  pieces.push(...signs(seen?.dots ?? [], pieces))

  let covered = 0
  if (seen) {
    const area = Math.max(1, width * height)
    for (const { id, image, m } of seen.images) {
      const box = boxOf(m, 0, 0, 1, 1)
      const share = ((box.x1 - box.x0) * (box.y1 - box.y0)) / area
      covered = Math.max(covered, share)
      // Behind the words of the whole page: paper, or a scan with hidden words over it.
      if (!pictures || share > 0.85) continue
      if (box.x1 - box.x0 < SMALLEST || box.y1 - box.y0 < SMALLEST) continue
      if (box.x1 < 0 || box.y1 < 0 || box.x0 > width || box.y0 > height || placed.length > 200) continue
      // A picture that is on several pages is kept in another place, and its name says so.
      const raw = id
        ? await wait<RawPicture>(id.startsWith('g_') ? page.commonObjs : page.objs, id)
        : (image as RawPicture | null)
      if (!raw?.width) continue
      const block = await pictureFrom(raw, m, box).catch(() => null)
      if (block) placed.push({ ...box, block, key: raw.ref ?? id ?? `${raw.width}x${raw.height}` })
    }
  }
  page.cleanup()
  return {
    width,
    height,
    pieces,
    rules: seen?.rules ?? [],
    pictures: placed,
    aside,
    broken: isBroken(texts.map(({ str }) => str).join('\n')),
    scan: letters === 0 ? (seen?.any ?? false) : letters < REAL_TEXT && covered > 0.5,
  }
}

/** A page whose words were read by OCR, in the same form. */
export function contentFromOcr(
  { width, height, scale, words }: { width: number; height: number; scale: number; words: OcrWord[] },
  size?: { width: number; height: number },
): PageContent {
  const lineSizes = heightsOfLines(words)
  return {
    width: size?.width ?? width / scale,
    height: size?.height ?? height / scale,
    pieces: words.map((word, i) => ({
      text: word.text,
      x0: word.x / scale,
      x1: (word.x + word.width) / scale,
      y: (word.y + word.height) / scale,
      size: lineSizes[i] / scale,
    })),
    rules: [],
    pictures: [],
    aside: [],
    scan: false,
    broken: false,
    read: true,
  }
}

/** The box of a word is lower when it has no tall letter, so the size comes from the whole line. */
function heightsOfLines(words: OcrWord[]): number[] {
  return words.map((word) => {
    const middle = word.y + word.height / 2
    const near = words.filter(
      (other) =>
        other.y < middle &&
        other.y + other.height > middle &&
        Math.abs(other.x - word.x) < Math.max(400, word.width * 4),
    )
    const heights = near.map((other) => other.height).sort((a, b) => a - b)
    return heights[Math.floor(heights.length * 0.6)] ?? word.height
  })
}
