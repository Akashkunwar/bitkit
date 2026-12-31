import { describe, expect, it } from 'vitest'
import { jsonToTypes } from '../lib/codes'

describe('JSON to TypeScript', () => {
  it('indents nested objects', () => {
    expect(jsonToTypes('{"id":7,"address":{"city":"Pune","place":{"lat":1}}}')).toBe(
      [
        'export type Root = {',
        '  id: number',
        '  address: {',
        '    city: string',
        '    place: {',
        '      lat: number',
        '    }',
        '  }',
        '}',
      ].join('\n'),
    )
    expect(jsonToTypes('{"rows":[{"a":1},{"a":2,"b":"x"}]}')).toBe(
      'export type Root = {\n  rows: {\n    a: number\n    b?: string\n  }[]\n}',
    )
  })

  it('brackets a list of several kinds', () => {
    expect(jsonToTypes('[1,"a"]')).toMatch(/= \((number \| string|string \| number)\)\[\]$/)
    expect(jsonToTypes('["a","b"]')).toBe('export type Root = string[]')
  })
})
