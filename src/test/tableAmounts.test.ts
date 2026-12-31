import { describe, expect, it } from 'vitest'
import { chartData, defaultColumns, type ChartSpec } from '../lib/chart'
import { pieData } from '../lib/chartPie'
import { plainDigits } from '../lib/digits'
import { columnStats, columnType, sortTable, tableFromCsv, toNumber } from '../lib/table'

describe('amounts in a table', () => {
  it.each<[string, number | null]>([
    ['1,250', 1250],
    ['45%', 45],
    ['₹1,20,000', 120000],
    ['Rs. 500/-', 500],
    ['-$5.50', -5.5],
    ['−5', -5],
    ['12 €', 12],
    ['US$ 5', 5],
    ['5 INR', 5],
    ['१,२०,०००', 120000],
    ['₹१२०', 120],
    ['₹', null],
    ['', null],
    ['R5', null],
    ['5 Rs per kg', null],
    ['2024-01-01', null],
  ])('reads %j', (cell, expected) => {
    expect(toNumber(cell)).toBe(expected)
  })

  it('reads the digits of every script', () => {
    expect(plainDigits('०१२३४५६७८९ ٠١٢٣٤٥٦٧٨٩ ০১২৩৪৫৬৭৮৯')).toBe('0123456789 0123456789 0123456789')
    expect(plainDigits('２０２４ 𝟘𝟡 क1')).toBe('2024 09 क1')
  })

  it('sorts, sums and charts a money column', () => {
    const table = tableFromCsv('id,item,cost\n1,Rent,"₹12,000"\n2,Food,₹900\n3,Gold,"₹1,00,000"')
    expect(columnType(table.rows, 2)).toBe('number')
    expect(sortTable(table, 2, 'asc').rows.map((row) => row[1])).toEqual(['Food', 'Rent', 'Gold'])
    expect(columnStats(table, 2).sum).toBe(112900)
    const { sliceNames, value } = defaultColumns(table)
    expect([sliceNames, value]).toEqual([1, 2])
    const spec: ChartSpec = {
      kind: 'pie',
      labelColumn: sliceNames,
      valueColumns: [value],
      title: '',
      width: 760,
      height: 440,
      showGrid: true,
      showLegend: true,
      showValues: false,
    }
    const pie = pieData(chartData(table, spec))
    expect(pie.slices.map((slice) => slice.label)).toEqual(['Rent', 'Food', 'Gold'])
    expect(pie.skipped).toBe(0)
  })
})
