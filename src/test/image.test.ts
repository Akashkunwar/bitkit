import { describe, expect, it } from 'vitest'
import {
  FILTERS,
  applyFilter,
  applyStackSync,
  boxesForGauss,
  brightnessContrast,
  defaultParams,
  duotone,
  edges,
  emboss,
  filteredName,
  gamma,
  gaussianBlur,
  grain,
  grayscale,
  hueShift,
  invert,
  mulberry32,
  pixelate,
  posterize,
  saturation,
  sepia,
  sketch,
  solarize,
  threshold,
  tint,
  unsharp,
  vignette,
  type Pixels,
} from '../lib/photoFilters'
import {
  alphaBounds,
  applyKey,
  borderColor,
  chromaMask,
  colorMask,
  cropPixels,
  decontaminate,
  deltaE,
  erodeMask,
  featherMask,
  inkMask,
  keyedName,
  padRect,
  rampAlpha,
  rgbToOklab,
  suppressSpill,
  type KeyOptions,
} from '../lib/colorKey'
import {
  cssClassName,
  fitContain,
  gridTiles,
  layoutContact,
  nextPow2,
  orderIndices,
  overlaps,
  pack,
  packGrid,
  packMaxRects,
  packShelf,
  spriteCss,
  spriteJson,
  tileName,
  trimRect,
  uniqueClassNames,
  type Size,
  type SpriteFrame,
} from '../lib/sheets'

function solid(width: number, height: number, r: number, g: number, b: number, a = 255): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r
    data[i + 1] = g
    data[i + 2] = b
    data[i + 3] = a
  }
  return { data, width, height }
}

function one(r: number, g: number, b: number, a = 255): Pixels {
  return solid(1, 1, r, g, b, a)
}

function px(p: Pixels, x = 0, y = 0): number[] {
  const i = (y * p.width + x) * 4
  return [...p.data.slice(i, i + 4)]
}

describe('photo filters: tone and colour', () => {
  it('grayscale uses Rec. 601 luma and keeps alpha', () => {
    expect(px(grayscale(one(255, 0, 0, 120)))).toEqual([76, 76, 76, 120])
    expect(px(grayscale(one(0, 255, 0)))).toEqual([150, 150, 150, 255])
    expect(px(grayscale(one(200, 100, 50), 0))).toEqual([200, 100, 50, 255])
  })

  it('sepia applies the standard matrix', () => {
    expect(px(sepia(one(100, 100, 100)))).toEqual([135, 120, 94, 255])
  })

  it('invert flips RGB only', () => {
    expect(px(invert(one(10, 20, 30, 40)))).toEqual([245, 235, 225, 40])
  })

  it('duotone maps black to shadow and white to highlight', () => {
    const shadow = { r: 10, g: 20, b: 30 }
    const highlight = { r: 250, g: 200, b: 100 }
    expect(px(duotone(one(0, 0, 0), shadow, highlight))).toEqual([10, 20, 30, 255])
    expect(px(duotone(one(255, 255, 255), shadow, highlight))).toEqual([250, 200, 100, 255])
  })

  it('posterize snaps to even levels', () => {
    expect(px(posterize(one(100, 200, 30), 2))).toEqual([0, 255, 0, 255])
    expect(px(posterize(one(100, 200, 30), 3))).toEqual([128, 255, 0, 255])
  })

  it('threshold is black or white, optionally inverted', () => {
    expect(px(threshold(one(200, 200, 200), 128))).toEqual([255, 255, 255, 255])
    expect(px(threshold(one(50, 50, 50), 128))).toEqual([0, 0, 0, 255])
    expect(px(threshold(one(50, 50, 50), 128, true))).toEqual([255, 255, 255, 255])
  })

  it('colorize keeps luma at full strength', () => {
    const out = px(tint(one(128, 128, 128), { r: 180, g: 120, b: 60 }, 1))
    const y = 0.299 * out[0] + 0.587 * out[1] + 0.114 * out[2]
    expect(Math.abs(y - 128)).toBeLessThan(2)
    expect(out[0]).toBeGreaterThan(out[1])
    expect(px(tint(one(1, 2, 3), { r: 255, g: 0, b: 0 }, 0))).toEqual([1, 2, 3, 255])
  })

  it('brightness and contrast at zero change nothing', () => {
    expect(px(brightnessContrast(one(37, 128, 222), 0, 0))).toEqual([37, 128, 222, 255])
    expect(px(brightnessContrast(one(100, 100, 100), 20, 0))).toEqual([151, 151, 151, 255])
    const more = px(brightnessContrast(one(200, 60, 128), 0, 50))
    expect(more[0]).toBeGreaterThan(200)
    expect(more[1]).toBeLessThan(60)
    expect(more[2]).toBe(128)
  })

  it('saturation −100 is gray and hue 0 is identity', () => {
    const gray = px(saturation(one(200, 100, 50), -100))
    expect(gray[0]).toBe(gray[1])
    expect(gray[1]).toBe(gray[2])
    expect(px(hueShift(one(200, 100, 50), 0))).toEqual([200, 100, 50, 255])
    expect(px(hueShift(one(200, 100, 50), 360))).toEqual([200, 100, 50, 255])
    const turned = px(hueShift(one(255, 0, 0), 120))
    expect(turned[1]).toBeGreaterThan(turned[0])
  })

  it('gamma 1 is identity; gamma 2 lifts mid-tones', () => {
    expect(px(gamma(one(64, 128, 192), 1))).toEqual([64, 128, 192, 255])
    expect(px(gamma(one(64, 64, 64), 2))[0]).toBe(128)
  })

  it('solarize inverts above the level', () => {
    expect(px(solarize(one(200, 100, 128), 128))).toEqual([55, 100, 128, 255])
  })
})

describe('photo filters: neighbourhood', () => {
  it('blur keeps a flat picture flat and alpha intact', () => {
    const out = gaussianBlur(solid(9, 7, 90, 120, 200, 180), 3)
    for (let i = 0; i < out.data.length; i += 4) expect([...out.data.slice(i, i + 4)]).toEqual([90, 120, 200, 180])
  })

  it('blur spreads a single bright pixel and conserves its energy', () => {
    const src = solid(21, 1, 0, 0, 0)
    src.data[10 * 4] = 210
    const out = gaussianBlur(src, 2)
    let sum = 0
    for (let x = 0; x < 21; x += 1) sum += out.data[x * 4]
    expect(out.data[10 * 4]).toBeLessThan(210)
    expect(out.data[9 * 4]).toBeGreaterThan(0)
    expect(Math.abs(sum - 210)).toBeLessThanOrEqual(8)
  })

  it('box sizes are odd and approximate the requested sigma', () => {
    const sizes = boxesForGauss(3)
    expect(sizes).toHaveLength(3)
    for (const s of sizes) expect(s % 2).toBe(1)
    const variance = sizes.reduce((v, s) => v + (s * s - 1) / 12, 0)
    expect(Math.abs(Math.sqrt(variance) - 3)).toBeLessThan(0.5)
  })

  it('Sobel finds a vertical edge and is quiet on flat areas', () => {
    const src = solid(6, 3, 0, 0, 0)
    for (let y = 0; y < 3; y += 1) for (let x = 3; x < 6; x += 1) src.data[(y * 6 + x) * 4] = 255
    for (let y = 0; y < 3; y += 1) for (let x = 3; x < 6; x += 1) src.data[(y * 6 + x) * 4 + 1] = 255
    for (let y = 0; y < 3; y += 1) for (let x = 3; x < 6; x += 1) src.data[(y * 6 + x) * 4 + 2] = 255
    const out = edges(src)
    expect(px(out, 0, 1)[0]).toBe(0)
    expect(px(out, 2, 1)[0]).toBe(255)
    expect(px(edges(src, true), 0, 1)[0]).toBe(255)
  })

  it('emboss of a flat picture is mid-gray', () => {
    expect(px(emboss(solid(4, 4, 30, 90, 200)), 2, 2)).toEqual([128, 128, 128, 255])
  })

  it('sketch of a flat picture is white paper', () => {
    expect(px(sketch(solid(5, 5, 120, 120, 120), 2), 2, 2)).toEqual([255, 255, 255, 255])
  })

  it('unsharp leaves flat areas alone and steepens an edge', () => {
    expect(px(unsharp(solid(5, 5, 100, 100, 100), 1, 1), 2, 2)).toEqual([100, 100, 100, 255])
    const src = solid(8, 1, 60, 60, 60)
    for (let x = 4; x < 8; x += 1) src.data.fill(180, x * 4, x * 4 + 3)
    const out = unsharp(src, 1, 1)
    expect(out.data[3 * 4]).toBeLessThan(60)
    expect(out.data[4 * 4]).toBeGreaterThan(180)
  })

  it('pixelate averages each block', () => {
    const src = solid(2, 1, 0, 0, 0)
    src.data[4] = 200
    expect(px(pixelate(src, 2), 0)).toEqual([100, 0, 0, 255])
    expect(px(pixelate(src, 2), 1)).toEqual([100, 0, 0, 255])
  })
})

describe('photo filters: overlays and stacks', () => {
  it('vignette leaves the centre and darkens the corners', () => {
    const out = vignette(solid(11, 11, 200, 200, 200), 1, 0.3)
    expect(px(out, 5, 5)[0]).toBe(200)
    expect(px(out, 0, 0)[0]).toBe(0)
  })

  it('grain is repeatable for a seed and different for another', () => {
    const base = solid(16, 16, 128, 128, 128)
    expect([...grain(base, 40, 3).data]).toEqual([...grain(base, 40, 3).data])
    expect([...grain(base, 40, 3).data]).not.toEqual([...grain(base, 40, 4).data])
    expect([...grain(base, 0, 3).data]).toEqual([...base.data])
    const r = mulberry32(1)
    const first = r()
    expect(first).toBeGreaterThanOrEqual(0)
    expect(first).toBeLessThan(1)
    expect(mulberry32(1)()).toBe(first)
  })

  it('every catalogue filter runs with its defaults and keeps the size', () => {
    const src = solid(6, 4, 120, 80, 40)
    for (const def of FILTERS) {
      const out = applyFilter(src, def.kind, defaultParams(def.kind))
      expect(out.width).toBe(6)
      expect(out.height).toBe(4)
      expect(out.data.length).toBe(src.data.length)
    }
    // Input untouched.
    expect(px(src)).toEqual([120, 80, 40, 255])
  })

  it('a stack applies in order', () => {
    const src = one(200, 100, 50)
    const a = applyStackSync(src, [
      { kind: 'invert', params: {} },
      { kind: 'threshold', params: { level: 140 } },
    ])
    const b = applyStackSync(src, [
      { kind: 'threshold', params: { level: 140 } },
      { kind: 'invert', params: {} },
    ])
    expect(px(a)).toEqual([0, 0, 0, 255])
    expect(px(b)).toEqual([255, 255, 255, 255])
  })

  it('names filtered files', () => {
    expect(filteredName('holiday.photo.jpg', 'webp')).toBe('holiday.photo-filtered.webp')
  })
})

const keyDefaults: KeyOptions = {
  mode: 'solid',
  key: { r: 255, g: 255, b: 255 },
  screen: 'green',
  tolerance: 10,
  softness: 10,
  erode: 0,
  feather: 0,
  defringe: false,
  spill: 0,
  inkColor: 'keep',
  inkCustom: { r: 0, g: 0, b: 0 },
}

describe('color key', () => {
  it('OKLab of white is L=1, a=b=0', () => {
    const [l, a, b] = rgbToOklab(255, 255, 255)
    expect(l).toBeCloseTo(1, 3)
    expect(a).toBeCloseTo(0, 3)
    expect(b).toBeCloseTo(0, 3)
    expect(rgbToOklab(0, 0, 0)[0]).toBeCloseTo(0, 5)
  })

  it('ΔE is zero for equal colours and large for black vs white', () => {
    expect(deltaE({ r: 10, g: 20, b: 30 }, { r: 10, g: 20, b: 30 })).toBe(0)
    expect(deltaE({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 })).toBeCloseTo(100, 0)
  })

  it('ramps alpha across the softness band', () => {
    expect(rampAlpha(5, 10, 10)).toBe(0)
    expect(rampAlpha(15, 10, 10)).toBe(0.5)
    expect(rampAlpha(25, 10, 10)).toBe(1)
    expect(rampAlpha(10.1, 10, 0)).toBe(1)
  })

  it('finds the border colour even when the subject touches an edge', () => {
    const src = solid(10, 10, 250, 250, 250)
    for (let x = 0; x < 3; x += 1) src.data.set([0, 0, 0, 255], x * 4)
    expect(borderColor(src)).toEqual({ r: 250, g: 250, b: 250 })
  })

  it('keys out near-white and keeps red', () => {
    const src = solid(2, 1, 252, 252, 252)
    src.data.set([220, 30, 30, 255], 4)
    const mask = colorMask(src, { r: 255, g: 255, b: 255 }, 5, 5)
    expect(mask[0]).toBe(0)
    expect(mask[1]).toBe(1)
  })

  it('chroma key ignores lightness on the screen', () => {
    const src = solid(3, 1, 0, 177, 64)
    src.data.set([0, 90, 32, 255], 4) // shadowed green
    src.data.set([230, 190, 160, 255], 8) // skin
    const mask = chromaMask(src, { r: 0, g: 177, b: 64 }, 8, 6)
    expect(mask[0]).toBe(0)
    expect(mask[1]).toBe(0)
    expect(mask[2]).toBe(1)
  })

  it('ink mask makes dark opaque and paper clear', () => {
    const src = solid(2, 1, 20, 20, 20)
    src.data.set([245, 245, 245, 255], 4)
    const mask = inkMask(src, 160, 40)
    expect(mask[0]).toBe(1)
    expect(mask[1]).toBe(0)
  })

  it('erodes and feathers the mask', () => {
    const mask = new Float32Array(25).fill(1)
    mask[12] = 0
    const eroded = erodeMask(mask, 5, 5, 1)
    expect(eroded[6]).toBe(0)
    expect(eroded[0]).toBe(1)
    const hard = new Float32Array([0, 0, 1, 1])
    const soft = featherMask(hard, 4, 1, 1)
    expect(soft[1]).toBeCloseTo(1 / 3, 5)
    expect(soft[2]).toBeCloseTo(2 / 3, 5)
  })

  it('decontaminates a half-mixed pixel', () => {
    // 50% red over a white key: observed 255,128,128 → red 255,0,0 (rounded)
    expect(decontaminate(255, 255, 0.5)).toBe(255)
    expect(decontaminate(128, 255, 0.5)).toBe(1)
    expect(decontaminate(77, 99, 1)).toBe(77)
  })

  it('suppresses green spill to the larger of red and blue', () => {
    expect(suppressSpill(100, 200, 80, 'green', 1)).toEqual([100, 100, 80])
    expect(suppressSpill(100, 200, 80, 'green', 0.5)).toEqual([100, 150, 80])
    expect(suppressSpill(100, 50, 220, 'blue', 1)).toEqual([100, 50, 100])
  })

  it('applies a full key and recolours ink', () => {
    const src = solid(3, 1, 255, 255, 255)
    src.data.set([30, 30, 30, 255], 4)
    const keyed = applyKey(src, { ...keyDefaults, mode: 'white' })
    expect(px(keyed, 0)[3]).toBe(0)
    expect(px(keyed, 1)).toEqual([30, 30, 30, 255])
    const ink = applyKey(src, { ...keyDefaults, mode: 'ink', tolerance: 160, softness: 40, inkColor: 'blue' })
    expect(px(ink, 1)).toEqual([22, 49, 140, 255])
    expect(px(ink, 0)[3]).toBe(0)
  })

  it('auto-crops to content with padding', () => {
    const src = solid(10, 10, 0, 0, 0, 0)
    src.data[(4 * 10 + 6) * 4 + 3] = 255
    src.data[(5 * 10 + 7) * 4 + 3] = 255
    const box = alphaBounds(src)
    expect(box).toEqual({ x: 6, y: 4, w: 2, h: 2 })
    expect(padRect(box!, 3, 10, 10)).toEqual({ x: 3, y: 1, w: 7, h: 8 })
    const cropped = cropPixels(src, box!)
    expect(cropped.width).toBe(2)
    expect(px(cropped, 0, 0)[3]).toBe(255)
    expect(alphaBounds(solid(3, 3, 0, 0, 0, 0))).toBeNull()
    expect(keyedName('sig.jpeg')).toBe('sig-transparent.png')
  })
})

function randomSizes(n: number, seed: number): Size[] {
  const rand = mulberry32(seed)
  return Array.from({ length: n }, () => ({ w: 1 + Math.floor(rand() * 90), h: 1 + Math.floor(rand() * 70) }))
}

function checkPacking(sizes: Size[], result: ReturnType<typeof packGrid>, padding: number): void {
  expect(result.rects).toHaveLength(sizes.length)
  result.rects.forEach((r, i) => {
    expect(r.w).toBe(sizes[i].w)
    expect(r.h).toBe(sizes[i].h)
    expect(r.x).toBeGreaterThanOrEqual(padding)
    expect(r.y).toBeGreaterThanOrEqual(padding)
    expect(r.x + r.w + padding).toBeLessThanOrEqual(result.width)
    expect(r.y + r.h + padding).toBeLessThanOrEqual(result.height)
  })
  for (let i = 0; i < result.rects.length; i += 1) {
    for (let j = i + 1; j < result.rects.length; j += 1) {
      const a = result.rects[i]
      const b = result.rects[j]
      // Grown by the padding they must still not touch.
      expect(overlaps({ x: a.x, y: a.y, w: a.w + padding, h: a.h + padding }, b)).toBe(false)
    }
  }
}

describe('sheets: packing', () => {
  it('next power of two', () => {
    expect([1, 2, 3, 64, 65, 1000].map(nextPow2)).toEqual([1, 2, 4, 64, 128, 1024])
  })

  it('grid packs in uniform cells', () => {
    const result = packGrid(
      [
        { w: 10, h: 20 },
        { w: 30, h: 5 },
        { w: 8, h: 8 },
      ],
      2,
    )
    expect(result.width).toBe(2 + 2 * 32)
    expect(result.height).toBe(2 + 2 * 22)
    expect(result.rects[1]).toEqual({ x: 34, y: 2, w: 30, h: 5 })
    expect(result.rects[2]).toEqual({ x: 2, y: 24, w: 8, h: 8 })
  })

  for (const seed of [1, 2, 3]) {
    it(`shelf and MaxRects never overlap and stay in bounds (seed ${seed})`, () => {
      const sizes = randomSizes(40, seed)
      for (const padding of [0, 3]) {
        checkPacking(sizes, packShelf(sizes, padding), padding)
        checkPacking(sizes, packMaxRects(sizes, padding), padding)
        checkPacking(sizes, packGrid(sizes, padding), padding)
      }
    })
  }

  it('MaxRects is at least as tight as a uniform grid on mixed sizes', () => {
    const sizes = randomSizes(30, 9)
    const tight = packMaxRects(sizes)
    const grid = packGrid(sizes)
    expect(tight.width * tight.height).toBeLessThan(grid.width * grid.height)
  })

  it('power-of-two rounds the sheet up', () => {
    const result = pack(randomSizes(5, 4), 'shelf', 1, true)
    expect(nextPow2(result.width)).toBe(result.width)
    expect(nextPow2(result.height)).toBe(result.height)
  })

  it('trims transparent borders', () => {
    const data = new Uint8ClampedArray(5 * 4 * 4)
    data[(1 * 5 + 2) * 4 + 3] = 255
    data[(2 * 5 + 3) * 4 + 3] = 10
    expect(trimRect(data, 5, 4)).toEqual({ x: 2, y: 1, w: 2, h: 2 })
    expect(trimRect(new Uint8ClampedArray(16), 2, 2)).toEqual({ x: 0, y: 0, w: 2, h: 2 })
  })

  it('orders by name naturally or by area', () => {
    const items = [
      { name: 'icon10.png', w: 1, h: 1 },
      { name: 'icon2.png', w: 5, h: 5 },
      { name: 'icon1.png', w: 3, h: 3 },
    ]
    expect(orderIndices(items, 'name')).toEqual([2, 1, 0])
    expect(orderIndices(items, 'size')).toEqual([1, 2, 0])
  })
})

describe('sheets: sprite output', () => {
  const frames: SpriteFrame[] = [
    { name: 'Home Icon.png', x: 0, y: 0, w: 32, h: 32, sourceW: 32, sourceH: 32, offsetX: 0, offsetY: 0 },
    { name: '2x-arrow.png', x: 34, y: 0, w: 16, h: 24, sourceW: 20, sourceH: 24, offsetX: 2, offsetY: 0 },
  ]

  it('makes safe, unique class names', () => {
    expect(cssClassName('My Icon@2x.PNG')).toBe('my-icon-2x')
    expect(cssClassName('2x-arrow.png')).toBe('i-2x-arrow')
    expect(cssClassName('...')).toBe('image')
    expect(uniqueClassNames(['a.png', 'a.jpg', 'b.png'])).toEqual(['a', 'a-2', 'b'])
  })

  it('writes CSS with background positions', () => {
    const css = spriteCss(frames, { image: 'sprite.png', sheetW: 64, sheetH: 32, prefix: 'sprite', retina: false })
    expect(css).toContain('.sprite {\n  display: inline-block;\n  background-image: url(sprite.png);')
    expect(css).toContain('.sprite-home-icon {\n  width: 32px;\n  height: 32px;\n  background-position: 0 0;\n}')
    expect(css).toContain('.sprite-i-2x-arrow {\n  width: 16px;\n  height: 24px;\n  background-position: -34px 0;\n}')
    expect(css).not.toContain('background-size')
  })

  it('halves sizes for @2x art', () => {
    const css = spriteCss(frames, { image: 'sprite.png', sheetW: 64, sheetH: 32, prefix: 'icons', retina: true })
    expect(css).toContain('background-size: 32px 16px;')
    expect(css).toContain('.icons-i-2x-arrow {\n  width: 8px;\n  height: 12px;\n  background-position: -17px 0;\n}')
  })

  it('writes a TexturePacker-style JSON hash', () => {
    const json = JSON.parse(spriteJson(frames, 'sprite.png', 64, 32)) as {
      frames: Record<string, { frame: unknown; trimmed: boolean; sourceSize: unknown; spriteSourceSize: unknown }>
      meta: { size: unknown; image: string }
    }
    expect(json.frames['Home Icon.png'].frame).toEqual({ x: 0, y: 0, w: 32, h: 32 })
    expect(json.frames['Home Icon.png'].trimmed).toBe(false)
    expect(json.frames['2x-arrow.png'].trimmed).toBe(true)
    expect(json.frames['2x-arrow.png'].spriteSourceSize).toEqual({ x: 2, y: 0, w: 16, h: 24 })
    expect(json.meta.size).toEqual({ w: 64, h: 32 })
    expect(json.meta.image).toBe('sprite.png')
  })
})

describe('sheets: contact sheet and grid split', () => {
  it('paginates and positions cells', () => {
    const pages = layoutContact({
      count: 7,
      columns: 3,
      thumb: 100,
      gap: 10,
      padding: 20,
      caption: 30,
      header: 50,
      rowsPerPage: 2,
    })
    expect(pages).toHaveLength(2)
    expect(pages[0].cells).toHaveLength(6)
    expect(pages[1].cells.map((c) => c.index)).toEqual([6])
    expect(pages[0].width).toBe(20 * 2 + 300 + 20)
    expect(pages[0].height).toBe(40 + 50 + 2 * 130 + 10)
    expect(pages[1].height).toBe(40 + 50 + 130)
    expect(pages[0].cells[4]).toEqual({ index: 4, x: 130, y: 210, w: 100, h: 100, captionY: 310 })
  })

  it('fits a picture inside a box', () => {
    expect(fitContain(200, 100, { x: 10, y: 10, w: 100, h: 100 })).toEqual({ x: 10, y: 35, w: 100, h: 50 })
  })

  it('splits by rows and columns, covering the picture exactly', () => {
    const tiles = gridTiles(100, 50, { mode: 'count', rows: 2, cols: 3 })
    expect(tiles).toHaveLength(6)
    expect(tiles.map((t) => [t.row, t.col])).toEqual([
      [1, 1],
      [1, 2],
      [1, 3],
      [2, 1],
      [2, 2],
      [2, 3],
    ])
    expect(tiles[0]).toEqual({ row: 1, col: 1, x: 0, y: 0, w: 33, h: 25 })
    expect(tiles[1]).toEqual({ row: 1, col: 2, x: 33, y: 0, w: 34, h: 25 })
    expect(tiles.reduce((sum, t) => sum + t.w * t.h, 0)).toBe(5000)
    for (let i = 0; i < tiles.length; i += 1)
      for (let j = i + 1; j < tiles.length; j += 1) expect(overlaps(tiles[i], tiles[j])).toBe(false)
  })

  it('splits by tile size with a partial last tile', () => {
    const tiles = gridTiles(250, 100, { mode: 'tile', tileW: 100, tileH: 100 })
    expect(tiles.map((t) => t.w)).toEqual([100, 100, 50])
    expect(tiles.every((t) => t.h === 100)).toBe(true)
  })

  it('overlap extends tiles but stays inside the picture', () => {
    const tiles = gridTiles(100, 100, { mode: 'count', rows: 2, cols: 2 }, 5)
    expect(tiles[0]).toEqual({ row: 1, col: 1, x: 0, y: 0, w: 55, h: 55 })
    expect(tiles[3]).toEqual({ row: 2, col: 2, x: 45, y: 45, w: 55, h: 55 })
  })

  it('names tiles row-major from 1', () => {
    expect(tileName('poster.jpg', 1, 2)).toBe('poster_r1_c2.png')
    expect(tileName('poster.jpg', 3, 1, 'jpg')).toBe('poster_r3_c1.jpg')
  })
})
