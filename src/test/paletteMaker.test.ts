import { describe, expect, it } from 'vitest'
import { mulberry32 } from '../lib/paletteExtract'
import { HARMONIES, READY_PALETTES, closest, makePalette } from '../lib/paletteMaker'
import { hexToOklch } from '../lib/tailwind'
import { searchTools } from '../registry'

const turn = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))

describe('palettes', () => {
  it('gives real, different colours for every rule and count', () => {
    for (const { id } of HARMONIES)
      for (let count = 2; count <= 8; count += 1)
        for (let seed = 1; seed < 12; seed += 1) {
          const palette = makePalette({ count, harmony: id, random: mulberry32(seed * 97 + count) })
          expect(palette).toHaveLength(count)
          for (const hex of palette) expect(hex).toMatch(/^#[0-9a-f]{6}$/)
          expect(closest(palette), `${id} ${count} ${palette.join()}`).toBeGreaterThan(0.03)
        }
  })

  it('keeps locked colours, and takes the hue from them', () => {
    const palette = makePalette({
      count: 5,
      harmony: 'mono',
      locked: [null, '#1d4ed8', null, null, null],
      random: mulberry32(3),
    })
    expect(palette[1]).toBe('#1d4ed8')
    const hue = hexToOklch('#1d4ed8').h
    for (const hex of palette) if (hexToOklch(hex).c > 0.04) expect(turn(hexToOklch(hex).h, hue)).toBeLessThan(14)
  })

  it('puts opposites opposite', () => {
    const [a, b] = makePalette({ count: 2, harmony: 'complementary', random: mulberry32(5) }).map(
      (c) => hexToOklch(c).h,
    )
    expect(turn(a, b)).toBeGreaterThan(155)
  })

  it('changes from one press to the next', () => {
    const random = mulberry32(9)
    expect(makePalette({ count: 5, harmony: 'any', random })).not.toEqual(
      makePalette({ count: 5, harmony: 'any', random }),
    )
  })

  it('has ready ones that are proper colours', () => {
    for (const { colours } of READY_PALETTES) for (const hex of colours) expect(hex).toMatch(/^#[0-9a-f]{6}$/)
  })
})

describe('finding it', () => {
  it.each(['color palette generator', 'colour palette generator', 'palette generator', 'color scheme'])(
    '"%s"',
    (query) => {
      expect(searchTools(query)[0]?.id).toBe('mix')
    },
  )
})
