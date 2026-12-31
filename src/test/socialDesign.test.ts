import { describe, expect, it } from 'vitest'
import { applyShare, type AnyField } from '../lib/shareLink'
import { designFields, FIRST_DESIGN, isKeptPicture, type SocialDesign } from '../lib/socialDesign'
import {
  customSize,
  LARGEST_SIDE,
  SMALLEST_SIDE,
  sizeById,
  sizeSlug,
  SOCIAL_PLATFORMS,
  SOCIAL_SIZES,
} from '../lib/socialSizes'
import { layoutTemplate } from '../lib/socialImage'
import { textArea } from '../tools/socialimg/drawSocial'

const kept = (design: SocialDesign) =>
  Object.fromEntries(Object.entries(designFields(design, () => undefined)).map(([key, [value]]) => [key, value]))
function open(saved: Record<string, unknown>, from = FIRST_DESIGN): SocialDesign {
  let now = from
  applyShare(
    JSON.parse(JSON.stringify(saved)),
    designFields(from, (step) => (now = step(now))) as unknown as Record<string, AnyField>,
  )
  return now
}

describe('social sizes', () => {
  it('has the tall Instagram post with its grid cut, and the other missing places', () => {
    const tall = sizeById('ig-tall')
    expect([tall.width, tall.height]).toEqual([1080, 1440])
    expect(tall.guides.some((guide) => guide.role === 'crop' && guide.w === 1080 && guide.h === 1080)).toBe(true)
    for (const platform of ['TikTok', 'WhatsApp', 'Threads', 'Discord', 'Twitch'])
      expect(SOCIAL_PLATFORMS).toContain(platform)
  })

  it('shows the grid cut in a 3:4 frame', () => {
    for (const id of ['ig-post', 'ig-portrait', 'ig-tall', 'ig-reel-cover']) {
      const grid = sizeById(id).guides.find((guide) => guide.label.includes('grid'))!
      expect(grid.w / grid.h, id).toBeCloseTo(3 / 4, 2)
    }
  })

  it('does not move the words for a cut, only for what is covered', () => {
    expect(textArea(sizeById('ig-post'))).toEqual({ x: 0, y: 0, w: 1080, h: 1080 })
    expect(textArea(sizeById('wa-status'))).toEqual({ x: 60, y: 220, w: 960, h: 1460 })
  })

  it('keeps the safe part clear of what is covered', () => {
    for (const { id, guides } of SOCIAL_SIZES.filter((size) =>
      ['story', 'wa-status', 'tiktok', 'dc-banner'].includes(size.id),
    )) {
      const safe = guides.find((guide) => guide.role === 'safe')!
      for (const cover of guides.filter((guide) => guide.role === 'covered'))
        expect(
          safe.x >= cover.x + cover.w ||
            cover.x >= safe.x + safe.w ||
            safe.y >= cover.y + cover.h ||
            cover.y >= safe.y + safe.h,
          `${id} ${cover.label}`,
        ).toBe(true)
    }
  })

  it('has every name in both languages and gives every file its own name', () => {
    for (const size of SOCIAL_SIZES) {
      expect(size.hi).toMatch(/[\u0900-\u097f]/)
      for (const guide of size.guides) expect(guide.hi).toMatch(/[\u0900-\u097f]/)
    }
    expect(new Set(SOCIAL_SIZES.map(sizeSlug)).size).toBe(SOCIAL_SIZES.length)
  })

  it('keeps an own size within what can be drawn', () => {
    expect(customSize(1200, 800)).toMatchObject({ width: 1200, height: 800 })
    expect(customSize(0, 1e9)).toMatchObject({ width: SMALLEST_SIDE, height: LARGEST_SIDE })
    expect(customSize(NaN, -5)).toMatchObject({ width: SMALLEST_SIDE, height: SMALLEST_SIDE })
  })

  it('stands the split layout up on a tall size and lays it down on a wide one', () => {
    expect(layoutTemplate('split', 1920, 1080).picture).toMatchObject({ x: 960, h: 1080 })
    expect(layoutTemplate('split', 1080, 1920).picture).toMatchObject({ y: 0, w: 1080 })
  })
})

describe('a kept design', () => {
  it('comes back whole', () => {
    const mine: SocialDesign = {
      ...FIRST_DESIGN,
      template: 'bar',
      font: 'serif',
      bgMode: 'image',
      background: { kind: 'solid', color: '#123456', stops: ['#111111', '#222222', '#333333'], angle: 90 },
      heading: { ...FIRST_DESIGN.heading, text: 'नमस्ते\nदुनिया', color: '#abcdef', align: 'right' },
      logoCorner: 'tl',
      logoSize: 0.3,
    }
    expect(open(kept(mine))).toEqual(mine)
  })

  it('takes nothing from a link that would break the page', () => {
    const good = kept(FIRST_DESIGN)
    const look = good.look as Record<string, unknown>
    expect(open({ ...good, look: { ...look, template: 'evil' } }).template).toBe('center')
    expect(open({ ...good, look: { ...look, accent: 'red;x' } }).accent).toBe(FIRST_DESIGN.accent)
    expect(open({ ...good, look: { ...look, extra: 'x' } })).toEqual(FIRST_DESIGN)
    expect(open({ ...good, stops: ['#111111'] }).background.stops).toEqual(FIRST_DESIGN.background.stops)
    expect(open({ ...good, heading: { ...(good.heading as object), size: 9000 } }).heading.size).toBe(16)
  })

  it('only opens pictures that are pictures', () => {
    expect(isKeptPicture('')).toBe(true)
    expect(isKeptPicture('data:image/png;base64,iVBORw0KGgo=')).toBe(true)
    expect(isKeptPicture('data:text/html;base64,PGI+')).toBe(false)
    expect(isKeptPicture('https://example.com/a.png')).toBe(false)
  })
})
