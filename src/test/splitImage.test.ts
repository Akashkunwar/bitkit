import { describe, expect, it } from 'vitest'
import {
  CAROUSEL_PRESETS,
  GRID_SHAPES,
  enlargement,
  planSplit,
  postingOrder,
  suggestPanels,
  suggestRows,
  type SplitOptions,
} from '../lib/carousel'
import { searchTools } from '../registry'

const square = CAROUSEL_PRESETS[0]
const base: SplitOptions = { cols: 3, rows: 1, shape: square, overlap: 0, fit: 'cover', posX: 0, posY: 0, zoom: 1 }

describe('cutting a picture into posts', () => {
  it('joins without a gap or a repeat, also when the shape does not match', () => {
    // 2:1 into three squares: the old way cut the sides off every single panel.
    const plan = planSplit({ width: 2000, height: 1000 }, base)
    expect(plan.width).toBe(3240)
    expect(plan.tiles.map((tile) => tile.x)).toEqual([0, 1080, 2160])
    expect(plan.image).toMatchObject({ x: 0, w: 3240, h: 1620 })
    expect(plan.image.y).toBe(-270)
  })

  it('lets neighbours share a strip of exactly the asked width', () => {
    const plan = planSplit({ width: 3000, height: 1000 }, { ...base, overlap: 100 })
    expect(plan.width).toBe(3 * 1080 - 200)
    const [first, second] = plan.tiles
    expect(first.x + plan.tileW - second.x).toBe(100)
  })

  it('moves the picture only as far as its edges', () => {
    const left = planSplit({ width: 9000, height: 1000 }, { ...base, posX: -1 })
    expect(left.image.x).toBe(0)
    const right = planSplit({ width: 9000, height: 1000 }, { ...base, posX: 1 })
    expect(right.image.x + right.image.w).toBeCloseTo(right.width)
  })

  it('shows all of it when asked, with room around it', () => {
    const { image, width, height } = planSplit({ width: 500, height: 5000 }, { ...base, rows: 3, fit: 'contain' })
    expect(image.h).toBeCloseTo(height)
    expect(image.x).toBeCloseTo((width - image.w) / 2)
  })

  it('posts the bottom right piece first, as new posts go to the top left', () => {
    const plan = planSplit({ width: 3000, height: 4000 }, { ...base, rows: 3, shape: GRID_SHAPES[0] })
    const order = postingOrder(plan.tiles)
    expect(order).toHaveLength(9)
    expect(order[0]).toMatchObject({ row: 2, col: 2 })
    expect(order[8]).toMatchObject({ row: 0, col: 0 })
  })

  it('suggests a number that fits the picture', () => {
    expect(suggestPanels(4000, 1000, square)).toBe(4)
    expect(suggestRows(3000, 3000, GRID_SHAPES[2])).toBe(3)
    expect(suggestRows(3000, 4000, GRID_SHAPES[0])).toBe(3)
    expect(suggestRows(9000, 100, GRID_SHAPES[0])).toBe(1)
    expect(suggestRows(100, 9000, GRID_SHAPES[0])).toBe(6)
  })

  it('knows when a small picture has to be enlarged', () => {
    const small = { width: 600, height: 200 }
    expect(enlargement(planSplit(small, base), small)).toBeCloseTo(5.4)
  })
})

describe('finding it', () => {
  it.each([
    'instagram grid',
    'split image',
    '3x3 grid',
    'carousel',
    'instagram puzzle feed',
    'cut picture into pieces',
  ])('comes first for "%s"', (query) => {
    expect(searchTools(query)[0]?.id).toBe('carousel')
  })
})
