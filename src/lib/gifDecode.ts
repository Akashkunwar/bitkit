/**
 * A complete GIF87a / GIF89a reader: global and local colour tables, LZW,
 * interlacing, transparency, disposal methods 0–3 and the NETSCAPE loop
 * count. `parseGif` keeps each frame as palette indices; `compositeGif`
 * replays them onto a canvas-sized RGBA buffer the way a browser does.
 */

export type GifDisposal = 0 | 1 | 2 | 3

export type ParsedGifFrame = {
  left: number
  top: number
  width: number
  height: number
  /** Centiseconds before the next frame. 0 when the file gives none. */
  delayCs: number
  disposal: GifDisposal
  transparentIndex: number | null
  interlaced: boolean
  /** RGB triples, local table if the frame has one, else the global one. */
  palette: Uint8Array
  /** One palette index per pixel, rows in display order. */
  indices: Uint8Array
}

export type ParsedGif = {
  version: '87a' | '89a'
  width: number
  height: number
  globalPalette: Uint8Array | null
  backgroundIndex: number
  /** NETSCAPE2.0 repeat count: 0 loops forever, null when the block is absent (plays once). */
  loopCount: number | null
  frames: ParsedGifFrame[]
  comments: string[]
  /** True when the data ended early and the last frames may be cut. */
  truncated: boolean
}

/** Grey ramp used when a file has no colour table at all. */
function fallbackPalette(): Uint8Array {
  const out = new Uint8Array(256 * 3)
  for (let i = 0; i < 256; i += 1) out.fill(i, i * 3, i * 3 + 3)
  return out
}

/**
 * GIF LZW. Uses flat prefix/suffix tables, handles the KwKwK case, and stops
 * cleanly on a bad code or short data, filling the rest with index 0.
 */
export function lzwDecodeGif(data: Uint8Array, minCodeSize: number, pixelCount: number): Uint8Array {
  const out = new Uint8Array(pixelCount)
  if (minCodeSize < 1 || minCodeSize > 11) return out
  const clear = 1 << minCodeSize
  const eoi = clear + 1
  const prefix = new Int16Array(4096)
  const suffix = new Uint8Array(4096)
  const first = new Uint8Array(4096)
  const stack = new Uint8Array(4097)
  for (let i = 0; i < clear; i += 1) {
    prefix[i] = -1
    suffix[i] = i
    first[i] = i
  }
  let codeSize = minCodeSize + 1
  let mask = (1 << codeSize) - 1
  let next = eoi + 1
  let prev = -1
  let acc = 0
  let nbits = 0
  let pos = 0
  let written = 0

  while (written < pixelCount) {
    while (nbits < codeSize && pos < data.length) {
      acc |= data[pos] << nbits
      nbits += 8
      pos += 1
    }
    if (nbits < codeSize) break
    const code = acc & mask
    acc >>>= codeSize
    nbits -= codeSize

    if (code === clear) {
      codeSize = minCodeSize + 1
      mask = (1 << codeSize) - 1
      next = eoi + 1
      prev = -1
      continue
    }
    if (code === eoi) break

    let top = 0
    let cur: number
    if (prev === -1) {
      if (code >= clear) break
      out[written] = code
      written += 1
      prev = code
      continue
    }
    if (code < next) {
      cur = code
    } else if (code === next) {
      // KwKwK: the code being defined is prev + first(prev).
      stack[top] = first[prev]
      top += 1
      cur = prev
    } else {
      break
    }
    while (cur >= clear) {
      stack[top] = suffix[cur]
      top += 1
      cur = prefix[cur]
    }
    stack[top] = cur
    top += 1
    const head = cur
    while (top > 0 && written < pixelCount) {
      top -= 1
      out[written] = stack[top]
      written += 1
    }
    if (next < 4096) {
      prefix[next] = prev
      suffix[next] = head
      first[next] = first[prev]
      next += 1
      if (next === mask + 1 && codeSize < 12) {
        codeSize += 1
        mask = (1 << codeSize) - 1
      }
    }
    prev = code
  }
  return out
}

/** Row order of an interlaced image: every 8th from 0, every 8th from 4, every 4th from 2, every 2nd from 1. */
export function interlacedRows(height: number): number[] {
  const rows: number[] = []
  for (const [start, step] of [
    [0, 8],
    [4, 8],
    [2, 4],
    [1, 2],
  ]) {
    for (let y = start; y < height; y += step) rows.push(y)
  }
  return rows
}

function deinterlace(indices: Uint8Array, width: number, height: number): Uint8Array {
  const out = new Uint8Array(indices.length)
  interlacedRows(height).forEach((row, stored) => {
    out.set(indices.subarray(stored * width, stored * width + width), row * width)
  })
  return out
}

export function parseGif(bytes: Uint8Array): ParsedGif {
  if (bytes.length < 13) throw new Error('This file is too short to be a GIF.')
  const signature = String.fromCharCode(...bytes.subarray(0, 6))
  if (signature !== 'GIF87a' && signature !== 'GIF89a') throw new Error('This is not a GIF file.')
  const width = bytes[6] | (bytes[7] << 8)
  const height = bytes[8] | (bytes[9] << 8)
  const packed = bytes[10]
  const backgroundIndex = bytes[11]
  let cursor = 13
  let truncated = false
  let globalPalette: Uint8Array | null = null
  if (packed & 0x80) {
    const size = 3 * (1 << ((packed & 7) + 1))
    globalPalette = bytes.slice(cursor, cursor + size)
    cursor += size
  }

  const readBlocks = (): Uint8Array => {
    const parts: Uint8Array[] = []
    let total = 0
    while (cursor < bytes.length) {
      const size = bytes[cursor]
      cursor += 1
      if (!size) return join(parts, total)
      const end = Math.min(bytes.length, cursor + size)
      parts.push(bytes.subarray(cursor, end))
      total += end - cursor
      cursor = end
    }
    truncated = true
    return join(parts, total)
  }

  const frames: ParsedGifFrame[] = []
  const comments: string[] = []
  let loopCount: number | null = null
  let gce: { delayCs: number; disposal: GifDisposal; transparentIndex: number | null } | null = null

  while (cursor < bytes.length) {
    const block = bytes[cursor]
    cursor += 1
    if (block === 0x3b) break
    if (block === 0x21) {
      const label = bytes[cursor]
      cursor += 1
      const body = readBlocks()
      if (label === 0xf9 && body.length >= 4) {
        const flags = body[0]
        const disposal = ((flags >> 2) & 7) as number
        gce = {
          delayCs: body[1] | (body[2] << 8),
          disposal: (disposal > 3 ? 0 : disposal) as GifDisposal,
          transparentIndex: flags & 1 ? body[3] : null,
        }
      } else if (label === 0xff && body.length >= 14) {
        const id = String.fromCharCode(...body.subarray(0, 11))
        // Sub-blocks arrive joined: the 11-byte id, then 1, lo, hi.
        if ((id === 'NETSCAPE2.0' || id === 'ANIMEXTS1.0') && body[11] === 1) {
          loopCount = body[12] | (body[13] << 8)
        }
      } else if (label === 0xfe) {
        comments.push(new TextDecoder().decode(body))
      }
      continue
    }
    if (block !== 0x2c) {
      // Stray bytes after the last frame are common; stop rather than fail.
      if (frames.length) break
      throw new Error('This GIF has a damaged block before its first frame.')
    }
    if (cursor + 9 > bytes.length) {
      truncated = true
      break
    }
    const left = bytes[cursor] | (bytes[cursor + 1] << 8)
    const top = bytes[cursor + 2] | (bytes[cursor + 3] << 8)
    const fw = bytes[cursor + 4] | (bytes[cursor + 5] << 8)
    const fh = bytes[cursor + 6] | (bytes[cursor + 7] << 8)
    const flags = bytes[cursor + 8]
    cursor += 9
    let palette = globalPalette
    if (flags & 0x80) {
      const size = 3 * (1 << ((flags & 7) + 1))
      palette = bytes.slice(cursor, cursor + size)
      cursor += size
    }
    const interlaced = Boolean(flags & 0x40)
    const minCodeSize = bytes[cursor]
    cursor += 1
    const data = readBlocks()
    let indices = lzwDecodeGif(data, minCodeSize, fw * fh)
    if (interlaced) indices = deinterlace(indices, fw, fh)
    frames.push({
      left,
      top,
      width: fw,
      height: fh,
      delayCs: gce?.delayCs ?? 0,
      disposal: gce?.disposal ?? 0,
      transparentIndex: gce?.transparentIndex ?? null,
      interlaced,
      palette: palette ?? fallbackPalette(),
      indices,
    })
    gce = null
  }
  if (!frames.length) throw new Error('This GIF has no frames.')
  return {
    version: signature === 'GIF87a' ? '87a' : '89a',
    // Some encoders write a 0×0 screen; fall back to the frames' extent.
    width: width || Math.max(...frames.map((f) => f.left + f.width)),
    height: height || Math.max(...frames.map((f) => f.top + f.height)),
    globalPalette,
    backgroundIndex,
    loopCount,
    frames,
    comments,
    truncated,
  }
}

function join(parts: Uint8Array[], total: number): Uint8Array {
  if (parts.length === 1) return parts[0]
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

/**
 * Replays the frames. Yields the same RGBA buffer each time (copy it if you
 * keep it). The canvas starts transparent, as browsers draw it; disposal 2
 * clears the frame's area to transparent and disposal 3 restores what was
 * there before the frame was drawn.
 */
export function* compositeGif(gif: ParsedGif): Generator<Uint8ClampedArray, void, void> {
  const { width, height } = gif
  const canvas = new Uint8ClampedArray(width * height * 4)
  for (const frame of gif.frames) {
    const x0 = Math.max(0, frame.left)
    const y0 = Math.max(0, frame.top)
    const x1 = Math.min(width, frame.left + frame.width)
    const y1 = Math.min(height, frame.top + frame.height)
    let saved: Uint8ClampedArray | null = null
    if (frame.disposal === 3) saved = canvas.slice()
    const { palette, indices, transparentIndex } = frame
    const colors = palette.length / 3
    for (let y = y0; y < y1; y += 1) {
      const row = (y - frame.top) * frame.width - frame.left
      for (let x = x0; x < x1; x += 1) {
        const index = indices[row + x]
        if (index === transparentIndex || index >= colors) continue
        const p = (y * width + x) * 4
        canvas[p] = palette[index * 3]
        canvas[p + 1] = palette[index * 3 + 1]
        canvas[p + 2] = palette[index * 3 + 2]
        canvas[p + 3] = 255
      }
    }
    yield canvas
    if (frame.disposal === 2) {
      for (let y = y0; y < y1; y += 1) canvas.fill(0, (y * width + x0) * 4, (y * width + x1) * 4)
    } else if (frame.disposal === 3 && saved) {
      canvas.set(saved)
    }
  }
}

/** Browsers treat very short delays (under 2 cs) as 10 cs. */
export function effectiveDelayMs(delayCs: number): number {
  return delayCs < 2 ? 100 : delayCs * 10
}

/** Total times the animation plays: 0 means forever. */
export function playsFromLoopCount(loopCount: number | null): number {
  if (loopCount === null) return 1
  return loopCount === 0 ? 0 : loopCount + 1
}
