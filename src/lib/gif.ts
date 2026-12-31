/**
 * GIF89a encoder with one global palette. Frames must share a size.
 * `decodeGif` reads that file back to palette indices so the encoder can
 * be checked without a browser GIF decoder.
 *
 * The palette is exact when the frames use 256 colours or fewer (flat
 * graphics, screenshots). Otherwise it is a median cut over a 15-bit
 * histogram, optionally with Floyd–Steinberg dithering.
 */

export type GifFrame = {
  width: number
  height: number
  rgba: Uint8ClampedArray
  /** Delay before the next frame, in centiseconds (GIF's unit). */
  delayCs: number
}

export type GifEncodeOptions = {
  /** How many times the animation plays. 0, the default, loops forever. */
  plays?: number
  /** Most colours in the palette, 2 to 256. */
  colors?: number
  /** Floyd–Steinberg error diffusion: smoother gradients, larger files. */
  dither?: boolean
  /** Pixels with alpha under 128 become transparent. Uses one palette slot. */
  transparent?: boolean
}

export type Rgb = { r: number; g: number; b: number }

export type GifPalette = {
  colors: Rgb[]
  /** Nearest palette index for each 5-bit-per-channel cell. */
  lookup: Uint8Array
  /** Exact colour → index, so colours that are in the palette never shift. */
  exact: Map<number, number>
  /** Index of the transparent slot, or -1. */
  transparentIndex: number
  /** Every colour that was seen is in the palette, so nothing had to be rounded. */
  complete?: boolean
}

/** Where a frame that covers only part of the picture goes. */
export type GifPatch = {
  left: number
  top: number
  width: number
  height: number
  /** Colours for this frame alone. */
  palette?: GifPalette
  /** Clears the patch again before the next frame, which is how a pixel becomes see-through. */
  clear?: boolean
}

const SAMPLE_CAP = 2_000_000
const ALPHA_CUT = 128

function clampColors(n: number | undefined): number {
  return Math.max(2, Math.min(256, Math.round(n ?? 256)))
}

type Box = { bins: number[]; count: number; range: number; channel: 0 | 1 | 2 }

function measure(bins: number[], counts: Uint32Array): Box {
  let count = 0
  const lo = [31, 31, 31]
  const hi = [0, 0, 0]
  for (const bin of bins) {
    count += counts[bin]
    const c = [bin >> 10, (bin >> 5) & 31, bin & 31]
    for (let k = 0; k < 3; k += 1) {
      if (c[k] < lo[k]) lo[k] = c[k]
      if (c[k] > hi[k]) hi[k] = c[k]
    }
  }
  // Green counts most to the eye, blue least.
  const spans = [(hi[0] - lo[0]) * 1.0, (hi[1] - lo[1]) * 1.2, (hi[2] - lo[2]) * 0.8]
  const channel = (spans[0] >= spans[1] && spans[0] >= spans[2] ? 0 : spans[1] >= spans[2] ? 1 : 2) as 0 | 1 | 2
  return { bins, count, range: spans[channel], channel }
}

function channelOf(bin: number, channel: 0 | 1 | 2): number {
  return channel === 0 ? bin >> 10 : channel === 1 ? (bin >> 5) & 31 : bin & 31
}

/** Median cut over a 32×32×32 histogram. Each colour is the true mean of its pixels. */
export function medianCut(counts: Uint32Array, sums: Float64Array, maxColors: number): Rgb[] {
  const used: number[] = []
  for (let i = 0; i < counts.length; i += 1) if (counts[i]) used.push(i)
  if (!used.length) return [{ r: 0, g: 0, b: 0 }]
  const boxes: Box[] = [measure(used, counts)]
  while (boxes.length < maxColors) {
    let pick = -1
    let best = 0
    boxes.forEach((box, index) => {
      if (box.bins.length < 2) return
      const score = box.range * Math.sqrt(box.count)
      if (score > best) {
        best = score
        pick = index
      }
    })
    if (pick < 0) break
    const box = boxes[pick]
    const sorted = [...box.bins].sort((a, b) => channelOf(a, box.channel) - channelOf(b, box.channel))
    let seen = 0
    let cut = 1
    for (let i = 0; i < sorted.length - 1; i += 1) {
      seen += counts[sorted[i]]
      cut = i + 1
      if (seen * 2 >= box.count) break
    }
    boxes.splice(pick, 1, measure(sorted.slice(0, cut), counts), measure(sorted.slice(cut), counts))
  }
  return boxes.map((box) => {
    let r = 0
    let g = 0
    let b = 0
    for (const bin of box.bins) {
      r += sums[bin * 3]
      g += sums[bin * 3 + 1]
      b += sums[bin * 3 + 2]
    }
    const n = Math.max(1, box.count)
    return { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) }
  })
}

function nearest(colors: Rgb[], limit: number, r: number, g: number, b: number): number {
  let best = 0
  let bestD = Infinity
  for (let i = 0; i < limit; i += 1) {
    const c = colors[i]
    const d = 2 * (c.r - r) ** 2 + 4 * (c.g - g) ** 2 + 3 * (c.b - b) ** 2
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  return best
}

/**
 * Collects colours one frame at a time, so a long animation never has to sit
 * in memory as raw pixels. `totalPixels` sets how sparsely to sample.
 */
export function createGifPaletteBuilder(options: GifEncodeOptions = {}, totalPixels = 0) {
  const budget = clampColors(options.colors) - (options.transparent ? 1 : 0)
  const step = Math.max(1, Math.floor(totalPixels / SAMPLE_CAP))
  const counts = new Uint32Array(32768)
  const sums = new Float64Array(32768 * 3)
  const unique = new Map<number, number>()
  let overflow = false
  return {
    add(rgba: Uint8ClampedArray): void {
      for (let i = 0; i < rgba.length; i += 4 * step) {
        if (options.transparent && rgba[i + 3] < ALPHA_CUT) continue
        const r = rgba[i]
        const g = rgba[i + 1]
        const b = rgba[i + 2]
        const bin = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
        counts[bin] += 1
        sums[bin * 3] += r
        sums[bin * 3 + 1] += g
        sums[bin * 3 + 2] += b
        if (!overflow) {
          const key = (r << 16) | (g << 8) | b
          unique.set(key, (unique.get(key) ?? 0) + 1)
          if (unique.size > budget) {
            overflow = true
            unique.clear()
          }
        }
      }
    },
    finish(): GifPalette {
      let colors: Rgb[]
      if (!overflow) {
        colors = [...unique.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([key]) => ({ r: (key >> 16) & 255, g: (key >> 8) & 255, b: key & 255 }))
        if (!colors.length) colors = [{ r: 0, g: 0, b: 0 }]
      } else {
        colors = medianCut(counts, sums, budget)
      }
      const solid = colors.length
      const lookup = new Uint8Array(32768)
      for (let bin = 0; bin < 32768; bin += 1) {
        lookup[bin] = nearest(
          colors,
          solid,
          ((bin >> 10) << 3) + 4,
          (((bin >> 5) & 31) << 3) + 4,
          ((bin & 31) << 3) + 4,
        )
      }
      const exact = new Map<number, number>()
      colors.forEach((c, index) => exact.set((c.r << 16) | (c.g << 8) | c.b, index))
      let transparentIndex = -1
      if (options.transparent) {
        transparentIndex = colors.length
        colors = [...colors, { r: 0, g: 0, b: 0 }]
      }
      return { colors, lookup, exact, transparentIndex, complete: !overflow }
    },
  }
}

/** One palette for every frame. Exact when the frames hold few enough colours. */
export function buildGifPalette(frames: GifFrame[], options: GifEncodeOptions = {}): GifPalette {
  const total = frames.reduce((sum, frame) => sum + frame.width * frame.height, 0)
  const builder = createGifPaletteBuilder(options, total)
  for (const frame of frames) builder.add(frame.rgba)
  return builder.finish()
}

/** Palette indices for one frame, dithered if asked. */
export function indexGifFrame(frame: GifFrame, palette: GifPalette, options: GifEncodeOptions = {}): Uint8Array {
  const { width, height, rgba } = frame
  const out = new Uint8Array(width * height)
  const { lookup, exact, colors, transparentIndex } = palette
  const cut = transparentIndex >= 0
  if (!options.dither) {
    for (let p = 0, i = 0; i < out.length; i += 1, p += 4) {
      if (cut && rgba[p + 3] < ALPHA_CUT) {
        out[i] = transparentIndex
        continue
      }
      const r = rgba[p]
      const g = rgba[p + 1]
      const b = rgba[p + 2]
      out[i] = exact.get((r << 16) | (g << 8) | b) ?? lookup[((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)]
    }
    return out
  }
  // Two rows of carried error, three channels each.
  let here = new Float32Array((width + 2) * 3)
  let below = new Float32Array((width + 2) * 3)
  const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v)
  for (let y = 0; y < height; y += 1) {
    below.fill(0)
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x
      const p = i * 4
      if (cut && rgba[p + 3] < ALPHA_CUT) {
        out[i] = transparentIndex
        continue
      }
      const e = (x + 1) * 3
      const r = clamp(rgba[p] + here[e])
      const g = clamp(rgba[p + 1] + here[e + 1])
      const b = clamp(rgba[p + 2] + here[e + 2])
      const ri = Math.round(r)
      const gi = Math.round(g)
      const bi = Math.round(b)
      const index = exact.get((ri << 16) | (gi << 8) | bi) ?? lookup[((ri >> 3) << 10) | ((gi >> 3) << 5) | (bi >> 3)]
      out[i] = index
      const c = colors[index]
      const er = r - c.r
      const eg = g - c.g
      const eb = b - c.b
      here[e + 3] += (er * 7) / 16
      here[e + 4] += (eg * 7) / 16
      here[e + 5] += (eb * 7) / 16
      below[e - 3] += (er * 3) / 16
      below[e - 2] += (eg * 3) / 16
      below[e - 1] += (eb * 3) / 16
      below[e] += (er * 5) / 16
      below[e + 1] += (eg * 5) / 16
      below[e + 2] += (eb * 5) / 16
      below[e + 3] += er / 16
      below[e + 4] += eg / 16
      below[e + 5] += eb / 16
    }
    const swap = here
    here = below
    below = swap
  }
  return out
}

/** Variable-width LZW as GIF wants it. Codes start at minCodeSize + 1 bits. */
export function lzwEncode(indices: Uint8Array, minCodeSize: number): Uint8Array {
  const clear = 1 << minCodeSize
  const eoi = clear + 1
  let codeSize = minCodeSize + 1
  let next = eoi + 1
  const dict = new Map<number, number>()
  let bytes = new Uint8Array(Math.max(256, indices.length >> 1))
  let length = 0
  let acc = 0
  let nbits = 0

  const push = (byte: number) => {
    if (length === bytes.length) {
      const grown = new Uint8Array(bytes.length * 2)
      grown.set(bytes)
      bytes = grown
    }
    bytes[length] = byte
    length += 1
  }
  const emit = (code: number) => {
    acc |= code << nbits
    nbits += codeSize
    while (nbits >= 8) {
      push(acc & 255)
      acc >>>= 8
      nbits -= 8
    }
  }

  emit(clear)
  if (indices.length) {
    let prefix = indices[0]
    for (let i = 1; i < indices.length; i += 1) {
      const value = indices[i]
      const key = prefix * 256 + value
      const hit = dict.get(key)
      if (hit !== undefined) {
        prefix = hit
        continue
      }
      emit(prefix)
      if (next < 4096) {
        dict.set(key, next)
        next += 1
        // The decoder adds its entries one code later, so widen one code later too.
        if (next > 1 << codeSize && codeSize < 12) codeSize += 1
      } else {
        emit(clear)
        dict.clear()
        codeSize = minCodeSize + 1
        next = eoi + 1
      }
      prefix = value
    }
    emit(prefix)
  }
  emit(eoi)
  if (nbits) push(acc & 255)
  return bytes.slice(0, length)
}

function subBlocks(data: Uint8Array): Uint8Array[] {
  const parts: Uint8Array[] = []
  for (let i = 0; i < data.length; i += 255) {
    const slice = data.subarray(i, Math.min(data.length, i + 255))
    const block = new Uint8Array(slice.length + 1)
    block[0] = slice.length
    block.set(slice, 1)
    parts.push(block)
  }
  parts.push(new Uint8Array([0]))
  return parts
}

function concat(parts: Uint8Array[]): Uint8Array {
  const size = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(size)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function u16(n: number): Uint8Array {
  return new Uint8Array([n & 255, (n >> 8) & 255])
}

function checkSize(width: number, height: number): void {
  if (width < 1 || height < 1 || width > 4096 || height > 4096) {
    throw new Error('GIF frames must be between 1 and 4096 pixels on a side.')
  }
}

/** The palette as bytes, padded to the power of two that GIF asks for. */
function colourTable(palette: GifPalette): { table: Uint8Array; bits: number } {
  let size = 2
  while (size < palette.colors.length) size *= 2
  const table = new Uint8Array(size * 3)
  palette.colors.forEach((color, index) => table.set([color.r, color.g, color.b], index * 3))
  return { table, bits: Math.round(Math.log2(size)) }
}

/**
 * Streams frames into a GIF. Each frame is compressed as it arrives, so only
 * the compressed bytes are kept.
 */
export class GifWriter {
  private parts: Uint8Array[] = []
  private minCodeSize: number
  private packed: number
  private frames = 0
  private palette: GifPalette
  private readonly width: number
  private readonly height: number

  constructor(width: number, height: number, palette: GifPalette, options: GifEncodeOptions = {}) {
    checkSize(width, height)
    this.width = width
    this.height = height
    this.palette = palette
    const { table: colorTable, bits } = colourTable(palette)
    this.minCodeSize = Math.max(2, bits)
    this.parts.push(
      new TextEncoder().encode('GIF89a'),
      u16(width),
      u16(height),
      new Uint8Array([0x80 | (7 << 4) | (bits - 1), 0, 0]),
      colorTable,
    )
    const plays = Math.max(0, Math.round(options.plays ?? 0))
    if (plays !== 1) {
      // NETSCAPE2.0 counts repeats after the first play; 0 means forever.
      const loops = plays === 0 ? 0 : Math.min(65535, plays - 1)
      this.parts.push(
        new Uint8Array([0x21, 0xff, 0x0b]),
        new TextEncoder().encode('NETSCAPE2.0'),
        new Uint8Array([0x03, 0x01, loops & 255, (loops >> 8) & 255, 0x00]),
      )
    }
    // Disposal 2 clears a frame before the next, so transparent areas never show the last frame.
    this.packed = palette.transparentIndex >= 0 ? (2 << 2) | 1 : 1 << 2
  }

  addFrame(indices: Uint8Array, delayCs: number): void {
    if (indices.length !== this.width * this.height) throw new Error('Every GIF frame has to be the same size.')
    const delay = Math.min(65535, Math.max(1, Math.round(delayCs) || 10))
    const transparent = this.palette.transparentIndex >= 0
    this.parts.push(
      new Uint8Array([
        0x21,
        0xf9,
        0x04,
        this.packed,
        delay & 255,
        (delay >> 8) & 255,
        transparent ? this.palette.transparentIndex : 0,
        0x00,
      ]),
      new Uint8Array([0x2c, 0, 0, 0, 0, ...u16(this.width), ...u16(this.height), 0]),
      new Uint8Array([this.minCodeSize]),
      ...subBlocks(lzwEncode(indices, this.minCodeSize)),
    )
    this.frames += 1
  }

  /** A frame that changes only part of the picture. What it leaves out stays as it was. */
  addPatch(indices: Uint8Array, delayCs: number, patch: GifPatch): void {
    const { left, top, width, height } = patch
    if (indices.length !== width * height || left + width > this.width || top + height > this.height) {
      throw new Error('This part does not fit in the GIF.')
    }
    const delay = Math.min(65535, Math.max(1, Math.round(delayCs)))
    const { transparentIndex } = patch.palette ?? this.palette
    const own = patch.palette ? colourTable(patch.palette) : null
    const minCodeSize = own ? Math.max(2, own.bits) : this.minCodeSize
    const flags = ((patch.clear ? 2 : 1) << 2) | (transparentIndex >= 0 ? 1 : 0)
    this.parts.push(
      new Uint8Array([0x21, 0xf9, 4, flags, delay & 255, delay >> 8, Math.max(0, transparentIndex), 0]),
      new Uint8Array([0x2c, ...u16(left), ...u16(top), ...u16(width), ...u16(height), own ? 0x80 | (own.bits - 1) : 0]),
      ...(own ? [own.table] : []),
      new Uint8Array([minCodeSize]),
      ...subBlocks(lzwEncode(indices, minCodeSize)),
    )
    this.frames += 1
  }

  /** Bytes so far, without the trailer. */
  get size(): number {
    return this.parts.reduce((sum, part) => sum + part.length, 0)
  }

  finish(): Uint8Array {
    if (!this.frames) throw new Error('A GIF needs at least one frame.')
    return concat([...this.parts, new Uint8Array([0x3b])])
  }
}

export type IndexedGifFrame = { indices: Uint8Array; delayCs: number }

/** Wraps already-indexed frames into a GIF file. */
export function writeGif(
  width: number,
  height: number,
  palette: GifPalette,
  frames: IndexedGifFrame[],
  options: GifEncodeOptions = {},
): Uint8Array {
  if (!frames.length) throw new Error('A GIF needs at least one frame.')
  const writer = new GifWriter(width, height, palette, options)
  for (const frame of frames) writer.addFrame(frame.indices, frame.delayCs)
  return writer.finish()
}

export function encodeGif(frames: GifFrame[], options: GifEncodeOptions = {}): Uint8Array {
  if (!frames.length) throw new Error('A GIF needs at least one frame.')
  const { width, height } = frames[0]
  if (frames.some((frame) => frame.width !== width || frame.height !== height)) {
    throw new Error('Every GIF frame has to be the same size.')
  }
  checkSize(width, height)
  const palette = buildGifPalette(frames, options)
  const indexed = frames.map((frame) => ({ indices: indexGifFrame(frame, palette, options), delayCs: frame.delayCs }))
  return writeGif(width, height, palette, indexed, options)
}

export type DecodedGif = { width: number; height: number; frames: Uint8Array[] }

/** Reads palette indices back out of a GIF this encoder wrote. */
export function decodeGif(bytes: Uint8Array): DecodedGif {
  const header = new TextDecoder().decode(bytes.subarray(0, 6))
  if (header !== 'GIF89a' && header !== 'GIF87a') throw new Error('Not a GIF.')
  const width = bytes[6] | (bytes[7] << 8)
  const height = bytes[8] | (bytes[9] << 8)
  const packed = bytes[10]
  const tableSize = 1 << ((packed & 7) + 1)
  let cursor = 13 + tableSize * 3
  const frames: Uint8Array[] = []
  while (cursor < bytes.length && bytes[cursor] !== 0x3b) {
    if (bytes[cursor] === 0x21) {
      cursor += 2
      let size = bytes[cursor]
      cursor += 1
      while (size) {
        cursor += size
        size = bytes[cursor]
        cursor += 1
      }
      continue
    }
    if (bytes[cursor] !== 0x2c) throw new Error('Unexpected GIF block.')
    const fw = bytes[cursor + 5] | (bytes[cursor + 6] << 8)
    const fh = bytes[cursor + 7] | (bytes[cursor + 8] << 8)
    cursor += 10
    const minCodeSize = bytes[cursor]
    cursor += 1
    const lzwBytes: number[] = []
    let size = bytes[cursor]
    cursor += 1
    while (size) {
      lzwBytes.push(...bytes.subarray(cursor, cursor + size))
      cursor += size
      size = bytes[cursor]
      cursor += 1
    }
    frames.push(lzwDecode(Uint8Array.from(lzwBytes), minCodeSize, fw * fh))
  }
  return { width, height, frames }
}

function lzwDecode(data: Uint8Array, minCodeSize: number, count: number): Uint8Array {
  const clear = 1 << minCodeSize
  const eoi = clear + 1
  let codeSize = minCodeSize + 1
  let next = eoi + 1
  const dict: number[][] = []
  for (let i = 0; i < clear; i += 1) dict[i] = [i]
  let acc = 0
  let nbits = 0
  let pos = 0
  const read = (): number => {
    while (nbits < codeSize) {
      if (pos >= data.length) return eoi
      acc |= data[pos] << nbits
      nbits += 8
      pos += 1
    }
    const code = acc & ((1 << codeSize) - 1)
    acc >>>= codeSize
    nbits -= codeSize
    return code
  }
  const out: number[] = []
  let prev: number[] | null = null
  for (;;) {
    const code = read()
    if (code === eoi || out.length >= count) break
    if (code === clear) {
      dict.length = clear
      for (let i = 0; i < clear; i += 1) dict[i] = [i]
      codeSize = minCodeSize + 1
      next = eoi + 1
      prev = null
      continue
    }
    let entry: number[]
    if (code < next && dict[code]) entry = dict[code]
    else if (prev) entry = [...prev, prev[0]]
    else break
    for (const value of entry) {
      if (out.length < count) out.push(value)
    }
    if (prev && next < 4096) {
      dict[next] = [...prev, entry[0]]
      next += 1
      if (next === 1 << codeSize && codeSize < 12) codeSize += 1
    }
    prev = entry
  }
  return Uint8Array.from(out)
}

function seekTo(video: HTMLVideoElement, time: number): Promise<void> {
  if (Math.abs(video.currentTime - time) < 0.04) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const done = () => {
      video.removeEventListener('seeked', done)
      video.removeEventListener('error', fail)
      resolve()
    }
    const fail = () => {
      video.removeEventListener('seeked', done)
      video.removeEventListener('error', fail)
      reject(new Error('Could not seek in this video.'))
    }
    video.addEventListener('seeked', done)
    video.addEventListener('error', fail)
    video.currentTime = time
  })
}

/** Samples a clip into GIF frames. Caps the length so a long video cannot freeze the tab. */
export async function sampleVideoFrames(
  video: HTMLVideoElement,
  options: { start: number; end: number; fps?: number; maxEdge?: number; maxSeconds?: number },
): Promise<{ frames: GifFrame[]; truncated: boolean }> {
  const fps = options.fps ?? 10
  const maxSeconds = options.maxSeconds ?? 8
  const maxEdge = options.maxEdge && options.maxEdge > 0 ? options.maxEdge : 480
  const span = Math.max(0.1, options.end - options.start)
  const used = Math.min(span, maxSeconds)
  const count = Math.max(1, Math.min(80, Math.round(used * fps)))
  const scale = Math.min(1, maxEdge / Math.max(video.videoWidth || 1, video.videoHeight || 1))
  const width = Math.max(1, Math.round((video.videoWidth || 1) * scale))
  const height = Math.max(1, Math.round((video.videoHeight || 1) * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is unavailable.')
  const frames: GifFrame[] = []
  const delayCs = Math.max(2, Math.round(100 / fps))
  for (let i = 0; i < count; i += 1) {
    const t = options.start + (count === 1 ? 0 : (i * used) / (count - 1))
    await seekTo(video, Math.min(t, options.end))
    ctx.drawImage(video, 0, 0, width, height)
    const image = ctx.getImageData(0, 0, width, height)
    frames.push({ width, height, rgba: image.data, delayCs })
  }
  return { frames, truncated: span - used > 0.05 }
}
