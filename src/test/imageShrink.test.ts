// @vitest-environment node
import { unzlibSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isAnimated } from '../lib/image/animated'
import { compressImage } from '../lib/image/compress'
import { dpiOf, withDpi, withFiller } from '../lib/image/fileMarks'
import { FORM_PRESETS, typedBytes } from '../lib/image/formPresets'
import { packPng } from '../lib/image/pngPack'
import { lanczosWeights } from '../lib/image/resample'
import { computeTargetSize, scaleRect, toPixels } from '../lib/image/size'
import { sniffPicture, walkPng } from '../lib/exifStrip'
import { optionsFor, problemsIn, signatureOf, type Setup } from '../tools/compress/settings'

const picture = (width: number, height: number, at: (x: number, y: number) => [number, number, number, number?]) => {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a = 255] = at(x, y)
      data.set([r, g, b, a], (y * width + x) * 4)
    }
  }
  return { width, height, data }
}

/** A small PNG reader for what packPng writes, so its pixels can be compared. */
function unpack(bytes: Uint8Array): number[] {
  const { chunks } = walkPng(bytes)
  const one = (type: string) => chunks.find((chunk) => chunk.type === type)?.data
  const head = one('IHDR')!
  const view = new DataView(head.buffer, head.byteOffset)
  const [width, height, depth, kind] = [view.getUint32(0), view.getUint32(4), head[8], head[9]]
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[kind]!
  const line = Math.ceil((width * channels * depth) / 8)
  const step = Math.max(1, (channels * depth) / 8)
  const raw = unzlibSync(Uint8Array.from(chunks.filter((c) => c.type === 'IDAT').flatMap((c) => [...c.data])))
  const [plte, trns] = [one('PLTE'), one('tRNS')]
  const out: number[] = []
  let above = new Uint8Array(line)
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (line + 1)]
    const row = raw.slice(y * (line + 1) + 1, (y + 1) * (line + 1))
    for (let i = 0; i < line; i += 1) {
      const [a, b, c] = [i < step ? 0 : row[i - step], above[i], i < step ? 0 : above[i - step]]
      const p = a + b - c
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)]
      row[i] += [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter]
    }
    above = row
    for (let x = 0; x < width; x += 1) {
      const sample = (n: number) =>
        depth === 8
          ? row[x * channels + n]
          : (row[(x * depth) >> 3] >> (8 - depth - ((x * depth) & 7))) & (2 ** depth - 1)
      const v = sample(0)
      if (kind === 3) out.push(plte![v * 3], plte![v * 3 + 1], plte![v * 3 + 2], trns?.[v] ?? 255)
      else if (kind === 0 || kind === 4) {
        const grey = (v * 255) / (2 ** depth - 1)
        out.push(grey, grey, grey, kind === 4 ? sample(1) : 255)
      } else out.push(v, sample(1), sample(2), kind === 6 ? sample(3) : 255)
    }
  }
  return out
}

describe('writing a small PNG', () => {
  it.each([
    ['two colours', picture(33, 9, (x) => (x % 3 ? [0, 0, 0] : [255, 0, 0]))],
    ['grey', picture(40, 20, (x, y) => [x * 6, x * 6, x * 6, y ? 255 : 128])],
    ['every colour', picture(64, 64, (x, y) => [x * 4, y * 4, (x * y) % 256])],
    ['see-through', picture(50, 50, (x, y) => [x * 5, y * 5, 99, (x * y) % 256])],
    ['one pixel', picture(1, 1, () => [1, 2, 3])],
  ])('keeps every pixel: %s', (_, image) => {
    const shown = [...image.data]
    // The colour of a pixel nobody can see may change.
    const seen = (list: number[]) => list.map((v, i) => (list[i - (i % 4) + 3] ? v : 0))
    expect(seen(unpack(packPng(image)))).toEqual(seen(shown))
  })

  it('makes a soft picture much smaller with a palette, and stays close to it', () => {
    const image = picture(120, 120, (x, y) => [x * 2, y * 2, noise(x, y, 1) % 90, x < 5 ? 0 : 255])
    const [exact, few] = [packPng(image), packPng(image, 64)]
    expect(few.length).toBeLessThan(exact.length)
    const back = unpack(few)
    let far = 0
    image.data.forEach((v, i) => (far += image.data[i - (i % 4) + 3] ? Math.abs(v - back[i]) : 0))
    expect(far / image.data.length).toBeLessThan(12)
    expect(back[3]).toBe(0)
    expect(new Set(Array.from({ length: 14400 }, (_, i) => back.slice(i * 4, i * 4 + 4).join())).size).toBeLessThan(65)
  })
})

describe('a smooth blend', () => {
  it('keeps all its colours when they take less room than a palette', () => {
    const image = picture(120, 120, (x, y) => [x * 2, y * 2, (x + y) % 255])
    expect(packPng(image, 64)).toEqual(packPng(image))
  })
})

describe('sizes', () => {
  it('pads to the exact size with the whole picture in the middle', () => {
    expect(computeTargetSize(400, 200, { width: 100, height: 100, fit: 'pad' })).toMatchObject({
      ...{ width: 100, height: 100 },
      ...{ sw: 400, sh: 200 },
      ...{ dx: 0, dy: 25, dw: 100, dh: 50 },
    })
  })

  it('resizes by percent, up as well as down', () => {
    expect(computeTargetSize(300, 200, { percent: 50 })).toMatchObject({ width: 150, height: 100 })
    expect(computeTargetSize(300, 200, { percent: 200 })).toMatchObject({ width: 600, height: 400 })
  })

  it('turns centimetres into pixels', () => {
    expect([
      toPixels(3.5, 'cm', 200),
      toPixels(25.4, 'mm', 300),
      toPixels(2, 'in', 300),
      toPixels(90, 'px', 72),
    ]).toEqual([276, 300, 600, 90])
  })

  it('shrinks the picture and its border together', () => {
    const half = scaleRect(computeTargetSize(400, 200, { width: 100, height: 100, fit: 'pad' }), 0.5)
    expect(half).toMatchObject({ width: 50, height: 50, dy: 13, dh: 25, sw: 400 })
  })

  it('gives every old pixel the same say when shrinking', () => {
    const weights = lanczosWeights(900, 100)
    const total = new Float64Array(900)
    for (const { start, weights: w } of weights) w.forEach((v, i) => (total[start + i] += v))
    // Away from the edges, no pixel is skipped and none counts double.
    for (const share of total.subarray(100, 800)) expect(share).toBeCloseTo(1 / 9, 2)
  })
})

describe('marks in the file', () => {
  const png = packPng(picture(4, 4, () => [9, 9, 9]))
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0, 2, 0x11, 0xff, 0xd9])

  it.each([
    ['PNG', png],
    ['JPEG', jpeg],
  ])('writes the DPI into a %s once, and an exact filler', (_, bytes) => {
    const marked = withDpi(withDpi(bytes, 72)!, 200)!
    expect(dpiOf(marked)).toBe(200)
    expect(withDpi(marked, 200)!.length).toBe(marked.length)
    for (const size of [marked.length + 1, 20_480, 200_000]) {
      const filled = withFiller(marked, size)!
      expect(filled.length).toBeGreaterThanOrEqual(size)
      expect(filled.length).toBeLessThan(size + 40)
      expect(sniffPicture(filled)).toBe(sniffPicture(bytes))
      expect(dpiOf(filled)).toBe(200)
    }
  })

  it('tells a moving picture from a still one', () => {
    const text = (s: string) => [...s].map((c) => c.charCodeAt(0))
    const frame = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 1, 0x44, 0]
    const gif = (count: number) =>
      Uint8Array.from([
        ...text('GIF89a'),
        1,
        0,
        1,
        0,
        0,
        0,
        0,
        ...Array.from({ length: count }, () => frame).flat(),
        0x3b,
      ])
    expect([isAnimated(gif(1)), isAnimated(gif(2)), isAnimated(png), isAnimated(jpeg)]).toEqual([
      false,
      true,
      false,
      false,
    ])
  })
})

describe('form sizes', () => {
  it('reads a limit so that it is met however a portal counts', () => {
    expect([typedBytes('50kb', 'most'), typedBytes('20 KB', 'least'), typedBytes('५०', 'most')]).toEqual([
      50_000, 20_480, 50_000,
    ])
    expect([typedBytes('1.5 MB', 'most'), typedBytes('', 'most'), typedBytes('small', 'most')]).toEqual([
      1_500_000,
      null,
      null,
    ])
  })

  it('names the source of every exam size, and never asks for the impossible', () => {
    for (const preset of FORM_PRESETS) {
      expect(!!preset.source, preset.id).toBe(!['limit', 'size'].includes(preset.group))
      if (preset.source) expect(preset.source).toMatch(/^https:/)
      if (preset.least) expect(preset.least).toBeLessThan(preset.most!)
      if (preset.unit) expect(preset.dpi).toBeGreaterThan(0)
    }
  })
})

const noise = (x: number, y: number, n: number) =>
  Math.floor((Math.abs(Math.sin(x * 12.9 + y * 78.2 + n * 37.7) * 43758.5) % 1) * 256)

const SETUP: Setup = {
  ...{ aim: 'quality', quality: 78, colours: 256, most: '', least: '' },
  ...{ sizing: 'same', width: '', height: '', unit: 'px', dpi: '', percent: '50' },
  ...{ fit: 'contain', pad: '#ffffff', format: 'same' },
} as const

describe('the settings of Resize & compress', () => {
  const png = new Blob([], { type: 'image/png' })

  it('keeps the format unless another one is asked for', () => {
    expect(optionsFor(SETUP, png)).toMatchObject({ mime: 'image/png', colours: 256, neverGrow: true })
    expect(optionsFor(SETUP, new Blob([], { type: 'image/heic' })).mime).toBe('image/jpeg')
    expect(optionsFor({ ...SETUP, format: 'image/jpeg' }, png)).toMatchObject({ mime: 'image/jpeg', neverGrow: false })
  })

  it('knows when a result is out of date, and when it is not', () => {
    const made = signatureOf(SETUP)
    expect(signatureOf({ ...SETUP, quality: 60 })).not.toBe(made)
    // A limit that is typed while another aim is chosen changes nothing.
    expect(signatureOf({ ...SETUP, most: '20 KB' })).toBe(made)
  })

  it('does not cut the pixels of an exact size or of a PNG by itself', () => {
    const limit: Setup = { ...SETUP, aim: 'limit', most: '20 KB', format: 'image/jpeg' }
    expect(optionsFor(limit, png).cutPixels).toBe(true)
    expect(optionsFor({ ...limit, format: 'image/png' }, png).cutPixels).toBe(false)
    expect(optionsFor({ ...limit, sizing: 'exact', width: '200', height: '230' }, png).cutPixels).toBe(false)
  })

  it('says what is wrong', () => {
    const exact: Setup = { ...SETUP, sizing: 'exact', width: 'ten' }
    expect(problemsIn(exact)).toEqual(['width'])
    expect(problemsIn({ ...exact, width: '3.5', unit: 'cm', dpi: '300' })).toEqual([])
    expect(problemsIn({ ...exact, width: '900', unit: 'cm', dpi: '300' })).toEqual(['width'])
    expect(problemsIn({ ...SETUP, aim: 'limit', most: '20kb', least: '50kb' })).toEqual(['order'])
    expect(problemsIn({ ...SETUP, sizing: 'percent', percent: '0' })).toEqual(['percent'])
  })
})

describe('compressing in a browser with limits of its own', () => {
  let clear = false
  let canWebp = false
  let drawn: [number, number][] = []

  beforeEach(() => {
    ;[clear, canWebp, drawn] = [false, false, []]
    vi.stubGlobal('createImageBitmap', async () => ({ width: 60, height: 80, close: () => undefined }))
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor(
          public width: number,
          public height: number,
        ) {
          drawn.push([width, height])
        }
        getContext() {
          return {
            ...{ fillRect: () => undefined, clearRect: () => undefined, drawImage: () => undefined },
            putImageData: () => undefined,
            getImageData: (_x: number, _y: number, w: number, h: number) =>
              // Noise, which no PNG can pack well.
              picture(w, h, (x, y) => [noise(x, y, 1), noise(x, y, 2), noise(x, y, 3), clear ? 9 : 255]),
          }
        }
        async convertToBlob({ type, quality }: { type: string; quality: number }) {
          const made = type === 'image/webp' && !canWebp ? 'image/png' : type
          return new Blob([new Uint8Array(Math.round(this.width * this.height * quality))], { type: made })
        }
      },
    )
  })
  afterEach(() => vi.unstubAllGlobals())
  const file = new File([new Uint8Array(90_000)], 'a.png', { type: 'image/png' })

  it('falls back to JPEG and says so when it cannot make WebP', async () => {
    const result = await compressImage(file, { mime: 'image/webp' })
    expect([result.blob.type, result.instead]).toEqual(['image/jpeg', 'image/webp'])
    canWebp = true
    const real = await compressImage(file, { mime: 'image/webp' })
    expect([real.blob.type, real.instead]).toEqual(['image/webp', undefined])
  })

  it('falls back to PNG when parts are see-through', async () => {
    clear = true
    expect((await compressImage(file, { mime: 'image/webp' })).blob.type).toBe('image/png')
  })

  it('takes colours from a PNG before it takes pixels', async () => {
    const whole = (await compressImage(file, { mime: 'image/png' })).blob.size
    const result = await compressImage(file, { mime: 'image/png', maxBytes: Math.round(whole * 0.5) })
    expect(result).toMatchObject({ width: 60, height: 80, withinLimit: true })
    expect(result.colours).toBeLessThanOrEqual(256)
    expect(result.cutFrom).toBeUndefined()
  })

  it('cuts pixels only when it may, and says how many', async () => {
    const options = { mime: 'image/png', maxBytes: 900 } as const
    const whole = await compressImage(file, { ...options, cutPixels: false })
    expect(whole).toMatchObject({ width: 60, height: 80, withinLimit: false })
    const cut = await compressImage(file, options)
    expect(cut).toMatchObject({ withinLimit: true, cutFrom: { width: 60, height: 80 } })
    expect(cut.width).toBeLessThan(60)
  })
})
