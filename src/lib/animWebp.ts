/** Takes animated WebP files apart and puts them together. The browser packs and unpacks the pictures inside. */
import type { AnimatedPart, AnimatedParts } from './animParts'

type Chunk = { type: string; body: Uint8Array }

function chunksOf(bytes: Uint8Array): Chunk[] {
  const out: Chunk[] = []
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let at = 0; at + 8 <= bytes.length;) {
    const size = view.getUint32(at + 4, true)
    out.push({
      type: String.fromCharCode(...bytes.subarray(at, at + 4)),
      body: bytes.subarray(at + 8, Math.min(bytes.length, at + 8 + size)),
    })
    at += 8 + size + (size & 1)
  }
  return out
}

const isWebp = (bytes: Uint8Array) =>
  bytes.length > 16 &&
  String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' &&
  String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP'

const u24 = (bytes: Uint8Array, at: number) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16)
const low24 = (value: number) => [value & 255, (value >> 8) & 255, (value >> 16) & 255]
const low32 = (value: number) => [...low24(value), (value >>> 24) & 255]

function pack({ type, body }: Chunk): Uint8Array {
  const out = new Uint8Array(8 + body.length + (body.length & 1))
  out.set([...type].map((letter) => letter.charCodeAt(0)))
  out.set(low32(body.length), 4)
  out.set(body, 8)
  return out
}

function file(parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 4)
  const out = new Uint8Array(length + 8)
  out.set([82, 73, 70, 70, ...low32(length), 87, 69, 66, 80])
  let at = 12
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

const ALPHA = 0x10
const MOVING = 0x02
const canvasChunk = (flags: number, width: number, height: number) =>
  pack({ type: 'VP8X', body: new Uint8Array([flags, 0, 0, 0, ...low24(width - 1), ...low24(height - 1)]) })

const isPicture = ({ type }: Chunk) => type === 'ALPH' || type === 'VP8 ' || type === 'VP8L'

/** The frames of an animated WebP, each as a WebP of its own. Null for one that does not move. */
export function readAnimatedWebp(bytes: Uint8Array): AnimatedParts | null {
  if (!isWebp(bytes)) return null
  const chunks = chunksOf(bytes.subarray(12))
  const canvas = chunks.find((one) => one.type === 'VP8X')?.body
  if (!canvas || canvas.length < 10 || !(canvas[0] & MOVING)) return null
  const loop = chunks.find((one) => one.type === 'ANIM')?.body
  const frames: AnimatedPart[] = []
  for (const { type, body } of chunks) {
    if (type !== 'ANMF' || body.length < 24) continue
    const inside = chunksOf(body.subarray(16)).filter(isPicture)
    if (!inside.some((one) => one.type !== 'ALPH')) continue
    const [width, height] = [u24(body, 6) + 1, u24(body, 9) + 1]
    const alpha = inside.some((one) => one.type === 'ALPH')
    const still = file([...(alpha ? [canvasChunk(ALPHA, width, height)] : []), ...inside.map(pack)])
    frames.push({
      still: new Blob([still as BlobPart], { type: 'image/webp' }),
      left: u24(body, 0) * 2,
      top: u24(body, 3) * 2,
      width,
      height,
      ms: u24(body, 12),
      over: !(body[15] & 2),
      after: body[15] & 1 ? 'clear' : 'keep',
    })
  }
  if (!frames.length) return null
  return {
    type: 'image/webp',
    width: u24(canvas, 4) + 1,
    height: u24(canvas, 7) + 1,
    plays: loop && loop.length >= 6 ? loop[4] | (loop[5] << 8) : 0,
    frames,
  }
}

export class WebpWriter {
  private readonly frames: { head: Uint8Array; inside: Uint8Array[]; ms: number }[] = []
  private readonly width: number
  private readonly height: number
  private readonly plays: number
  private alpha = false

  constructor(width: number, height: number, plays: number) {
    this.width = width
    this.height = height
    this.plays = plays
  }

  /** `still` is a WebP file of one picture. `left` and `top` have to be even. Gives back the bytes it took. */
  add(still: Uint8Array, box: { left: number; top: number; width: number; height: number }, ms: number): number {
    if (!isWebp(still)) throw new Error('This browser cannot make WebP pictures.')
    const inside = chunksOf(still.subarray(12)).filter(isPicture)
    // A lossless picture says in its fifth byte whether it has see-through parts.
    this.alpha ||= inside.some(({ type, body }) => type === 'ALPH' || (type === 'VP8L' && !!(body[4] & 0x10)))
    const head = new Uint8Array([
      ...low24(box.left / 2),
      ...low24(box.top / 2),
      ...low24(box.width - 1),
      ...low24(box.height - 1),
      0,
      0,
      0,
      // Takes the place of what was there, and stays.
      2,
    ])
    const packed = inside.map(pack)
    this.frames.push({ head, inside: packed, ms })
    return packed.reduce((sum, part) => sum + part.length, 24)
  }

  /** The last frame stays for longer. */
  hold(ms: number): void {
    const last = this.frames[this.frames.length - 1]
    if (last) last.ms += ms
  }

  finish(): Uint8Array {
    if (!this.frames.length) throw new Error('An animation needs at least one frame.')
    return file([
      canvasChunk(MOVING | (this.alpha ? ALPHA : 0), this.width, this.height),
      pack({ type: 'ANIM', body: new Uint8Array([0, 0, 0, 0, this.plays & 255, (this.plays >> 8) & 255]) }),
      ...this.frames.map(({ head, inside, ms }) => {
        const body = new Uint8Array(inside.reduce((sum, part) => sum + part.length, 16))
        body.set(head)
        body.set(low24(Math.min(0xffffff, Math.max(1, Math.round(ms)))), 12)
        let at = 16
        for (const part of inside) {
          body.set(part, at)
          at += part.length
        }
        return pack({ type: 'ANMF', body })
      }),
    ])
  }
}
