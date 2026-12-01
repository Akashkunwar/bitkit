import { describe, expect, it } from 'vitest'
import { deviceGeometry, exportScale, fitRect, layoutMockup, windowContentSize } from '../lib/deviceMock'
import { gradientLine, fillCss } from '../lib/canvasPaint'
import { coverCrop, containRect, sizeById, sizeSlug, SOCIAL_SIZES } from '../lib/socialSizes'
import { cornerBox, fitText, layoutTemplate } from '../lib/socialImage'
import {
  buildHashtags,
  hashtagAdvice,
  keepLineBreaks,
  numberLabel,
  splitThread,
  toHashtag,
  weightedLength,
} from '../lib/postFormat'
import {
  adaptiveIconXml,
  androidPixels,
  encodePngRgb,
  headLinks,
  hexToRgb,
  IOS_ICONS,
  iosContentsJson,
  iosPixelSizes,
  isEmoji,
  manifestIcons,
  textIconSvg,
} from '../lib/appIcons'

describe('device mockup geometry', () => {
  it('puts the modern phone screen inside its bezel with a centred island', () => {
    const g = deviceGeometry('phone')
    expect(g.width).toBe(416)
    expect(g.height).toBe(870)
    expect(g.screen).toEqual({ x: 13, y: 13, w: 390, h: 844, r: 50 })
    expect(g.cutout?.kind).toBe('island')
    expect(g.cutout!.x + g.cutout!.w / 2).toBe(208)
  })

  it('swaps sides in landscape and moves the notch to the left', () => {
    const g = deviceGeometry('phone-notch', { landscape: true })
    expect(g.screen.w).toBe(812)
    expect(g.screen.h).toBe(375)
    expect(g.cutout).toMatchObject({ kind: 'notch', side: 'left', x: g.screen.x, w: 30, h: 210 })
  })

  it('ignores landscape for devices that do not rotate', () => {
    expect(deviceGeometry('laptop', { landscape: true }).screen.w).toBe(1440)
  })

  it('builds a laptop lid centred over a wider base', () => {
    const g = deviceGeometry('laptop')
    expect(g.base).toBeDefined()
    expect(g.base!.w).toBe(Math.round((1440 + 36) * 1.16))
    expect(g.body.x * 2 + g.body.w).toBe(g.width)
    expect(g.height).toBe(g.body.h + g.base!.h)
  })

  it('stacks a monitor stand under the screen', () => {
    const g = deviceGeometry('monitor')
    expect(g.stand!.neck.y).toBe(g.body.h)
    expect(g.stand!.foot.y + g.stand!.foot.h).toBe(g.height)
  })

  it('sizes window frames to the screenshot and adds the bar', () => {
    expect(windowContentSize({ w: 2880, h: 1800 })).toEqual({ w: 1600, h: 1000 })
    expect(windowContentSize({ w: 300, h: 600 })).toEqual({ w: 480, h: 960 })
    const g = deviceGeometry('browser', { content: { w: 1200, h: 750 } })
    expect(g.bar).toBe(86)
    expect(g.screen).toEqual({ x: 0, y: 86, w: 1200, h: 750, r: 0 })
    expect(g.height).toBe(836)
  })

  it('fits a screenshot by cover and contain with alignment', () => {
    // 200×100 into 100×100: cover matches the height, contain the width.
    expect(fitRect(200, 100, 100, 100, 'cover')).toEqual({ x: -50, y: 0, w: 200, h: 100 })
    expect(fitRect(200, 100, 100, 100, 'cover', -1)).toEqual({ x: 0, y: 0, w: 200, h: 100 })
    expect(fitRect(200, 100, 100, 100, 'cover', 1)).toEqual({ x: -100, y: 0, w: 200, h: 100 })
    expect(fitRect(200, 100, 100, 100, 'contain')).toEqual({ x: 0, y: 25, w: 100, h: 50 })
    expect(fitRect(200, 100, 100, 100, 'contain', 0, -1)).toEqual({ x: 0, y: 0, w: 100, h: 50 })
  })

  it('grows the canvas for padding and tilt', () => {
    expect(layoutMockup({ width: 100, height: 200 }, 20)).toMatchObject({ width: 140, height: 240, cx: 70 })
    const tilted = layoutMockup({ width: 100, height: 100 }, 0, 45)
    expect(tilted.width).toBe(Math.ceil(100 * Math.SQRT2))
    expect(exportScale({ width: 4000, height: 1000 }, 3)).toBe(2)
    expect(exportScale({ width: 400, height: 1000 }, 3)).toBe(3)
  })
})

describe('canvas fills', () => {
  it('matches CSS gradient line geometry', () => {
    expect(gradientLine(90, 100, 50)).toEqual({ x0: 0, y0: 25, x1: 100, y1: 25 })
    expect(gradientLine(180, 100, 50)).toEqual({ x0: 50, y0: 0, x1: 50, y1: 50 })
    const diag = gradientLine(135, 100, 100)
    expect(diag.x0).toBe(0)
    expect(diag.y1).toBe(100)
  })

  it('writes CSS for swatches', () => {
    expect(fillCss({ kind: 'gradient', color: '#000', stops: ['#111', '#222'], angle: 45 })).toBe(
      'linear-gradient(45deg, #111, #222)',
    )
    expect(fillCss({ kind: 'none', color: '#000', stops: [], angle: 0 })).toBe('transparent')
  })
})

describe('social sizes', () => {
  it('has the exact platform sizes', () => {
    expect(sizeById('story')).toMatchObject({ width: 1080, height: 1920 })
    expect(sizeById('li-banner')).toMatchObject({ width: 1584, height: 396 })
    expect(sizeById('fb-cover')).toMatchObject({ width: 1640, height: 624 })
    expect(SOCIAL_SIZES).toHaveLength(12)
    const yt = sizeById('yt-banner')
    const mobile = yt.guides.find((g) => g.label.startsWith('Mobile'))!
    expect(mobile.w).toBe(1546)
    expect(mobile.x * 2 + mobile.w).toBe(2560)
    expect(sizeSlug(sizeById('ig-post'))).toBe('instagram-post-1080x1080')
  })

  it('keeps guides inside or overlapping the canvas', () => {
    for (const size of SOCIAL_SIZES) {
      for (const g of size.guides) {
        expect(g.x).toBeLessThan(size.width)
        expect(g.y).toBeLessThan(size.height)
      }
    }
  })

  it('crops around a focal point and clamps at the edges', () => {
    // 4000×2000 source to a square: crop is 2000×2000.
    expect(coverCrop(4000, 2000, 1080, 1080, 0.5, 0.5)).toEqual({ sx: 1000, sy: 0, sw: 2000, sh: 2000 })
    expect(coverCrop(4000, 2000, 1080, 1080, 0, 0.5)).toEqual({ sx: 0, sy: 0, sw: 2000, sh: 2000 })
    expect(coverCrop(4000, 2000, 1080, 1080, 0.9, 0.5)).toEqual({ sx: 2000, sy: 0, sw: 2000, sh: 2000 })
    expect(coverCrop(1000, 1000, 1600, 900, 0.5, 0.2)).toEqual({ sx: 0, sy: 0, sw: 1000, sh: 562.5 })
    expect(coverCrop(1000, 1000, 100, 100, 0.5, 0.5, 2)).toEqual({ sx: 250, sy: 250, sw: 500, sh: 500 })
    expect(containRect(2000, 1000, 1000, 1000)).toEqual({ x: 0, y: 250, w: 1000, h: 500 })
  })
})

describe('social image layout', () => {
  it('splits wide canvases left and right, tall ones top and bottom', () => {
    const wide = layoutTemplate('split', 1200, 630)
    expect(wide.picture).toEqual({ x: 600, y: 0, w: 600, h: 630 })
    const tall = layoutTemplate('split', 1080, 1920)
    expect(tall.picture).toEqual({ x: 0, y: 0, w: 1080, h: 960 })
    expect(tall.text.y).toBeGreaterThan(960)
  })

  it('puts the bottom bar at the bottom', () => {
    const bar = layoutTemplate('bar', 1200, 630)
    expect(bar.band!.y + bar.band!.h).toBe(630)
  })

  it('shrinks a heading until it fits, then wraps', () => {
    // Fake ruler: every character is half the font size wide.
    const measure = (text: string, size: number) => text.length * size * 0.5
    const one = fitText('Hello', 500, 400, measure, { max: 300, min: 10, lineHeight: 1.2 })
    expect(one.size).toBe(200)
    expect(one.lines).toEqual(['Hello'])
    const two = fitText('Hello world', 200, 100, measure, { max: 300, min: 10, lineHeight: 1 })
    // At 50px each word is 125 wide: two lines, 100 tall.
    expect(two.size).toBe(50)
    expect(two.lines).toEqual(['Hello', 'world'])
    const tiny = fitText('A very long heading indeed', 20, 10, measure, { max: 100, min: 12, lineHeight: 1 })
    expect(tiny.size).toBe(12)
  })

  it('places a logo in each corner', () => {
    expect(cornerBox('br', 1000, 500, 100, 50, 20)).toEqual({ x: 880, y: 430, w: 100, h: 50 })
    expect(cornerBox('tl', 1000, 500, 100, 50, 20)).toEqual({ x: 20, y: 20, w: 100, h: 50 })
  })
})

describe('post formatter', () => {
  it('weights X text: links 23, CJK and emoji 2', () => {
    expect(weightedLength('hello', 'x')).toBe(5)
    expect(weightedLength('see https://example.com/a/very/long/path/here', 'x')).toBe(4 + 23)
    expect(weightedLength('日本', 'x')).toBe(4)
    expect(weightedLength('hi 👋🏽', 'x')).toBe(5)
    expect(weightedLength('hi 👋🏽', 'graphemes')).toBe(4)
    expect(weightedLength('a https://x.co/abc', 'mastodon')).toBe(2 + 23)
  })

  it('numbers posts in each style', () => {
    expect(numberLabel('slash', 1, 7)).toBe('1/7')
    expect(numberLabel('paren', 2, 7)).toBe('(2/7)')
    expect(numberLabel('dot', 3, 7)).toBe('3.')
    expect(numberLabel('none', 3, 7)).toBe('')
  })

  it('leaves a short text as one unnumbered post', () => {
    expect(splitThread('Short and sweet.', { limit: 280, rule: 'x', numbering: 'slash', position: 'end' })).toEqual([
      'Short and sweet.',
    ])
  })

  it('splits at paragraphs first and counts the numbering', () => {
    const a = 'a'.repeat(30)
    const b = 'b'.repeat(30)
    const posts = splitThread(`${a}\n\n${b}`, { limit: 40, rule: 'graphemes', numbering: 'slash', position: 'end' })
    expect(posts).toEqual([`${a} 1/2`, `${b} 2/2`])
  })

  it('splits sentences, then words, and never cuts a link or a tag', () => {
    const text =
      'First sentence is here. Second one follows https://example.com/some/long/path and #HashtagThing ends it.'
    const posts = splitThread(text, { limit: 50, rule: 'graphemes', numbering: 'paren', position: 'start' })
    for (const post of posts) expect([...post].length).toBeLessThanOrEqual(50)
    expect(posts).toEqual([
      '(1/4) First sentence is here.',
      '(2/4) Second one follows',
      '(3/4) https://example.com/some/long/path and',
      '(4/4) #HashtagThing ends it.',
    ])
    expect(posts.join(' ')).toContain('https://example.com/some/long/path')
    expect(posts.join(' ')).toContain('#HashtagThing')
  })

  it('keeps an over-long link whole', () => {
    const url = `https://example.com/${'x'.repeat(80)}`
    const posts = splitThread(`Look ${url} now`, { limit: 30, rule: 'graphemes', numbering: 'none', position: 'end' })
    expect(posts).toContain(url)
  })

  it('uses X weighting when splitting', () => {
    const url = `https://example.com/${'x'.repeat(300)}`
    expect(
      splitThread(`Read this ${url}`, { limit: 280, rule: 'x', numbering: 'slash', position: 'end' }),
    ).toHaveLength(1)
  })

  it('keeps blank lines with an invisible filler and gathers hashtags', () => {
    const out = keepLineBreaks('Line one   \n\nLine two\n\n#one #two\n#three\n', {
      filler: 'braille',
      trimTrailing: true,
      hashtagBlock: true,
    })
    expect(out).toBe('Line one\n⠀\nLine two\n⠀\n#one #two #three')
    expect(keepLineBreaks('a\n\nb', { filler: 'dot', trimTrailing: false, hashtagBlock: false })).toBe('a\n.\nb')
  })

  it('turns phrases into CamelCase hashtags', () => {
    expect(toHashtag('social media tips')).toBe('#SocialMediaTips')
    expect(toHashtag('#already-there')).toBe('#AlreadyThere')
    expect(toHashtag("don't stop")).toBe('#DonTStop')
    expect(toHashtag('2024')).toBe('')
    expect(toHashtag('café au lait')).toBe('#CaféAuLait')
  })

  it('dedupes case-insensitively and sorts on request', () => {
    const r = buildHashtags('travel, Travel, food blog, #2024, beach', 'keep')
    expect(r.tags).toEqual(['#Travel', '#FoodBlog', '#Beach'])
    expect(r.duplicates).toBe(1)
    expect(r.dropped).toEqual(['#2024'])
    expect(buildHashtags('zebra apple Mango', 'az').tags).toEqual(['#Apple', '#Mango', '#Zebra'])
    expect(buildHashtags('#one#two #three', 'keep').tags).toEqual(['#One', '#Two', '#Three'])
  })

  it('warns about tag counts', () => {
    expect(hashtagAdvice(4)).toEqual([])
    expect(hashtagAdvice(8)).toHaveLength(1)
    expect(hashtagAdvice(31)).toHaveLength(2)
  })
})

describe('app icons', () => {
  it('lists every iOS slot with a correct Contents.json', () => {
    expect(IOS_ICONS).toHaveLength(18)
    expect(iosPixelSizes()).toEqual([20, 29, 40, 58, 60, 76, 80, 87, 120, 152, 167, 180, 1024])
    const json = JSON.parse(iosContentsJson()) as {
      images: { size: string; idiom: string; filename: string; scale: string }[]
      info: { version: number }
    }
    expect(json.info.version).toBe(1)
    expect(json.images).toContainEqual({ size: '83.5x83.5', idiom: 'ipad', filename: 'icon-167.png', scale: '2x' })
    expect(json.images).toContainEqual({
      size: '1024x1024',
      idiom: 'ios-marketing',
      filename: 'icon-1024.png',
      scale: '1x',
    })
  })

  it('sizes Android densities and writes the adaptive XML', () => {
    expect(androidPixels(48, 1.5)).toBe(72)
    expect(androidPixels(108, 4)).toBe(432)
    expect(adaptiveIconXml()).toContain('@mipmap/ic_launcher_foreground')
  })

  it('writes the web snippets', () => {
    const manifest = JSON.parse(manifestIcons()) as { icons: { purpose?: string }[] }
    expect(manifest.icons).toHaveLength(3)
    expect(manifest.icons[2].purpose).toBe('maskable')
    expect(headLinks(true)).toContain('favicon.svg')
    expect(headLinks(false)).not.toContain('favicon.svg')
  })

  it('writes a letter favicon SVG and escapes text', () => {
    const svg = textIconSvg({
      text: 'A&B',
      background: { kind: 'solid', color: '#123456', stops: [], angle: 0 },
      foreground: '#ffffff',
      fontFamily: 'Georgia, serif',
      fontWeight: 700,
      shape: 'circle',
      padding: 0.1,
      emoji: false,
    })
    expect(svg).toContain('A&amp;B')
    expect(svg).toContain('rx="50"')
    expect(svg).toContain('font-size="32"')
    expect(isEmoji('🚀')).toBe(true)
    expect(isEmoji('AB')).toBe(false)
  })

  it('encodes an RGB PNG with no alpha channel', async () => {
    const rgba = Uint8Array.from([255, 0, 0, 255, 0, 0, 0, 0, 0, 255, 0, 128, 1, 2, 3, 255])
    const png = await encodePngRgb(rgba, 2, 2, [255, 255, 255])
    expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
    expect(String.fromCharCode(...png.slice(12, 16))).toBe('IHDR')
    expect(png[25]).toBe(2) // colour type
    const idatLength = new DataView(png.buffer).getUint32(33)
    const idat = png.slice(41, 41 + idatLength)
    const { inflateSync } = await import('node:zlib')
    const raw = new Uint8Array(inflateSync(idat))
    expect([...raw]).toEqual([0, 255, 0, 0, 255, 255, 255, 0, 127, 255, 127, 1, 2, 3])
    expect(hexToRgb('#0f8')).toEqual([0, 255, 136])
  })
})
