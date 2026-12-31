import { describe, expect, it } from 'vitest'
import { convertConfig, parseConfig } from '../lib/config'
import {
  compareNumbers,
  ExactNumber,
  isWholeNumber,
  parseExactJson,
  respaceJson,
  stringifyExact,
  toExactNumber,
} from '../lib/exactJson'
import { formatJson, jsonStats, minifyJson } from '../lib/json'
import {
  diffJson,
  flattenJson,
  inferSchema,
  parseJsonSequence,
  previewValue,
  stringFormat,
  unflattenJson,
} from '../lib/jsonkit'
import { formatQueryResult, queryJson } from '../lib/jsonQuery'
import { jsonTreeRows } from '../lib/jsonTree'
import { jsonToXml, xmlToJson } from '../lib/xml'

const BIG = '12345678901234567890'
const SRC = `{"id":${BIG},"p":1.0,"x":1e400,"z":-0,"list":[0.10,1E5]}`

describe('formatting and minifying JSON', () => {
  it('never changes a number', () => {
    expect(formatJson(SRC, { indent: '2' })).toBe(
      `{\n  "id": ${BIG},\n  "p": 1.0,\n  "x": 1e400,\n  "z": -0,\n  "list": [\n    0.10,\n    1E5\n  ]\n}`,
    )
    expect(minifyJson(formatJson(SRC, { indent: 'tab', sortKeys: false }))).toBe(SRC)
  })

  it('keeps repeated keys, number-like key order and written escapes', () => {
    const src = String.raw`{"b":1,"10":2,"2":3,"b":4,"s":"\u00e9\/\\","q":"a\\\"b"}`
    expect(minifyJson(formatJson(src, { indent: '4' }))).toBe(src)
  })

  it('sorts keys at every level without touching the values', () => {
    const src = `{"b":[{"d":1.0,"c":${BIG}}],"a":{"z":1e400,"y":"{\\"n\\":[1,2]}"},"a":2}`
    expect(minifyJson(formatJson(src, { indent: '2', sortKeys: true }))).toBe(
      `{"a":{"y":"{\\"n\\":[1,2]}","z":1e400},"a":2,"b":[{"c":${BIG},"d":1.0}]}`,
    )
  })

  it('lays ordinary JSON out the way JSON.stringify does', () => {
    const value = { a: [], b: {}, c: [1, [2, { d: null }], 'x,:{}[]"\\'], e: { f: { g: true } }, 'k"ey': -1.5 }
    const text = JSON.stringify(value)
    expect(formatJson(text, { indent: '2' })).toBe(JSON.stringify(value, null, 2))
    expect(formatJson(text, { indent: 'tab' })).toBe(JSON.stringify(value, null, '\t'))
    expect(minifyJson(JSON.stringify(value, null, 4))).toBe(text)
    expect(stringifyExact(value, 2)).toBe(JSON.stringify(value, null, 2))
    expect(stringifyExact(value)).toBe(text)
    for (const single of ['12', '"a b"', 'null', '[]', '{}', '  [ ] ']) {
      expect(respaceJson(single, '  ')).toBe(JSON.stringify(JSON.parse(single), null, 2))
    }
  })

  it('still refuses broken JSON', () => {
    for (const bad of ['', '{"a":1,}', '[01]', '{"a" 1}', '"open', '[1 2]', '1.']) {
      expect(() => formatJson(bad, { indent: '2' })).toThrow()
      expect(() => formatJson(bad, { indent: '2', sortKeys: true })).toThrow()
      expect(() => minifyJson(bad)).toThrow()
      expect(() => parseExactJson(bad)).toThrow()
    }
  })

  it('copes with deep nesting', () => {
    const deep = '['.repeat(5000) + '1.0' + ']'.repeat(5000)
    expect(minifyJson(deep)).toBe(deep)
    expect(formatJson(`{"b":${deep},"a":1}`, { indent: '2', sortKeys: true }).startsWith('{\n  "a": 1,')).toBe(true)
    expect(jsonStats(deep).depth).toBe(5001)
  })

  it('counts what is written, repeated keys included', () => {
    expect(jsonStats('{"a":[1,{}],"a":{"b":"x:y"}}')).toEqual({ bytes: 28, keys: 3, depth: 3, arrays: 1, objects: 3 })
  })
})

describe('reading JSON with exact numbers', () => {
  it('keeps only the numbers JavaScript would change', () => {
    const value = parseExactJson(SRC) as Record<string, unknown>
    expect(value.id).toEqual(new ExactNumber(BIG))
    expect(parseExactJson('{"a":[1,-2.5,"1.0",true,null]}')).toEqual({ a: [1, -2.5, '1.0', true, null] })
    expect(stringifyExact(value)).toBe(SRC)
  })

  it('reads repeated and __proto__ keys the way JSON.parse does', () => {
    const value = parseExactJson('{"a":1.0,"__proto__":{"polluted":1.0},"a":2}') as Record<string, unknown>
    expect(Object.keys(value)).toEqual(['a', '__proto__'])
    expect(value.a).toBe(2)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(value.polluted).toBeUndefined()
  })

  it('compares the whole written value', () => {
    const n = toExactNumber
    expect(compareNumbers(n(BIG), n('12345678901234567891'))).toBeLessThan(0)
    expect(compareNumbers(n('-12345678901234567890'), n('-12345678901234567891'))).toBeGreaterThan(0)
    expect(compareNumbers(n('1e400'), n('1e401'))).toBeLessThan(0)
    expect(compareNumbers(n('-1e400'), 5)).toBeLessThan(0)
    expect(compareNumbers(n('1.0'), 1)).toBe(0)
    expect(compareNumbers(n('100e-2'), 1)).toBe(0)
    expect(compareNumbers(n('-0'), 0)).toBe(0)
    expect(compareNumbers(n('0.10'), 0.1)).toBe(0)
    expect(compareNumbers(n('0.00120'), n('0.00119999999999999999999'))).toBeGreaterThan(0)
    expect(isWholeNumber(n('1.0'))).toBe(true)
    expect(isWholeNumber(n('1e400'))).toBe(true)
    expect(isWholeNumber(n('9007199254740993.5'))).toBe(false)
  })
})

describe('the other JSON tools', () => {
  it('shows query results as written and filters on every digit', () => {
    const data = parseExactJson(`{"rows":[{"id":${BIG},"v":1.10},{"id":12345678901234567891,"v":2}]}`)
    expect(formatQueryResult(queryJson(data, '$.rows[0]'))).toBe(`{\n  "id": ${BIG},\n  "v": 1.10\n}`)
    expect(formatQueryResult(queryJson(data, `$.rows[?(@.id==${BIG})].v`))).toBe('1.10')
    expect(formatQueryResult(queryJson(data, `$.rows[?(@.id>${BIG})].v`))).toBe('2')
    expect(queryJson(data, '$.rows[?(@.v==1.1)].v')).toHaveLength(1)
    // An exact number is a value, not something to look inside.
    expect(queryJson(data, '$.rows[0].id.source')).toEqual([])
    expect(queryJson(data, '$.rows[0].id[*]')).toEqual([])
  })

  it('flattens and rebuilds without changing numbers', () => {
    const src = `{"a":{"id":${BIG},"n":[1.0,2]}}`
    const flat = flattenJson(parseExactJson(src))
    expect(stringifyExact(flat)).toBe(`{"a.id":${BIG},"a.n.0":1.0,"a.n.1":2}`)
    expect(stringifyExact(unflattenJson(parseExactJson(stringifyExact(flat))))).toBe(src)
    expect(() => flattenJson(parseExactJson('1.0'))).toThrow(/object or an array/)
  })

  it('sees that two long IDs differ', () => {
    const diff = (a: string, b: string) => diffJson(parseExactJson(a), parseExactJson(b))
    const result = diff(`{"id":${BIG}}`, '{"id":12345678901234567891}')
    expect(result.changed).toBe(1)
    expect(previewValue(result.entries[0].before)).toBe(BIG)
    expect(previewValue(result.entries[0].after)).toBe('12345678901234567891')
    expect(diff('{"p":1.0,"q":1e2}', '{"q":100,"p":1}').entries).toEqual([])
    expect(diff('[1.0]', '["1.0"]').changed).toBe(1)
  })

  it('guesses number types from the written digits', () => {
    const items = (src: string) => (inferSchema(parseJsonSequence(src)).items as Record<string, unknown>).type
    expect(items(`[${BIG}, 1e400]`)).toBe('integer')
    expect(items('[9007199254740993.5]')).toBe('number')
    expect(stringFormat(BIG)).toBe('')
  })

  it('shows tree rows as written', () => {
    expect(jsonTreeRows(parseExactJson(SRC)).map((row) => row.label)).toEqual([
      'root {5}',
      `id: ${BIG}`,
      'p: 1.0',
      'x: 1e400',
      'z: -0',
      'list [2]',
      '0: 0.10',
      '1: 1E5',
    ])
  })

  it('carries numbers to XML and back', () => {
    const src = `{"id":${BIG},"version":1.10,"n":3}`
    const xml = jsonToXml(parseExactJson(src))
    expect(xml).toContain(`<id>${BIG}</id>`)
    expect(xml).toContain('<version>1.10</version>')
    expect(stringifyExact(xmlToJson(xml))).toBe(src)
  })
})

describe('config formats', () => {
  const convert = (input: string, from: 'json' | 'yaml' | 'toml', to: 'json' | 'yaml' | 'toml') => {
    const result = convertConfig(input, from, to)
    expect(result.error).toBeNull()
    return result.output
  }

  it('keeps numbers from JSON', () => {
    expect(convert(SRC, 'json', 'json')).toBe(formatJson(SRC, { indent: '2' }))
    expect(convert(`{"id":${BIG},"v":3.10,"x":1e400,"s":"1e400","t":"${BIG}"}`, 'json', 'yaml')).toBe(
      `id: ${BIG}\nv: 3.10\nx: 1.0e+400\ns: '1e400'\nt: '${BIG}'\n`,
    )
    const long = '1234567890'.repeat(12)
    expect(convert(`{"id":${long}}`, 'json', 'yaml')).toBe(`id: ${long}\n`)
    expect(convert('{"id":9223372036854775807,"v":3.10,"m":9007199254740992,"n":1}', 'json', 'toml')).toBe(
      'id = 9223372036854775807\nv = 3.10\nm = 9007199254740992\nn = 1\n',
    )
  })

  it('keeps numbers from YAML, keys included', () => {
    const yaml = `id: ${BIG}\nhex: 0xFFFFFFFFFFFFFFFF\nv: 3.10\nx: 1e400\nplus: +5\nhalf: .5\ndot: 2.\nold: 007\n`
    expect(minifyJson(convert(yaml, 'yaml', 'json'))).toBe(
      `{"id":${BIG},"hex":18446744073709551615,"v":3.10,"x":1e400,"plus":5,"half":0.5,"dot":2.0,"old":7}`,
    )
    expect(minifyJson(convert(`${BIG}: a\n1.10: b\n`, 'yaml', 'json'))).toBe(`{"${BIG}":"a","1.10":"b"}`)
    expect(parseConfig('a: 1\nb: 1.5\nc: "2.0"\nd: 0x1F\n', 'yaml')).toEqual({ a: 1, b: 1.5, c: '2.0', d: 31 })
    expect(convert(`id: ${BIG}\nv: 3.10\n`, 'yaml', 'yaml')).toBe(`id: ${BIG}\nv: 3.10\n`)
  })

  it('keeps numbers from TOML wherever they sit', () => {
    const toml = [
      '# rate = 1.0',
      'id = 9223372036854775807 # 2.0',
      '1.0 = "1.0, 2.0"',
      'text = """',
      'a = 1.0 "quoted" ""',
      '"""',
      "raw = 'c:\\'",
      'list = [ 1.0, [2.50, 3], # 4.0',
      '  1_000.10, "5.0" ]',
      'inline = { v = 3.10, "k=1.0" = [6.0], e = {} }',
      'when = 2024-01-01',
      '[tool."x = 1.0"]',
      'python = 3.10',
      '',
    ].join('\n')
    const json = minifyJson(convert(toml, 'toml', 'json'))
    expect(json).toBe(
      '{"1":{"0":"1.0, 2.0"},"id":9223372036854775807,"text":"a = 1.0 \\"quoted\\" \\"\\"\\n","raw":"c:\\\\",' +
        '"list":[1.0,[2.50,3],1000.10,"5.0"],"inline":{"v":3.10,"k=1.0":[6.0],"e":{}},"when":"2024-01-01",' +
        '"tool":{"x = 1.0":{"python":3.10}}}',
    )
    expect(convert('rate = 1.0\nn = 1\n', 'toml', 'toml')).toBe('rate = 1.0\nn = 1\n')
    expect(convert('rate = 1.0\nat = 07:32:00\n', 'toml', 'yaml')).toBe("rate: 1.0\nat: '07:32:00.000'\n")
  })

  it('quotes text that an older YAML reader would take for a number', () => {
    for (const text of ['12:30', '12:30:45', '1:20.5', '07:32:00.000', '1_000', '010', '0o7', '0x1f', '1e3', '1e400']) {
      expect(convert(JSON.stringify({ a: text }), 'json', 'yaml')).toBe(`a: '${text}'\n`)
    }
  })

  it('says so when the target format cannot hold a number', () => {
    const big = convertConfig(`{"a":{"id":${BIG}}}`, 'json', 'toml')
    expect(big.output).toBe('')
    expect(big.error).toMatch(/“a\.id” is too big for a TOML whole number/)
    expect(big.errorHi).toMatch(/a\.id/)
    expect(convertConfig('a: [1, .inf]\n', 'yaml', 'json').error).toMatch(/no infinity or NaN.*“a\[1\]”/)
    expect(convertConfig('a = nan\n', 'toml', 'json').error).toMatch(/no infinity or NaN/)
    expect(convertConfig('a = inf\n', 'toml', 'yaml').output).toBe('a: .inf\n')
  })

  it('still points at the typed text when TOML is wrong', () => {
    expect(convertConfig('a = 1.0\nb = 01\n', 'toml', 'json').error).toMatch(/leading zero[\s\S]*b = 01/)
  })
})
