import { describe, expect, it } from 'vitest'
import { buildRequest, generate, parseCurl, shellWords, TARGETS } from '../lib/request'
import {
  diffJson,
  escapeJsonString,
  flattenJson,
  inferSchema,
  parseJsonSequence,
  stringFormat,
  unescapeJsonString,
  unflattenJson,
} from '../lib/jsonkit'
import { createTableSql, inClause, inferColumns, insertSql, quoteIdent, quoteString, readSqlData } from '../lib/sqlgen'
import { formatRows, generateRows, hashSeed, makeRandom, presetFields, type MockField } from '../lib/mock'
import {
  generateNanoId,
  generateUuidV1,
  generateUuidV7,
  NANOID_ALPHABET,
  nanoIdSafeCount,
  uuidTime,
} from '../lib/password'
import { checkXml, codesToText, textToCodes, unicodeEscape, unicodeUnescape } from '../lib/codes'
import { escapeRegex, extractMatches, runRegex, splitByHits, valuesToCsv } from '../lib/regex'
import { REGEX_LIBRARY } from '../lib/regexLibrary'

describe('shell words', () => {
  it('handles quotes, $-strings, escapes, and continuations', () => {
    expect(shellWords(`curl 'a b' "c \\"d\\" $x" e\\ f`)).toEqual(['curl', 'a b', 'c "d" $x', 'e f'])
    expect(shellWords("curl $'line\\none\\t\\x41\\u00e9'")).toEqual(['curl', 'line\none\tAé'])
    expect(shellWords('curl \\\n  -X POST \\\r\n  url')).toEqual(['curl', '-X', 'POST', 'url'])
    expect(shellWords(`a''b ""`)).toEqual(['ab', ''])
    expect(() => shellWords("curl 'open")).toThrow(/never closed/)
  })
})

describe('curl parsing', () => {
  it('reads a JSON POST with headers and the URL in the middle', () => {
    const spec = parseCurl(`curl -H 'Content-Type: application/json' https://api.example.com/v1/items \\
      -H "Authorization: Bearer abc" --data-raw '{"name":"Asha","tags":["a"]}'`)
    expect(spec.method).toBe('POST')
    expect(spec.url).toBe('https://api.example.com/v1/items')
    expect(spec.headers).toEqual([
      ['Content-Type', 'application/json'],
      ['Authorization', 'Bearer abc'],
    ])
    expect(spec.body).toEqual({
      kind: 'json',
      text: '{"name":"Asha","tags":["a"]}',
      value: { name: 'Asha', tags: ['a'] },
    })
  })

  it('handles clusters, glued values, auth, cookies, user agent, and flags', () => {
    const spec = parseCurl(
      `curl -sSLk -XPUT -u admin:s3cret -A 'Kit/1' -b 'a=1; b=2' --compressed 'example.com/x' -d 'q=1' -o out.txt`,
    )
    expect(spec.method).toBe('PUT')
    expect(spec.url).toBe('http://example.com/x')
    expect(spec.auth).toEqual({ user: 'admin', pass: 's3cret' })
    expect(spec.follow).toBe(true)
    expect(spec.insecure).toBe(true)
    expect(spec.compressed).toBe(true)
    expect(spec.headers).toContainEqual(['User-Agent', 'Kit/1'])
    expect(spec.headers).toContainEqual(['Cookie', 'a=1; b=2'])
    expect(spec.headers).toContainEqual(['Content-Type', 'application/x-www-form-urlencoded'])
    expect(spec.body).toEqual({ kind: 'urlencoded', text: 'q=1' })
  })

  it('moves data into the query with -G and urlencodes', () => {
    const spec = parseCurl(`curl -G https://x.test/search?a=1 --data-urlencode 'q=hello world&more' -d page=2`)
    expect(spec.method).toBe('GET')
    expect(spec.url).toBe('https://x.test/search?a=1&q=hello+world%26more&page=2')
    expect(spec.body.kind).toBe('none')
  })

  it('reads --json and multipart forms', () => {
    const json = parseCurl(`curl --json '{"ok":true}' https://x.test`)
    expect(json.method).toBe('POST')
    expect(json.headers).toEqual([
      ['Content-Type', 'application/json'],
      ['Accept', 'application/json'],
    ])
    expect(json.body.kind).toBe('json')
    const form = parseCurl(`curl -F 'name=Asha' -F 'photo=@/tmp/me.png;type=image/png' https://x.test/upload`)
    expect(form.method).toBe('POST')
    expect(form.body).toEqual({
      kind: 'multipart',
      parts: [
        { name: 'name', value: 'Asha', file: false },
        { name: 'photo', value: '/tmp/me.png', file: true },
      ],
    })
  })

  it('rejects input that is not curl and a command with no URL', () => {
    expect(() => parseCurl('wget https://x.test')).toThrow(/start with curl/)
    expect(() => parseCurl('curl -H "A: b"')).toThrow(/No URL/)
  })

  it('generates code for every target', () => {
    const spec = parseCurl(`curl -u me:pw -H 'Content-Type: application/json' -d '{"n":1,"ok":null}' https://x.test/a`)
    const fetchCode = generate(spec, 'fetch')
    expect(fetchCode).toContain("await fetch('https://x.test/a', {")
    expect(fetchCode).toContain("method: 'POST'")
    expect(fetchCode).toContain("Authorization: 'Basic ' + btoa('me:pw')")
    expect(fetchCode).toContain('body: JSON.stringify({')
    expect(generate(spec, 'node')).toContain("Buffer.from('me:pw').toString('base64')")
    const python = generate(spec, 'python')
    expect(python).toContain("'ok': None,")
    expect(python).toContain("response = requests.post(url, headers=headers, json=payload, auth=('me', 'pw'))")
    expect(generate(spec, 'axios')).toContain("auth: { username: 'me', password: 'pw' }")
    expect(generate(spec, 'httpie')).toBe(
      'http -a me:pw POST https://x.test/a Content-Type:application/json n:=1 ok:=null',
    )
    const wget = generate(spec, 'wget')
    expect(wget).toContain('--method=POST')
    expect(wget).toContain(`--body-data='{"n":1,"ok":null}'`)
    expect(generate(spec, 'php')).toContain("CURLOPT_USERPWD => 'me:pw',")
    expect(generate(spec, 'curl')).toBe(
      'curl https://x.test/a \\\n  -H \'Content-Type: application/json\' \\\n  -u me:pw \\\n  --data-raw \'{"n":1,"ok":null}\'',
    )
    for (const target of TARGETS) expect(generate(spec, target.id).length).toBeGreaterThan(10)
  })

  it('round-trips quotes through generated curl', () => {
    const spec = parseCurl(`curl -d "it's" https://x.test`)
    const again = parseCurl(generate(spec, 'curl'))
    expect(again.body).toEqual({ kind: 'urlencoded', text: "it's" })
  })
})

describe('request builder', () => {
  it('builds params, headers, and a form body', () => {
    const spec = buildRequest({
      method: 'post',
      url: 'https://x.test/api',
      params: [
        { key: 'q', value: 'a b' },
        { key: '', value: 'skip' },
      ],
      headers: [{ key: 'X-Key', value: '1' }],
      bodyKind: 'form',
      json: '',
      form: [{ key: 'name', value: 'A&B' }],
      raw: '',
    })
    expect(spec.url).toBe('https://x.test/api?q=a+b')
    expect(spec.method).toBe('POST')
    expect(spec.body).toEqual({ kind: 'urlencoded', text: 'name=A%26B' })
    expect(spec.headers).toContainEqual(['Content-Type', 'application/x-www-form-urlencoded'])
    expect(generate(spec, 'python')).toContain("'name': 'A&B',")
  })

  it('refuses JSON that does not parse', () => {
    expect(() =>
      buildRequest({
        method: 'POST',
        url: 'x.test',
        params: [],
        headers: [],
        bodyKind: 'json',
        json: '{',
        form: [],
        raw: '',
      }),
    ).toThrow(/does not parse/)
  })
})

describe('JSON schema', () => {
  it('detects formats', () => {
    expect(stringFormat('a@b.co')).toBe('email')
    expect(stringFormat('2024-02-29')).toBe('date')
    expect(stringFormat('2023-02-29')).toBe('')
    expect(stringFormat('2024-01-02T10:00:00Z')).toBe('date-time')
    expect(stringFormat('2024-01-02T10:00:00')).toBe('')
    expect(stringFormat('https://x.test/a')).toBe('uri')
    expect(stringFormat('123e4567-e89b-12d3-a456-426614174000')).toBe('uuid')
  })

  it('merges samples, marks required, and unions nullable types', () => {
    const schema = inferSchema([
      { id: 1, email: 'a@b.co', tags: [{ k: 'x' }, { k: 'y', v: 2 }], note: null },
      { id: 2.5, email: 'c@d.co', tags: [], note: 'hi' },
      { email: 'e@f.co' },
    ])
    expect(schema).toEqual({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        id: { type: 'number' },
        email: { type: 'string', format: 'email' },
        tags: {
          type: 'array',
          items: {
            type: 'object',
            properties: { k: { type: 'string' }, v: { type: 'integer' } },
            required: ['k'],
          },
        },
        note: { type: ['string', 'null'] },
      },
      required: ['email'],
    })
  })

  it('reads several samples from one text', () => {
    expect(parseJsonSequence('{"a":1}\n{"a":"}"}\n\n[1, 2] 3 "x"')).toEqual([{ a: 1 }, { a: '}' }, [1, 2], 3, 'x'])
    expect(() => parseJsonSequence('{"a":1}\n{"a":}')).toThrow(/Sample 2/)
  })
})

describe('flatten', () => {
  const nested = { a: { b: [{ c: 1 }, { c: 2 }], e: {} }, d: 'x', z: [] }
  it('uses dot or bracket array paths', () => {
    expect(flattenJson(nested, 'dot')).toEqual({ 'a.b.0.c': 1, 'a.b.1.c': 2, 'a.e': {}, d: 'x', z: [] })
    expect(flattenJson(nested, 'bracket')).toEqual({ 'a.b[0].c': 1, 'a.b[1].c': 2, 'a.e': {}, d: 'x', z: [] })
  })
  it('round-trips', () => {
    expect(unflattenJson(flattenJson(nested, 'dot'), 'dot')).toEqual(nested)
    expect(unflattenJson(flattenJson(nested, 'bracket'), 'bracket')).toEqual(nested)
    expect(unflattenJson({ '[0].a': 1, '[2].a': 2 }, 'bracket')).toEqual([{ a: 1 }, null, { a: 2 }])
    expect(unflattenJson({ 'a.0': 1 }, 'bracket')).toEqual({ a: { '0': 1 } })
  })
  it('reports conflicting paths', () => {
    expect(() => unflattenJson({ 'a.b': 1, 'a.0': 2 }, 'dot')).toThrow(/both an array and an object/)
  })
})

describe('JSON string escape', () => {
  it('escapes and unescapes', () => {
    expect(escapeJsonString('say "hi"\n\tok')).toBe('"say \\"hi\\"\\n\\tok"')
    expect(escapeJsonString('a"b', false)).toBe('a\\"b')
    expect(unescapeJsonString('"say \\"hi\\"\\n\\u00e9"')).toBe('say "hi"\né')
    expect(unescapeJsonString('no quotes \\t here')).toBe('no quotes \t here')
    expect(() => unescapeJsonString('bad \\q')).toThrow(/not a JSON escape/)
  })
})

describe('semantic JSON diff', () => {
  it('ignores key order and lists changes', () => {
    const result = diffJson(
      { b: 1, a: { x: [1, 2, 3], y: 'same' }, gone: true, 'odd key': 1 },
      { a: { y: 'same', x: [1, 5] }, b: 1, added: null, 'odd key': '1' },
    )
    expect(result.entries).toEqual([
      { path: 'a.x[1]', kind: 'changed', before: 2, after: 5 },
      { path: 'a.x[2]', kind: 'removed', before: 3 },
      { path: 'gone', kind: 'removed', before: true },
      { path: '["odd key"]', kind: 'changed', before: 1, after: '1' },
      { path: 'added', kind: 'added', after: null },
    ])
    expect([result.added, result.removed, result.changed]).toEqual([1, 2, 2])
    expect(diffJson({ a: 1, b: 2 }, { b: 2, a: 1 }).entries).toEqual([])
  })
})

describe('SQL from data', () => {
  it('quotes identifiers and strings per dialect', () => {
    expect(quoteIdent('a"b', 'postgres')).toBe('"a""b"')
    expect(quoteIdent('a`b', 'mysql')).toBe('`a``b`')
    expect(quoteIdent('a]b', 'sqlserver')).toBe('[a]]b]')
    expect(quoteIdent('sales.orders', 'postgres', true)).toBe('"sales"."orders"')
    expect(quoteString("O'Neil \\ x", 'postgres')).toBe("'O''Neil \\ x'")
    expect(quoteString("O'Neil \\ x", 'mysql')).toBe("'O''Neil \\\\ x'")
    expect(quoteString('नमस्ते', 'sqlserver')).toBe("N'नमस्ते'")
  })

  it('infers column types from CSV', () => {
    const data = readSqlData(
      'id,price,ok,day,at,name,zip\n1,10.5,true,2024-01-02,2024-01-02 10:00:00,Asha,007\n3000000000,2,false,2024-02-03,2024-01-02T10:00:00Z,,110',
    )
    const columns = inferColumns(data)
    expect(columns.map((c) => c.kind)).toEqual(['bigint', 'decimal', 'boolean', 'date', 'timestamp', 'text', 'text'])
    expect(columns[1]).toMatchObject({ precision: 3, scale: 1 })
    expect(columns[5].nullable).toBe(true)
    expect(
      createTableSql(columns, {
        table: 't',
        dialect: 'postgres',
        emptyAsNull: true,
        rowsPerStatement: 1,
        createTable: true,
      }),
    ).toBe(`CREATE TABLE "t" (
  "id" BIGINT NOT NULL,
  "price" NUMERIC(3, 1) NOT NULL,
  "ok" BOOLEAN NOT NULL,
  "day" DATE NOT NULL,
  "at" TIMESTAMPTZ NOT NULL,
  "name" TEXT,
  "zip" TEXT NOT NULL
);`)
  })

  it('writes single and batched INSERTs', () => {
    const data = readSqlData('id,name,ok\n1,Asha,true\n2,,false\n3,"O\'Neil",true')
    expect(
      insertSql(data, {
        table: 'people',
        dialect: 'sqlite',
        emptyAsNull: true,
        rowsPerStatement: 1,
        createTable: false,
      }),
    ).toBe(`INSERT INTO "people" ("id", "name", "ok") VALUES (1, 'Asha', 1);

INSERT INTO "people" ("id", "name", "ok") VALUES (2, NULL, 0);

INSERT INTO "people" ("id", "name", "ok") VALUES (3, 'O''Neil', 1);`)
    expect(
      insertSql(data, {
        table: 'people',
        dialect: 'mysql',
        emptyAsNull: false,
        rowsPerStatement: 2,
        createTable: false,
      }),
    ).toBe(`INSERT INTO \`people\` (\`id\`, \`name\`, \`ok\`) VALUES
  (1, 'Asha', TRUE),
  (2, '', FALSE);

INSERT INTO \`people\` (\`id\`, \`name\`, \`ok\`) VALUES
  (3, 'O''Neil', TRUE);`)
  })

  it('reads JSON rows with nested values', () => {
    const data = readSqlData('[{"a":1,"b":{"x":1}},{"a":2.25,"c":"z"}]')
    expect(data.columns).toEqual(['a', 'b', 'c'])
    const sql = insertSql(data, {
      table: 't',
      dialect: 'sqlserver',
      emptyAsNull: true,
      rowsPerStatement: 10,
      createTable: true,
    })
    expect(sql).toContain('[a] DECIMAL(3, 2) NOT NULL')
    expect(sql).toContain('[b] NVARCHAR(MAX)')
    expect(sql).toContain(`(1, '{"x":1}', NULL)`)
    expect(sql).toContain(`(2.25, NULL, 'z')`)
  })

  it('builds chunked IN lists', () => {
    const result = inClause('1\n2, 2\n3', { column: 'id', quote: 'auto', dedupe: true, chunk: 2, dialect: 'postgres' })
    expect(result).toMatchObject({ count: 3, duplicates: 1, chunks: 2, quoted: false })
    expect(result.sql).toBe('(\n  "id" IN (1, 2)\n  OR "id" IN (3)\n)')
    expect(
      inClause("a\n'b'\nc'd", { column: '', quote: 'auto', dedupe: false, chunk: 1000, dialect: 'mysql' }).sql,
    ).toBe("('a', 'b', 'c''d')")
  })
})

describe('mock data', () => {
  const fields: MockField[] = [
    { id: '1', name: 'id', type: 'sequence', start: 10 },
    { id: '2', name: 'name', type: 'fullName' },
    { id: '3', name: 'email', type: 'email' },
    { id: '4', name: 'n', type: 'int', min: 5, max: 7 },
    { id: '5', name: 'when', type: 'date', from: '2024-01-01', to: '2024-01-31' },
    { id: '6', name: 'state', type: 'status', values: 'a, b' },
    { id: '7', name: 'uuid', type: 'uuid' },
    { id: '8', name: 'phone', type: 'phone', phone: 'uk' },
  ]

  it('is repeatable for a seed', () => {
    expect(hashSeed('bitkit')).toBe(hashSeed('bitkit'))
    const a = makeRandom('x')
    const b = makeRandom('x')
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
    expect(generateRows(fields, 50, 'seed')).toEqual(generateRows(fields, 50, 'seed'))
    expect(generateRows(fields, 5, 'seed')).toEqual(generateRows(fields, 50, 'seed').slice(0, 5))
    expect(generateRows(fields, 5, 'seed')).not.toEqual(generateRows(fields, 5, 'other'))
  })

  it('keeps values in range and derives the email from the name', () => {
    const rows = generateRows(fields, 200, 'range')
    rows.forEach((row, i) => {
      expect(row.id).toBe(10 + i)
      expect(row.n).toBeGreaterThanOrEqual(5)
      expect(row.n).toBeLessThanOrEqual(7)
      expect(String(row.when) >= '2024-01-01' && String(row.when) <= '2024-01-31').toBe(true)
      expect(['a', 'b']).toContain(row.state)
      expect(String(row.uuid)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
      expect(String(row.phone)).toMatch(/^\+44 7700 900\d{3}$/)
      const [first, last] = String(row.name)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .split(' ')
      expect(String(row.email).startsWith(first)).toBe(true)
      expect(String(row.email)).toContain(last)
      expect(String(row.email)).toMatch(/@(mail\.)?example\.(com|org|net)$/)
    })
  })

  it('caps rows at 10,000 and formats every output', () => {
    expect(generateRows(fields, 20_000, 's')).toHaveLength(10_000)
    const users = presetFields('users')
    const rows = generateRows(users, 3, 'fmt')
    const csv = formatRows(rows, users, 'csv', { table: 'users', dialect: 'postgres' })
    expect(csv.split('\n')[0]).toBe('id,first_name,last_name,email,phone,city,country,signed_up_at,active')
    expect(csv.split('\n')).toHaveLength(4)
    expect(JSON.parse(formatRows(rows, users, 'json', { table: 'users', dialect: 'postgres' }))).toEqual(rows)
    const ts = formatRows(rows, users, 'ts', { table: 'users', dialect: 'postgres' })
    expect(ts).toContain('export interface User {')
    expect(ts).toContain('  active: boolean')
    expect(ts).toContain('export const users: User[] = [')
    const sql = formatRows(rows, users, 'sql', { table: 'users', dialect: 'postgres' })
    expect(sql).toContain('CREATE TABLE "users"')
    expect(sql).toContain('"signed_up_at" TIMESTAMPTZ NOT NULL')
    expect(sql).toContain('"active" BOOLEAN NOT NULL')
  })
})

describe('password ids', () => {
  it('makes Nano IDs from the alphabet', () => {
    const id = generateNanoId()
    expect(id).toHaveLength(21)
    expect([...id].every((ch) => NANOID_ALPHABET.includes(ch))).toBe(true)
    expect(generateNanoId(8, 'ab')).toMatch(/^[ab]{8}$/)
    expect(() => generateNanoId(8, 'aaaa')).toThrow(/two different/)
  })

  it('estimates the 1% collision count', () => {
    // 21 characters of 64: 126 bits. sqrt(2 · 2^126 · 0.01005) ≈ 1.31e18.
    expect(nanoIdSafeCount(21, 64) / 1e18).toBeCloseTo(1.308, 2)
    expect(Math.round(nanoIdSafeCount(4, 10))).toBe(14)
  })

  it('lays out UUID v7', () => {
    const id = generateUuidV7(0x0190a6e27c1b, new Uint8Array(10).fill(0xff))
    expect(id).toBe('0190a6e2-7c1b-7fff-bfff-ffffffffffff')
    expect(uuidTime(id)?.getTime()).toBe(0x0190a6e27c1b)
  })

  it('lays out UUID v1', () => {
    const time = Date.UTC(2026, 0, 2, 3, 4, 5, 678)
    const id = generateUuidV1(time, new Uint8Array([0x12, 0x34, 0x00, 0x11, 0x22, 0x33, 0x44, 0x55]), 0)
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-1[0-9a-f]{3}-9234-011122334455$/)
    expect(uuidTime(id)?.getTime()).toBe(time)
    const a = generateUuidV1(time)
    const b = generateUuidV1(time)
    expect(a).not.toBe(b)
  })
})

describe('codes additions', () => {
  it('escapes Unicode in each style', () => {
    expect(unicodeEscape('é😀', 'js')).toBe('\\u00E9\\uD83D\\uDE00')
    expect(unicodeEscape('é😀', 'es6')).toBe('\\u{E9}\\u{1F600}')
    expect(unicodeEscape('é😀', 'html')).toBe('&#xE9;&#x1F600;')
    expect(unicodeEscape('é😀', 'python')).toBe('\\u00E9\\U0001F600')
    expect(unicodeEscape('éa', 'css')).toBe('\\E9 a')
    expect(unicodeEscape('ég', 'css')).toBe('\\E9g')
    expect(unicodeEscape('A', 'js', true)).toBe('\\u0041')
    expect(unicodeEscape('A', 'js')).toBe('A')
  })

  it('reads every escape form back', () => {
    expect(unicodeUnescape('\\uD83D\\uDE00 \\u{1F600} \\U0001F600 &#x1F600; &#128512; \\1F600 x \\x41')).toBe(
      '😀 😀 😀 😀 😀 😀x A',
    )
    expect(() => unicodeUnescape('\\u{110000}')).toThrow(/past the last/)
  })

  it('converts text to decimal and octal codes', () => {
    expect(textToCodes('Hi!', 10)).toBe('72 105 33')
    expect(textToCodes('Hi!', 8)).toBe('110 151 41')
    expect(codesToText('72, 105 33', 10)).toBe('Hi!')
    expect(codesToText('110 151 41', 8)).toBe('Hi!')
    expect(() => codesToText('110 9', 8)).toThrow(/not an octal/)
  })

  it('checks XML well-formedness', () => {
    expect(checkXml('<a><b/><c>1</c></a>')).toEqual({ ok: true, root: 'a', elements: 3 })
    const bad = checkXml('<a>\n  <b>\n</a>')
    expect(bad.ok).toBe(false)
    if (!bad.ok) {
      expect(bad.message.length).toBeGreaterThan(0)
      expect(bad.line).toBe(3)
    }
  })
})

describe('regex additions', () => {
  it('escapes literal text, valid with the u flag', () => {
    const literal = 'a.b*c (1+1) [x] {2} ^$ | \\ / - ?'
    const escaped = escapeRegex(literal)
    expect(new RegExp(`^${escaped}$`, 'u').test(literal)).toBe(true)
    expect(escaped).toBe('a\\.b\\*c \\(1\\+1\\) \\[x\\] \\{2\\} \\^\\$ \\| \\\\ \\/ - \\?')
  })

  it('splits like String.split without captured groups', () => {
    const text = 'a, b,,c'
    expect(splitByHits(text, runRegex(',\\s*', 'g', text).hits)).toEqual(['a', 'b', '', 'c'])
    expect(splitByHits('abc', runRegex('', 'g', 'abc').hits)).toEqual(['a', 'b', 'c'])
    expect(splitByHits('x1y', runRegex('(\\d)', 'g', 'x1y').hits)).toEqual(['x', 'y'])
  })

  it('extracts matches or a group', () => {
    const hits = runRegex('(\\w+)@(\\w+)', 'g', 'a@b, c@d').hits
    expect(extractMatches(hits)).toEqual(['a@b', 'c@d'])
    expect(extractMatches(hits, 2)).toEqual(['b', 'd'])
    expect(valuesToCsv(['a,b', 'c'], 'host')).toBe('host\n"a,b"\nc')
  })

  it('library patterns compile and match their examples in full', () => {
    expect(REGEX_LIBRARY.length).toBeGreaterThanOrEqual(25)
    for (const item of REGEX_LIBRARY) {
      const result = runRegex(item.pattern, item.flags, item.example)
      expect(result.error, item.id).toBeNull()
      expect(result.hits[0]?.text, item.id).toBe(item.example.trimEnd() === item.example ? item.example : '   ')
    }
    const v6 = REGEX_LIBRARY.find((item) => item.id === 'ipv6')!
    for (const address of [
      'fe80::1:2',
      '2001:db8::1',
      '::1',
      '1:2:3::4:5',
      '2001:0db8:0000:0000:0000:ff00:0042:8329',
    ]) {
      expect(runRegex(v6.pattern, v6.flags, address).hits[0]?.text).toBe(address)
    }
  })
})
