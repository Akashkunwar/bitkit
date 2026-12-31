import { describe, expect, it } from 'vitest'
import { getTool } from '../registry'
import { colourHex, fileFromPaste, PASTE_KINDS, pictureFromDataUrl, recognise, type PasteKind } from '../lib/pasteKind'

const TOKEN =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U'
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const SAMPLES: [PasteKind, string][] = [
  ['jwt', TOKEN],
  ['jwt', `Bearer ${TOKEN}`],
  ['curl', "curl -X POST https://api.example.com/v1 -H 'Content-Type: application/json' -d '{\"a\":1}'"],
  ['curl', 'curl example.com/file.txt \\\n  --output file.txt'],
  ['curl', '$ curl -I https://example.com'],
  ['link', 'https://example.com/path?utm_source=x&b=2#top'],
  ['link', 'www.example.com'],
  ['link', 'example.co.in/about'],
  ['link', 'http://localhost:5173/json'],
  ['email', 'someone@example.com'],
  ['phone', '+91 98765 43210'],
  ['phone', '98765 43210'],
  ['phone', '+1 (555) 010-9999'],
  ['colour', '#1c5e41'],
  ['colour', '#fff'],
  ['colour', 'rgb(28, 94, 65)'],
  ['colour', 'hsl(154 54% 24% / 50%)'],
  ['colour', '1c5e41'],
  ['time', '1766448000'],
  ['time', '1766448000123'],
  ['time', '१७६६४४८०००'],
  ['date', '2026-12-23'],
  ['date', '2026-12-23T10:15:00+05:30'],
  ['cron', '*/15 9-17 * * MON-FRI'],
  ['cron', '0 0 1 1 *'],
  ['cron', '@daily'],
  ['ip', '192.168.1.10'],
  ['ip', '10.0.0.0/8'],
  ['ip', '2001:db8::1'],
  ['ip', 'fe80::1/64'],
  ['base64', 'SGVsbG8gd29ybGQsIHRoaXMgaXMgYSB0ZXN0IQ=='],
  ['number', '1,25,000.50'],
  ['number', '₹4500'],
  ['image', PIXEL],
  ['json', '{"a": 1, "b": [1, 2]}'],
  ['json', '[{"id":1},{"id":2}]'],
  ['json', '[1, 2, 3]'],
  ['json', '{"broken": 1,'],
  ['json', "{'name': 'single quotes'}"],
  ['har', '{"log": {"version": "1.2", "entries": []}}'],
  ['svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0"/></svg>'],
  ['svg', '<?xml version="1.0"?>\n<!-- made by hand -->\n<svg width="1"></svg>'],
  ['html', '<!DOCTYPE html><html><body>Hi</body></html>'],
  ['html', '<div class="a"><p>Hello, world</p></div>'],
  ['xml', '<?xml version="1.0"?><note><to>A</to></note>'],
  ['xml', '<rss><channel><item>1</item></channel></rss>'],
  ['captions', '1\n00:00:01,000 --> 00:00:03,500\nHello there, friend.\n'],
  ['captions', 'WEBVTT\n\n00:01.000 --> 00:03.000\nHello'],
  ['diagram', 'flowchart TD\n  A --> B'],
  ['diagram', 'sequenceDiagram\n  A->>B: Hi'],
  ['sql', 'SELECT id, name\nFROM users\nWHERE id = 1;'],
  ['sql', "insert into t (a, b) values (1, 'x')"],
  ['css', '.card {\n  color: red;\n  padding: 4px;\n}'],
  ['css', ':root { --bg: #fff; }'],
  ['code', 'const total = items.reduce((a, b) => a + b, 0)\nconsole.log(total)'],
  ['code', 'def area(r):\n    return 3.14 * r * r\n'],
  ['table', 'name,age\nAsha,31\nRavi,28'],
  ['table', 'name\tage\nAsha\t31'],
  ['table', 'name;city\n"Rao; Asha";Pune\nRavi;Delhi'],
  ['config', 'name: demo\nservices:\n  web:\n    port: 80'],
  ['config', '[package]\nname = "demo"\nversion = "1.0"'],
  ['markdown', '# Title\n\nSome words.'],
  ['markdown', 'Read [the guide](https://example.com/a).'],
  ['markdown', '- milk\n- eggs\n- bread'],
  ['list', 'milk\neggs\nbread'],
  ['text', 'Just one short line of words'],
  [
    'text',
    'This is a letter. It has several sentences, some commas, and no table.\nHere is the second line, with more.',
  ],
  ['text', 'नमस्ते, यह एक छोटा सा वाक्य है।'],
  ['text', 'facade'],
  ['text', 'deadbeef'],
]

describe('recognising a paste', () => {
  it.each(SAMPLES)('sees %s in %s', (kind, text) => {
    expect(recognise(text)?.kind).toBe(kind)
  })

  it('is not thrown by the space around a paste, or a byte order mark', () => {
    expect(recognise('  \n #1C5E41 \n')?.kind).toBe('colour')
    expect(recognise('\uFEFFname,age\nAsha,31')?.kind).toBe('table')
    expect(recognise('')).toBeNull()
    expect(recognise(' \n\t ')).toBeNull()
  })

  it.each([
    ['12:30', 'text'],
    ['v2.0', 'text'],
    ['notes.md', 'text'],
    ['999.1.1.1', 'text'],
    ['Ask me: when can we meet?', 'text'],
    ['aaaa.bbbb.cccc', 'text'],
    ['Hello, world', 'text'],
    ['6ba7b8109dad11d180b400c04fd430c8', 'text'],
  ] as [string, PasteKind][])('does not make too much of %s', (text, kind) => {
    expect(recognise(text)?.kind).toBe(kind)
  })

  it('hands over the useful part', () => {
    expect(recognise(`Bearer ${TOKEN}`)?.text).toBe(TOKEN)
    expect(recognise('www.example.com')?.text).toBe('https://www.example.com')
    expect(recognise('mailto:someone@example.com')?.text).toBe('someone@example.com')
    expect(recognise('RGB(28,94,65)')).toMatchObject({ text: '#1c5e41', hex: '#1c5e41' })
    expect(recognise('1766448000')?.ms).toBe(Date.UTC(2025, 11, 23))
    expect(recognise('1766448000000')?.ms).toBe(Date.UTC(2025, 11, 23))
  })

  it('answers quickly for a very long paste', () => {
    const started = performance.now()
    recognise('word, another word; '.repeat(400_000))
    recognise('a'.repeat(5_000_000))
    recognise('<'.repeat(200_000))
    recognise('{"a":'.repeat(200_000))
    recognise('/* '.repeat(100_000))
    recognise('- '.repeat(100_000))
    recognise('@media '.repeat(50_000))
    recognise('1:'.repeat(100_000))
    expect(performance.now() - started).toBeLessThan(1500)
  })
})

describe('colours', () => {
  it('reads each way of writing one', () => {
    expect(colourHex('#abc')).toBe('#aabbcc')
    expect(colourHex('#AABBCCDD')).toBe('#aabbcc')
    expect(colourHex('rgba(255, 0, 0, 0.5)')).toBe('#ff0000')
    expect(colourHex('rgb(100% 0% 0%)')).toBe('#ff0000')
    expect(colourHex('hsl(120, 100%, 50%)')).toBe('#00ff00')
    expect(colourHex('hsl(-120deg 100% 50%)')).toBe('#0000ff')
  })

  it('leaves words, numbers and broken colours alone', () => {
    for (const text of ['facade', '123456', '#12345', 'rgb(1,2)', 'hsl(a,b,c)', '']) expect(colourHex(text)).toBeNull()
  })
})

describe('what a paste becomes', () => {
  it('only offers tools that exist', () => {
    for (const { tools } of Object.values(PASTE_KINDS)) {
      expect(tools.length).toBeGreaterThan(0)
      for (const id of tools) expect(getTool(id)?.id, id).toBe(id)
    }
  })

  it('sends a table to the data table first, with the other CSV tools after it', () => {
    expect(PASTE_KINDS.table.tools[0]).toBe('table')
    expect(PASTE_KINDS.table.tools).toEqual(expect.arrayContaining(['csvkit', 'profile', 'sheetsplit', 'sqlgen']))
  })

  it('keeps a document as a file, but not a single value such as a token', () => {
    expect(fileFromPaste(recognise('a,b\n1,2')!)?.name).toBe('pasted.csv')
    expect(fileFromPaste(recognise('WEBVTT\n\n00:01.000 --> 00:02.000\nHi')!)?.name).toBe('pasted.vtt')
    expect(fileFromPaste(recognise('# Hello')!)?.name).toBe('pasted.md')
    expect(fileFromPaste(recognise(TOKEN)!)).toBeNull()
    expect(fileFromPaste(recognise('#ffffff')!)).toBeNull()
  })

  it('turns a data address into a real picture', () => {
    const file = fileFromPaste(recognise(PIXEL)!)
    expect(file).toMatchObject({ name: 'pasted.png', type: 'image/png' })
    expect(file!.size).toBe(70)
    expect(pictureFromDataUrl('data:image/svg+xml,%3Csvg%2F%3E')).toMatchObject({ name: 'pasted.svg', size: 6 })
    expect(pictureFromDataUrl('data:image/png;base64,@@@')).toBeNull()
    expect(pictureFromDataUrl('data:image/png;base64,')).toBeNull()
  })
})
