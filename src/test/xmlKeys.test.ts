import { describe, expect, it } from 'vitest'
import { csvToXml, jsonToXml, xmlToJson } from '../lib/xml'

const parse = (xml: string) => {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  expect(doc.querySelector('parsererror')).toBeNull()
  return doc.documentElement
}

describe('JSON to XML keeps the names of keys', () => {
  it('names each item of a list after its key, so two lists do not run together', () => {
    const value = { ids: [1, 2], names: ['a', 'b'], one: { deep: [{ x: 1 }, { x: 2 }] } }
    const xml = jsonToXml(value)
    expect(xml).toContain('<ids>1</ids>')
    expect(xml).not.toContain('<item>')
    expect(xmlToJson(xml)).toEqual(value)
  })

  it('writes keys in Hindi and other scripts, and mends the ones XML does not allow', () => {
    const root = parse(
      jsonToXml({ नाम: 'आदा', größe: 1, 7: 'x', 'two words': 'y', '': 'z', 'a:b': 'w', 'शक्\u200dति': 'v' }),
    )
    expect([...root.children].map((el) => el.tagName).sort()).toEqual(
      ['नाम', 'größe', '_7', 'two_words', 'item', 'a_b', 'शक्\u200dति'].sort(),
    )
  })

  it('gives a list at the top one root element', () => {
    const root = parse(jsonToXml([1, [2, 3], {}, [], null]))
    expect(root.tagName).toBe('root')
    expect([...root.children].map((el) => el.tagName)).toEqual(['item', 'item', 'item', 'item', 'item'])
    expect(root.children[1].children).toHaveLength(2)
    expect(jsonToXml([])).toContain('<root></root>')
    expect(jsonToXml({ none: [] })).toContain('<none></none>')
  })

  it('writes one row per record from a CSV, and reads tags named like built-in properties', () => {
    const table = parse(csvToXml('name,age\nAda,36\nBob,41')).children[0]
    expect([...table.children].map((el) => el.tagName)).toEqual(['row', 'row'])
    expect(xmlToJson('<a><constructor>1</constructor></a>')).toEqual({ a: { constructor: 1 } })
  })
})
