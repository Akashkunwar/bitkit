/**
 * Writes TIFF files, one page or many, for printers, offices and courts.
 * Colour and grey pages are packed with LZW, which every reader knows. Black
 * and white pages use fax Group 4, the usual kind for filings.
 */
import { packG4 } from './faxG4'

export type TiffInk = 'colour' | 'grey' | 'black'

export type TiffPage = {
  width: number
  height: number
  /** Dots to an inch, so that the page prints at its real size. */
  dpi: number
  ink: TiffInk
  data: Uint8Array<ArrayBuffer>
}

const CLEAR = 256
const STOP = 257

/** LZW the way TIFF 6.0 wants it: high bit first, and codes that grow one entry early. */
export function packLzw(input: Uint8Array): Uint8Array<ArrayBuffer> {
  let out = new Uint8Array(Math.max(1024, input.length >> 1))
  let at = 0
  let held = 0
  let count = 0
  let size = 9
  const put = (code: number) => {
    held = (held << size) | code
    count += size
    while (count >= 8) {
      if (at === out.length) {
        const wider = new Uint8Array(out.length * 2)
        wider.set(out)
        out = wider
      }
      count -= 8
      out[at] = (held >> count) & 255
      at += 1
    }
    held &= (1 << count) - 1
  }
  // For each known string, a slot found from its last letter and the string before it.
  const SLOTS = 1 << 14
  const keys = new Int32Array(SLOTS).fill(-1)
  const codes = new Uint16Array(SLOTS)
  let next = 258
  const clear = () => {
    put(CLEAR)
    keys.fill(-1)
    next = 258
    size = 9
  }
  clear()
  let before = -1
  for (const byte of input) {
    if (before < 0) {
      before = byte
      continue
    }
    const key = (before << 8) | byte
    let slot = (key * 40503) & (SLOTS - 1)
    while (keys[slot] !== -1 && keys[slot] !== key) slot = (slot + 1) & (SLOTS - 1)
    if (keys[slot] === key) {
      before = codes[slot]
      continue
    }
    put(before)
    keys[slot] = key
    codes[slot] = next
    next += 1
    if (next === 4095) clear()
    else if (next === 1 << size) size += 1
    before = byte
  }
  if (before >= 0) {
    put(before)
    next += 1
    if (next === 1 << size && size < 12) size += 1
  }
  put(STOP)
  if (count) {
    size = 8 - count
    put(0)
  }
  return out.slice(0, at)
}

/** How dark a dot looks, 0 to 255, on white paper. */
function shade(rgba: ArrayLike<number>, i: number): number {
  const alpha = rgba[i + 3] / 255
  return (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) * alpha + 255 * (1 - alpha)
}

/** Below this shade a dot becomes black. A little above the middle keeps thin letters whole. */
const BLACK_BELOW = 150

/** Packs one drawn page. `rgba` is what a canvas gives. */
export function tiffPage(rgba: ArrayLike<number>, width: number, height: number, dpi: number, ink: TiffInk): TiffPage {
  if (ink === 'black') {
    const dots = new Uint8Array(width * height)
    for (let p = 0; p < dots.length; p += 1) dots[p] = shade(rgba, p * 4) < BLACK_BELOW ? 1 : 0
    return { width, height, dpi, ink, data: packG4(dots, width, height) }
  }
  const parts = ink === 'grey' ? 1 : 3
  const raw = new Uint8Array(width * height * parts)
  // Each dot is written as its difference from the one before it, which packs much better.
  const last = [0, 0, 0]
  for (let y = 0, i = 0, o = 0; y < height; y += 1) {
    last.fill(0)
    for (let x = 0; x < width; x += 1, i += 4) {
      const alpha = rgba[i + 3]
      for (let c = 0; c < parts; c += 1, o += 1) {
        const value =
          parts === 1
            ? Math.round(shade(rgba, i))
            : alpha === 255
              ? rgba[i + c]
              : Math.round((rgba[i + c] * alpha) / 255 + 255 - alpha)
        raw[o] = value - last[c]
        last[c] = value
      }
    }
  }
  return { width, height, dpi, ink, data: packLzw(raw) }
}

const [SHORT, LONG, RATIO] = [3, 4, 5]

/** Puts the pages into one file, in this order. Gives its parts, for a Blob or File. */
export function writeTiff(pages: readonly TiffPage[]): Uint8Array<ArrayBuffer>[] {
  if (!pages.length) throw new Error('No pages to write.')
  const parts: Uint8Array<ArrayBuffer>[] = [Uint8Array.of(0x49, 0x49, 42, 0, 8, 0, 0, 0)]
  let at = 8
  pages.forEach((page, index) => {
    const { width, height, ink, data } = page
    const colours = ink === 'colour' ? 3 : 1
    // Name, kind, and one number or a list of numbers kept behind the table.
    const tags: [number, number, number[]][] = [
      [254, LONG, [pages.length > 1 ? 2 : 0]],
      [256, LONG, [width]],
      [257, LONG, [height]],
      [258, SHORT, ink === 'black' ? [1] : Array.from({ length: colours }, () => 8)],
      [259, SHORT, [ink === 'black' ? 4 : 5]],
      [262, SHORT, [ink === 'black' ? 0 : ink === 'grey' ? 1 : 2]],
      [273, LONG, [0]],
      [277, SHORT, [colours]],
      [278, LONG, [height]],
      [279, LONG, [data.length]],
      [282, RATIO, [Math.round(page.dpi * 100), 100]],
      [283, RATIO, [Math.round(page.dpi * 100), 100]],
      [296, SHORT, [2]],
      ...(pages.length > 1 ? [[297, SHORT, [index, pages.length]] as [number, number, number[]]] : []),
      ...(ink === 'black' ? [] : [[317, SHORT, [2]] as [number, number, number[]]]),
    ]
    const tableSize = 2 + tags.length * 12 + 4
    const bytesOf = (kind: number, values: number[]) => values.length * (kind === SHORT ? 2 : 4)
    const extra = tags.reduce(
      (sum, [, kind, values]) => sum + (bytesOf(kind, values) > 4 ? bytesOf(kind, values) : 0),
      0,
    )
    const head = new Uint8Array(tableSize + extra)
    const view = new DataView(head.buffer)
    let spare = tableSize
    const dataAt = at + head.length
    const padded = data.length + (data.length & 1)
    view.setUint16(0, tags.length, true)
    tags.forEach(([name, kind, values], i) => {
      const place = 2 + i * 12
      view.setUint16(place, name, true)
      view.setUint16(place + 2, kind, true)
      view.setUint32(place + 4, kind === RATIO ? 1 : values.length, true)
      const size = bytesOf(kind, values)
      let to = place + 8
      if (size > 4) {
        view.setUint32(place + 8, at + spare, true)
        to = spare
        spare += size
      }
      for (const value of name === 273 ? [dataAt] : values) {
        if (kind === SHORT) view.setUint16(to, value, true)
        else view.setUint32(to, value, true)
        to += kind === SHORT ? 2 : 4
      }
    })
    const end = dataAt + padded
    view.setUint32(tableSize - 4, index + 1 < pages.length ? end : 0, true)
    parts.push(head, data)
    if (data.length & 1) parts.push(new Uint8Array(1))
    at = end
  })
  return parts
}
