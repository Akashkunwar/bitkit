import { describe, expect, it } from 'vitest'
import { READY_DESIGNS, colourProblem, DEFAULT_DESIGN, isHardToRead } from '../lib/qrDesigns'
import { BODY_SHAPES, EYE_BALLS, EYE_FRAMES, renderStyledQr } from '../lib/qrDraw'
import { isLogo, withCaption } from '../lib/qrImage'
import { codeFileName, codeRows, fitsInCode, guessColumn, guessHeading, guessKind, readTable } from '../lib/qrList'
import { SHAPES } from '../tools/qr/shapeNames'

const lines = { kind: 'lines' as const, column: 0, nameColumn: -1, heading: false, links: true }

describe('a list of codes', () => {
  it('makes one code for each line and skips empty ones', () => {
    expect(codeRows(' example.com/a \n\nSKU-1\r\nhttps://x.in\nपता यहाँ है', lines)).toEqual([
      { payload: 'https://example.com/a', name: 'example.com/a' },
      { payload: 'SKU-1', name: 'SKU-1' },
      { payload: 'https://x.in', name: 'https://x.in' },
      { payload: 'पता यहाँ है', name: 'पता यहाँ है' },
    ])
    expect(codeRows('example.com', { ...lines, links: false })[0].payload).toBe('example.com')
    expect(codeRows('', lines)).toEqual([])
  })

  it('tells a table from sentences with commas', () => {
    expect(guessKind('Table 1,https://a.in/1\nTable 2,https://a.in/2')).toBe('table')
    expect(guessKind('Asha\thttps://a.in/1')).toBe('table')
    expect(guessKind('"Rao, Asha",x\nRavi,y')).toBe('table')
    expect(guessKind('Hello, world\nBye, moon')).toBe('lines')
    expect(guessKind('a,b\nc')).toBe('lines')
    expect(guessKind('one line, only')).toBe('lines')
  })

  it('finds the heading, the links and the names', () => {
    const rows = readTable('Name,Link\n"Rao, Asha",https://a.in/1\nRavi,https://a.in/2')
    expect(guessColumn(rows)).toBe(1)
    expect(guessHeading(rows, 1)).toBe(true)
    expect(
      codeRows('Name,Link\n"Rao, Asha",https://a.in/1\nRavi,', {
        ...lines,
        kind: 'table',
        column: 1,
        nameColumn: 0,
        heading: true,
      }),
    ).toEqual([{ payload: 'https://a.in/1', name: 'Rao, Asha' }])
  })

  it('sees addresses typed without https://', () => {
    const rows = readTable('Table,Goes to\nटेबल 1,example.com/1\nटेबल 2,example.com/2')
    expect(guessColumn(rows)).toBe(1)
    expect(guessHeading(rows, 1)).toBe(true)
  })

  it('keeps a first line that is data exactly as it is', () => {
    expect(readTable('same,same\nx,y')[0]).toEqual(['same', 'same'])
    expect(guessHeading(readTable('https://a.in/1,A\nhttps://a.in/2,B'), 0)).toBe(false)
  })

  it('names files safely in any script', () => {
    expect(codeFileName('https://www.example.com/a?b=1')).toBe('example.com-a-b-1')
    expect(codeFileName('टेबल 4')).toBe('टेबल 4')
    expect(codeFileName('../..')).toBe('qr-code')
    expect(codeFileName('x'.repeat(200))).toHaveLength(60)
  })

  it('knows what fits in one code', () => {
    expect(fitsInCode('a'.repeat(1273), 'H')).toBe(true)
    expect(fitsInCode('a'.repeat(1274), 'H')).toBe(false)
    // Digits take less room than letters.
    expect(fitsInCode('1'.repeat(3000), 'H')).toBe(true)
    expect(fitsInCode('क'.repeat(500), 'H')).toBe(false)
  })
})

describe('designs', () => {
  it('are clear enough to scan and use shapes that exist', () => {
    for (const { look } of READY_DESIGNS) {
      expect(colourProblem(look)).toBeNull()
      expect(isHardToRead(look)).toBe(false)
      expect(look.margin).toBeGreaterThanOrEqual(2)
      expect(BODY_SHAPES.some((shape) => shape.id === look.body)).toBe(true)
      expect(EYE_FRAMES.some((shape) => shape.id === look.eye)).toBe(true)
      expect(EYE_BALLS.some((shape) => shape.id === look.ball)).toBe(true)
    }
    expect(new Set(READY_DESIGNS.map((item) => item.id)).size).toBe(READY_DESIGNS.length)
  })

  it('warns about faint and inverted colours', () => {
    expect(colourProblem({ ...DEFAULT_DESIGN, dark: '#dddddd' })).toBe('faint')
    expect(colourProblem({ ...DEFAULT_DESIGN, gradient: 'linear', gradientTo: '#eeeeee' })).toBe('faint')
    expect(colourProblem({ ...DEFAULT_DESIGN, dark: '#ffffff', light: '#000000' })).toBe('inverted')
    // Two dark ends of a fade are fine, however alike they are.
    expect(colourProblem({ ...DEFAULT_DESIGN, gradient: 'linear', gradientTo: '#10201f' })).toBeNull()
  })

  it('has a Hindi name for every shape', () => {
    for (const group of Object.values(SHAPES.hi)) for (const shape of group) expect(shape.label).toMatch(/[ऀ-ॿ]/)
  })

  it('accepts only small pictures as a saved logo', () => {
    expect(isLogo('')).toBe(true)
    expect(isLogo('data:image/png;base64,iVBORw0KGgo=')).toBe(true)
    expect(isLogo('https://example.com/x.png')).toBe(false)
    expect(isLogo('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false)
  })
})

describe('a name under the code', () => {
  const svg = renderStyledQr('hi', DEFAULT_DESIGN)

  it('adds room below and escapes the text', () => {
    const out = withCaption(svg, 'Tea & <cake>', '#000000', '#ffffff')
    expect(out).toContain('Tea &amp; &lt;cake&gt;')
    const [, width, height] = /viewBox="0 0 (\S+) (\S+)"/.exec(out)!
    expect(Number(height)).toBeGreaterThan(Number(width))
    expect(new DOMParser().parseFromString(out, 'image/svg+xml').querySelector('parsererror')).toBeNull()
  })

  it('leaves the code alone without one, and shortens a very long one', () => {
    expect(withCaption(svg, '  ', '#000000', null)).toBe(svg)
    expect(withCaption(svg, 'word '.repeat(60), '#000000', null)).toContain('…</text>')
  })
})
