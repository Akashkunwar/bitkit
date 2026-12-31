/**
 * Reads the letter shapes out of a font file, and writes new font files made
 * of chosen shapes.
 *
 * Shapes are lists of outline points in thousandths of the letter size, y up,
 * whatever unit the source font used. That one form is used for drawing on
 * screen, for the PDF, and for shapes traced from the visitor's own fonts.
 */
import { pumpBytes } from '../byteStream'

export type OutlinePoint = { x: number; y: number; on: boolean }
export type Outline = OutlinePoint[][]

/** Glyph units per letter size in everything this file hands out. */
export const EM = 1000

const pad4 = (length: number) => (length + 3) & ~3

/** A WOFF file as the plain TrueType file inside it. */
export async function unpackWoff(woff: Uint8Array): Promise<Uint8Array> {
  const view = new DataView(woff.buffer, woff.byteOffset, woff.byteLength)
  if (woff.length < 44 || view.getUint32(0) !== 0x774f4646) throw new Error('That is not a WOFF font.')
  const count = view.getUint16(12)
  const tables = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const at = 44 + i * 20
      const packed = view.getUint32(at + 8)
      const size = view.getUint32(at + 12)
      const data = woff.subarray(view.getUint32(at + 4), view.getUint32(at + 4) + packed)
      return {
        tag: view.getUint32(at),
        sum: view.getUint32(at + 16),
        data: packed < size ? await pumpBytes(data, new DecompressionStream('deflate')) : data,
      }
    }),
  )
  return joinTables(view.getUint32(4), tables)
}

type Table = { tag: number; sum: number; data: Uint8Array }

function joinTables(flavour: number, tables: Table[]): Uint8Array {
  const sorted = [...tables].sort((a, b) => a.tag - b.tag)
  const head = 12 + sorted.length * 16
  const out = new Uint8Array(sorted.reduce((sum, table) => sum + pad4(table.data.length), head))
  const view = new DataView(out.buffer)
  const power = Math.floor(Math.log2(sorted.length))
  view.setUint32(0, flavour)
  view.setUint16(4, sorted.length)
  view.setUint16(6, 16 << power)
  view.setUint16(8, power)
  view.setUint16(10, sorted.length * 16 - (16 << power))
  let at = head
  sorted.forEach(({ tag, sum, data }, i) => {
    const row = 12 + i * 16
    view.setUint32(row, tag)
    view.setUint32(row + 4, sum)
    view.setUint32(row + 8, at)
    view.setUint32(row + 12, data.length)
    out.set(data, at)
    at += pad4(data.length)
  })
  return out
}

const tagOf = (text: string) => [...text].reduce((sum, ch) => sum * 256 + ch.charCodeAt(0), 0)

/** Reads single letter shapes from a TrueType file. */
export function outlineReader(font: Uint8Array): (gid: number) => Outline {
  const view = new DataView(font.buffer, font.byteOffset, font.byteLength)
  const offsets = new Map<number, number>()
  for (let i = 0; i < view.getUint16(4); i += 1) {
    offsets.set(view.getUint32(12 + i * 16), view.getUint32(12 + i * 16 + 8))
  }
  const table = (tag: string) => {
    const at = offsets.get(tagOf(tag))
    if (at === undefined) throw new Error(`The font has no ${tag} table.`)
    return at
  }
  const head = table('head')
  const loca = table('loca')
  const glyf = table('glyf')
  const count = view.getUint16(table('maxp') + 4)
  const scale = EM / view.getUint16(head + 18)
  const long = view.getInt16(head + 50) === 1
  const startOf = (gid: number) => (long ? view.getUint32(loca + gid * 4) : view.getUint16(loca + gid * 2) * 2)

  const read = (gid: number, depth: number): Outline => {
    if (gid >= count || depth > 6) return []
    const from = startOf(gid)
    if (startOf(gid + 1) <= from) return []
    let at = glyf + from
    const contours = view.getInt16(at)
    at += 10
    return contours >= 0 ? readSimple(at, contours) : readComposite(at, depth)
  }

  const readSimple = (start: number, contours: number): Outline => {
    let at = start
    const ends = Array.from({ length: contours }, (_, i) => view.getUint16(at + i * 2))
    at += contours * 2
    at += 2 + view.getUint16(at)
    const total = contours ? ends[contours - 1] + 1 : 0
    const flags: number[] = []
    while (flags.length < total) {
      const flag = view.getUint8(at++)
      flags.push(flag)
      if (flag & 8) for (let n = view.getUint8(at++); n > 0; n -= 1) flags.push(flag)
    }
    const axis = (short: number, same: number) => {
      let value = 0
      return flags.map((flag) => {
        if (flag & short) value += flag & same ? view.getUint8(at++) : -view.getUint8(at++)
        else if (!(flag & same)) {
          value += view.getInt16(at)
          at += 2
        }
        return value * scale
      })
    }
    const xs = axis(2, 16)
    const ys = axis(4, 32)
    return ends.map((end, i) => {
      const first = i ? ends[i - 1] + 1 : 0
      return Array.from({ length: Math.max(0, end - first + 1) }, (_, n) => ({
        x: xs[first + n],
        y: ys[first + n],
        on: Boolean(flags[first + n] & 1),
      }))
    })
  }

  const readComposite = (start: number, depth: number): Outline => {
    const out: Outline = []
    let at = start
    for (let more = true; more;) {
      const flags = view.getUint16(at)
      const gid = view.getUint16(at + 2)
      at += 4
      const words = Boolean(flags & 1)
      const next = () => {
        const value = words ? view.getInt16(at) : view.getInt8(at)
        at += words ? 2 : 1
        return value
      }
      const [dx, dy] = [next(), next()]
      const ratio = () => {
        const value = view.getInt16(at) / 16384
        at += 2
        return value
      }
      let [a, b, c, d] = [1, 0, 0, 1]
      if (flags & 8) a = d = ratio()
      else if (flags & 0x40) [a, d] = [ratio(), ratio()]
      else if (flags & 0x80) [a, b, c, d] = [ratio(), ratio(), ratio(), ratio()]
      const offset = flags & 2 ? { x: dx * scale, y: dy * scale } : { x: 0, y: 0 }
      for (const contour of read(gid, depth + 1)) {
        out.push(contour.map((p) => ({ x: a * p.x + c * p.y + offset.x, y: b * p.x + d * p.y + offset.y, on: p.on })))
      }
      more = Boolean(flags & 0x20)
    }
    return out
  }

  const known = new Map<number, Outline>()
  return (gid) => {
    let outline = known.get(gid)
    if (!outline) known.set(gid, (outline = read(gid, 0)))
    return outline
  }
}

const show = (value: number) => String(Math.round(value * 100) / 100)

/** A shape as SVG path data, y down, with its corner moved to x, y. */
export function outlineToPath(outline: Outline, x = 0, y = 0): string {
  const at = (p: { x: number; y: number }) => `${show(x + p.x)} ${show(y - p.y)}`
  const middle = (a: OutlinePoint, b: OutlinePoint) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: true })
  let path = ''
  for (const contour of outline) {
    if (contour.length < 2) continue
    const firstOn = contour.findIndex((p) => p.on)
    // A curve may have no point of its own on the line. Then it starts halfway between two of the others.
    const points =
      firstOn < 0
        ? [middle(contour[contour.length - 1], contour[0]), ...contour]
        : [...contour.slice(firstOn), ...contour.slice(0, firstOn)]
    path += `M${at(points[0])}`
    for (let i = 1; i <= points.length; i += 1) {
      const point = points[i % points.length]
      if (point.on) {
        if (i < points.length) path += `L${at(point)}`
        continue
      }
      const next = points[(i + 1) % points.length]
      path += `Q${at(point)} ${at(next.on ? next : middle(point, next))}`
      if (next.on) i += 1
    }
    path += 'Z'
  }
  return path
}

type Box = { minX: number; minY: number; maxX: number; maxY: number }

function boxOf(outline: Outline, x = 0, y = 0): Box | null {
  let box: Box | null = null
  for (const contour of outline) {
    for (const p of contour) {
      const [px, py] = [Math.round(p.x) + x, Math.round(p.y) + y]
      if (!box) box = { minX: px, minY: py, maxX: px, maxY: py }
      else {
        box.minX = Math.min(box.minX, px)
        box.minY = Math.min(box.minY, py)
        box.maxX = Math.max(box.maxX, px)
        box.maxY = Math.max(box.maxY, py)
      }
    }
  }
  return box
}

function joinBoxes(boxes: (Box | null)[]): Box | null {
  const real = boxes.filter((box): box is Box => box !== null)
  if (!real.length) return null
  return {
    minX: Math.min(...real.map((box) => box.minX)),
    minY: Math.min(...real.map((box) => box.minY)),
    maxX: Math.max(...real.map((box) => box.maxX)),
    maxY: Math.max(...real.map((box) => box.maxY)),
  }
}

/** Grows as it is written to. Numbers are big-endian, as fonts want them. */
class Bytes {
  private data = new Uint8Array(1024)
  private view = new DataView(this.data.buffer)
  length = 0

  private room(size: number) {
    if (this.length + size <= this.data.length) return
    const bigger = new Uint8Array(Math.max(this.data.length * 2, this.length + size))
    bigger.set(this.data.subarray(0, this.length))
    this.data = bigger
    this.view = new DataView(bigger.buffer)
  }
  u8(value: number) {
    this.room(1)
    this.view.setUint8(this.length, value)
    this.length += 1
  }
  u16(...values: number[]) {
    this.room(values.length * 2)
    // Negative numbers wrap to the same bits a signed write would give.
    for (const value of values) {
      this.view.setUint16(this.length, value & 0xffff)
      this.length += 2
    }
  }
  u32(value: number) {
    this.room(4)
    this.view.setUint32(this.length, value)
    this.length += 4
  }
  pad() {
    while (this.length % 4) this.u8(0)
  }
  done(): Uint8Array {
    return this.data.slice(0, this.length)
  }
}

function writeSimple(out: Bytes, outline: Outline, box: Box): void {
  out.u16(outline.length, box.minX, box.minY, box.maxX, box.maxY)
  let end = -1
  for (const contour of outline) out.u16((end += contour.length))
  out.u16(0)
  const points = outline.flat().map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), on: p.on }))
  const steps = points.map((p, i) => ({ x: p.x - (points[i - 1]?.x ?? 0), y: p.y - (points[i - 1]?.y ?? 0) }))
  const small = (step: number) => step !== 0 && Math.abs(step) < 256
  points.forEach((p, i) => {
    const { x, y } = steps[i]
    let flag = p.on ? 1 : 0
    if (small(x)) flag |= x > 0 ? 2 | 16 : 2
    else if (!x) flag |= 16
    if (small(y)) flag |= y > 0 ? 4 | 32 : 4
    else if (!y) flag |= 32
    out.u8(flag)
  })
  for (const axis of ['x', 'y'] as const) {
    for (const step of steps) {
      if (small(step[axis])) out.u8(Math.abs(step[axis]))
      else if (step[axis]) out.u16(step[axis])
    }
  }
}

/** A shape in the new font: other shapes put together. `id` says which shapes are the same one. */
export type FontPart = { id: string; outline: Outline; x: number; y: number }
export type FontGlyph = { advance: number; parts: FontPart[] }
export type FontMetrics = { ascent: number; descent: number; bold: boolean }

/** The sum of a table's 32-bit words, which the font format asks for. */
const checksum = (data: Uint8Array): number => {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let sum = 0
  for (let i = 0; i + 3 < data.length; i += 4) sum = (sum + view.getUint32(i)) >>> 0
  return sum
}

/**
 * A TrueType file with one glyph per entry, numbered from 1 in the given order.
 *
 * It holds only what a PDF reader looks at: shapes, widths and sizes. A shape
 * used by several glyphs is stored once, and the glyphs point at it.
 */
export function writeTrueType(glyphs: FontGlyph[], metrics: FontMetrics): Uint8Array {
  const shared = new Map<string, { gid: number; outline: Outline; box: Box | null }>()
  const extra: { gid: number; outline: Outline; box: Box | null }[] = []
  const place = (part: FontPart) => {
    let entry = shared.get(part.id)
    if (!entry) {
      entry = { gid: glyphs.length + 1 + extra.length, outline: part.outline, box: boxOf(part.outline) }
      shared.set(part.id, entry)
      extra.push(entry)
    }
    return entry
  }

  const glyf = new Bytes()
  const loca = new Bytes()
  const hmtx = new Bytes()
  const font: Box = { minX: 0, minY: 0, maxX: 0, maxY: 0 }
  let [maxPoints, maxContours, maxPartPoints, maxPartContours, maxParts, maxAdvance] = [0, 0, 0, 0, 0, 0]

  const finish = (advance: number, box: Box | null) => {
    glyf.pad()
    const width = Math.max(0, Math.round(advance))
    maxAdvance = Math.max(maxAdvance, width)
    hmtx.u16(width, box?.minX ?? 0)
    if (!box) return
    font.minX = Math.min(font.minX, box.minX)
    font.minY = Math.min(font.minY, box.minY)
    font.maxX = Math.max(font.maxX, box.maxX)
    font.maxY = Math.max(font.maxY, box.maxY)
  }

  // Glyph 0 is what a reader shows for a code it does not know. Nothing uses it.
  loca.u32(0)
  finish(0, null)

  for (const glyph of glyphs) {
    loca.u32(glyf.length)
    const parts = glyph.parts
      .filter((part) => part.outline.some((contour) => contour.length))
      .map((part) => ({ ...place(part), x: Math.round(part.x), y: Math.round(part.y) }))
    const box = joinBoxes(parts.map((part) => boxOf(part.outline, part.x, part.y)))
    if (box) {
      glyf.u16(-1, box.minX, box.minY, box.maxX, box.maxY)
      parts.forEach((part, i) => {
        // Offsets are words, they are offsets, and maybe another part follows.
        glyf.u16(1 | 2 | (i < parts.length - 1 ? 0x20 : 0), part.gid, part.x, part.y)
      })
      maxParts = Math.max(maxParts, parts.length)
      maxPartPoints = Math.max(
        maxPartPoints,
        parts.reduce((sum, part) => sum + part.outline.flat().length, 0),
      )
      maxPartContours = Math.max(
        maxPartContours,
        parts.reduce((sum, part) => sum + part.outline.length, 0),
      )
    }
    finish(glyph.advance, box)
  }
  for (const { outline, box } of extra) {
    loca.u32(glyf.length)
    const contours = outline.filter((contour) => contour.length)
    if (box) writeSimple(glyf, contours, box)
    maxPoints = Math.max(maxPoints, contours.flat().length)
    maxContours = Math.max(maxContours, contours.length)
    finish(0, box)
  }
  loca.u32(glyf.length)
  const count = glyphs.length + extra.length + 1
  if (count > 0xffff) throw new Error('There are too many different letters for one font.')

  const head = new Bytes()
  head.u32(0x00010000)
  head.u32(0x00010000)
  head.u32(0)
  head.u32(0x5f0f3cf5)
  head.u16(3, EM)
  for (let i = 0; i < 4; i += 1) head.u32(0)
  head.u16(font.minX, font.minY, font.maxX, font.maxY, metrics.bold ? 1 : 0, 8, 2, 1, 0)

  const hhea = new Bytes()
  hhea.u32(0x00010000)
  hhea.u16(metrics.ascent, metrics.descent, 0, maxAdvance, font.minX, 0, font.maxX, 1, 0, 0, 0, 0, 0, 0, 0, count)

  const maxp = new Bytes()
  maxp.u32(0x00010000)
  maxp.u16(count, maxPoints, maxContours, maxPartPoints, maxPartContours, 2, 0, 0, 0, 0, 0, 0, maxParts, 1)

  const tables = Object.entries({ glyf, head, hhea, hmtx, loca, maxp }).map(([tag, bytes]) => {
    bytes.pad()
    const data = bytes.done()
    return { tag: tagOf(tag), sum: checksum(data), data }
  })
  const file = joinTables(0x00010000, tables)
  const headAt = new DataView(file.buffer).getUint32(12 + 16 * 1 + 8)
  new DataView(file.buffer).setUint32(headAt + 8, (0xb1b0afba - checksum(file)) >>> 0)
  return file
}
