import { describe, expect, it } from 'vitest'
import { patternSvg, placeholderSvg } from '../lib/shapes'
import { sceneSvg, type Scene } from '../lib/shapeScenes'
import { searchTools } from '../registry'

const scene: Scene = {
  kind: 'waves',
  width: 1200,
  height: 400,
  layers: 4,
  points: 3,
  wild: 50,
  reach: 60,
  top: false,
  spread: 'scattered',
  from: '#112233',
  to: '#ddeeff',
  background: null,
  seed: 1,
}

const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml')
const paths = (svg: string) => [...parse(svg).querySelectorAll('path')]
const numbers = (path: string) => (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)

describe('waves, peaks and blobs', () => {
  it('draws the same for the same seed, and something else for the next', () => {
    expect(sceneSvg(scene)).toBe(sceneSvg(scene))
    expect(sceneSvg({ ...scene, seed: 2 })).not.toBe(sceneSvg(scene))
  })

  it('goes from the first colour to the last', () => {
    const fills = paths(sceneSvg(scene)).map((path) => path.getAttribute('fill'))
    expect(fills).toHaveLength(4)
    expect(fills[0]).toBe('#112233')
    expect(fills[3]).toBe('#ddeeff')
    expect(paths(sceneSvg({ ...scene, layers: 1 })).map((path) => path.getAttribute('fill'))).toEqual(['#112233'])
  })

  it('gives sound numbers at every end of every slider', () => {
    for (const kind of ['waves', 'peaks', 'blobs'] as const)
      for (const spread of ['scattered', 'corners', 'middle'] as const)
        for (const layers of [1, 10])
          for (const points of [1, 10])
            for (const wild of [0, 100])
              for (const reach of [5, 100]) {
                const svg = sceneSvg({ ...scene, kind, spread, layers, points, wild, reach, width: 16, height: 8000 })
                expect(svg).not.toMatch(/NaN|Infinity|undefined/)
                expect(paths(svg).length).toBeGreaterThanOrEqual(layers)
              }
  })

  it('stands on the ground from edge to edge, or hangs from the top', () => {
    for (const path of paths(sceneSvg(scene))) {
      const list = numbers(path.getAttribute('d')!)
      expect(list.slice(0, 2)).toEqual([0, 400])
      expect(list.slice(-2)).toEqual([1200, 400])
    }
    for (const path of paths(sceneSvg({ ...scene, top: true })))
      expect(numbers(path.getAttribute('d')!).slice(0, 2)).toEqual([0, 0])
  })
})

describe('patterns and boxes', () => {
  it('writes the tile at the asked spacing', () => {
    const svg = patternSvg('dots', '#112233', { step: 40, weight: 6, width: 40, height: 40, background: '#ffffff' })
    expect(svg).toContain('r="6"')
    expect(svg).toContain('width="40"')
    expect(svg).toContain('#ffffff')
  })

  it('keeps every sign of a label', () => {
    const label = 'Tom & "Jerry" <3 नमस्ते'
    expect(parse(placeholderSvg(400, 200, label)).querySelector('text')?.textContent).toBe(label)
  })
})

describe('finding it', () => {
  it.each(['wave svg', 'svg waves', 'wave generator', 'layered waves', 'svg blob', 'svg shapes'])('"%s"', (query) => {
    expect(searchTools(query)[0]?.id).toBe('shapes')
  })
})
