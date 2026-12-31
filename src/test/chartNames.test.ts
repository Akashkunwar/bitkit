import { describe, expect, it } from 'vitest'
import { chartData, chartSvg, defaultColumns, fitChart, type ChartKind, type ChartSpec } from '../lib/chart'
import { clipText, seriesColor, textWidth } from '../lib/chartParts'
import { MAX_SLICES, pieData, shareText } from '../lib/chartPie'
import { tableFromCsv, type Table } from '../lib/table'

const spec = (kind: ChartKind, over: Partial<ChartSpec> = {}): ChartSpec => ({
  kind,
  labelColumn: 0,
  valueColumns: [1],
  title: 'T',
  width: 760,
  height: 440,
  showGrid: true,
  showLegend: true,
  showValues: true,
  ...over,
})

function read(svg: string) {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  expect(doc.querySelector('parsererror')).toBeNull()
  const shown = (el: Element) => el.lastChild?.textContent ?? ''
  return {
    root: doc.documentElement,
    texts: [...doc.querySelectorAll('text')].map(shown),
    names: [...doc.querySelectorAll('text.pn')].map(shown),
    ys: [...doc.querySelectorAll('text.pn')].map((el) => Number(el.getAttribute('y'))),
    shapes: [...doc.querySelectorAll('path, circle')],
    swatches: [...doc.querySelectorAll('rect[width="12"]')].map((el) => el.getAttribute('fill')),
  }
}

const fruit = tableFromCsv('fruit,sold,boxes\nApple,120,4\nBanana,80,3\nCherry,40,2\nDates,10,1')
const many = (n: number): Table => ({
  headers: ['name', 'n'],
  rows: Array.from({ length: n }, (_, i) => [`Item ${i + 1}`, String(100 + i)]),
})

describe('pie and donut charts name their slices', () => {
  for (const kind of ['pie', 'donut'] as const) {
    for (const width of [760, 612, 306, 240]) {
      it(`lists every name with its share (${kind}, ${width} wide)`, () => {
        const { names, root, shapes, swatches } = read(chartSvg(fruit, fitChart(fruit, spec(kind), width)))
        expect(names).toEqual(['Apple', '48%', 'Banana', '32%', 'Cherry', '16%', 'Dates', '4%'])
        expect(swatches).toEqual(shapes.map((shape) => shape.getAttribute('fill')))
        expect(root.getAttribute('aria-label')).toBe('T. sold: Apple 48%, Banana 32%, Cherry 16%, Dates 4%')
      })
    }

    it(`writes the names next to the slices when the legend is off (${kind})`, () => {
      const wide = read(chartSvg(fruit, fitChart(fruit, spec(kind, { showLegend: false }), 760)))
      expect(wide.names).toEqual(['Apple 48%', 'Dates 4%', 'Cherry 16%', 'Banana 32%'])
      const phone = read(chartSvg(fruit, fitChart(fruit, spec(kind, { showLegend: false, showValues: false }), 306)))
      expect(phone.names).toEqual(['Apple', 'Dates', 'Cherry', 'Banana'])
    })
  }

  it('gives each name its own line inside the picture', () => {
    const table = many(40)
    for (const showLegend of [true, false]) {
      for (const width of [760, 520, 306]) {
        const size = fitChart(table, spec('pie', { showLegend }), width)
        const { ys } = read(chartSvg(table, size))
        const lines = [...new Set(ys)].sort((a, b) => a - b)
        expect(ys.length).toBe(showLegend ? MAX_SLICES * 2 : MAX_SLICES)
        expect(lines[0]).toBeGreaterThan(40)
        expect(lines[lines.length - 1]).toBeLessThanOrEqual(size.height)
        if (showLegend) expect(lines).toHaveLength(MAX_SLICES)
      }
    }
  })

  it('adds the smallest together once there are too many to tell apart', () => {
    const pie = pieData(chartData(many(40), spec('pie')), 'अन्य')
    expect(pie.slices).toHaveLength(MAX_SLICES)
    expect(pie.grouped).toBe(29)
    expect(pie.slices[0].label).toBe('Item 30')
    expect(pie.slices[MAX_SLICES - 1].label).toBe('अन्य (29)')
    expect(pie.slices.reduce((sum, slice) => sum + slice.share, 0)).toBeCloseTo(1)
    expect(new Set(pie.slices.map((slice) => slice.color)).size).toBe(MAX_SLICES)
    expect(pieData(chartData(many(MAX_SLICES), spec('pie'))).grouped).toBe(0)
  })

  it('gives one name one slice, and counts the rows it cannot show', () => {
    const ledger = tableFromCsv('what,amount\nFood,60\nRent,100\nFood,50\nFood,-10\nGift,-5\nTram,\nBus,0')
    const pie = pieData(chartData(ledger, spec('pie')))
    expect(pie.slices.map(({ label, value }) => [label, value])).toEqual([
      ['Food', 100],
      ['Rent', 100],
    ])
    expect(pie).toMatchObject({ merged: true, skipped: 3, grouped: 0 })
  })

  it('draws a full circle for a single slice, and nothing for no amounts', () => {
    const one = tableFromCsv('name,n\nOnly,5')
    for (const kind of ['pie', 'donut'] as const) {
      const { shapes, names } = read(chartSvg(one, spec(kind)))
      expect(shapes.map((shape) => shape.tagName)).toEqual(['circle'])
      expect(names).toEqual(['Only', '100%'])
    }
    expect(read(chartSvg(tableFromCsv('name,n\nA,0\nB,-3'), spec('pie'))).shapes).toHaveLength(0)
  })

  it('stays finite for huge numbers and honest for tiny ones', () => {
    const huge = tableFromCsv('name,n\nA,1.5e308\nB,1.5e308')
    expect(pieData(chartData(huge, spec('pie'))).slices.map((slice) => slice.share)).toEqual([0.5, 0.5])
    expect([shareText(1), shareText(0.99999), shareText(0.00001), shareText(1 / 3)]).toEqual([
      '100%',
      '>99.9%',
      '<0.1%',
      '33.3%',
    ])
  })

  it('keeps awkward names whole, safe and inside their space', () => {
    const table: Table = {
      headers: ['name', 'n'],
      rows: [
        ['<script>&"x"', '5'],
        ['bad\u0000\u000bname', '5'],
        ['👨‍👩‍👧‍👦'.repeat(60), '5'],
        ['नमस्ते दुनिया '.repeat(20), '5'],
      ],
    }
    const svg = chartSvg(table, fitChart(table, spec('pie'), 306))
    expect(svg).not.toContain('<script>')
    const { names } = read(svg)
    expect(names[0]).toBe('<script>&"x"')
    expect(names[4].replaceAll('👨‍👩‍👧‍👦', '')).toBe('…')
    expect(names[6]).toMatch(/^नमस्ते.*…$/)
    expect(textWidth(clipText('W'.repeat(900), 100, 12), 12)).toBeLessThanOrEqual(112)
  })
})

describe('legends on the other charts', () => {
  const regions: Table = {
    headers: ['month', ...Array.from({ length: 14 }, (_, i) => `Region number ${i + 1}`)],
    rows: [['Jan', ...Array.from({ length: 14 }, (_, i) => String(i + 1))]],
  }
  const all = regions.headers.slice(1).map((_, i) => i + 1)

  it('lists only the column a plain bar chart draws, and scales to it', () => {
    const table = tableFromCsv('m,small,large\nJan,5,9000\nFeb,8,7000')
    const { texts } = read(chartSvg(table, spec('bar', { valueColumns: [1, 2] })))
    expect(texts).toContain('small')
    expect(texts).not.toContain('large')
    expect(texts).toContain('8')
    expect(texts.some((text) => text.endsWith('k'))).toBe(false)
  })

  it('keeps every column name inside the picture and every colour different', () => {
    for (const width of [760, 306]) {
      const size = fitChart(regions, spec('groupedBar', { valueColumns: all }), width)
      const doc = new DOMParser().parseFromString(chartSvg(regions, size), 'image/svg+xml')
      const legend = [...doc.querySelectorAll('text.lg')]
      expect(legend.map((el) => el.textContent)).toEqual(regions.headers.slice(1))
      for (const el of legend) {
        expect(Number(el.getAttribute('x')) + textWidth(el.textContent ?? '', 11)).toBeLessThanOrEqual(width)
        expect(Number(el.getAttribute('y'))).toBeLessThan(size.height)
      }
    }
    expect(new Set(Array.from({ length: 40 }, (_, i) => seriesColor(i))).size).toBe(40)
  })
})

describe('which columns are used first', () => {
  const first = (csv: string) => defaultColumns(tableFromCsv(csv))

  it('takes names from words and amounts from numbers', () => {
    expect(first('month,signups,revenue\nJan,1,2')).toEqual({ axisLabels: 0, sliceNames: 0, value: 1 })
    expect(first('sr,fruit,sold\n1,Apple,9\n2,Fig,4')).toEqual({ axisLabels: 1, sliceNames: 1, value: 2 })
    expect(first('sold,fruit\n9,Apple')).toEqual({ axisLabels: 1, sliceNames: 1, value: 0 })
    expect(first('year,revenue\n2024,10\n2025,20')).toEqual({ axisLabels: 0, sliceNames: 0, value: 1 })
    expect(first('date,category,amount\n2026-01-02,Rent,10')).toEqual({ axisLabels: 0, sliceNames: 1, value: 2 })
    expect(first('n\n4')).toEqual({ axisLabels: 0, sliceNames: 0, value: 0 })
  })
})
