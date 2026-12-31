// @vitest-environment node
import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { changedBox, encodeAnimation, gifDelays, sizeFromSample, type AnimJob, type StillWebp } from '../lib/animEncode'
import { filterRows, readApng } from '../lib/apng'
import { readAnimatedWebp } from '../lib/animWebp'
import { compositeGif, parseGif } from '../lib/gifDecode'
import { lossyIndices } from '../lib/gifDelta'
import { encodeGif, lzwEncode } from '../lib/gif'
import { animationBeats, captionsAt, MOST_BEATS, sampleBeats, type Caption } from '../lib/gifMaker'

type Paint = (x: number, y: number, frame: number) => [number, number, number, number?]
const W = 40
const H = 30
const draw = (paint: Paint, at: number) => {
  const rgba = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y += 1)
    for (let x = 0; x < W; x += 1) {
      const [r, g, b, a = 255] = paint(x, y, at)
      rgba.set([r, g, b, a], (y * W + x) * 4)
    }
  return rgba
}
const JOB: AnimJob = {
  kind: 'gif',
  width: W,
  height: H,
  delays: [100, 100, 100],
  plays: 0,
  colors: 256,
  dither: false,
  transparent: false,
  lossy: 0,
  quality: 0.8,
}
const noWebp: StillWebp = () => Promise.reject(new Error('no'))
const make = (paint: Paint, job: Partial<AnimJob>, still = noWebp) =>
  encodeAnimation({ ...JOB, ...job }, async (at) => draw(paint, at), still)
const times = (count: number, ms = 100) => Array.from({ length: count }, () => ms)

/** A red block walks over a still background of many colours. */
const walking: Paint = (x, y, at) =>
  x >= at * 4 && x < at * 4 + 6 && y > 10 && y < 18 ? [230, 20, 20] : [x * 6, y * 8, (x * y) % 256]
/** Everything changes, with more colours than one palette can hold. */
const busy: Paint = (x, y, at) => [(x * 6 + at * 40) % 256, (y * 8 + at * 20) % 256, (x * y + at * 60) % 256]

describe('GIF', () => {
  it('shows every frame as it was drawn, and stores only what changed', async () => {
    const flat: Paint = (x, y, at) =>
      x >= at * 4 && x < at * 4 + 6 && y > 10 && y < 18 ? [230, 20, 20] : [(x >> 3) * 40, (y >> 3) * 60, 90]
    const { bytes, sizes, frames } = await make(flat, { delays: times(6) })
    const gif = parseGif(bytes)
    expect(frames).toBe(6)
    expect(gif.frames.slice(1).every((frame) => frame.width <= 10 && frame.height === 7)).toBe(true)
    Array.from(compositeGif(gif), (rgba) => rgba.slice()).forEach((rgba, at) =>
      expect(rgba, `frame ${at}`).toEqual(draw(flat, at)),
    )
    expect(Math.max(...sizes.slice(1))).toBeLessThan(sizes[0])
    const whole = encodeGif(times(6).map((_, at) => ({ width: W, height: H, rgba: draw(flat, at), delayCs: 10 })))
    expect(bytes.length).toBeLessThan(whole.length * 0.7)
  })

  it('writes a frame that stays the same only once', async () => {
    const { bytes, frames, sizes } = await make((x) => [x, 0, 0], { delays: times(5, 200) })
    expect(frames).toBe(1)
    expect(sizes.slice(1)).toEqual([0, 0, 0, 0])
    expect(parseGif(bytes).frames[0].delayCs).toBe(100)
  })

  it('never loses time when a still picture stays for longer than one frame can', async () => {
    const { bytes } = await make((x) => [x, 0, 0], { delays: times(20, 60_000) })
    const total = parseGif(bytes).frames.reduce((sum, frame) => sum + frame.delayCs, 0)
    expect(total).toBe(120_000)
  })

  it('keeps see-through parts see-through when something moves away', async () => {
    const ghost: Paint = (x, _y, at) => (x >= at * 8 && x < at * 8 + 8 ? [200, 30, 30] : [0, 0, 0, 0])
    const { bytes } = await make(ghost, { delays: times(4), transparent: true })
    const shots = Array.from(compositeGif(parseGif(bytes)), (rgba) => rgba.slice())
    shots.forEach((rgba, at) => {
      for (let x = 0; x < W; x += 1) expect(rgba[x * 4 + 3] > 0, `${at}:${x}`).toBe(x >= at * 8 && x < at * 8 + 8)
    })
  })

  it('covers the whole picture with the first frame, so no app paints the rest', async () => {
    const corner: Paint = (x, y) => (x < 4 && y < 4 ? [200, 30, 30] : [0, 0, 0, 0])
    const [first] = parseGif((await make(corner, { delays: [100], transparent: true })).bytes).frames
    expect([first.left, first.top, first.width, first.height]).toEqual([0, 0, W, H])
  })

  it('gets smaller as more detail may go, and stays close to the picture', async () => {
    const noise: Paint = (x, y) => {
      const n = ((x * 7919 + y * 104729) % 23) - 11
      return [120 + n + x, 130 + n + y, 140 + n]
    }
    const sizes = []
    for (const lossy of [0, 30, 100]) {
      const { bytes } = await make(noise, { delays: [100], lossy })
      sizes.push(bytes.length)
      const [shown] = Array.from(compositeGif(parseGif(bytes)), (rgba) => rgba.slice())
      const want = draw(noise, 0)
      let off = 0
      for (let i = 0; i < want.length; i += 1) off += Math.abs(shown[i] - want[i])
      expect(off / want.length).toBeLessThan(lossy ? 12 : 4)
    }
    expect(sizes[1]).toBeLessThan(sizes[0] * 0.95)
    expect(sizes[2]).toBeLessThan(sizes[1])
  })

  it('gives each frame its own colours when one list is not enough', async () => {
    const { bytes } = await make(busy, { delays: times(3) })
    const gif = parseGif(bytes)
    expect(gif.frames.some((frame) => frame.palette !== gif.globalPalette)).toBe(true)
    Array.from(compositeGif(gif), (rgba) => rgba.slice()).forEach((rgba, at) => {
      const want = draw(busy, at)
      let off = 0
      for (let i = 0; i < want.length; i += 1) off += Math.abs(rgba[i] - want[i])
      expect(off / want.length).toBeLessThan(6)
    })
  })

  it('leaves see-through pixels alone and never bends a colour at strength 0', () => {
    const palette = {
      colors: [0, 10, 20, 0].map((r) => ({ r, g: r, b: r })),
      lookup: new Uint8Array(),
      exact: new Map(),
      transparentIndex: 3,
    }
    const indices = Uint8Array.from({ length: 4000 }, (_, i) => (i * i + (i >> 3)) % 4)
    expect(lossyIndices(indices, palette, 0)).toEqual(indices)
    const bent = lossyIndices(indices, palette, 100)
    for (let i = 0; i < indices.length; i += 1) expect(bent[i] === 3).toBe(indices[i] === 3)
    expect(lzwEncode(bent, 2).length).toBeLessThan(lzwEncode(indices, 2).length)
  })

  it('keeps the total time when delays are rounded to hundredths', () => {
    expect(gifDelays(times(30, 33.3)).reduce((sum, one) => sum + one, 0)).toBe(100)
    expect(Math.min(...gifDelays(times(10, 5)))).toBe(2)
  })
})

/** Undoes the row filters of an 8-bit RGBA PNG. */
function pixelsOf(png: Uint8Array): { width: number; rgba: Uint8ClampedArray } {
  const view = new DataView(png.buffer, png.byteOffset)
  const [width, height] = [view.getUint32(16), view.getUint32(20)]
  const data: Uint8Array[] = []
  for (let at = 8; at < png.length; at += 12 + view.getUint32(at))
    if (String.fromCharCode(...png.subarray(at + 4, at + 8)) === 'IDAT')
      data.push(png.subarray(at + 8, at + 8 + view.getUint32(at)))
  return { width, rgba: unfilter(inflateSync(Buffer.concat(data)), width, height) }
}
function unfilter(raw: Uint8Array, width: number, height: number): Uint8ClampedArray {
  const row = width * 4
  const out = new Uint8ClampedArray(row * height)
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < row; x += 1) {
      const a = x >= 4 ? out[y * row + x - 4] : 0
      const b = y ? out[(y - 1) * row + x] : 0
      const c = y && x >= 4 ? out[(y - 1) * row + x - 4] : 0
      const p = a + b - c
      const near = [a, b, c].reduce((best, one) => (Math.abs(p - one) < Math.abs(p - best) ? one : best), a)
      const kind = raw[y * (row + 1)]
      out[y * row + x] = (raw[y * (row + 1) + 1 + x] + [0, a, b, (a + b) >> 1, near][kind]) & 255
    }
  return out
}

describe('animated PNG', () => {
  it('undoes its own row filters', () => {
    const rgba = draw(busy, 1)
    expect(unfilter(filterRows(rgba, W, H), W, H)).toEqual(rgba)
  })

  it('comes back as it was drawn, with solid and with half see-through pixels', async () => {
    const soft: Paint = (x, y, at) => [x * 6, y * 8, at * 50, x > at * 8 ? 255 : 90]
    for (const paint of [walking, soft]) {
      const { bytes } = await make(paint, { kind: 'apng', delays: times(5, 120), plays: 3 })
      const parts = readApng(bytes)!
      expect([parts.width, parts.height, parts.plays, parts.frames.length]).toEqual([W, H, 3, 5])
      const shown = new Uint8ClampedArray(W * H * 4)
      for (const [at, frame] of parts.frames.entries()) {
        const { rgba, width } = pixelsOf(new Uint8Array(await frame.still.arrayBuffer()))
        expect(width).toBe(frame.width)
        expect(frame.ms).toBe(120)
        for (let y = 0; y < frame.height; y += 1)
          for (let x = 0; x < frame.width; x += 1) {
            const from = (y * frame.width + x) * 4
            if (frame.over && !rgba[from + 3]) continue
            shown.set(rgba.subarray(from, from + 4), ((y + frame.top) * W + x + frame.left) * 4)
          }
        expect(shown, `frame ${at}`).toEqual(draw(paint, at))
      }
    }
  })

  it('adds the time of frames that look the same, even past a minute', async () => {
    const { bytes, frames } = await make((x) => [x, 0, 0], { kind: 'apng', delays: times(3, 60_000) })
    expect(frames).toBe(1)
    expect(readApng(bytes)!.frames[0].ms).toBe(180_000)
  })

  it('says no to files that are not animated or are broken', async () => {
    const { bytes } = await make(walking, { kind: 'apng' })
    expect(readApng(new Uint8Array(5))).toBeNull()
    expect(readApng(parseGif(await make(walking, {}).then((one) => one.bytes)).frames[0].indices)).toBeNull()
    for (let cut = 0; cut < bytes.length; cut += 37) expect(() => readApng(bytes.slice(0, cut))).not.toThrow()
  })
})

describe('animated WebP', () => {
  const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24]
  const asked: number[][] = []
  /** A stand-in for the browser: a file with one picture chunk of an odd length. */
  const still: StillWebp = async (_rgba, width, height) => {
    asked.push([width, height])
    const body = [47, 1, 2, 3, 0x10, 6, width]
    return Uint8Array.from([
      82,
      73,
      70,
      70,
      ...u32(20),
      87,
      69,
      66,
      80,
      86,
      80,
      56,
      76,
      ...u32(body.length),
      ...body,
      0,
    ])
  }

  it('stores the changed part at an even place, and can be read back', async () => {
    const odd: Paint = (x, y, at) => (at && x >= 7 && x < 12 && y >= 5 && y < 9 ? [at * 90, 0, 0] : [9, 9, 9])
    const { bytes, frames } = await make(odd, { kind: 'webp', delays: [100, 250, 70, 30], plays: 2 }, still)
    const parts = readAnimatedWebp(bytes)!
    expect(frames).toBe(parts.frames.length)
    expect([parts.width, parts.height, parts.plays]).toEqual([W, H, 2])
    expect(parts.frames.map(({ left, top, width, height, ms, over }) => [left, top, width, height, ms, over])).toEqual([
      [0, 0, W, H, 100, false],
      [6, 4, 6, 5, 250, false],
      [6, 4, 6, 5, 70, false],
      [6, 4, 6, 5, 30, false],
    ])
    expect(asked.slice(-4)).toEqual([
      [W, H],
      [6, 5],
      [6, 5],
      [6, 5],
    ])
    expect(new DataView(bytes.buffer).getUint32(4, true)).toBe(bytes.length - 8)
    const first = new Uint8Array(await parts.frames[0].still.arrayBuffer())
    expect(String.fromCharCode(...first.subarray(8, 16))).toBe('WEBPVP8L')
    for (let cut = 0; cut < bytes.length; cut += 5) expect(() => readAnimatedWebp(bytes.slice(0, cut))).not.toThrow()
  })

  it('stops when the browser gives something other than WebP', async () => {
    await expect(make(walking, { kind: 'webp' }, async () => new Uint8Array(40))).rejects.toThrow('WebP')
  })
})

describe('the order of play', () => {
  const beats = (delays: number[], order: 'forward' | 'backward' | 'both', fadeMs = 0, repeats = true) =>
    animationBeats(delays, { order, fadeMs, repeats })
  it('goes forwards, backwards and there and back', () => {
    const delays = [100, 200, 300]
    expect(beats(delays, 'forward').map((beat) => beat.at)).toEqual([0, 1, 2])
    expect(beats(delays, 'backward').map((beat) => [beat.at, beat.ms])).toEqual([
      [2, 300],
      [1, 200],
      [0, 100],
    ])
    expect(beats(delays, 'both').map((beat) => beat.at)).toEqual([0, 1, 2, 1])
    expect(beats([100, 200], 'both').map((beat) => beat.at)).toEqual([0, 1])
  })

  it('fades into the next frame, and back to the first only when it repeats', () => {
    const fading = beats([500, 500], 'forward', 200)
    expect(fading.map(({ at, to }) => `${at}${to}`).join(' ')).toBe('00 01 01 01 01 11 10 10 10 10')
    expect(fading.reduce((sum, beat) => sum + beat.ms, 0)).toBe(1400)
    expect(beats([500, 500], 'forward', 200, false).filter((beat) => beat.mix).length).toBe(4)
    expect(beats([500], 'forward', 200)).toHaveLength(1)
  })

  it('makes fewer steps for a long animation', () => {
    for (const count of [100, 300, 900])
      expect(beats(times(count), 'forward', 1000).length).toBeLessThanOrEqual(MOST_BEATS)
  })
})

describe('captions and the guess at the size', () => {
  it('finds the words for a frame', () => {
    const caption = (text: string, from: number, to: number, place: Caption['place'] = 'bottom'): Caption => ({
      id: text,
      text,
      from,
      to,
      place,
    })
    const all = [caption('नमस्ते', 1, 3), caption('two', 2, 2), caption('up', 3, 9, 'top'), caption('  ', 1, 9)]
    expect(captionsAt(all, 0)).toEqual([{ place: 'bottom', text: 'नमस्ते' }])
    expect(captionsAt(all, 1)).toEqual([{ place: 'bottom', text: 'नमस्ते\ntwo' }])
    expect(captionsAt(all, 2).map((one) => one.place)).toEqual(['top', 'bottom'])
    expect(captionsAt(all, 9)).toEqual([])
  })

  it('guesses within a fifth from six frames', async () => {
    const real = await make(walking, { delays: times(8) })
    const picks = sampleBeats(8)
    const sample = await encodeAnimation(
      { ...JOB, delays: times(picks.length) },
      async (at) => draw(walking, picks[at]),
      noWebp,
    )
    const guess = sizeFromSample(sample.sizes, 8)
    expect(Math.abs(guess - real.bytes.length) / real.bytes.length).toBeLessThan(0.2)
  })

  it('finds the changed box', () => {
    const [a, b] = [draw(walking, 0), draw(walking, 1)]
    expect(changedBox(b, a, W, H)).toEqual({ left: 0, top: 11, width: 10, height: 7 })
    expect(changedBox(a, a, W, H)).toBeNull()
  })
})
