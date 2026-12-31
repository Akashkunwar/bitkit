import { describe, expect, it } from 'vitest'
import { suggestPath } from '../lib/handoff'

describe('a table that arrives without a choice of tool', () => {
  it('opens in Data table when it is a CSV or TSV file, whatever the system calls it', () => {
    expect(suggestPath([new File(['a,b'], 'rows.csv')])).toBe('/table')
    expect(suggestPath([new File(['a\tb'], 'ROWS.TSV')])).toBe('/table')
    expect(suggestPath([new File(['a\tb'], 'rows.tsv', { type: 'text/tab-separated-values' })])).toBe('/table')
  })

  it('opens in Data table when it is pasted text', () => {
    expect(suggestPath([], 'name,age\nAsha,31\nRavi,28')).toBe('/table')
    expect(suggestPath([], 'नाम\tउम्र\nआशा\t31\nरवि\t28')).toBe('/table')
  })

  it('does not mistake sentences with commas for a table', () => {
    expect(suggestPath([], 'Dear Asha,\nThank you, and see you soon.')).toBe('/markdown')
  })
})
