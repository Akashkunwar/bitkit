// @vitest-environment node
// Node's Blob and File have arrayBuffer(); jsdom's do not, and nothing here needs a DOM.
import { describe, expect, it } from 'vitest'
import {
  mergeColumns,
  parseDelimited,
  serializeDelimited,
  splitColumn,
  splitValue,
  tidyRows,
  toTable,
  validateDelimited,
} from '../lib/csvKit'
import {
  classify,
  numericStats,
  parseDateish,
  profileTable,
  profileToJson,
  profileToMarkdown,
  Profiler,
  quantileSorted,
} from '../lib/profile'
import {
  addLineNumbers,
  curlQuotes,
  doubledWords,
  extractHashtags,
  extractMentions,
  extractNumbers,
  extractPhones,
  extractTarget,
  fancyToPlain,
  isIPv4,
  isIPv6,
  listToCsv,
  luhnValid,
  normalizePhone,
  overusedWords,
  redact,
  removeLineNumbers,
  repeatedPhrases,
  shuffleLines,
  straightenQuotes,
  summarize,
  verhoeffValid,
} from '../lib/extract'
import { analyzeLinks, formatMarkdown, githubSlug, headingSlugs } from '../lib/mdKit'
import {
  compareBlobs,
  duplicatesToCsv,
  findDuplicates,
  folderOverview,
  hexAround,
  sameSizeGroups,
  Sha256,
  sha256Blob,
  broadType,
} from '../lib/fileCheck'
import { NUMBER_FORMULAS, parsePercentiles, percentile, spreadOf } from '../lib/deskNumbers'
import { applyStyle } from '../lib/unicodeStyle'

// ---------------------------------------------------------------- csvKit

describe('parseDelimited', () => {
  it('handles quotes, doubled quotes, embedded delimiters and newlines', () => {
    const parsed = parseDelimited('a,b,c\r\n"x, y","say ""hi""","line1\nline2"\r\n1,,3\r\n')
    expect(parsed.rows).toEqual([
      ['a', 'b', 'c'],
      ['x, y', 'say "hi"', 'line1\nline2'],
      ['1', '', '3'],
    ])
    expect(parsed.lines).toEqual([1, 2, 4])
    expect(parsed.eol).toBe('crlf')
    expect(parsed.notes).toEqual([])
  })

  it('keeps blank lines and trailing empty cells but not a final newline', () => {
    expect(parseDelimited('a,b\n\n1,\n').rows).toEqual([['a', 'b'], [''], ['1', '']])
  })

  it('reads other delimiters and strips a BOM', () => {
    const parsed = parseDelimited('\uFEFFname;note\n"Ann";"a;b"', ';')
    expect(parsed.bom).toBe(true)
    expect(parsed.rows).toEqual([
      ['name', 'note'],
      ['Ann', 'a;b'],
    ])
    expect(parseDelimited('a\tb\n1\t2', '\t').rows[1]).toEqual(['1', '2'])
  })

  it('reports an unclosed quote and a stray quote', () => {
    const parsed = parseDelimited('a,b\n1,"open\n2,3')
    expect(parsed.notes[0]).toEqual({ kind: 'unclosed-quote', line: 2 })
    expect(parsed.rows[1]).toEqual(['1', 'open\n2,3'])
    expect(parseDelimited('a,b\n5" pipe,2').notes[0].kind).toBe('stray-quote')
  })
})

describe('serializeDelimited', () => {
  const rows = [
    ['name', 'note'],
    ['Ann', 'says "hi", then\nleaves'],
    ['Bo', ''],
  ]
  it('quotes only when needed and round-trips', () => {
    const csv = serializeDelimited(rows)
    expect(csv).toBe('name,note\nAnn,"says ""hi"", then\nleaves"\nBo,\n')
    expect(parseDelimited(csv).rows).toEqual(rows)
  })

  it('quotes everything, uses CRLF, a BOM and another delimiter on request', () => {
    const out = serializeDelimited([['a;b', 'c']], { delimiter: ';', quote: 'all', eol: 'crlf', bom: true })
    expect(out).toBe('\uFEFF"a;b";"c"\r\n')
    expect(serializeDelimited([['a;b', 'c']], { delimiter: ';' })).toBe('"a;b";c\n')
    expect(serializeDelimited([['a,b', 'c']], { delimiter: '\t' })).toBe('a,b\tc\n')
  })
})

describe('split and merge', () => {
  const table = toTable([
    ['id', 'name', 'city'],
    ['1', 'Asha Shah Rao', 'Pune'],
    ['2', 'Ravi', 'Delhi'],
  ])

  it('splits at most N - 1 times, padding short values', () => {
    expect(splitValue('a b c', ' ', 2)).toEqual(['a', 'b c'])
    expect(splitValue('a', ' ', 3)).toEqual(['a', '', ''])
    expect(splitValue('a1b22c', '\\d+', 3, true)).toEqual(['a', 'b', 'c'])
  })

  it('splits a column into named columns and can drop the original', () => {
    const out = splitColumn(table, {
      column: 1,
      separator: ' ',
      parts: 2,
      names: ['first', 'last'],
      keepOriginal: false,
    })
    expect(out.headers).toEqual(['id', 'first', 'last', 'city'])
    expect(out.rows).toEqual([
      ['1', 'Asha', 'Shah Rao', 'Pune'],
      ['2', 'Ravi', '', 'Delhi'],
    ])
    const kept = splitColumn(table, { column: 1, separator: ' ', parts: 2 })
    expect(kept.headers).toEqual(['id', 'name', 'name_1', 'name_2', 'city'])
  })

  it('merges columns with a separator', () => {
    const out = mergeColumns(table, { columns: [1, 2], separator: ', ', name: 'who', keepOriginals: false })
    expect(out.headers).toEqual(['id', 'who'])
    expect(out.rows[1]).toEqual(['2', 'Ravi, Delhi'])
    const kept = mergeColumns(table, { columns: [0, 2], separator: '-', name: 'key' })
    expect(kept.rows[0]).toEqual(['1', 'Asha Shah Rao', 'Pune', '1-Pune'])
    expect(() => mergeColumns(table, { columns: [1], separator: '', name: 'x' })).toThrow()
  })
})

describe('tidy and validate', () => {
  it('trims, collapses, drops empty rows and dedupes', () => {
    const result = tidyRows(
      [
        ['h1', 'h2'],
        ['  a   b ', 'c'],
        ['', ' '],
        ['a b', 'c'],
      ],
      { trim: true, collapseSpaces: true, dropEmptyRows: true, dedupe: true },
    )
    expect(result.rows).toEqual([
      ['h1', 'h2'],
      ['a b', 'c'],
    ])
    expect(result.emptyRemoved).toBe(1)
    expect(result.duplicatesRemoved).toBe(1)
  })

  it('finds ragged rows, header problems and type outliers with line numbers', () => {
    const csv = 'id,,id\n1,a,x\n2,b\n3,c,x\n4,d,x\nfive,e,x\n'
    const result = validateDelimited(csv)
    expect(result.counts['empty-header']).toBe(1)
    expect(result.counts['duplicate-header']).toBe(1)
    expect(result.counts.ragged).toBe(1)
    expect(result.issues.find((i) => i.kind === 'ragged')?.message).toBe('Line 3: expected 3 columns, found 2.')
    const type = result.issues.find((i) => i.kind === 'type')
    expect(type?.message).toContain('“five” on line 6')
  })

  it('caps the issue list but counts every issue', () => {
    const csv = `a,b\n${'1\n'.repeat(150)}`
    const result = validateDelimited(csv, ',', 100)
    expect(result.issues).toHaveLength(100)
    expect(result.total).toBe(150)
  })

  it('flags a BOM and stray BOMs', () => {
    const result = validateDelimited('\uFEFFa,b\n1,\uFEFF2\n')
    expect(result.counts.bom).toBe(1)
    expect(result.counts['stray-bom']).toBe(1)
  })
})

// ---------------------------------------------------------------- profile

describe('profile', () => {
  it('classifies values', () => {
    expect(classify('1,234')).toBe('integer')
    expect(classify('-3.5')).toBe('decimal')
    expect(classify('₹1,200')).toBe('integer')
    expect(classify('2024-02-29')).toBe('date')
    expect(classify('31/12/2024')).toBe('date')
    expect(classify('yes')).toBe('boolean')
    expect(classify('a@b.co')).toBe('email')
    expect(classify('https://x.dev')).toBe('url')
    expect(classify('hello')).toBe('text')
    expect(parseDateish('2023-02-30')).not.toBeNull() // ISO parse rolls over; still a date shape
    expect(parseDateish('31/02/2024')).toBeNull()
  })

  it('computes quartiles like PERCENTILE.INC', () => {
    const sorted = Float64Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(quantileSorted(sorted, 0.25)).toBeCloseTo(3.25)
    expect(quantileSorted(sorted, 0.75)).toBeCloseTo(7.75)
    const stats = numericStats([1, 2, 3, 4, 5, 6, 7, 8, 9, 100])
    expect(stats?.median).toBe(5.5)
    expect(stats?.outliers).toBe(1)
    expect(stats?.outlierExamples).toEqual([100])
    expect(stats?.stdev).toBeCloseTo(30.15239, 4)
  })

  it('profiles a table', () => {
    const headers = ['id', 'score', 'email', 'joined', 'note']
    const rows = [
      ['1', '10.5', 'a@x.io', '2024-01-02', 'hi'],
      ['2', '12', 'b@x.io', '2024-03-04', 'hello'],
      ['3', '', 'c@x.io', '2023-12-31', 'hi'],
      ['', '', '', '', ''],
      ['1', '10.5', 'a@x.io', '2024-01-02', 'hi'],
    ]
    const p = profileTable(headers, rows)
    expect(p.rows).toBe(5)
    expect(p.emptyRows).toBe(1)
    expect(p.duplicateRows).toBe(1)
    const [id, score, email, joined, note] = p.profiles
    expect(id.type).toBe('integer')
    expect(id.confidence).toBe(1)
    expect(id.unique).toBe(3)
    expect(id.top[0]).toEqual({ value: '1', count: 2 })
    expect(score.type).toBe('decimal')
    expect(score.missing).toBe(2)
    expect(score.missingPct).toBe(40)
    expect(score.numeric?.max).toBe(12)
    expect(email.type).toBe('email')
    expect(joined.type).toBe('date')
    expect(joined.dates).toEqual({ min: '2023-12-31', max: '2024-03-04' })
    expect(joined.chart?.kind).toBe('histogram')
    expect(note.type).toBe('text')
    expect(note.length).toEqual({ min: 2, max: 5, mean: 2.75 })
    expect(note.chart).toEqual({
      kind: 'bars',
      items: [
        { value: 'hi', count: 3 },
        { value: 'hello', count: 1 },
      ],
    })
  })

  it('marks a split column as mixed', () => {
    const p = profileTable(['x'], [['1'], ['2'], ['a'], ['b']])
    expect(p.profiles[0].type).toBe('mixed')
    expect(p.profiles[0].confidence).toBe(0.5)
  })

  it('handles 100k rows in chunks quickly', () => {
    const profiler = new Profiler(['n', 'label'])
    const t0 = performance.now()
    for (let chunk = 0; chunk < 20; chunk += 1) {
      const rows: string[][] = []
      for (let i = 0; i < 5000; i += 1) rows.push([String((chunk * 5000 + i) % 997), `item ${i % 50}`])
      profiler.add(rows)
    }
    const p = profiler.finish()
    expect(p.rows).toBe(100_000)
    expect(p.profiles[0].numeric?.max).toBe(996)
    expect(p.profiles[1].unique).toBe(50)
    expect(performance.now() - t0).toBeLessThan(5000)
  })

  it('exports JSON and Markdown', () => {
    const p = profileTable(['a'], [['1'], ['2']])
    const json = JSON.parse(profileToJson(p, 'x.csv')) as { rows: number; profile: { type: string }[] }
    expect(json.rows).toBe(2)
    expect(json.profile[0].type).toBe('integer')
    expect(profileToMarkdown(p, 'x.csv')).toContain('| a | integer | 100% | 0 (0.0%) | 2 |')
  })
})

// ---------------------------------------------------------------- extract

describe('extract', () => {
  it('finds hashtags in any script and mentions', () => {
    expect(extractHashtags('Go #India #भारत #2024 #a_b and a#b url.com/#x').map((f) => f.value)).toEqual([
      '#India',
      '#भारत',
      '#a_b',
    ])
    expect(extractMentions('hi @asha_r and @ravi.k. mail a@b.com').map((f) => f.value)).toEqual(['@asha_r', '@ravi.k'])
  })

  it('normalises Indian, US and international phones', () => {
    expect(normalizePhone('+91 98765 43210')).toEqual({ e164: '+919876543210', kind: 'India' })
    expect(normalizePhone('098765 43210')).toEqual({ e164: '+919876543210', kind: 'India' })
    expect(normalizePhone('9876543210')).toEqual({ e164: '+919876543210', kind: 'India' })
    expect(normalizePhone('(415) 555-0123')).toEqual({ e164: '+14155550123', kind: 'US' })
    expect(normalizePhone('+1 415-555-0123')).toEqual({ e164: '+14155550123', kind: 'US' })
    expect(normalizePhone('+44 20 7946 0958')).toEqual({ e164: '+442079460958', kind: 'International' })
    expect(normalizePhone('12345')).toBeNull()
    const phones = extractPhones('Call +91-98765-43210 or (415) 555-0123. Order 12345 9876543211. Date 2024-03-04.')
    expect(phones.map((p) => p.parsed)).toEqual(['+919876543210', '+14155550123', '+919876543211'])
  })

  it('parses numbers with signs, separators, currency and percent', () => {
    const found = extractNumbers('Paid ₹1,00,000 and $-2.50, up 12.5% vs -3, COVID-19, 1,234.5 and .75')
    expect(found.map((f) => [f.value, f.parsed])).toEqual([
      ['₹1,00,000', '100000'],
      ['$-2.50', '-2.5'],
      ['12.5%', '12.5'],
      ['-3', '-3'],
      ['19', '19'],
      ['1,234.5', '1234.5'],
      ['.75', '0.75'],
    ])
  })

  it('counts emails and summarises with unique and sort', () => {
    const items = extractTarget('a@x.io b@x.io A@x.io', 'emails')
    expect(items).toHaveLength(3)
    const rows = summarize(extractHashtags('#b #a #b'), { unique: true, sort: true })
    expect(rows.map((r) => [r.value, r.count])).toEqual([
      ['#a', 1],
      ['#b', 2],
    ])
    expect(listToCsv(rows, true)).toBe('value,count\n#a,1\n#b,2\n')
  })

  it('validates Luhn, Verhoeff and IP addresses', () => {
    expect(luhnValid('4111 1111 1111 1111')).toBe(true)
    expect(luhnValid('4111 1111 1111 1112')).toBe(false)
    expect(verhoeffValid('2363')).toBe(true)
    expect(verhoeffValid('2364')).toBe(false)
    expect(isIPv4('192.168.1.255')).toBe(true)
    expect(isIPv4('256.1.1.1')).toBe(false)
    expect(isIPv6('2001:db8::8a2e:370:7334')).toBe(true)
    expect(isIPv6('::1')).toBe(true)
    expect(isIPv6('::ffff:192.168.0.1')).toBe(true)
    expect(isIPv6('1:2:3:4:5:6:7:8')).toBe(true)
    expect(isIPv6('10:30:45')).toBe(false)
    expect(isIPv6('1::2::3')).toBe(false)
  })

  it('redacts by type with counts and each mask style', () => {
    const text =
      'Mail asha@x.in, call 9876543210, card 4111 1111 1111 1111, ip 10.0.0.1 and ::1, PAN ABCDE1234F, IFSC HDFC0001234, secret Project Blue.'
    const result = redact(text, {
      targets: ['email', 'phone', 'card', 'ip', 'pan', 'ifsc', 'custom'],
      style: 'label',
      words: 'project blue',
    })
    expect(result.text).toBe(
      'Mail [EMAIL], call [PHONE], card [CARD], ip [IP] and [IP], PAN [PAN], IFSC [IFSC], secret [REDACTED].',
    )
    expect(result.counts).toEqual({ email: 1, phone: 1, card: 1, ip: 2, pan: 1, ifsc: 1, custom: 1 })
    expect(redact('4111 1111 1111 1111', { targets: ['card'], style: 'partial' }).text).toBe('•••• •••• •••• 1111')
    expect(redact('ab@c.de', { targets: ['email'], style: 'block' }).text).toBe('███████')
    expect(redact('x 1234 5678 9012 y', { targets: ['card'], style: 'redacted' }).text).toBe('x 1234 5678 9012 y')
  })

  it('redacts Aadhaar with an optional Verhoeff check', () => {
    // 2345 6789 0124 fails Verhoeff; a valid one is built by trying check digits.
    const base = '23456789012'
    const valid = [...'0123456789'].map((d) => base + d).find((n) => verhoeffValid(n)) ?? ''
    const spaced = `${valid.slice(0, 4)} ${valid.slice(4, 8)} ${valid.slice(8)}`
    const loose = redact(`id ${spaced}`, { targets: ['aadhaar'], style: 'redacted' })
    expect(loose.text).toBe('id [REDACTED]')
    const bad = `${valid.slice(0, 11)}${(Number(valid[11]) + 1) % 10}`
    expect(redact(bad, { targets: ['aadhaar'], style: 'redacted', aadhaarChecksum: true }).text).toBe(bad)
    expect(redact(valid, { targets: ['aadhaar'], style: 'redacted', aadhaarChecksum: true }).counts.aadhaar).toBe(1)
  })

  it('reports a bad custom regex', () => {
    expect(redact('x', { targets: ['custom'], style: 'redacted', patterns: '([' }).error).toContain('not a valid')
  })
})

describe('clean', () => {
  it('straightens and curls quotes and dashes', () => {
    expect(straightenQuotes('“Hi” ‘you’ – a — b…')).toBe('"Hi" \'you\' - a -- b...')
    expect(curlQuotes("\"Hi,\" she said -- it's 'fine'...")).toBe('“Hi,” she said — it’s ‘fine’…')
    const plain = 'He said "go" -- then \'stop\'...'
    expect(straightenQuotes(curlQuotes(plain))).toBe(plain)
  })

  it('adds and removes line numbers', () => {
    const numbered = addLineNumbers('a\nb\n\nc', { start: 9, separator: ': ', pad: true })
    expect(numbered).toBe(' 9: a\n10: b\n11: \n12: c')
    expect(removeLineNumbers(numbered)).toBe('a\nb\n\nc')
    expect(addLineNumbers('a\n\nb', { skipBlank: true })).toBe('1. a\n\n2. b')
  })

  it('shuffles lines as a permutation', () => {
    let seed = 7
    const rand = () => {
      seed = (seed * 1103515245 + 12345) >>> 0
      return seed
    }
    const out = shuffleLines('a\nb\nc\nd\ne', rand)
    expect(out.split('\n').sort()).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(shuffleLines('one')).toBe('one')
  })

  it('turns fancy Unicode back into plain text', () => {
    const words = 'Hello World 2024'
    for (const style of [
      'bold',
      'italic',
      'script',
      'fraktur',
      'doubleStruck',
      'mono',
      'fullwidth',
      'sansBold',
    ] as const) {
      expect(fancyToPlain(applyStyle(words, style))).toBe(words)
    }
    expect(fancyToPlain(applyStyle('hello', 'smallCaps'))).toBe('hello')
    expect(fancyToPlain(applyStyle('Circled', 'circled'))).toBe('Circled')
    expect(fancyToPlain(applyStyle('upside down', 'upsideDown'))).toBe('upside down')
    expect(fancyToPlain(applyStyle('struck', 'strike'))).toBe('struck')
    expect(fancyToPlain('Café ¿Qué? ¡Hola! नमस्ते')).toBe('Café ¿Qué? ¡Hola! नमस्ते')
  })
})

describe('repeats', () => {
  it('finds doubled words with positions', () => {
    expect(doubledWords('This is the the end.\nIt it works. 1 1 ok')).toEqual([
      { word: 'the', line: 1, col: 13, index: 12 },
      { word: 'it', line: 2, col: 4, index: 24 },
    ])
    expect(doubledWords('the. the')).toEqual([])
  })

  it('counts overused words without stop words', () => {
    expect(overusedWords('Data data DATA model models the the the data', { minLength: 4 })).toEqual([
      { word: 'data', count: 4 },
    ])
  })

  it('lists repeated phrases longest first without covered sub-phrases', () => {
    const text = 'the quick brown fox jumps. the quick brown fox sleeps. quick brown cats nap. quick brown dogs run.'
    const phrases = repeatedPhrases(text)
    expect(phrases[0]).toEqual({ phrase: 'the quick brown fox', words: 4, count: 2 })
    // "quick brown" also appears outside the 4-word phrase, so it stays.
    expect(phrases.find((p) => p.phrase === 'quick brown')?.count).toBe(4)
    // "quick brown fox" only ever appears inside "the quick brown fox".
    expect(phrases.find((p) => p.phrase === 'quick brown fox')).toBeUndefined()
    expect(phrases.find((p) => p.phrase === 'brown fox')).toBeUndefined()
  })
})

// ---------------------------------------------------------------- mdKit

describe('formatMarkdown', () => {
  it('normalises headings, bullets, numbering, blank lines and whitespace', () => {
    const src = [
      'Title',
      '=====',
      '#Intro   ',
      'Some text   ',
      '',
      '',
      '',
      '* one',
      '+ two',
      '    * nested',
      '3. a',
      '7. b',
      '## Closing ##',
      'Sub',
      '---',
      '***',
    ].join('\n')
    const out = formatMarkdown(src)
    expect(out.startsWith('# Title\n\n# Intro\n\nSome text\n\n- one\n- two\n  - nested\n')).toBe(true)
    expect(out).toContain('3. a\n4. b')
    expect(out).toContain('## Closing\n\n## Sub\n\n---\n')
    expect(out.endsWith('---\n')).toBe(true)
  })

  it('renumbers ordered lists and nests under them by content width', () => {
    expect(formatMarkdown('1. a\n1. b\n   - c\n1. d')).toBe('1. a\n2. b\n   - c\n3. d\n')
    expect(formatMarkdown('5) x\n9) y')).toBe('5) x\n6) y\n')
  })

  it('never touches fenced or indented code', () => {
    const src = '# T\n```js\n*  keep   \n\n\n#no\n```\n\npara\n\n    indented   \n    * code\n'
    const out = formatMarkdown(src)
    expect(out).toContain('```js\n*  keep   \n\n\n#no\n```')
    expect(out).toContain('    indented   \n    * code')
  })

  it('aligns tables and keeps alignment markers', () => {
    const src = '|a|bb|c|\n|:-|-:|:-:|\n|long cell|1|x|\n'
    expect(formatMarkdown(src)).toBe(
      '| a         |  bb |  c  |\n| :-------- | --: | :-: |\n| long cell |   1 |  x  |\n',
    )
  })

  it('keeps hard breaks as a backslash and front matter as is', () => {
    expect(formatMarkdown('line one  \nline two')).toBe('line one\\\nline two\n')
    expect(formatMarkdown('---\ntitle:  x  \n---\n# H')).toBe('---\ntitle:  x  \n---\n\n# H\n')
  })
})

describe('links', () => {
  it('uses GitHub slug rules', () => {
    expect(githubSlug('Hello, World!')).toBe('hello-world')
    expect(githubSlug('API  v2 `code` _x_')).toBe('api--v2-code-x')
    expect(githubSlug('snake_case & more')).toBe('snake_case--more')
    expect(headingSlugs('# A\n## A\n# A')).toEqual(['a', 'a-1', 'a-2'])
  })

  it('finds every link kind and flags problems', () => {
    const md = [
      '# Intro',
      'See [docs](https://x.dev/docs "Docs") and ![logo](img.png).',
      'A [ref][r1] and [missing][nope] and [shortcut].',
      'Jump to [intro](#intro) or [gone](#nowhere), empty [e]().',
      'Auto <https://auto.dev> and bare https://x.dev/docs.',
      '`[not](a-link)` in code',
      '',
      '```',
      '[also](not-a-link)',
      '```',
      '',
      '[r1]: https://ref.dev',
      '[shortcut]: https://short.dev',
      '[unused]: https://unused.dev',
    ].join('\n')
    const report = analyzeLinks(md)
    const kinds = report.links.map((l) => `${l.type}:${l.url}@${l.line}`)
    expect(kinds).toEqual([
      'inline:https://x.dev/docs@2',
      'image:img.png@2',
      'reference:https://ref.dev@3',
      'reference:@3',
      'reference:https://short.dev@3',
      'inline:#intro@4',
      'inline:#nowhere@4',
      'inline:@4',
      'autolink:https://auto.dev@5',
      'bare:https://x.dev/docs@5',
      'definition:https://ref.dev@12',
      'definition:https://short.dev@13',
      'definition:https://unused.dev@14',
    ])
    const issues = report.issues.map((i) => i.kind)
    expect(issues).toContain('undefined-reference')
    expect(issues).toContain('missing-anchor')
    expect(issues).toContain('empty')
    expect(issues).toContain('unused-definition')
    expect(issues).toContain('duplicate')
    expect(report.issues.filter((i) => i.kind === 'missing-anchor')).toHaveLength(1)
    expect(report.issues.filter((i) => i.kind === 'unused-definition')[0].message).toContain('[unused]')
  })
})

// ---------------------------------------------------------------- fileCheck

describe('file check', () => {
  const file = (content: string, name: string) => new File([content], name)

  it('streams SHA-256 to the same digest as WebCrypto', async () => {
    expect(new Sha256().update(new TextEncoder().encode('abc')).hex()).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
    const big = new Uint8Array(200_003).map((_, i) => (i * 31) % 251)
    const streamed = new Sha256()
    for (let i = 0; i < big.length; i += 777) streamed.update(big.subarray(i, i + 777))
    const subtle = await crypto.subtle.digest('SHA-256', big)
    expect(streamed.hex()).toBe([...new Uint8Array(subtle)].map((b) => b.toString(16).padStart(2, '0')).join(''))
    expect(await sha256Blob(new Blob(['abc']))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })

  it('hashes only same-size files and groups duplicates', async () => {
    const items = [
      { file: file('hello', 'a.txt'), path: 'd/a.txt' },
      { file: file('hello', 'b.txt'), path: 'd/sub/b.txt' },
      { file: file('jello', 'c.txt'), path: 'd/c.txt' },
      { file: file('different size', 'e.txt'), path: 'd/e.txt' },
      { file: file('', 'empty1'), path: 'd/empty1' },
      { file: file('', 'empty2'), path: 'd/empty2' },
    ]
    expect(sameSizeGroups(items.map((i) => ({ ...i, size: i.file.size })))).toHaveLength(1)
    const hashed: string[] = []
    const groups = await findDuplicates(items, undefined, async (f) => {
      hashed.push(f.name)
      return sha256Blob(f)
    })
    expect(hashed.sort()).toEqual(['a.txt', 'b.txt', 'c.txt'])
    expect(groups).toHaveLength(1)
    expect(groups[0].paths).toEqual(['d/a.txt', 'd/sub/b.txt'])
    expect(groups[0].wasted).toBe(5)
    expect(duplicatesToCsv(groups).split('\n')[1]).toBe(`1,d/a.txt,5,${groups[0].hash}`)
  })

  it('compares two files in chunks', async () => {
    const a = new Blob([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])])
    const b = new Blob([new Uint8Array([1, 2, 9, 4, 5, 6, 0, 8, 10, 11])])
    const result = await compareBlobs(a, b, undefined, 3)
    expect(result.identical).toBe(false)
    expect(result.firstDiff).toBe(2)
    expect(result.differing).toBe(2)
    expect(result.extra).toBe(2)
    expect((await compareBlobs(a, new Blob([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])]))).identical).toBe(true)
    const rows = hexAround(new Uint8Array([65, 66, 0]), 32)
    expect(rows[0]).toEqual({ offset: '00000020', cells: ['41', '42', '00'], ascii: 'AB·', start: 32 })
  })

  it('summarises a folder by type, extension and subfolder', () => {
    const overview = folderOverview([
      { path: 'root/a.jpg', size: 100 },
      { path: 'root/pics/b.PNG', size: 300 },
      { path: 'root/pics/old/c.png', size: 50 },
      { path: 'root/notes', size: 5 },
      { path: 'root/docs/d.pdf', size: 20 },
    ])
    expect(overview.files).toBe(5)
    expect(overview.bytes).toBe(475)
    expect(overview.byType[0]).toEqual({ key: 'Images', files: 3, bytes: 450 })
    expect(overview.byExtension[0]).toEqual({ key: '.png', files: 2, bytes: 350 })
    expect(overview.byExtension.find((t) => t.key === '(none)')?.files).toBe(1)
    expect(overview.largest[0]).toEqual({ path: 'root/pics/b.PNG', bytes: 300 })
    expect(overview.tree.name).toBe('root')
    expect(overview.tree.children.map((c) => [c.name, c.bytes])).toEqual([
      ['pics', 350],
      ['docs', 20],
    ])
    expect(broadType('x.tar.gz')).toBe('Archives')
  })
})

// ---------------------------------------------------------------- number desk

describe('percentiles', () => {
  const ten = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

  it('matches Excel PERCENTILE.INC and PERCENTILE.EXC', () => {
    expect(percentile([1, 2, 3, 4], 0.3)).toBeCloseTo(1.9) // PERCENTILE.INC({1,3,2,4},0.3)
    expect(percentile(ten, 0.25)).toBeCloseTo(3.25)
    expect(percentile(ten, 0.9)).toBeCloseTo(9.1)
    expect(percentile(ten, 0.25, 'exc')).toBeCloseTo(2.75)
    expect(percentile(ten, 0.9, 'exc')).toBeCloseTo(9.9)
    expect(percentile([1, 2, 3, 6, 6, 6, 7, 8, 9], 0.25, 'exc')).toBeCloseTo(2.5)
    expect(() => percentile(ten, 0.05, 'exc')).toThrow()
  })

  it('matches Excel QUARTILE.INC and QUARTILE.EXC', () => {
    const data = [6, 7, 15, 36, 39, 40, 41, 42, 43, 47, 49]
    expect(spreadOf(data, 'exc').q1).toBe(15)
    expect(spreadOf(data, 'exc').q3).toBe(43)
    expect(spreadOf(data, 'inc').q1).toBe(25.5)
    expect(spreadOf(data, 'inc').q3).toBe(42.5)
    expect(percentile([1, 2, 4, 7, 8, 9, 10, 12], 0.25)).toBeCloseTo(3.5)
  })

  it('reports outliers and z-scores', () => {
    const s = spreadOf([2, 4, 4, 4, 5, 5, 7, 9], 'inc', 'population')
    expect(s.pstdev).toBe(2)
    expect(s.z[0]).toEqual({ value: 2, z: -1.5 })
    expect(spreadOf([1, 2, 3, 4, 100]).outliers).toEqual([100])
    expect(parsePercentiles('P10, 25 90%')).toEqual([10, 25, 90])
  })

  it('is wired into the Number desk', () => {
    const pct = NUMBER_FORMULAS.find((f) => f.id === 'percentile')
    const rows = pct?.run({ data: '1 2 3 4 5 6 7 8 9 10', ps: '25 90', method: 'exc' })
    expect(rows).toEqual([
      { label: 'P25', value: '2.75' },
      { label: 'P90', value: '9.9' },
    ])
    const quart = NUMBER_FORMULAS.find((f) => f.id === 'quartiles')
    const out = quart?.run({ data: '1 2 3 4 100', method: 'inc', sd: 'sample' }) ?? []
    expect(out.find((r) => r.label === 'Outliers')?.value).toBe('100')
  })
})
