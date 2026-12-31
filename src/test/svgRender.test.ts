import { describe, expect, it } from 'vitest'
import { readPath } from '../lib/svgPath'
import { shapePath } from '../lib/svgPdf'
import { LARGEST_SIDE, readSizes, readSvg, sizeFor, svgLength } from '../lib/svgRender'

const NS = 'xmlns="http://www.w3.org/2000/svg"'

describe('opening an SVG', () => {
  it('finds its size from width and height, the view box, or neither', () => {
    const size = (attrs: string) => {
      const { width, height } = readSvg(`<svg ${NS} ${attrs}/>`)
      return [Math.round(width * 100) / 100, Math.round(height * 100) / 100]
    }
    expect(size('width="24" height="12"')).toEqual([24, 12])
    expect(size('viewBox="0 0 48 24"')).toEqual([48, 24])
    expect(size('width="100%" height="100%" viewBox="0,0,48,24"')).toEqual([48, 24])
    expect(size('width="96" viewBox="0 0 48 24"')).toEqual([96, 48])
    expect(size('width="1in" height="25.4mm"')).toEqual([96, 96])
    expect(size('')).toEqual([300, 150])
    expect(size('viewBox="0 0 0 0"')).toEqual([300, 150])
    expect(svgLength('0')).toBeNull()
    expect(svgLength('50%')).toBeNull()
  })

  it('gives a file without a view box one, or a larger picture would only show more empty space', () => {
    expect(readSvg(`<svg ${NS} width="24" height="12"/>`).text).toContain('viewBox="0 0 24 12"')
  })

  it('mends what an SVG copied from a page lacks, and reads around a comment before it', () => {
    expect(readSvg('\uFEFF<!-- a > b --><svg viewBox="0 0 9 9"><use xlink:href="#a"/></svg>').width).toBe(9)
    expect(() => readSvg('hello')).toThrow('<svg>')
    expect(() => readSvg('<svg><g></svg>')).toThrow()
  })

  it('notices pictures kept somewhere else', () => {
    const linked = (inside: string) => readSvg(`<svg ${NS}>${inside}</svg>`).linked
    expect(linked('<image href="https://example.com/a.png"/>')).toBe(true)
    expect(linked('<image href="photo.png"/>')).toBe(true)
    expect(linked('<image href="data:image/png;base64,AA"/><use href="#a"/>')).toBe(false)
  })
})

describe('the size of the picture', () => {
  it('keeps the shape and stays within what a browser can draw', () => {
    const icon = { width: 24, height: 12 }
    expect(sizeFor(icon, 'width', 512)).toEqual({ width: 512, height: 256, limited: false })
    expect(sizeFor(icon, 'height', 512)).toEqual({ width: 1024, height: 512, limited: false })
    expect(sizeFor(icon, 'height', LARGEST_SIDE)).toEqual({ width: LARGEST_SIDE, height: 4096, limited: true })
    expect(sizeFor({ width: 5000, height: 1 }, 'width', 10)).toEqual({ width: 10, height: 1, limited: false })
  })

  it('reads several sizes the way people type them', () => {
    expect(readSizes('16, 32 64px 32;१२८')).toEqual({ sizes: [16, 32, 64, 128], wrong: [] })
    expect(readSizes('0 9000 abc 1.5 -4')).toEqual({ sizes: [], wrong: ['0', '9000', 'abc', '1.5', '-4'] })
    expect(readSizes('')).toEqual({ sizes: [], wrong: [] })
  })
})

describe('path data', () => {
  const ends = (d: string) =>
    readPath(d).map((s) => (s.type === 'Z' ? 'Z' : [s.type, +s.x.toFixed(3), +s.y.toFixed(3)]))

  it('reads relative and shortened commands', () => {
    expect(ends('m10 10 5 0v5h-5z l1 1')).toEqual([
      ['M', 10, 10],
      ['L', 15, 10],
      ['L', 15, 15],
      ['L', 10, 15],
      'Z',
      ['L', 11, 11],
    ])
    expect(ends('M0 0-.5.5.25-1e1')).toEqual([
      ['M', 0, 0],
      ['L', -0.5, 0.5],
      ['L', 0.25, -10],
    ])
  })

  it('mirrors the handle of a smooth curve', () => {
    const steps = readPath('M0 0C0 10 10 10 10 0S20-10 20 0')
    expect(steps[2]).toMatchObject({ x1: 10, y1: -10, x: 20, y: 0 })
    expect(readPath('M0 0L5 5S20-10 20 0')[2]).toMatchObject({ x1: 5, y1: 5 })
    expect(readPath('M0 0Q3 3 6 0T12 0')[2]).toMatchObject({ x1: 8, y1: -2, x: 12 })
  })

  it('draws arcs, with flags written close together too', () => {
    const half = readPath('M0 0a5 5 0 0110 0')
    expect(half).toHaveLength(3)
    // Halfway along the top of a circle with radius 5.
    expect(half[1]).toMatchObject({ type: 'C' })
    expect((half[1] as { x: number }).x).toBeCloseTo(5)
    expect((half[1] as { y: number }).y).toBeCloseTo(-5)
    expect(ends('M0 0A0 5 0 0 1 9 9')).toEqual([
      ['M', 0, 0],
      ['L', 9, 9],
    ])
  })

  it('stops at a mistake and keeps what came before', () => {
    expect(ends('M1 1L2 2L3 oops')).toHaveLength(2)
    expect(ends('L2 2')).toEqual([])
    expect(ends('')).toEqual([])
  })

  it('turns basic shapes into paths', () => {
    const get = (values: Record<string, number>) => (name: string) => values[name] ?? (name[0] === 'r' ? NaN : 0)
    expect(shapePath('rect', get({ width: 10, height: 6 }), '', '')).toBe('M0 0H10V6H0Z')
    const round = readPath(shapePath('rect', get({ width: 10, height: 6, rx: 99 }), '', '')!)
    expect(round.filter((s) => s.type === 'C')).toHaveLength(4)
    expect(shapePath('polygon', get({}), '0,0 5,0 5,5', '')).toBe('M0 0L5 0L5 5Z')
    expect(readPath(shapePath('circle', get({ cx: 5, cy: 5, r: 5 }), '', '')!)).toHaveLength(6)
    expect(shapePath('text', get({}), '', '')).toBeNull()
  })
})
