import { describe, expect, it } from 'vitest'
import { encodeGif, type GifFrame } from '../lib/gif'
import { compositeGif, parseGif } from '../lib/gifDecode'
import { getTool, searchTools } from '../registry'
import { toolsForFiles } from '../lib/fileRoutes'
import { editedSize, editGif, framesInOrder, scaler, timeline, type GifEdit } from '../lib/gifEdit'

type Paint = (x: number, y: number, frame: number) => [number, number, number, number?]

const frame = (width: number, height: number, at: number, paint: Paint, delayCs = 10): GifFrame => {
  const rgba = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a = 255] = paint(x, y, at)
      rgba.set([r, g, b, a], (y * width + x) * 4)
    }
  return { width, height, rgba, delayCs }
}
const gifOf = (width: number, height: number, count: number, paint: Paint, transparent = false) =>
  parseGif(
    encodeGif(
      Array.from({ length: count }, (_, at) => frame(width, height, at, paint)),
      { transparent },
    ),
  )

const PLAIN: GifEdit = {
  start: 0,
  end: 999,
  crop: null,
  width: 40,
  speed: 1,
  direction: 'forward',
  keepEvery: 1,
  colors: 256,
  dither: false,
  tolerance: 0,
  hardEdges: false,
  plays: 0,
}
const shots = (bytes: Uint8Array) => Array.from(compositeGif(parseGif(bytes)), (rgba) => rgba.slice())
const pixel = (rgba: Uint8ClampedArray, width: number, x: number, y: number) => [
  ...rgba.slice((y * width + x) * 4, (y * width + x) * 4 + 4),
]
/** A red block that walks to the right over a still background of many colours. */
const walking: Paint = (x, y, at) =>
  x >= at * 4 && x < at * 4 + 6 && y > 10 && y < 18 ? [230, 20, 20] : [x * 6, y * 8, 90]

describe('timeline', () => {
  const beats = (delays: number[], edit: Partial<GifEdit>) =>
    timeline(delays, { ...PLAIN, ...edit }).map((beat) => [beat.index, beat.delayCs])

  it('trims, turns round and plays there and back', () => {
    const delays = [100, 200, 300, 400]
    expect(beats(delays, { start: 1, end: 2 })).toEqual([
      [1, 20],
      [2, 30],
    ])
    expect(beats(delays, { direction: 'backward' }).map(([index]) => index)).toEqual([3, 2, 1, 0])
    expect(beats(delays, { direction: 'both' }).map(([index]) => index)).toEqual([0, 1, 2, 3, 2, 1])
    expect(beats([100], { direction: 'both', start: 5, end: 2 })).toEqual([[0, 10]])
  })

  it('keeps the total time at any speed, and never goes under two hundredths', () => {
    const delays = Array.from({ length: 50 }, () => 30)
    for (const speed of [0.25, 0.7, 1, 1.3, 2, 4, 8]) {
      const made = beats(delays, { speed })
      expect(made.reduce((sum, [, cs]) => sum + cs, 0)).toBeCloseTo(150 / speed, -1)
      expect(Math.min(...made.map(([, cs]) => cs))).toBeGreaterThanOrEqual(2)
    }
    expect(beats(delays, { speed: 8 }).length).toBeLessThan(20)
  })

  it('gives the time of dropped frames to the ones that stay', () => {
    expect(beats([100, 100, 100, 100, 100], { keepEvery: 2 })).toEqual([
      [0, 20],
      [2, 20],
      [4, 10],
    ])
  })
})

describe('GIF editor', () => {
  const gif = gifOf(40, 30, 8, walking)

  it('changes nothing that was not asked for', () => {
    const before = Array.from(compositeGif(gif), (rgba) => rgba.slice())
    const { bytes, frames } = editGif(gif, PLAIN)
    expect(frames).toBe(8)
    expect(shots(bytes)).toEqual(before)
  })

  it('stores only what changed', () => {
    const parsed = parseGif(editGif(gif, PLAIN).bytes)
    expect(parsed.frames[0]).toMatchObject({ width: 40, height: 30 })
    for (const part of parsed.frames.slice(1)) expect(part.width * part.height).toBeLessThan(100)
    const whole = encodeGif(Array.from({ length: 8 }, (_, at) => frame(40, 30, at, walking)))
    expect(editGif(gif, PLAIN).bytes.length).toBeLessThan(whole.length / 2)
  })

  it('plays backwards', () => {
    const forward = shots(editGif(gif, PLAIN).bytes)
    expect(shots(editGif(gif, { ...PLAIN, direction: 'backward' }).bytes)).toEqual(forward.reverse())
  })

  it('crops and resizes', () => {
    const edit = { ...PLAIN, crop: { x: 10, y: 5, width: 20, height: 20 }, width: 20 }
    expect(editedSize(gif, edit)).toEqual({ width: 20, height: 20 })
    const [first] = shots(editGif(gif, edit).bytes)
    const [whole] = Array.from(compositeGif(gif), (rgba) => rgba.slice())
    expect(pixel(first, 20, 3, 2)).toEqual(pixel(whole, 40, 13, 7))
    const small = editGif(gif, { ...PLAIN, width: 10 })
    expect(small).toMatchObject({ width: 10, height: 8 })
    expect(parseGif(small.bytes)).toMatchObject({ width: 10, height: 8 })
  })

  it('keeps see-through pixels see-through when things move', () => {
    const ball: Paint = (x, y, at) => (x >= at * 5 && x < at * 5 + 5 ? [10, 200, 30] : [0, 0, 0, 0])
    const source = gifOf(40, 10, 6, ball, true)
    const before = Array.from(compositeGif(source), (rgba) => rgba.slice())
    const made = shots(editGif(source, PLAIN).bytes)
    made.forEach((rgba, at) => {
      for (let x = 0; x < 40; x += 1) {
        const [wanted, got] = [pixel(before[at], 40, x, 4), pixel(rgba, 40, x, 4)]
        expect(got[3], `frame ${at} x ${x}`).toBe(wanted[3])
        if (wanted[3]) expect(got).toEqual(wanted)
      }
    })
  })

  it('keeps more than 256 colours when frames had their own', () => {
    const paint: Paint = (x, y, at) => [x * 6, y * 8, at * 30]
    // Every frame has 200 colours of its own, 1000 in all.
    const frames = Array.from({ length: 5 }, (_, at) => parseGif(encodeGif([frame(20, 10, at, paint)])).frames[0])
    const source = { ...parseGif(encodeGif([frame(20, 10, 0, paint)])), frames, globalPalette: null }
    const before = Array.from(compositeGif(source), (rgba) => rgba.slice())
    expect(shots(editGif(source, { ...PLAIN, width: 20 }).bytes)).toEqual(before)
  })

  it('merges frames that look the same, and keeps the time', () => {
    const still = gifOf(10, 10, 6, () => [1, 2, 3])
    const made = editGif(still, { ...PLAIN, width: 10 })
    expect(made.frames).toBe(1)
    expect(parseGif(made.bytes).frames[0].delayCs).toBe(60)
  })

  it('gets smaller with fewer colours and a tolerance', () => {
    const noisy = gifOf(40, 30, 6, (x, y, at) => {
      const n = (x * 7 + y * 13 + at * 5) % 9
      return [100 + x + n, 90 + y + n, 120 + n]
    })
    const best = editGif(noisy, PLAIN).bytes.length
    expect(editGif(noisy, { ...PLAIN, colors: 32 }).bytes.length).toBeLessThan(best)
    expect(editGif(noisy, { ...PLAIN, tolerance: 12 }).bytes.length).toBeLessThan(best / 2)
  })

  it('writes how often it plays', () => {
    expect(parseGif(editGif(gif, { ...PLAIN, plays: 0 }).bytes).loopCount).toBe(0)
    expect(parseGif(editGif(gif, { ...PLAIN, plays: 1 }).bytes).loopCount).toBeNull()
    expect(parseGif(editGif(gif, { ...PLAIN, plays: 3 }).bytes).loopCount).toBe(2)
  })

  it('goes back and forth in parts when memory is short', () => {
    const order = [0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1]
    const all = Array.from(compositeGif(gif), (rgba) => rgba.slice())
    const got = [...framesInOrder(gif, order, (rgba) => rgba.slice(), 80_000_000)]
    expect(got).toEqual(order.map((index) => all[index]))
  })
})

describe('scaling', () => {
  it('averages when smaller, and see-through edges do not turn dark', () => {
    const half = scaler({ width: 2, height: 1 }, null, { width: 1, height: 1 }, false)
    expect([...half(new Uint8ClampedArray([100, 0, 0, 255, 200, 0, 0, 255]))]).toEqual([150, 0, 0, 255])
    expect([...half(new Uint8ClampedArray([200, 40, 0, 255, 0, 0, 0, 0]))].slice(0, 3)).toEqual([200, 40, 0])
  })

  it('keeps hard edges for pixel art', () => {
    const twice = scaler({ width: 2, height: 1 }, null, { width: 4, height: 1 }, true)
    const out = twice(new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]))
    expect([0, 1, 2, 3].map((x) => out[x * 4])).toEqual([255, 255, 0, 0])
  })
})

describe('finding the editor', () => {
  it('comes first for the words people use', () => {
    for (const words of ['edit gif', 'resize gif', 'crop gif', 'reverse gif', 'gif speed', 'compress gif'])
      expect(searchTools(words)[0]?.id, words).toBe('gifedit')
    expect(searchTools('gif maker')[0]?.id).toBe('gif')
  })

  it('is offered for a GIF and not for other pictures', () => {
    const ids = (name: string, type: string) => toolsForFiles([new File(['x'], name, { type })]).map((tool) => tool.id)
    expect(ids('cat.gif', 'image/gif')[0]).toBe('gifedit')
    expect(ids('cat.png', 'image/png')).not.toContain('gifedit')
    expect(getTool('gifedit')?.endings).toEqual(['gif'])
  })
})
