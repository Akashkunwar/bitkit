import { describe, expect, it } from 'vitest'
import { buildGifPalette, decodeGif, encodeGif, indexGifFrame, lzwEncode, medianCut, type GifFrame } from '../lib/gif'
import {
  compositeGif,
  effectiveDelayMs,
  interlacedRows,
  lzwDecodeGif,
  parseGif,
  playsFromLoopCount,
} from '../lib/gifDecode'
import { estimateGifBytes, gifOutputSize, msToCs, placeImage, playsLabel } from '../lib/gifMaker'
import {
  contactSheetLayout,
  estimateFps,
  evenTimes,
  fileTimestamp,
  formatTimestamp,
  intervalTimes,
  stepTime,
  videoTypeLabel,
} from '../lib/videoFrames'
import {
  applyMatrix,
  cropRect,
  orientMatrix,
  orientedSize,
  outputDuration,
  outputSize,
  ratioValue,
  transformMatrix,
  turn,
} from '../lib/videoTransform'

/* ---------- helpers ---------- */

function solid(width: number, height: number, rgba: [number, number, number, number]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < out.length; i += 4) out.set(rgba, i)
  return out
}

function pixel(buf: Uint8ClampedArray, width: number, x: number, y: number): number[] {
  const p = (y * width + x) * 4
  return [buf[p], buf[p + 1], buf[p + 2], buf[p + 3]]
}

function allFrames(bytes: Uint8Array): Uint8ClampedArray[] {
  // The generator reuses one buffer, so copy each frame as it arrives.
  const out: Uint8ClampedArray[] = []
  for (const frame of compositeGif(parseGif(bytes))) out.push(frame.slice())
  return out
}

/** A GIF built by hand, for cases the encoder never writes (interlace, offsets, disposal 3). */
type HandFrame = {
  left: number
  top: number
  width: number
  height: number
  indices: number[]
  disposal?: number
  transparent?: number
  interlaced?: boolean
  local?: number[]
  delayCs?: number
}

function handGif(width: number, height: number, palette: number[], frames: HandFrame[], loop?: number): Uint8Array {
  const bytes: number[] = [...new TextEncoder().encode('GIF89a')]
  const sizeBits = Math.log2(palette.length / 3) - 1
  bytes.push(width & 255, width >> 8, height & 255, height >> 8, 0x80 | 0x70 | sizeBits, 0, 0, ...palette)
  if (loop !== undefined) {
    bytes.push(0x21, 0xff, 0x0b, ...new TextEncoder().encode('NETSCAPE2.0'), 3, 1, loop & 255, loop >> 8, 0)
  }
  for (const f of frames) {
    const flags = ((f.disposal ?? 0) << 2) | (f.transparent !== undefined ? 1 : 0)
    const delay = f.delayCs ?? 10
    bytes.push(0x21, 0xf9, 4, flags, delay & 255, delay >> 8, f.transparent ?? 0, 0)
    let packed = f.interlaced ? 0x40 : 0
    if (f.local) packed |= 0x80 | (Math.log2(f.local.length / 3) - 1)
    bytes.push(0x2c, f.left & 255, f.left >> 8, f.top & 255, f.top >> 8)
    bytes.push(f.width & 255, f.width >> 8, f.height & 255, f.height >> 8, packed)
    if (f.local) bytes.push(...f.local)
    const minCode = 2
    const data = lzwEncode(Uint8Array.from(f.indices), minCode)
    bytes.push(minCode)
    for (let i = 0; i < data.length; i += 255) {
      const chunk = data.subarray(i, i + 255)
      bytes.push(chunk.length, ...chunk)
    }
    bytes.push(0)
  }
  bytes.push(0x3b)
  return Uint8Array.from(bytes)
}

// Index 0 black, 1 red, 2 green, 3 blue.
const PAL4 = [0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255]

/* ---------- GIF encoder ---------- */

describe('gif encoder', () => {
  it('keeps an exact palette for flat colours and round-trips every pixel', () => {
    const w = 37
    const h = 23
    const rgba = new Uint8ClampedArray(w * h * 4)
    const colors = [
      [255, 0, 0],
      [0, 128, 255],
      [12, 34, 56],
      [250, 250, 250],
      [1, 2, 3],
    ]
    for (let i = 0; i < w * h; i += 1) rgba.set([...colors[(i * 7 + (i >> 3)) % colors.length], 255], i * 4)
    const bytes = encodeGif([{ width: w, height: h, rgba, delayCs: 7 }])
    const [frame] = allFrames(bytes)
    expect(frame).toEqual(rgba)
  })

  it('stays decodable across code-width changes and dictionary resets', () => {
    // 256 colours of noise fills the 4096-entry table several times.
    const w = 200
    const h = 120
    const rgba = new Uint8ClampedArray(w * h * 4)
    let seed = 7
    for (let i = 0; i < w * h; i += 1) {
      seed = (seed * 1103515245 + 12345) >>> 0
      const v = (seed >>> 16) & 255
      rgba.set([v, 255 - v, (v * 3) & 255, 255], i * 4)
    }
    const frames: GifFrame[] = [{ width: w, height: h, rgba, delayCs: 5 }]
    const palette = buildGifPalette(frames)
    const indices = indexGifFrame(frames[0], palette)
    const bytes = encodeGif(frames)
    // Both decoders must agree with the indices that went in.
    expect(decodeGif(bytes).frames[0]).toEqual(indices)
    expect(parseGif(bytes).frames[0].indices).toEqual(indices)
  })

  it('median-cuts a gradient to the colour budget and maps every pixel near its source', () => {
    const w = 64
    const h = 64
    const rgba = new Uint8ClampedArray(w * h * 4)
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) rgba.set([x * 4, y * 4, 128, 255], (y * w + x) * 4)
    }
    const frame = { width: w, height: h, rgba, delayCs: 10 }
    const palette = buildGifPalette([frame], { colors: 16 })
    expect(palette.colors).toHaveLength(16)
    const out = allFrames(encodeGif([frame], { colors: 16 }))[0]
    let worst = 0
    for (let i = 0; i < w * h; i += 1) {
      const d = Math.abs(out[i * 4] - rgba[i * 4]) + Math.abs(out[i * 4 + 1] - rgba[i * 4 + 1])
      worst = Math.max(worst, d)
    }
    // 16 boxes over a 256×256 red/green plane: each side about 64, so under 64 in total.
    expect(worst).toBeLessThan(64)
  })

  it('median cut returns the mean of each box', () => {
    const counts = new Uint32Array(32768)
    const sums = new Float64Array(32768 * 3)
    const add = (r: number, g: number, b: number, n: number) => {
      const bin = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
      counts[bin] += n
      sums[bin * 3] += r * n
      sums[bin * 3 + 1] += g * n
      sums[bin * 3 + 2] += b * n
    }
    add(0, 0, 0, 10)
    add(8, 0, 0, 10)
    add(248, 0, 0, 5)
    const two = medianCut(counts, sums, 2).sort((a, b) => a.r - b.r)
    expect(two).toEqual([
      { r: 4, g: 0, b: 0 },
      { r: 248, g: 0, b: 0 },
    ])
  })

  it('dithering keeps the average tone of a colour the palette lacks', () => {
    // A black-and-white palette, then a flat mid grey indexed against it.
    const w = 32
    const h = 32
    const bw = solid(w, h, [0, 0, 0, 255])
    bw.fill(255, 0, (w * h * 4) / 2)
    const palette = buildGifPalette([{ width: w, height: h, rgba: bw, delayCs: 10 }])
    expect(palette.colors).toHaveLength(2)
    const grey = { width: w, height: h, rgba: solid(w, h, [128, 128, 128, 255]), delayCs: 10 }
    const flat = indexGifFrame(grey, palette)
    const dithered = indexGifFrame(grey, palette, { dither: true })
    const mean = (idx: Uint8Array) => idx.reduce((s, i) => s + palette.colors[i].r, 0) / idx.length
    expect(new Set(flat).size).toBe(1)
    expect(new Set(dithered).size).toBe(2)
    expect(Math.abs(mean(dithered) - 128)).toBeLessThan(8)
  })

  it('writes a transparent slot, disposal 2, and the loop count', () => {
    const w = 4
    const h = 4
    const a = solid(w, h, [255, 0, 0, 255])
    a.set([0, 0, 0, 0], 0)
    const b = solid(w, h, [0, 0, 255, 255])
    const bytes = encodeGif(
      [
        { width: w, height: h, rgba: a, delayCs: 20 },
        { width: w, height: h, rgba: b, delayCs: 30 },
      ],
      { transparent: true, plays: 3 },
    )
    const gif = parseGif(bytes)
    expect(gif.loopCount).toBe(2)
    expect(playsFromLoopCount(gif.loopCount)).toBe(3)
    expect(gif.frames[0].disposal).toBe(2)
    expect(gif.frames[0].transparentIndex).not.toBeNull()
    expect(gif.frames.map((f) => f.delayCs)).toEqual([20, 30])
    const [first] = allFrames(bytes)
    expect(pixel(first, w, 0, 0)).toEqual([0, 0, 0, 0])
    expect(pixel(first, w, 1, 0)).toEqual([255, 0, 0, 255])
  })

  it('loops forever by default and omits the loop block for a single play', () => {
    const f = { width: 2, height: 2, rgba: solid(2, 2, [9, 9, 9, 255]), delayCs: 10 }
    expect(parseGif(encodeGif([f, f])).loopCount).toBe(0)
    expect(parseGif(encodeGif([f, f], { plays: 1 })).loopCount).toBeNull()
  })
})

/* ---------- GIF decoder ---------- */

describe('gif decoder', () => {
  it('reorders interlaced rows', () => {
    expect(interlacedRows(10)).toEqual([0, 8, 4, 2, 6, 1, 3, 5, 7, 9])
    // A 1×8 image whose rows are stored in interlace order 0,4,2,6,1,3,5,7.
    const stored = [0, 4, 2, 6, 1, 3, 5, 7].map((row) => row % 4)
    const bytes = handGif(1, 8, PAL4, [{ left: 0, top: 0, width: 1, height: 8, indices: stored, interlaced: true }])
    const gif = parseGif(bytes)
    expect(gif.frames[0].interlaced).toBe(true)
    expect([...gif.frames[0].indices]).toEqual([0, 1, 2, 3, 0, 1, 2, 3])
  })

  it('applies disposal 1 (keep), 2 (clear) and 3 (restore) with offsets and local tables', () => {
    const bytes = handGif(
      3,
      3,
      PAL4,
      [
        // Full red, kept.
        { left: 0, top: 0, width: 3, height: 3, indices: Array(9).fill(1), disposal: 1 },
        // Green centre, restored afterwards.
        { left: 1, top: 1, width: 1, height: 1, indices: [2], disposal: 3 },
        // Blue corner from a local table, then cleared.
        { left: 0, top: 0, width: 1, height: 1, indices: [1], local: [9, 9, 9, 0, 0, 255], disposal: 2 },
        // A transparent 2×1 strip: index 0 is see-through, index 3 is blue.
        { left: 1, top: 2, width: 2, height: 1, indices: [0, 3], transparent: 0 },
      ],
      0,
    )
    const gif = parseGif(bytes)
    expect(gif.loopCount).toBe(0)
    const [f1, f2, f3, f4] = allFrames(bytes)
    expect(pixel(f1, 3, 1, 1)).toEqual([255, 0, 0, 255])
    expect(pixel(f2, 3, 1, 1)).toEqual([0, 255, 0, 255])
    // Disposal 3 on frame 2: the centre is red again before frame 3 draws.
    expect(pixel(f3, 3, 1, 1)).toEqual([255, 0, 0, 255])
    expect(pixel(f3, 3, 0, 0)).toEqual([0, 0, 255, 255])
    // Disposal 2 on frame 3 cleared the corner to transparent.
    expect(pixel(f4, 3, 0, 0)).toEqual([0, 0, 0, 0])
    // Transparent index leaves red underneath; index 3 paints blue.
    expect(pixel(f4, 3, 1, 2)).toEqual([255, 0, 0, 255])
    expect(pixel(f4, 3, 2, 2)).toEqual([0, 0, 255, 255])
  })

  it('reads a GIF87a with no extensions', () => {
    const bytes = handGif(2, 1, PAL4, [{ left: 0, top: 0, width: 2, height: 1, indices: [1, 3] }])
    bytes.set(new TextEncoder().encode('GIF87a'), 0)
    const gif = parseGif(bytes)
    expect(gif.version).toBe('87a')
    expect(gif.loopCount).toBeNull()
    expect(pixel(allFrames(bytes)[0], 2, 1, 0)).toEqual([0, 0, 255, 255])
  })

  it('handles the KwKwK code and stops cleanly on short data', () => {
    const run = new Uint8Array(50).fill(1)
    expect(lzwDecodeGif(lzwEncode(run, 2), 2, 50)).toEqual(run)
    const cut = lzwEncode(Uint8Array.from([1, 2, 3, 0, 1, 2, 3, 0]), 2).subarray(0, 2)
    expect(lzwDecodeGif(cut, 2, 8)).toHaveLength(8)
  })

  it('rejects files that are not GIFs', () => {
    expect(() => parseGif(new TextEncoder().encode('not a gif at all'))).toThrow(/not a GIF/)
  })

  it('treats tiny delays the way browsers do', () => {
    expect(effectiveDelayMs(0)).toBe(100)
    expect(effectiveDelayMs(1)).toBe(100)
    expect(effectiveDelayMs(4)).toBe(40)
  })
})

/* ---------- GIF maker maths ---------- */

describe('gif maker sizing', () => {
  it('sizes the output from a width and shape', () => {
    expect(gifOutputSize({ width: 1600, height: 900 }, 480, 'first')).toEqual({ width: 480, height: 270 })
    expect(gifOutputSize({ width: 1, height: 1 }, 400, '9:16')).toEqual({ width: 400, height: 711 })
    // Tall shapes are held under the edge limit.
    expect(gifOutputSize({ width: 1, height: 1 }, 1600, '9:16')).toEqual({ width: 900, height: 1600 })
  })

  it('fits or fills a picture', () => {
    expect(placeImage({ width: 200, height: 100 }, { width: 100, height: 100 }, 'fit')).toEqual({
      x: 0,
      y: 25,
      width: 100,
      height: 50,
    })
    expect(placeImage({ width: 200, height: 100 }, { width: 100, height: 100 }, 'fill')).toEqual({
      x: -50,
      y: 0,
      width: 200,
      height: 100,
    })
  })

  it('converts delays and estimates size', () => {
    expect(msToCs(100)).toBe(10)
    expect(msToCs(5)).toBe(2)
    expect(msToCs(1234)).toBe(123)
    expect(estimateGifBytes([1000, 3000], 10)).toBe(20800)
    expect(estimateGifBytes([], 10)).toBe(0)
    expect(playsLabel(0)).toBe('Loops forever')
    expect(playsLabel(1)).toBe('Plays once')
    expect(playsLabel(3)).toBe('Plays 3 times')
  })
})

/* ---------- video frames ---------- */

describe('video frame helpers', () => {
  it('spreads frames through the middle of each slice', () => {
    expect(evenTimes(10, 4)).toEqual([1.25, 3.75, 6.25, 8.75])
    expect(evenTimes(0, 4)).toEqual([0])
  })

  it('lists interval times and caps long runs', () => {
    expect(intervalTimes(10, 3)).toEqual({ times: [0, 3, 6, 9], capped: false })
    expect(intervalTimes(1, 0.3).times).toEqual([0, 0.3, 0.6, 0.9])
    const long = intervalTimes(3600, 1, 300)
    expect(long.times).toHaveLength(300)
    expect(long.capped).toBe(true)
  })

  it('steps by a frame and stays in the clip', () => {
    expect(stepTime(1, 1 / 30, 10)).toBe(1.033)
    expect(stepTime(0.01, -1 / 30, 10)).toBe(0)
    expect(stepTime(9.99, 1, 10)).toBe(9.999)
  })

  it('formats timestamps', () => {
    expect(formatTimestamp(75.25)).toBe('1:15.250')
    expect(formatTimestamp(3725.5, 1)).toBe('1:02:05.5')
    expect(formatTimestamp(59.9996)).toBe('1:00.000')
    expect(formatTimestamp(4, 0)).toBe('0:04')
    expect(fileTimestamp(75.25)).toBe('00-01-15-250')
    expect(fileTimestamp(3725.5)).toBe('01-02-05-500')
  })

  it('lays out a contact sheet', () => {
    const sheet = contactSheetLayout({ count: 5, columns: 2, width: 410, aspect: 2, gap: 10, header: 40 })
    expect(sheet.width).toBe(410)
    expect(sheet.cells[0]).toEqual({ x: 10, y: 50, width: 190, height: 95 })
    expect(sheet.cells[1]).toEqual({ x: 210, y: 50, width: 190, height: 95 })
    expect(sheet.cells[4]).toEqual({ x: 10, y: 260, width: 190, height: 95 })
    expect(sheet.height).toBe(40 + 10 + 3 * 105)
  })

  it('estimates a frame rate and snaps to common rates', () => {
    const at = (fps: number, n: number) => Array.from({ length: n }, (_, i) => i / fps)
    expect(estimateFps(at(30, 20))).toBe(30)
    expect(estimateFps(at(29.97, 20))).toBe(29.97)
    expect(estimateFps(at(25, 20))).toBe(25)
    // A dropped frame does not move the median.
    const dropped = at(24, 20).filter((_, i) => i !== 7)
    expect(estimateFps(dropped)).toBe(24)
    expect(estimateFps(at(17, 20))).toBe(17)
    expect(estimateFps([0, 0.1])).toBeNull()
  })

  it('names video types', () => {
    expect(videoTypeLabel('a.mp4', 'video/mp4')).toBe('MP4')
    expect(videoTypeLabel('a.mov', 'video/quicktime')).toBe('QuickTime (MOV)')
    expect(videoTypeLabel('clip.mkv', '')).toBe('MKV')
  })
})

/* ---------- video transform ---------- */

describe('video transform geometry', () => {
  it('swaps sides for quarter turns', () => {
    expect(orientedSize(1920, 1080, 90)).toEqual({ width: 1080, height: 1920 })
    expect(orientedSize(1920, 1080, 180)).toEqual({ width: 1920, height: 1080 })
    expect(turn(0, -90)).toBe(270)
    expect(turn(270, 90)).toBe(0)
    expect(ratioValue('9:16')).toBeCloseTo(0.5625)
    expect(ratioValue('free')).toBeNull()
  })

  it('crops the largest rect of a ratio and positions it', () => {
    const frame = { width: 1920, height: 1080 }
    expect(cropRect(frame, { ratio: '9:16', x: 0.5, y: 0.5, zoom: 1 })).toEqual({
      x: 657,
      y: 0,
      width: 606,
      height: 1080,
    })
    expect(cropRect(frame, { ratio: '1:1', x: 0, y: 0.5, zoom: 1 })).toEqual({ x: 0, y: 0, width: 1080, height: 1080 })
    expect(cropRect(frame, { ratio: '1:1', x: 1, y: 1, zoom: 0.5 })).toEqual({
      x: 1380,
      y: 540,
      width: 540,
      height: 540,
    })
    expect(cropRect(frame, { ratio: 'original', x: 0.5, y: 0.5, zoom: 1 })).toEqual({
      x: 0,
      y: 0,
      width: 1920,
      height: 1080,
    })
    expect(cropRect(frame, { ratio: 'free', x: 0.5, y: 0.5, zoom: 1, freeWidth: 0.5, freeHeight: 0.25 })).toEqual({
      x: 480,
      y: 405,
      width: 960,
      height: 270,
    })
  })

  it('scales the output down to a short edge, never up, with even sides', () => {
    expect(outputSize({ width: 1080, height: 1920 }, 720)).toEqual({ width: 720, height: 1280 })
    expect(outputSize({ width: 640, height: 360 }, 1080)).toEqual({ width: 640, height: 360 })
    expect(outputSize({ width: 1001, height: 1001 }, 0)).toEqual({ width: 1000, height: 1000 })
  })

  it('orients corners for each rotation and flip', () => {
    const corner = (rotation: 0 | 90 | 180 | 270, flipH = false, flipV = false) =>
      applyMatrix(orientMatrix(4, 2, rotation, flipH, flipV), 0, 0)
    // The source's top-left corner after each turn of a 4×2 frame.
    expect(corner(0)).toEqual({ x: 0, y: 0 })
    expect(corner(90)).toEqual({ x: 2, y: 0 })
    expect(corner(180)).toEqual({ x: 4, y: 2 })
    expect(corner(270)).toEqual({ x: 0, y: 4 })
    expect(corner(0, true)).toEqual({ x: 4, y: 0 })
    expect(corner(0, false, true)).toEqual({ x: 0, y: 2 })
    // Mirroring happens in the turned frame (2 wide after a quarter turn).
    expect(corner(90, true)).toEqual({ x: 0, y: 0 })
  })

  it('maps the crop onto the whole output', () => {
    const source = { width: 1920, height: 1080 }
    const crop = cropRect(orientedSize(1920, 1080, 90), { ratio: '1:1', x: 0.5, y: 0.5, zoom: 1 })
    const output = outputSize(crop, 720)
    const m = transformMatrix({ source, rotation: 90, flipH: false, flipV: false, crop, output })
    // Rotated frame is 1080×1920; the square crop starts at y = 420.
    expect(crop).toEqual({ x: 0, y: 420, width: 1080, height: 1080 })
    expect(output).toEqual({ width: 720, height: 720 })
    // Source (420, 1080) → turned (0, 420) → crop corner → output origin.
    const origin = applyMatrix(m, 420, 1080)
    expect(origin.x).toBeCloseTo(0)
    expect(origin.y).toBeCloseTo(0)
    const far = applyMatrix(m, 1500, 0)
    expect(far.x).toBeCloseTo(720)
    expect(far.y).toBeCloseTo(720)
  })

  it('works out the output length at a speed', () => {
    expect(outputDuration(2, 12, 2)).toBe(5)
    expect(outputDuration(0, 10, 0.25)).toBe(40)
  })
})
