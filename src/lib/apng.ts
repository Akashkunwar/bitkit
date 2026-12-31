/** Reads and writes animated PNG files. No canvas, so it runs in a worker. */
import type { AnimatedParts, AnimatedPart } from './animParts'
import { pumpBytes } from './byteStream'
import { crc32 } from './zip'

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]

function chunk(type: string, ...parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(length + 12)
  const view = new DataView(out.buffer)
  view.setUint32(0, length)
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i)
  let at = 8
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  view.setUint32(at, crc32(out.subarray(4, at)))
  return out
}

const u32 = (...values: number[]): Uint8Array => {
  const out = new Uint8Array(values.length * 4)
  const view = new DataView(out.buffer)
  values.forEach((value, i) => view.setUint32(i * 4, value))
  return out
}

/** The rows of a picture, each with the filter that leaves the smallest numbers. */
export function filterRows(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const row = width * 4
  const out = new Uint8Array((row + 1) * height)
  const tries = Array.from({ length: 5 }, () => new Uint8Array(row))
  for (let y = 0; y < height; y += 1) {
    const from = y * row
    const sums = [0, 0, 0, 0, 0]
    for (let x = 0; x < row; x += 1) {
      const now = rgba[from + x]
      const left = x >= 4 ? rgba[from + x - 4] : 0
      const up = y ? rgba[from + x - row] : 0
      const corner = y && x >= 4 ? rgba[from + x - row - 4] : 0
      const guess = left + up - corner
      const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)]
      const paeth = a <= b && a <= c ? left : b <= c ? up : corner
      const kinds = [now, now - left, now - up, now - ((left + up) >> 1), now - paeth]
      for (let k = 0; k < 5; k += 1) {
        const byte = kinds[k] & 255
        tries[k][x] = byte
        sums[k] += byte < 128 ? byte : 256 - byte
      }
    }
    const best = sums.indexOf(Math.min(...sums))
    out[y * (row + 1)] = best
    out.set(tries[best], y * (row + 1) + 1)
  }
  return out
}

/** Wider than this many milliseconds, a frame counts in hundredths. */
const LONGEST_MS = 65535

export type ApngFrame = {
  left: number
  top: number
  width: number
  height: number
  rgba: Uint8ClampedArray
  ms: number
  /** Lay it over the last frame. Otherwise it takes the place of what was there. */
  over: boolean
}

export class ApngWriter {
  private readonly parts: Uint8Array[] = []
  private readonly width: number
  private readonly height: number
  private readonly plays: number
  private order = 0
  private frames = 0

  constructor(width: number, height: number, plays: number) {
    this.width = width
    this.height = height
    this.plays = plays
  }

  /** The first frame has to cover the whole picture. Gives back how many bytes it took. */
  async add({ left, top, width, height, rgba, ms, over }: ApngFrame): Promise<number> {
    if (typeof CompressionStream === 'undefined') throw new Error('This browser cannot compress PNG data.')
    const data = await pumpBytes(filterRows(rgba, width, height), new CompressionStream('deflate'))
    const fine = ms <= LONGEST_MS
    const delay = fine ? Math.max(1, Math.round(ms)) : Math.min(LONGEST_MS, Math.round(ms / 10))
    const time = u32((delay << 16) | (fine ? 1000 : 100))
    const control = chunk('fcTL', u32(this.order, width, height, left, top), time, new Uint8Array([0, over ? 1 : 0]))
    this.order += 1
    let body: Uint8Array
    if (this.frames) {
      body = chunk('fdAT', u32(this.order), data)
      this.order += 1
    } else body = chunk('IDAT', data)
    this.parts.push(control, body)
    this.frames += 1
    return control.length + body.length
  }

  finish(): Uint8Array {
    if (!this.frames) throw new Error('An animation needs at least one frame.')
    const all = [
      new Uint8Array(SIGNATURE),
      chunk('IHDR', u32(this.width, this.height), new Uint8Array([8, 6, 0, 0, 0])),
      chunk('acTL', u32(this.frames, this.plays)),
      ...this.parts,
      chunk('IEND'),
    ]
    const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0))
    let at = 0
    for (const part of all) {
      out.set(part, at)
      at += part.length
    }
    return out
  }
}

/** The frames of an animated PNG, each as a PNG of its own. Null for a PNG that does not move. */
export function readApng(bytes: Uint8Array): AnimatedParts | null {
  if (SIGNATURE.some((byte, i) => bytes[i] !== byte)) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let header: Uint8Array | null = null
  let plays = 0
  let moving = false
  let seenData = false
  const shared: Uint8Array[] = []
  const frames: (Omit<AnimatedPart, 'still'> & { data: Uint8Array[] })[] = []
  for (let at = 8; at + 12 <= bytes.length;) {
    const length = view.getUint32(at)
    if (at + 12 + length > bytes.length) break
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8))
    const body = bytes.subarray(at + 8, at + 8 + length)
    const last = frames[frames.length - 1]
    if (type === 'IHDR') header = body
    else if (type === 'acTL') {
      moving = true
      plays = view.getUint32(at + 12)
    } else if (type === 'fcTL' && length >= 26) {
      const top = view.getUint16(at + 28)
      const bottom = view.getUint16(at + 30) || 100
      frames.push({
        width: view.getUint32(at + 12),
        height: view.getUint32(at + 16),
        left: view.getUint32(at + 20),
        top: view.getUint32(at + 24),
        ms: (top * 1000) / bottom,
        after: body[24] === 1 ? 'clear' : body[24] === 2 ? 'back' : 'keep',
        over: body[25] === 1,
        data: [],
      })
    } else if (type === 'IDAT') {
      seenData = true
      last?.data.push(body)
    } else if (type === 'fdAT') last?.data.push(body.subarray(4))
    else if (type === 'IEND') break
    else if (!seenData) shared.push(bytes.subarray(at, at + 12 + length))
    at += 12 + length
  }
  const whole = frames.filter((frame) => frame.data.length)
  if (!moving || !header || header.length < 13 || !whole.length) return null
  const rest = header.subarray(8)
  return {
    type: 'image/png',
    width: view.getUint32(16),
    height: view.getUint32(20),
    plays,
    frames: whole.map(({ data, ...frame }) => ({
      ...frame,
      still: new Blob(
        [
          new Uint8Array(SIGNATURE),
          chunk('IHDR', u32(frame.width, frame.height), rest),
          ...shared,
          chunk('IDAT', ...data),
          chunk('IEND'),
        ] as BlobPart[],
        { type: 'image/png' },
      ),
    })),
  }
}
