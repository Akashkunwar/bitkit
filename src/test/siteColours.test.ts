import { describe, expect, it } from 'vitest'
import { readColourList } from '../lib/colourText'
import { contrastRatio, parseHex } from '../lib/contrast'
import { FONT_PAIRS } from '../lib/fontPairs'
import { assignRoles, darkFrom, fontsIn, nudge, SAMPLE_COLOURS, siteCss, siteWarnings } from '../lib/siteColours'
import { buildThemeBlock } from '../lib/tailwind'

const ratio = (a: string, b: string) => contrastRatio(parseHex(a)!, parseHex(b)!)
const roles = (text: string) => assignRoles(readColourList(text).colours)

describe('colours for a sample website', () => {
  it('goes by name when the colours have names', () => {
    expect(
      roles('--ink: #101010;\n--accent: #ff8800;\n--brand: #0044cc;\n--paper: #fffdf7;\n--card: #ffffff;'),
    ).toEqual({
      background: '#fffdf7',
      surface: '#ffffff',
      text: '#101010',
      primary: '#0044cc',
      accent: '#ff8800',
    })
  })

  it('sorts out a list without names', () => {
    expect(roles('#1c5e41, #d97706, #1f2421, #fbfaf5')).toMatchObject({
      background: '#fbfaf5',
      text: '#1f2421',
      primary: expect.stringMatching(/#d97706|#1c5e41/),
    })
  })

  it('makes a whole set from a single colour', () => {
    const set = roles('#7c3aed')!
    expect(set.primary).toBe('#7c3aed')
    expect(ratio(set.text, set.background)).toBeGreaterThan(7)
  })

  it('reads a Tailwind theme', () => {
    const block = buildThemeBlock(
      [
        { id: 'a', name: 'primary', hue: 170, chroma: 0.14 },
        { id: 'b', name: 'accent', hue: 290, chroma: 0.18 },
      ],
      { fontSans: 'Inter, sans-serif', fontMono: 'monospace', radius: '1rem', spacingUnit: '1px' },
    )
    const set = roles(block)!
    expect(ratio(set.text, set.background)).toBeGreaterThan(7)
    expect(set.primary).not.toBe(set.accent)
    expect(fontsIn(block)).toEqual({ heading: 'Inter, sans-serif', body: 'Inter, sans-serif' })
  })

  it('has nothing to say about text without colours', () => {
    for (const { heading, body } of FONT_PAIRS)
      expect(roles(`h1 { font-family: ${heading}; }\np { font-family: ${body}; }`)).toBeNull()
    expect(fontsIn('h1 { font-family: Impact; }\np { font-family: Georgia, serif; }')).toEqual({
      heading: 'Impact',
      body: 'Georgia, serif',
    })
  })

  it('starts with colours that pass, in the dark too', () => {
    expect(siteWarnings(SAMPLE_COLOURS)).toEqual([])
    expect(siteWarnings(darkFrom(SAMPLE_COLOURS))).toEqual([])
  })

  it('warns, and every fix it offers really passes', () => {
    const weak = { ...SAMPLE_COLOURS, text: '#aaaaaa', primary: '#ffd400', accent: '#ffe9a8' }
    const found = siteWarnings(weak)
    expect(found.map((item) => item.place)).toEqual(expect.arrayContaining(['words', 'quiet', 'links', 'chart']))
    for (const item of found) {
      expect(item.fix, item.place).not.toBeNull()
      const after = siteWarnings({ ...weak, [item.role]: item.fix! })
      expect(
        after.map((next) => next.place),
        item.place,
      ).not.toContain(item.place)
    }
  })

  it('keeps the hue when it nudges a colour', () => {
    const next = nudge('#ff9900', '#ffffff', 4.5)!
    expect(ratio(next, '#ffffff')).toBeGreaterThanOrEqual(4.5)
    const { r, g, b } = parseHex(next)!
    expect(r).toBeGreaterThan(g)
    expect(g).toBeGreaterThan(b)
  })

  it('writes CSS for both', () => {
    const css = siteCss(SAMPLE_COLOURS, darkFrom(SAMPLE_COLOURS), 'Georgia', 'Inter')
    expect(css).toContain('--primary: #1c5e41;')
    expect(css).toContain('@media (prefers-color-scheme: dark)')
    expect(readColourList(css).colours.length).toBeGreaterThan(5)
  })
})
