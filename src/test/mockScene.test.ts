import { describe, expect, it } from 'vitest'
import { MOVED, MOVED_IDS } from '../catalog/moved'
import { deviceGeometry } from '../lib/deviceMock'
import {
  CANVAS_SIZES,
  FLAT,
  boundsOf,
  canvasSize,
  hull,
  layoutPage,
  layoutScene,
  projector,
  sceneAngles,
  unproject,
  type Box,
} from '../lib/mockScene'
import { canvasRoom } from '../lib/canvasRoom'
import { jobFor } from '../lib/pipelineJobs'
import { extractPalette } from '../lib/paletteExtract'
import { backgroundsFrom } from '../lib/screenColours'
import { searchTools } from '../registry'

const size = { width: 400, height: 800 }
const box = (w: number, h: number): Box => ({ left: -w / 2, right: w / 2, top: -h / 2, bottom: h / 2 })

describe('a device turned in space', () => {
  it('stays as it is when seen from the front', () => {
    const at = projector(size, FLAT)
    expect(at(0, 0)).toEqual({ x: -200, y: -400 })
    expect(at(400, 800)).toEqual({ x: 200, y: 400 })
  })

  it('brings the left side closer, and shows its left edge', () => {
    const at = projector(size, { turn: 30, lean: 0, tilt: 0 })
    const tall = (x: number) => at(x, 800).y - at(x, 0).y
    expect(tall(0)).toBeGreaterThan(800)
    expect(tall(400)).toBeLessThan(800)
    expect(at(0, 400, 40).x).toBeLessThan(at(0, 400).x)
  })

  it('leans the top away', () => {
    const at = projector(size, { turn: 0, lean: 30, tilt: 0 })
    expect(at(400, 0).x - at(0, 0).x).toBeLessThan(at(400, 800).x - at(0, 800).x)
  })

  it('finds the way back from the page to the device', () => {
    const at = projector(size, { turn: -25, lean: 35, tilt: 18 })
    const m = unproject(size, at)
    for (const [x, y] of [
      [0, 0],
      [400, 800],
      [123, 456],
      [390, 20],
    ]) {
      const page = at(x, y)
      const d = m[6] * page.x + m[7] * page.y + m[8]
      expect((m[0] * page.x + m[1] * page.y + m[2]) / d).toBeCloseTo(x, 5)
      expect((m[3] * page.x + m[4] * page.y + m[5]) / d).toBeCloseTo(y, 5)
    }
  })

  it('goes back from a flat page as well', () => {
    const m = unproject(size, projector(size, FLAT))
    expect((m[0] * 0 + m[1] * 0 + m[2]) / m[8]).toBeCloseTo(200)
  })

  it('draws the outline around loose points', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 5, y: 5 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ]
    expect(hull(points)).toHaveLength(4)
    expect(boundsOf(points)).toEqual({ left: 0, top: 0, right: 10, bottom: 10 })
  })
})

describe('several devices', () => {
  it('turns those at the sides to the middle', () => {
    const [middle, left, right] = sceneAngles(3, { turn: -20, lean: 5, tilt: 4 }, true)
    expect(middle).toEqual({ turn: 0, lean: 5, tilt: 0 })
    expect(left.turn).toBe(20)
    expect(right.turn).toBe(-20)
    expect(sceneAngles(2, { turn: 9, lean: 0, tilt: 0 }, false)).toEqual([
      { turn: 9, lean: 0, tilt: 0 },
      { turn: 9, lean: 0, tilt: 0 },
    ])
  })

  it('stands the first of three in the middle of a row', () => {
    const { devices, width, height } = layoutScene([box(100, 200), box(80, 160), box(80, 160)], 'row')
    const x = Object.fromEntries(devices.map((spot) => [spot.index, spot.x]))
    expect(x[1]).toBeLessThan(x[0])
    expect(x[0]).toBeLessThan(x[2])
    expect(height).toBe(200)
    expect(width).toBeGreaterThan(260)
    // On one floor.
    expect(devices.map((spot) => spot.y + [100, 80, 80][spot.index])).toEqual([200, 200, 200])
  })

  it('puts a phone before a laptop whichever came first', () => {
    const { devices } = layoutScene([box(100, 200), box(900, 600)], 'overlap')
    expect(devices.map((spot) => spot.index)).toEqual([1, 0])
  })

  it('puts the first of equals in front, and keeps everything on the page', () => {
    const boxes = [box(100, 200), box(100, 200), box(100, 200)]
    const scene = layoutScene(boxes, 'overlap')
    expect(scene.devices.at(-1)?.index).toBe(0)
    for (const spot of scene.devices) {
      expect(spot.x - 50 * spot.scale).toBeGreaterThanOrEqual(-0.001)
      expect(spot.x + 50 * spot.scale).toBeLessThanOrEqual(scene.width + 0.001)
      expect(spot.y - 100 * spot.scale).toBeGreaterThanOrEqual(-0.001)
      expect(spot.y + 100 * spot.scale).toBeLessThanOrEqual(scene.height + 0.001)
    }
  })
})

describe('the page', () => {
  it('grows to the shape without cutting anything off', () => {
    for (const item of CANVAS_SIZES) {
      const page = layoutPage({ width: 500, height: 900 }, 40, item, (width) => width * 0.1)
      expect(page.width).toBeGreaterThanOrEqual(580)
      expect(page.height).toBeGreaterThanOrEqual(980)
      if (item.ratio) expect(page.width / page.height).toBeCloseTo(item.ratio, 1)
      expect(page.y).toBeGreaterThanOrEqual(page.heading)
      expect(page.y + 900).toBeLessThanOrEqual(page.height + 1)
    }
  })

  it('has the sizes the stores ask for, upright and sideways', () => {
    expect(canvasSize('app-69', false).exact).toEqual({ width: 1320, height: 2868 })
    expect(canvasSize('app-69', true).exact).toEqual({ width: 2868, height: 1320 })
    expect(canvasSize('play-feature', false).exact).toEqual({ width: 1024, height: 500 })
    expect(canvasSize('gone', false).id).toBe('auto')
  })
})

describe('what came from Screenshot frame', () => {
  it('has the picture without any frame', () => {
    const plain = deviceGeometry('none', { content: { w: 1000, h: 500 }, radius: 30 })
    expect(plain).toMatchObject({ width: 1000, height: 500, bar: 0, body: { r: 30 } })
  })

  it('keeps the old address, pins and pipelines', () => {
    expect(MOVED['/screenshot-frame']).toBe('/device-mockup?frame=window-mac')
    expect(MOVED_IDS.frame).toBe('devicemock')
    expect(jobFor('frame')).toBe(jobFor('devicemock'))
  })

  it.each(['screenshot frame', 'screenshot background', 'phone mockup', 'app store screenshot', '3d mockup'])(
    'finds it for "%s"',
    (query) => {
      expect(searchTools(query)[0]?.id).toBe('devicemock')
    },
  )
})

describe('backgrounds from a screenshot', () => {
  const pixels = (colours: [number, number, number, number][]) =>
    new Uint8ClampedArray(colours.flatMap(([r, g, b, n]) => Array.from({ length: n }, () => [r, g, b, 255]).flat()))

  it('takes the strong colour, not the white around it', () => {
    const fills = backgroundsFrom(
      extractPalette(
        pixels([
          [255, 255, 255, 900],
          [30, 90, 230, 100],
        ]),
        6,
      ),
    )
    expect(fills.length).toBeGreaterThan(3)
    const [r, , b] = [1, 3, 5].map((at) => parseInt(fills[2].color.slice(at, at + 2), 16))
    expect(b).toBeGreaterThan(r + 60)
  })

  it('manages greys and an empty picture', () => {
    expect(backgroundsFrom([])).toEqual([])
    for (const fill of backgroundsFrom(extractPalette(pixels([[128, 128, 128, 50]]), 4)))
      expect(fill.color).toMatch(/^#([0-9a-f]{2})\1\1$/)
  })
})

describe('a canvas a phone can hold', () => {
  it('shrinks only when the browser cannot hold it', () => {
    expect(canvasRoom(4000, 4000, () => false)).toBe(1)
    expect(canvasRoom(8000, 6000, () => true)).toBe(1)
    const room = canvasRoom(8000, 6000, () => false)
    expect(8000 * room * 6000 * room).toBeLessThanOrEqual(16_777_217)
  })
})
