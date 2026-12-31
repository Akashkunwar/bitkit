import { describe, expect, it } from 'vitest'
import { rowsAreStops, stopRows, stopsFromRows } from '../lib/designState'
import { cssColour, defaultGradient, gradientCss, gradientSvg, plainStops, type GradientStop } from '../lib/gradient'
import { sizeNamed } from '../lib/pictureSizes'

const stop = (color: string, position: number, alpha?: number): GradientStop => ({ id: color, color, position, alpha })

describe('opacity of a stop', () => {
  it('is written only when the colour is not solid', () => {
    expect(cssColour({ color: '#112233' })).toBe('#112233')
    expect(cssColour({ color: '#112233', alpha: 100 })).toBe('#112233')
    expect(cssColour({ color: '#112233', alpha: 50 })).toBe('#11223380')
    expect(cssColour({ color: '#112233', alpha: 0 })).toBe('#11223300')
  })

  it('survives a link, and older links still open', () => {
    const rows = stopRows([stop('#112233', 0, 40), stop('#445566', 100)])
    expect(rows).toEqual([
      ['#112233', '0', '40'],
      ['#445566', '100'],
    ])
    expect(rowsAreStops(rows)).toBe(true)
    expect(rowsAreStops([['#112233', '0', '140'], rows[1]])).toBe(false)
    expect(stopsFromRows(rows).map((s) => s.alpha)).toEqual([40, undefined])
  })

  it('does not let a clear colour tint its neighbour', () => {
    const stops = plainStops([stop('#ff0000', 0), stop('#0000ff', 100, 0)])
    expect(stops.filter((s) => s.at < 1).every((s) => s.colour === '#ff0000')).toBe(true)
    expect(stops.at(-1)?.alpha).toBe(0)
    expect(stops.map((s) => s.at)).toEqual([...stops.map((s) => s.at)].sort((a, b) => a - b))
  })
})

describe('the picture', () => {
  it('has the same corners as the CSS at any size', () => {
    const svg = gradientSvg({ ...defaultGradient(), angle: 90 }, 1000, 200)
    expect(svg).toContain('x1="0" y1="100" x2="1000" y2="100"')
    const round = gradientSvg({ ...defaultGradient(), type: 'radial' }, 600, 800)
    expect(round).toContain('r="500"')
  })

  it('writes stop-opacity in the SVG', () => {
    const state = { ...defaultGradient(), stops: [stop('#112233', 0, 30), stop('#445566', 100, 30)] }
    expect(gradientSvg(state)).toContain('stop-opacity="0.3"')
    expect(gradientCss(state)).toContain('#1122334d 0%')
  })

  it('puts the first glow on top, as CSS does', () => {
    const svg = gradientSvg({ ...defaultGradient(), type: 'mesh' })
    expect(svg.indexOf('#2563eb')).toBeLessThan(svg.indexOf('#0d8a78'))
  })

  it('knows its ready sizes', () => {
    expect(sizeNamed(1920, 1080)?.id).toBe('desktop')
    expect(sizeNamed(1921, 1080)).toBeNull()
  })
})
