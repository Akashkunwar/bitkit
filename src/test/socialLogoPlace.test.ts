import { describe, expect, it } from 'vitest'
import { SOCIAL_SIZES, sizeById } from '../lib/socialSizes'
import { logoBox, namePlaces, textArea } from '../tools/socialimg/drawSocial'

const CORNERS = ['tl', 'tr', 'bl', 'br'] as const

describe('the logo of a social image', () => {
  it('stays where every place shows it, at every size and in every corner', () => {
    for (const size of SOCIAL_SIZES)
      for (const logoCorner of CORNERS)
        for (const logoSize of [0.04, 0.12, 0.4])
          for (const logo of [
            { width: 640, height: 200 },
            { width: 50, height: 900 },
          ]) {
            const area = textArea(size)
            const box = logoBox(size, { logoCorner, logoSize }, logo)
            const name = `${size.id} ${logoCorner} ${logoSize}`
            expect(box.x, name).toBeGreaterThanOrEqual(area.x)
            expect(box.y, name).toBeGreaterThanOrEqual(area.y)
            expect(box.x + box.w, name).toBeLessThanOrEqual(area.x + area.w)
            expect(box.y + box.h, name).toBeLessThanOrEqual(area.y + area.h)
            expect(box.w / box.h, name).toBeCloseTo(logo.width / logo.height, 5)
          }
  })

  it('is above the reply bar of a story and inside the circle of a profile photo', () => {
    const logo = { width: 100, height: 100 }
    const story = logoBox(sizeById('story'), { logoCorner: 'br', logoSize: 0.12 }, logo)
    expect(story.y + story.h).toBeLessThan(1580)
    const face = logoBox(sizeById('wa-photo'), { logoCorner: 'br', logoSize: 0.12 }, logo)
    expect(Math.hypot(face.x + face.w - 320, face.y + face.h - 320)).toBeLessThan(320)
  })
})

describe('the names on the guides', () => {
  it('never lie over each other, on a phone or on a large screen', () => {
    for (const size of SOCIAL_SIZES)
      for (const shown of [280, 600]) {
        const scale = shown / size.width
        const [high, pad] = [13 / scale, 5 / scale]
        const widths = size.guides.map((guide) => (guide.label.length * 6) / scale)
        const places = namePlaces(size.guides, widths, high, pad, size)
        places.forEach((a, i) =>
          places.slice(i + 1).forEach((b, k) => {
            const apart = Math.abs(a.y - b.y) >= high || a.x + widths[i] <= b.x || b.x + widths[i + 1 + k] <= a.x
            expect(apart, `${size.id} at ${shown}: ${i} and ${i + 1 + k}`).toBe(true)
          }),
        )
      }
  })
})
