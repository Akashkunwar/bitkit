/**
 * Draws the link preview pictures at the end of a build. The layout is in
 * src/prerender/shareCard.tsx; this turns it into small PNG files.
 *
 * Finished pictures are kept in node_modules/.cache, so a second build only
 * draws the ones that changed.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { deflateSync, inflateSync } from 'node:zlib'
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import * as hb from 'harfbuzzjs'

type Weight = 400 | 700
type Pen = (text: string, weight: Weight) => { d: string; width: number }

export type ShareCard = { file: string; svg: (pen: Pen) => string }

const require = createRequire(import.meta.url)

/** A .woff file is a font with each of its tables squeezed. This puts them back, as the renderer reads them. */
export function unpackWoff(woff: Buffer): Buffer {
  if (woff.toString('latin1', 0, 4) !== 'wOFF') throw new Error('Not a WOFF font.')
  const count = woff.readUInt16BE(12)
  const head = Buffer.alloc(12 + count * 16)
  woff.copy(head, 0, 4, 8)
  const power = Math.floor(Math.log2(count))
  head.writeUInt16BE(count, 4)
  head.writeUInt16BE(16 * 2 ** power, 6)
  head.writeUInt16BE(power, 8)
  head.writeUInt16BE((count - 2 ** power) * 16, 10)
  const tables: Buffer[] = []
  let at = head.length
  for (let i = 0; i < count; i += 1) {
    const entry = 44 + i * 20
    const start = woff.readUInt32BE(entry + 4)
    const packed = woff.readUInt32BE(entry + 8)
    const size = woff.readUInt32BE(entry + 12)
    const bytes = woff.subarray(start, start + packed)
    const table = Buffer.alloc(Math.ceil(size / 4) * 4)
    ;(packed < size ? inflateSync(bytes) : bytes).copy(table)
    const row = 12 + i * 16
    woff.copy(head, row, entry, entry + 4)
    woff.copy(head, row + 4, entry + 16, entry + 20)
    head.writeUInt32BE(at, row + 8)
    head.writeUInt32BE(size, row + 12)
    tables.push(table)
    at += table.length
  }
  return Buffer.concat([head, ...tables])
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  let crc = 0xffffffff
  for (const byte of body) crc = CRC[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4)
  return out
}

/** A PNG with a table of at most 256 colours: a third of the size of full colour for a flat drawing. */
export function encodePng(rgba: Uint8Array, width: number, height: number): Buffer {
  for (let drop = 0; ; drop += 1) {
    const palette = new Map<number, number>()
    const rows = Buffer.alloc(height * (width + 1))
    let fits = true
    for (let i = 0; i < width * height && fits; i += 1) {
      const step = (value: number) => Math.min(255, Math.round(value / 2 ** drop) * 2 ** drop)
      const colour = (step(rgba[i * 4]) << 16) | (step(rgba[i * 4 + 1]) << 8) | step(rgba[i * 4 + 2])
      let index = palette.get(colour)
      if (index === undefined) {
        index = palette.size
        palette.set(colour, index)
        fits = palette.size <= 256
      }
      rows[Math.floor(i / width) * (width + 1) + 1 + (i % width)] = index
    }
    if (!fits) continue
    const header = Buffer.alloc(13)
    header.writeUInt32BE(width, 0)
    header.writeUInt32BE(height, 4)
    header[8] = 8
    header[9] = 3
    const colours = Buffer.from([...palette.keys()].flatMap((c) => [c >> 16, (c >> 8) & 255, c & 255]))
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('PLTE', colours),
      chunk('IDAT', deflateSync(rows, { level: 9 })),
      chunk('IEND', Buffer.alloc(0)),
    ])
  }
}

function openFont(script: 'latin' | 'devanagari', weight: Weight): hb.Font {
  const file = require.resolve(`@fontsource/noto-sans/files/noto-sans-${script}-${weight}-normal.woff`)
  return new hb.Font(new hb.Face(new hb.Blob(new Uint8Array(unpackWoff(readFileSync(file))).buffer)))
}

/** Shapes text with the right font for each script and returns its outline. See Pen in shareCard.tsx. */
export function makePen(): Pen {
  const fonts = new Map<string, hb.Font>()
  const done = new Map<string, ReturnType<Pen>>()
  return (text, weight) => {
    const key = `${weight} ${text}`
    const found = done.get(key)
    if (found) return found
    let d = ''
    let width = 0
    for (const part of text.match(/[\u0900-\u097f\u200c\u200d]+|[^\u0900-\u097f\u200c\u200d]+/g) ?? []) {
      const name = /[\u0900-\u097f]/.test(part) ? 'devanagari' : 'latin'
      const font = fonts.get(name + weight) ?? openFont(name, weight)
      fonts.set(name + weight, font)
      const buffer = new hb.Buffer()
      buffer.addText(part)
      buffer.guessSegmentProperties()
      hb.shape(font, buffer)
      const places = buffer.getGlyphPositions()
      buffer.getGlyphInfos().forEach(({ codepoint: glyph }, index) => {
        if (glyph === 0) throw new Error(`The share image font has no letter for part of "${text}".`)
        const { xAdvance, xOffset, yOffset } = places[index]
        d += move(font.glyphToPath(glyph), width + xOffset, yOffset)
        width += xAdvance
      })
    }
    const outline = { d, width }
    done.set(key, outline)
    return outline
  }
}

/** Shifts path data written in absolute pairs of numbers. */
function move(d: string, x: number, y: number): string {
  let across = false
  return d.replace(/-?[\d.]+/g, (value) => {
    across = !across
    return String(Number(value) + (across ? x : y))
  })
}

let ready: Promise<void> | null = null

export async function loadRenderer(): Promise<(svg: string) => Buffer> {
  ready ??= initWasm(readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm')))
  await ready
  return (svg) => {
    const image = new Resvg(svg).render()
    const png = encodePng(image.pixels, image.width, image.height)
    image.free()
    return png
  }
}

export async function writeShareImages(cards: ShareCard[], dir: string, cacheDir: string): Promise<number> {
  const draw = await loadRenderer()
  const pen = makePen()
  mkdirSync(cacheDir, { recursive: true })
  let drawn = 0
  for (const card of cards) {
    const svg = card.svg(pen)
    const kept = join(cacheDir, `${createHash('sha256').update(svg).digest('hex').slice(0, 32)}.png`)
    if (!existsSync(kept)) {
      writeFileSync(kept, draw(svg))
      drawn += 1
    }
    const file = join(dir, card.file)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, readFileSync(kept))
  }
  return drawn
}
