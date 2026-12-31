import { describe, expect, it } from 'vitest'
import { parseColour } from '../lib/colourText'
import { contrastRatio, parseHex, rgbToHex } from '../lib/contrast'
import { rowsAreTheme, themeFromRows, themeRows } from '../lib/designState'
import { buildThemeBlock, hexToOklch, scaleOf, themeNames, type ThemeColor } from '../lib/tailwind'
import { exportTheme, fontNames, hslNumbers, shadcnTokens, THEME_FORMATS } from '../lib/tailwindExport'

const EXTRAS = { fontSans: "Inter, 'Segoe UI', sans-serif", fontMono: '', radius: '0.5rem;', spacingUnit: '4px' }
const brand = (base: string, name = 'primary'): ThemeColor => ({ id: base, name, hue: 0, chroma: 0, base })
const hexOf = (text: string) => rgbToHex(parseColour(text)!)
const COLOURS = [
  '#1c5e41',
  '#7c3aed',
  '#ffcc00',
  '#ff0000',
  '#0000ff',
  '#00ff00',
  '#ffffff',
  '#000000',
  '#808080',
  '#fefefe',
  '#010203',
]

describe('a scale around an exact colour', () => {
  it('holds the colour itself, once, in every format', () => {
    for (const base of COLOURS) {
      const scale = scaleOf(brand(base))
      expect(scale).toHaveLength(11)
      expect(scale.filter((item) => item.exact).map((item) => item.hex)).toEqual([base])
      const step = scale.find((item) => item.exact)!.step
      const line = new RegExp(`--color-primary-${step}: ([^;]+);`).exec(buildThemeBlock([brand(base)], EXTRAS))
      expect(hexOf(line![1]), base).toBe(base)
      for (const format of ['v3', 'css', 'scss'] as const)
        expect(exportTheme(format, [brand(base)], EXTRAS)).toContain(base)
    }
  })

  it('goes from light to dark without turning back, and every step can be shown on a screen', () => {
    for (const base of COLOURS) {
      const scale = scaleOf(brand(base))
      for (let at = 1; at < scale.length; at += 1)
        expect(scale[at].value.l, `${base} ${scale[at].step}`).toBeLessThanOrEqual(scale[at - 1].value.l)
      for (const { value, hex } of scale)
        expect(Math.abs(hexToOklch(hex).l - value.l), `${base} ${hex}`).toBeLessThan(0.01)
    }
  })

  it('is kept and shared with its colour, and old saved themes still open', () => {
    const rows = themeRows([brand('#1c5e41')])
    expect(rowsAreTheme(rows)).toBe(true)
    expect(themeFromRows(rows)[0]).toMatchObject({ name: 'primary', base: '#1c5e41' })
    expect(themeFromRows([['old', '170', '0.14']])[0].base).toBeUndefined()
    expect(rowsAreTheme([['x', '170', '0.14', 'red;}']])).toBe(false)
  })
})

describe('theme formats', () => {
  const colors = [brand('#1c5e41', 'Brand Green'), brand('#d97706', 'brand green'), brand('#123456', 'मुख्य')]

  it('gives every colour a name of its own that code accepts', () => {
    expect(themeNames(colors)).toEqual(['brand-green', 'brand-green-2', 'color-3'])
    expect(themeNames([{ name: '2024' }, { name: '--x--' }])).toEqual(['c-2024', 'x'])
  })

  it('writes a Tailwind v3 file that runs', () => {
    const code = exportTheme('v3', colors, EXTRAS)
    const made = new Function(code.replace('export default', 'return'))() as {
      theme: { extend: { colors: Record<string, Record<number, string>>; fontFamily: { sans: string[] } } }
    }
    expect(Object.keys(made.theme.extend.colors)).toEqual(['brand-green', 'brand-green-2', 'color-3'])
    expect(Object.values(made.theme.extend.colors['brand-green'])).toHaveLength(11)
    expect(Object.values(made.theme.extend.colors['brand-green'])).toContain('#1c5e41')
    expect(made.theme.extend.fontFamily.sans).toEqual(['Inter', 'Segoe UI', 'sans-serif'])
    expect(code).toContain("borderRadius: { lg: '0.5rem' }")
    expect(fontNames('"A, B", C')).toEqual(['A, B', 'C'])
  })

  it('writes shadcn colours that can be read, with the brand colour as it is', () => {
    for (const base of COLOURS) {
      const { light, dark } = shadcnTokens([brand(base), brand('#d97706', 'accent')])
      for (const tokens of [light, dark]) {
        const get = (name: string) =>
          parseHex(hexOf(`oklch(${Object.values(tokens.find(([key]) => key === name)![1]).join(' ')})`))!
        for (const name of ['card', 'popover', 'primary', 'secondary', 'accent', 'destructive', 'sidebar'])
          expect(contrastRatio(get(name), get(`${name}-foreground`)), `${base} ${name}`).toBeGreaterThanOrEqual(4.4)
        expect(contrastRatio(get('muted'), get('muted-foreground')), base).toBeGreaterThanOrEqual(4.5)
      }
      const css = exportTheme('shadcn', [brand(base)], EXTRAS)
      expect(hexOf(/--primary: ([^;]+);/.exec(css)![1])).toBe(base)
      const old = exportTheme('shadcn3', [brand(base)], EXTRAS)
      expect(hexOf(`hsl(${/--primary: ([^;]+);/.exec(old)![1]})`)).toBe(base)
    }
  })

  it('turns hex into HSL numbers and back', () => {
    for (const base of COLOURS) expect(hexOf(`hsl(${hslNumbers(base)})`)).toBe(base)
  })

  it('closes every bracket it opens', () => {
    for (const format of THEME_FORMATS) {
      const text = exportTheme(format, colors, EXTRAS)
      const count = (sign: string) => text.split(sign).length
      expect(count('{'), format).toBe(count('}'))
      expect(count('('), format).toBe(count(')'))
      expect(text).not.toMatch(/undefined|NaN|;;/)
    }
  })
})
