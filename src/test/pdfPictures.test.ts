import { describe, expect, it } from 'vitest'
import { packG4 } from '../lib/faxG4'
import { packLzw, tiffPage, writeTiff } from '../lib/tiffWrite'
import { longScale, stackSvg } from '../lib/pdfPictures'
import { pathText, short, svgFile, times } from '../lib/pdfSvg'
import { difference, TOO_DIFFERENT } from '../lib/pdfSvgCheck'
import { pageFileName } from '../lib/pdfRaster'

/** Reads TIFF's LZW, to see that what was packed comes out again. */
function unpackLzw(data: Uint8Array): number[] {
  const out: number[] = []
  let table: number[][] = []
  let [size, held, count] = [9, 0, 0]
  let before: number[] | null = null
  const clear = () => {
    table = Array.from({ length: 258 }, (_, i) => [i])
    size = 9
    before = null
  }
  clear()
  for (const byte of data) {
    held = (held << 8) | byte
    count += 8
    if (count < size) continue
    count -= size
    const code = held >> count
    held &= (1 << count) - 1
    if (code === 257) break
    if (code === 256) {
      clear()
      continue
    }
    const now: number[] = table[code] ?? [...before!, before![0]]
    out.push(...now)
    if (before) table.push([...before, now[0]])
    before = now
    // The width grows one entry early in TIFF.
    if (table.length === (1 << size) - 1 && size < 12) size += 1
  }
  return out
}

describe('TIFF', () => {
  it('packs so that every dot comes back, also past the largest table', () => {
    const plain = new Uint8Array(40_000).map((_, i) => (i * i * 7919) >> 5)
    expect(unpackLzw(packLzw(plain))).toEqual([...plain])
    const same = new Uint8Array(9000).fill(7)
    expect(unpackLzw(packLzw(same))).toEqual([...same])
    expect(packLzw(same).length).toBeLessThan(300)
  })

  it('writes the bytes of the fax standard for black and white', () => {
    // An all-white row is one V0 bit for each row, then the end mark 000000000001 twice.
    expect([...packG4(new Uint8Array(16), 8, 2)]).toEqual([0b11000000, 0b00000100, 0b00000000, 0b01000000])
    // One black row of 8: horizontal mode 001, white 0 is 00110101, black 8 is 000101, then the end mark.
    expect([...packG4(new Uint8Array(8).fill(1), 8, 1)].slice(0, 3)).toEqual([0b00100110, 0b10100010, 0b10000000])
  })

  it('puts several pages in one file, each with its size, print size and kind', async () => {
    const rgba = new Uint8ClampedArray(4 * 3 * 4).fill(255)
    const pages = [tiffPage(rgba, 4, 3, 300, 'colour'), tiffPage(rgba, 3, 4, 150, 'black')]
    const parts = writeTiff(pages)
    const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
    let to = 0
    for (const part of parts) {
      bytes.set(part, to)
      to += part.length
    }
    const view = new DataView(bytes.buffer)
    expect([view.getUint16(0, true), view.getUint16(2, true)]).toEqual([0x4949, 42])
    const found: Record<number, number>[] = []
    for (let at = view.getUint32(4, true); at;) {
      const count = view.getUint16(at, true)
      const tags: Record<number, number> = {}
      for (let i = 0; i < count; i += 1) {
        const e = at + 2 + i * 12
        const [tag, kind] = [view.getUint16(e, true), view.getUint16(e + 2, true)]
        tags[tag] =
          kind === 5
            ? view.getUint32(view.getUint32(e + 8, true), true)
            : kind === 3
              ? view.getUint16(e + 8, true)
              : view.getUint32(e + 8, true)
      }
      found.push(tags)
      at = view.getUint32(at + 2 + count * 12, true)
    }
    expect(found).toHaveLength(2)
    expect(found[0]).toMatchObject({ 256: 4, 257: 3, 259: 5 })
    expect(found[1]).toMatchObject({ 256: 3, 257: 4, 259: 4, 262: 0 })
    expect(pageFileName('deed', 2, 12, 'tiff')).toBe('deed-page-02.tif')
  })
})

describe('one long picture', () => {
  const sizes = Array.from({ length: 10 }, () => ({ width: 595, height: 842 }))
  const all = () => 1

  it('keeps the sharpness that was asked for when there is room', () => {
    expect(longScale(sizes.slice(0, 2), 150, 'png', 1e9, all)).toBeCloseTo(150 / 72)
  })

  it('is drawn smaller when the file or the browser cannot hold it', () => {
    const webp = longScale(sizes, 150, 'webp', 1e9, all)
    expect(webp * 8420).toBeLessThanOrEqual(16_383)
    const dots = longScale(sizes, 300, 'png', 40_000_000, all)
    expect(dots * 595 * dots * 8420).toBeLessThanOrEqual(40_000_001)
    const small = longScale(sizes, 150, 'png', 1e9, (w, h) => (h > 9000 ? 0.5 : 1))
    expect(small * 8420).toBeLessThanOrEqual(9000)
    expect(small * 8420).toBeGreaterThan(7000)
  })

  it('stacks drawings, each in the middle and under the one before', () => {
    const page = (w: number, h: number) => ({ text: svgFile(w, h, '<path/>'), size: { width: w, height: h } })
    const doc = new DOMParser().parseFromString(stackSvg([page(100, 50), page(60, 80)]), 'image/svg+xml')
    expect(doc.querySelector('parsererror')).toBeNull()
    expect(doc.documentElement.getAttribute('viewBox')).toBe('0 0 100 130')
    const inner = [...doc.documentElement.children]
    expect(inner.map((el) => [el.getAttribute('x'), el.getAttribute('y')])).toEqual([
      ['0', '0'],
      ['20', '50'],
    ])
  })
})

describe('SVG from a page', () => {
  it('writes the packed paths of pdf.js, moved to where they belong', () => {
    const flip = [2, 0, 0, -2, 0, 100]
    expect(pathText([0, 1, 1, 1, 10, 1, 2, 1, 2, 3, 4, 5, 6, 4], flip)).toBe('M2 98L20 98C2 96 6 92 10 88Z')
    expect(times([2, 0, 0, 2, 5, 5], [1, 0, 0, 1, 10, 0])).toEqual([2, 0, 0, 2, 25, 5])
    expect([short(1.5), short(-0.0001), short(100), short(NaN)]).toEqual(['1.5', '0', '100', '0'])
  })

  it('counts places that are clearly different, not edges', () => {
    const white = new Uint8Array(400).fill(255)
    const close = white.map((v) => v - 20)
    expect(difference(white, close)).toBe(0)
    const gone = white.slice()
    gone.fill(0, 0, 8)
    expect(difference(white, gone)).toBeGreaterThan(TOO_DIFFERENT)
  })
})
