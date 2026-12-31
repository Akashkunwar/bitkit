import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PDFDocument } from '@cantoo/pdf-lib'
import { beforeEach, describe, expect, it } from 'vitest'
import { columnNames } from '../cli/csv'
import type { Io } from '../cli/io'
import { COMMANDS, run } from '../cli/run'
import { ALL_ALLOWED, protectPdf } from '../lib/pdfLock'

const bytes = (text: string) => new TextEncoder().encode(text)

let files: Record<string, Uint8Array>
let out: Uint8Array[]
let err: string[]

const io = (extra: Partial<Io> & { stdin?: Uint8Array } = {}): Io => ({
  readFile: async (path) => {
    if (!files[path]) throw Object.assign(new Error('raw system message'), { code: 'ENOENT', path })
    return files[path]
  },
  readStdin: async () => extra.stdin ?? new Uint8Array(),
  writeFile: async (path, data, replace) => {
    if (files[path] && !replace) throw Object.assign(new Error('raw system message'), { code: 'EEXIST', path })
    files[path] = data
  },
  stdout: (data) => void out.push(data),
  stderr: (text) => void err.push(text),
  stdinIsScreen: !extra.stdin,
  stdoutIsScreen: false,
  language: 'en',
  ...extra,
})

/** Runs a job and gives its code and what it printed. */
async function bitkit(args: string[], extra?: Parameters<typeof io>[0]) {
  out = []
  err = []
  const code = await run(args, io(extra), '1.2.3')
  return { code, out: out.map((part) => new TextDecoder().decode(part)).join(''), err: err.join('\n') }
}

async function makePdf(widths: number[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (const width of widths) doc.addPage([width, 500])
  return doc.save()
}
const widths = async (name: string) =>
  (await PDFDocument.load(files[name])).getPages().map((page) => Math.round(page.getWidth()))

beforeEach(() => {
  files = {}
})

describe('bitkit json and csv', () => {
  it('lays out JSON and keeps every digit', async () => {
    files['a.json'] = bytes('{"b":12345678901234567890,"a":1.0}')
    expect(await bitkit(['json', 'format', 'a.json', '--sort'])).toEqual({
      code: 0,
      out: '{\n  "a": 1.0,\n  "b": 12345678901234567890\n}\n',
      err: '',
    })
    expect((await bitkit(['json', 'minify'], { stdin: files['a.json'] })).out).toBe(
      '{"b":12345678901234567890,"a":1.0}\n',
    )
  })

  it('says where broken JSON breaks, and ends with code 1', async () => {
    files['a.json'] = bytes('{\n  "a": 1,\n  oops\n}')
    const result = await bitkit(['json', 'check', 'a.json'])
    expect(result.code).toBe(1)
    expect(result.out).toBe('')
    expect(result.err).toContain('a.json is not valid JSON. Line 3')
  })

  it('picks values out', async () => {
    files['a.json'] = bytes('{"users":[{"name":"Asha"},{"name":"Ravi"}]}')
    expect((await bitkit(['json', 'get', '$.users[*].name', 'a.json', '--raw'])).out).toBe('Asha\nRavi\n')
    expect((await bitkit(['json', 'get', '$.users[0].name', 'a.json'])).out).toBe('"Asha"\n')
    expect((await bitkit(['json', 'get', '$.nobody', 'a.json'])).code).toBe(1)
  })

  it('turns CSV into JSON and back, with Hindi, quotes and leading zeros', async () => {
    const csv = 'नाम,id,note\nआशा,007,"a, ""b"""\nरवि,12345678901234567890,\n'
    files['a.csv'] = bytes(csv)
    const json = await bitkit(['csv', 'to-json', 'a.csv', '--types'])
    expect(json.out).toContain('"id": "007"')
    expect(json.out).toContain('"id": 12345678901234567890')
    expect((await bitkit(['csv', 'from-json'], { stdin: bytes(json.out) })).out).toBe(csv)
  })

  it('keeps columns with a missing or repeated name', () => {
    expect(columnNames(['a', '', 'a', 'a_2', ' b '])).toEqual(['a', 'column_2', 'a_2', 'a_2_2', 'b'])
  })

  it('works out the separator, and reads a file from Excel', async () => {
    const wide = Uint8Array.from([0xff, 0xfe, ...[...'a;b\r\n1;2\r\n'].flatMap((letter) => [letter.charCodeAt(0), 0])])
    expect((await bitkit(['csv', 'to-json'], { stdin: wide })).out).toBe(
      '[\n  {\n    "a": "1",\n    "b": "2"\n  }\n]\n',
    )
  })

  it('finds broken rows and tidies', async () => {
    const stdin = bytes('a,b\n 1 ,2\n\n1,2\n1,2,3\n')
    const checked = await bitkit(['csv', 'check'], { stdin })
    expect(checked.code).toBe(1)
    expect(checked.out).toContain('Line 5: expected 2 columns, found 3.')
    expect((await bitkit(['csv', 'tidy', '--unique'], { stdin })).out).toBe('a,b\n1,2\n1,2,3\n')
  })

  it('changes JSON into YAML and says what is wrong in Hindi', async () => {
    files['a.json'] = bytes('{"a":[1,2]}')
    expect((await bitkit(['convert', 'a.json', '--to', 'yaml'])).out).toBe('a:\n  - 1\n  - 2\n')
    const wrong = await bitkit(['convert', 'a.json', '--to=xml', '--lang', 'hi'])
    expect(wrong.code).toBe(2)
    expect(wrong.err).toContain('इनमें से एक चुनें: json, yaml, toml')
  })
})

describe('bitkit encode, decode and hash', () => {
  const data = Uint8Array.from({ length: 256 }, (_, i) => i)

  it.each(['base64', 'base64url', 'hex'])('gives back every byte through %s', async (codec) => {
    const text = (await bitkit(['encode', codec], { stdin: data })).out
    await bitkit(['decode', codec], { stdin: bytes(text) })
    expect(out[0]).toEqual(data)
  })

  it('writes text for a web address', async () => {
    expect((await bitkit(['encode', 'url', '--text', 'क & b'])).out).toBe('%E0%A4%95%20%26%20b\n')
    expect((await bitkit(['decode', 'url'], { stdin: bytes('%E0%A4%95%20%26+b\n') })).out).toBe('क & b')
  })

  it('refuses what is not in that form', async () => {
    for (const [codec, text] of [
      ['hex', '0g'],
      ['hex', '123'],
      ['base64', '***'],
      ['url', '%zz'],
    ])
      expect((await bitkit(['decode', codec, '--text', text])).code, text).toBe(1)
  })

  it('knows the published fingerprints of “abc”', async () => {
    files.abc = bytes('abc')
    const known = {
      sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      md5: '900150983cd24fb0d6963f7d28e17f72',
      crc32: '352441c2',
    }
    for (const [algo, digest] of Object.entries(known)) {
      expect((await bitkit(['hash', 'abc', '--algo', algo])).out).toBe(`${digest}  abc\n`)
      expect((await bitkit(['hash', 'abc', '--algo', algo, '--expect', digest.toUpperCase()])).code).toBe(0)
    }
    expect((await bitkit(['hash', 'abc', '--expect', known.md5])).code).toBe(1)
  })
})

describe('bitkit pdf', () => {
  beforeEach(async () => {
    files['a.pdf'] = await makePdf([101, 102, 103, 104, 105])
    files['b.pdf'] = await makePdf([201])
  })

  it('joins, keeps, removes and turns pages', async () => {
    expect((await bitkit(['pdf', 'merge', 'b.pdf', 'a.pdf', '-o', 'm.pdf'])).code).toBe(0)
    expect(await widths('m.pdf')).toEqual([201, 101, 102, 103, 104, 105])
    await bitkit(['pdf', 'keep', '4,1-2', 'a.pdf', '-o', 'k.pdf'])
    expect(await widths('k.pdf')).toEqual([104, 101, 102])
    await bitkit(['pdf', 'remove', '2-4', 'a.pdf', '-o', 'r.pdf'])
    expect(await widths('r.pdf')).toEqual([101, 105])
    await bitkit(['pdf', 'rotate', '270', 'a.pdf', '--pages', '2', '-o', 't.pdf'])
    const turned = await PDFDocument.load(files['t.pdf'])
    expect(turned.getPages().map((page) => page.getRotation().angle)).toEqual([0, 270, 0, 0, 0])
  })

  it('cuts a file into parts and names them', async () => {
    expect((await bitkit(['pdf', 'split', 'a.pdf', '--every', '2'])).out).toBe('a-1-2.pdf\na-3-4.pdf\na-5.pdf\n')
    expect(await widths('a-3-4.pdf')).toEqual([103, 104])
  })

  it('describes a file as JSON', async () => {
    const report = JSON.parse((await bitkit(['pdf', 'info', 'a.pdf'])).out) as Record<string, unknown>
    expect(report).toMatchObject({ pages: 5, locked: false, bytes: files['a.pdf'].length })
  })

  it('opens a locked file only with its password', async () => {
    files['l.pdf'] = await protectPdf(files['a.pdf'], {
      userPassword: 'open sesame',
      ownerPassword: '',
      permissions: ALL_ALLOWED,
    })
    const without = await bitkit(['pdf', 'keep', '1', 'l.pdf', '-o', 'k.pdf'])
    expect([without.code, without.err]).toEqual([1, 'l.pdf is locked. Add --password.'])
    expect((await bitkit(['pdf', 'keep', '1', 'l.pdf', '-o', 'k.pdf', '--password', 'no'])).code).toBe(1)
    expect(files['k.pdf']).toBeUndefined()
    expect((await bitkit(['pdf', 'keep', '1', 'l.pdf', '-o', 'k.pdf', '--password', 'open sesame'])).code).toBe(0)
    expect(await widths('k.pdf')).toEqual([101])
    const info = await bitkit(['pdf', 'info', 'l.pdf', '--password', 'open sesame'])
    expect(JSON.parse(info.out)).toMatchObject({ locked: true, pages: 5 })
  })

  it('explains bad pages, bad files and a page count of none', async () => {
    expect((await bitkit(['pdf', 'keep', '9', 'a.pdf', '-o', 'x.pdf'])).err).toContain('This file has 5.')
    expect((await bitkit(['pdf', 'keep', ',', 'a.pdf', '-o', 'x.pdf'])).code).toBe(1)
    expect((await bitkit(['pdf', 'remove', '1-5', 'a.pdf', '-o', 'x.pdf'])).err).toBe('That would remove every page.')
    files['n.pdf'] = bytes('hello')
    expect((await bitkit(['pdf', 'info', 'n.pdf'])).err).toBe('n.pdf is not a PDF, or it is damaged.')
    expect((await bitkit(['pdf', 'split', 'a.pdf', '--every', '0'])).code).toBe(2)
  })
})

describe('bitkit itself', () => {
  it('never replaces a file unless it is told to', async () => {
    files['a.json'] = bytes('[1]')
    files['b.json'] = bytes('mine')
    const refused = await bitkit(['json', 'format', 'a.json', '-o', 'b.json'])
    expect([refused.code, refused.err]).toEqual([1, 'b.json is already there. Add --force to replace it.'])
    expect(files['b.json']).toEqual(bytes('mine'))
    expect((await bitkit(['json', 'minify', 'a.json', '-o', 'b.json', '-f'])).code).toBe(0)
    expect(files['b.json']).toEqual(bytes('[1]\n'))
  })

  it('keeps a PDF off the screen', async () => {
    files['a.pdf'] = await makePdf([100, 100])
    const result = await bitkit(['pdf', 'keep', '1', 'a.pdf'], { stdoutIsScreen: true })
    expect(result).toEqual({ code: 2, out: '', err: 'Add -o and a name for the new file.' })
  })

  it('ends with code 2 when something is typed wrongly', async () => {
    for (const args of [
      ['nope'],
      ['json', 'nope'],
      ['json', 'format', '--nope'],
      ['json', 'format', '--indent'],
      ['json', 'format', '--sort=yes'],
      ['json', 'format', 'a', 'b'],
      ['json', 'format'],
      ['pdf', 'merge', 'one.pdf'],
      ['encode', 'morse', '--text', 'x'],
    ])
      expect((await bitkit(args)).code, args.join(' ')).toBe(2)
    expect(await bitkit(['json', 'format', 'gone.json'])).toEqual({ code: 1, out: '', err: 'There is no gone.json.' })
  })

  it('takes names that start with a dash after --', async () => {
    files['-x.json'] = bytes('1')
    expect((await bitkit(['json', 'minify', '--', '-x.json'])).out).toBe('1\n')
  })

  it('has help for every job in both languages', async () => {
    for (const { name } of COMMANDS) {
      const [en, hi] = [
        await bitkit([...name.split(' '), '--help']),
        await bitkit(['--lang=hi', ...name.split(' '), '-h']),
      ]
      expect(en.code, name).toBe(0)
      expect(en.out, name).toContain(`bitkit ${name}`)
      expect(en.out, name).not.toMatch(/[ऀ-ॿ]/)
      expect(hi.out, name).toMatch(/[ऀ-ॿ]/)
    }
    expect((await bitkit([])).out).toContain('bitkit pdf merge')
    expect((await bitkit(['pdf'])).out).not.toContain('json format')
    expect((await bitkit(['--version'])).out).toBe('1.2.3\n')
  })

  it('is described in full in its README', () => {
    const readme = readFileSync(join(process.cwd(), 'cli/README.md'), 'utf8')
    for (const { name, options = [] } of COMMANDS) {
      expect(readme, name).toContain(`bitkit ${name}`)
      for (const option of options) expect(readme, `${name} --${option.name}`).toContain(`--${option.name}`)
    }
  })
})
