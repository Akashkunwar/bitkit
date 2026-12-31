import { describe, expect, it } from 'vitest'
import { flatten, parseColour, readColourList } from '../lib/colourText'
import { apcaContrast, contrastRatio, rgbToHex } from '../lib/contrast'

const hex = (text: string) => {
  const colour = parseColour(text)
  return colour && rgbToHex(colour)
}

describe('reading a colour', () => {
  it.each([
    ['#1C5E41', '#1c5e41'],
    ['1c5e41', '#1c5e41'],
    ['#abc', '#aabbcc'],
    ['rgb(200,0,0)', '#c80000'],
    ['rgb(200 0 0)', '#c80000'],
    ['rgb(100% 0% 50%)', '#ff0080'],
    ['rgba(200, 0, 0, 0.5)', '#c80000'],
    ['hsl(0, 100%, 50%)', '#ff0000'],
    ['hsl(120 100% 25%)', '#008000'],
    ['hsl(0.5turn 100% 50%)', '#00ffff'],
    ['hsl(210 50% 40%)', '#336699'],
    ['hsl(-90deg 100% 50%)', '#8000ff'],
    ['hwb(0 0% 0%)', '#ff0000'],
    ['hwb(210 20% 40%)', '#336699'],
    ['hwb(0 60% 60%)', '#808080'],
    ['oklch(100% 0 0)', '#ffffff'],
    ['oklch(0.628 0.2577 29.23)', '#ff0000'],
    ['oklch(51.98% 0.1769 142.5)', '#008000'],
    ['Tomato', '#ff6347'],
    ['white;', '#ffffff'],
  ])('%s is %s', (text, expected) => expect(hex(text)).toBe(expected))

  it.each([
    '',
    '#12',
    '#12345',
    '#1234567',
    'rgb(200,0)',
    'rgb(a,b,c)',
    'rgb(1 2 3 4)',
    'hsl(50% 1% 1%)',
    'url(x)',
    'greeen',
    'rgb(1,2,3',
    'rgb(1deg 2 3)',
  ])('%j is refused', (text) => expect(parseColour(text)).toBeNull())

  it('knows about see-through and out-of-range colours', () => {
    expect(parseColour('#00000080')?.alpha).toBeCloseTo(0.502, 2)
    expect(parseColour('rgb(0 0 0 / 25%)')?.alpha).toBe(0.25)
    expect(parseColour('oklch(70% 0.35 150)')?.clipped).toBe(true)
    expect(parseColour('oklch(60% 0.1 150)')?.clipped).toBe(false)
    expect(flatten(parseColour('#00000080')!, { r: 255, g: 255, b: 255 })).toEqual({ r: 127, g: 127, b: 127 })
  })
})

describe('reading a list of colours', () => {
  const list = (text: string) => readColourList(text).colours.map(({ name, colour }) => `${name}=${rgbToHex(colour)}`)

  it('takes hex codes with or without names', () => {
    expect(list('#111\n#fff')).toEqual(['=#111111', '=#ffffff'])
    expect(list('#111, #fff #1c5e41')).toEqual(['=#111111', '=#ffffff', '=#1c5e41'])
    expect(list('Brand: #1c5e41\nरंग: #fff')).toEqual(['Brand=#1c5e41', 'रंग=#ffffff'])
  })

  it('takes CSS variables, SCSS and a Tailwind config', () => {
    expect(list(':root {\n  --color-brand-500: oklch(100% 0 0);\n  --ink: #111;\n}')).toEqual([
      'brand-500=#ffffff',
      'ink=#111111',
    ])
    expect(list('$accent: rgb(200, 0, 0);')).toEqual(['accent=#c80000'])
    expect(list("primary: { 50: '#fafafa', 900: '#111111' }")).toEqual(['50=#fafafa', '900=#111111'])
    expect(list('white, tomato')).toEqual(['white=#ffffff', 'tomato=#ff6347'])
  })

  it('says what it could not read, and drops repeats', () => {
    expect(readColourList('#111\n#12345\nbananas').skipped).toEqual(['#12345', 'bananas'])
    expect(list('#111\n#111')).toHaveLength(1)
    expect(readColourList('').colours).toEqual([])
  })
})

describe('APCA', () => {
  const lc = (text: string, background: string) => apcaContrast(parseColour(text)!, parseColour(background)!)
  // The reference pairs published with the formula.
  it.each([
    ['#888', '#fff', 63.056],
    ['#fff', '#888', -68.541],
    ['#000', '#aaa', 58.146],
    ['#aaa', '#000', -56.241],
    ['#123', '#def', 91.668],
    ['#def', '#123', -93.068],
  ])('%s on %s', (text, background, expected) => expect(lc(text, background)).toBeCloseTo(expected, 2))
  it('is 0 for the same colour', () => {
    expect(lc('#777', '#777')).toBe(0)
    expect(contrastRatio(parseColour('#777')!, parseColour('#777')!)).toBe(1)
  })
})
