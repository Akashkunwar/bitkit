import { describe, expect, it } from 'vitest'
import { deflateSync, inflateSync } from 'node:zlib'
import {
  CODE_THEMES,
  codeImageSvg,
  detectLanguage,
  layoutCode,
  parseLineList,
  toLines,
  tokenize,
  wrapLine,
  type CodeImageOptions,
  type Lang,
  type Token,
} from '../lib/codeImage'
import {
  extractPalette,
  kmeans,
  oklabToRgb,
  paletteCssVars,
  paletteGpl,
  paletteJson,
  paletteScss,
  paletteTailwind,
  rgbToOklab,
  sortPalette,
  type PaletteColor,
} from '../lib/paletteExtract'
import {
  defaultLabel,
  noisePixels,
  patternCssSnippet,
  patternTileSvg,
  placeholderFontSize,
  placeholderSvg,
  svgDataUri,
} from '../lib/textures'
import {
  DEFAULT_SVG_OPTIONS,
  compactPath,
  formatNumber,
  inspectSvg,
  makeSvgSafe,
  optimizeSvg,
  roundNumbers,
  savingPercent,
  shortenColor,
} from '../lib/svgOptimize'
import { detectFontFormat, readFontMeta, readSfntTables, parseCmap } from '../lib/fontMeta'
import {
  PHI,
  fromPx,
  goldenSplit,
  gridScale,
  snapToGrid,
  spacingCss,
  spacingJson,
  spacingScale,
  spacingTailwind,
  toPx,
  tshirtNames,
  typeScale,
  unitSize,
  type Viewport,
} from '../lib/layoutMath'
import {
  brutalCss,
  buttonCss,
  neumorphismCss,
  neumorphismParts,
  noiseCss,
  noiseDataUri,
  shiftLuminance,
  textShadowCss,
  tint,
} from '../lib/cssStudio'

const kinds = (tokens: Token[], kind: Token['kind']) => tokens.filter((t) => t.kind === kind).map((t) => t.text)

describe('code tokenizer', () => {
  const samples: Record<Lang, string> = {
    js: 'const a = "x" // note\nlet n = 0x1f + 3.5e2; fn(`t ${a}`)',
    python: 'def f(x):\n    """doc\nstring"""\n    return x # done',
    html: '<!-- c --><a href="/x" class=\'y\'>Hi &amp; bye</a><br/>',
    css: '/* c */\n.btn:hover { color: #fff; margin: 4px 0; }\n@media (min-width: 600px) {}',
    json: '{ "name": "kit", "n": 2, "ok": true, "x": null }',
    bash: '#!/bin/bash\necho "$HOME" # hi\nurl=a#b',
    sql: "SELECT id FROM users WHERE name = 'a' -- why",
    go: 'package main\nfunc main() { s := `raw\nstring`; _ = s }',
    rust: "fn f<'a>(x: &'a str) -> char { 'z' }",
    java: 'public class A { String s = "q"; int n = 42; }',
    plain: 'just text 123',
  }

  it('gives back the exact input when the tokens are joined', () => {
    for (const [lang, code] of Object.entries(samples) as [Lang, string][]) {
      expect(
        tokenize(code, lang)
          .map((t) => t.text)
          .join(''),
      ).toBe(code)
    }
  })

  it('colours JavaScript strings, comments, keywords, numbers, and calls', () => {
    const tokens = tokenize(samples.js, 'js')
    expect(kinds(tokens, 'keyword')).toEqual(['const', 'let'])
    expect(kinds(tokens, 'string')).toEqual(['"x"', '`t ${a}`'])
    expect(kinds(tokens, 'comment')).toEqual(['// note'])
    expect(kinds(tokens, 'number')).toEqual(['0x1f', '3.5e2'])
    expect(kinds(tokens, 'fn')).toEqual(['fn'])
  })

  it('handles Python triple-quoted strings and hash comments', () => {
    const tokens = tokenize(samples.python, 'python')
    expect(kinds(tokens, 'string')).toEqual(['"""doc\nstring"""'])
    expect(kinds(tokens, 'comment')).toEqual(['# done'])
    expect(kinds(tokens, 'keyword')).toEqual(['def', 'return'])
  })

  it('marks HTML tags, attributes, values, entities, and comments', () => {
    const tokens = tokenize(samples.html, 'html')
    expect(kinds(tokens, 'comment')).toEqual(['<!-- c -->'])
    // Adjacent runs of one kind merge into a single token.
    expect(kinds(tokens, 'tag')).toEqual(['<a', '>', '</a><br/>'])
    expect(kinds(tokens, 'attr')).toEqual(['href', 'class'])
    expect(kinds(tokens, 'string')).toEqual(['"/x"', "'y'"])
    expect(kinds(tokens, 'number')).toEqual(['&amp;'])
  })

  it('separates CSS selectors, properties, colours, and at-rules', () => {
    const tokens = tokenize(samples.css, 'css')
    expect(kinds(tokens, 'property')).toEqual(['color', 'margin'])
    expect(kinds(tokens, 'number')).toEqual(['#fff', '4px', '0', '600px'])
    expect(kinds(tokens, 'keyword')).toEqual(['@media'])
    expect(kinds(tokens, 'tag')).toContain('btn')
  })

  it('tells JSON keys from values', () => {
    const tokens = tokenize(samples.json, 'json')
    expect(kinds(tokens, 'property')).toEqual(['"name"', '"n"', '"ok"', '"x"'])
    expect(kinds(tokens, 'string')).toEqual(['"kit"'])
    expect(kinds(tokens, 'number')).toEqual(['2', 'true', 'null'])
  })

  it('only treats # as a shell comment after whitespace', () => {
    const tokens = tokenize(samples.bash, 'bash')
    expect(kinds(tokens, 'comment')).toEqual(['#!/bin/bash', '# hi'])
    expect(kinds(tokens, 'string')).toEqual(['"$HOME"'])
  })

  it('matches SQL keywords in any case and Rust lifetimes vs chars', () => {
    expect(kinds(tokenize(samples.sql, 'sql'), 'keyword')).toEqual(['SELECT', 'FROM', 'WHERE'])
    expect(kinds(tokenize(samples.sql, 'sql'), 'comment')).toEqual(['-- why'])
    const rust = tokenize(samples.rust, 'rust')
    expect(kinds(rust, 'type')).toEqual(["'a", "'a"])
    expect(kinds(rust, 'string')).toEqual(["'z'"])
    expect(kinds(tokenize(samples.go, 'go'), 'string')).toEqual(['`raw\nstring`'])
    expect(kinds(tokenize(samples.java, 'java'), 'type')).toEqual(['String'])
  })

  it('splits lines, wraps rows, and parses highlight lists', () => {
    const lines = toLines(tokenize('a /* x\ny */ b', 'js'))
    expect(lines).toHaveLength(2)
    expect(lines[1][0]).toEqual({ text: 'y */', kind: 'comment' })
    const rows = wrapLine([{ text: 'abcdefg', kind: 'plain' }], 3)
    expect(rows.map((r) => r.map((t) => t.text).join(''))).toEqual(['abc', 'def', 'g'])
    expect(wrapLine([], 10)).toEqual([[]])
    expect([...parseLineList('3, 5-7, x, 2-1')].sort((a, b) => a - b)).toEqual([1, 2, 3, 5, 6, 7])
  })

  it('detects common languages', () => {
    expect(detectLanguage('{"a": 1}')).toBe('json')
    expect(detectLanguage('<div class="a">x</div>')).toBe('html')
    expect(detectLanguage('def main():\n    pass')).toBe('python')
    expect(detectLanguage('SELECT * FROM t WHERE x = 1')).toBe('sql')
    expect(detectLanguage('package main\n\nfunc main() {}')).toBe('go')
    expect(detectLanguage('fn main() {\n    let mut x = 1;\n}')).toBe('rust')
    expect(detectLanguage('public class Main { }')).toBe('java')
    expect(detectLanguage('.a { color: red; }')).toBe('css')
    expect(detectLanguage('const x = () => 1')).toBe('js')
    expect(detectLanguage('#!/bin/bash\necho hi')).toBe('bash')
    expect(detectLanguage('hello there')).toBe('plain')
  })

  it('lays out the window and writes escaped SVG text', () => {
    const options: CodeImageOptions = {
      theme: CODE_THEMES[0],
      fontSize: 10,
      padding: 20,
      chrome: true,
      title: 'a<b>.ts',
      lineNumbers: true,
      highlight: new Set([2]),
      backdrop: { kind: 'solid', color: '#ffffff' },
      width: null,
    }
    const lines = toLines(tokenize('let x = "<a>"\nx', 'js'))
    const layout = layoutCode(lines, options, 6)
    // inner 14, gutter ceil(3 * 6) = 18, longest 13 chars * 6 = 78 → 124; min width with chrome is 160.
    expect(layout.window.width).toBe(160)
    expect(layout.bar).toBe(26)
    expect(layout.lineHeight).toBe(16)
    expect(layout.window.height).toBe(26 + 14 * 2 + 2 * 16)
    expect(layout.width).toBe(200)
    const svg = codeImageSvg(layout, options)
    expect(svg).toContain('&quot;&lt;a&gt;&quot;')
    expect(svg).toContain('a&lt;b&gt;.ts')
    expect(svg).toContain(`fill="${CODE_THEMES[0].highlight}"`)
    expect(new DOMParser().parseFromString(svg, 'image/svg+xml').getElementsByTagName('parsererror')).toHaveLength(0)

    const fixed = layoutCode(
      toLines(tokenize('x'.repeat(50), 'plain')),
      { ...options, width: 200, lineNumbers: false },
      6,
    )
    // (200 - 28) / 6 = 28 columns → two rows.
    expect(fixed.rows).toHaveLength(2)
    expect(fixed.rows[1].lineNo).toBeNull()
  })
})

function solidPixels(colors: [number, number, number, number][]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(colors.length * 4)
  colors.forEach((c, i) => data.set(c, i * 4))
  return data
}

describe('image palette', () => {
  it('converts sRGB to OKLab and back', () => {
    const white = rgbToOklab({ r: 255, g: 255, b: 255 })
    expect(white.L).toBeCloseTo(1, 3)
    expect(white.a).toBeCloseTo(0, 3)
    expect(white.b).toBeCloseTo(0, 3)
    const red = rgbToOklab({ r: 255, g: 0, b: 0 })
    expect(red.L).toBeCloseTo(0.628, 2)
    expect(oklabToRgb(rgbToOklab({ r: 12, g: 200, b: 99 }))).toEqual({ r: 12, g: 200, b: 99 })
  })

  it('finds the colours and their shares, the same way every time', () => {
    const pixels: [number, number, number, number][] = []
    for (let i = 0; i < 700; i += 1) pixels.push([220, 30, 30, 255])
    for (let i = 0; i < 300; i += 1) pixels.push([20, 40, 200, 255])
    for (let i = 0; i < 200; i += 1) pixels.push([0, 255, 0, 0]) // transparent, ignored
    const data = solidPixels(pixels)
    const palette = extractPalette(data, 2)
    expect(palette.map((c) => c.hex)).toEqual(['#dc1e1e', '#1428c8'])
    expect(palette[0].share).toBeCloseTo(0.7, 5)
    expect(palette[1].share).toBeCloseTo(0.3, 5)
    expect(extractPalette(data, 2)).toEqual(palette)
    // Asking for more clusters than distinct colours merges duplicates.
    expect(extractPalette(data, 5).length).toBe(2)
  })

  it('runs k-means++ to separated clusters', () => {
    const pts = Float32Array.from([0, 0, 0, 0.01, 0, 0, 1, 1, 1, 1.01, 1, 1])
    const { centers, counts } = kmeans(pts, 2, 3)
    expect(counts.sort()).toEqual([2, 2])
    expect(centers.map((c) => Math.round(c.L * 1000) / 1000).sort()).toEqual([0.005, 1.005])
  })

  it('sorts and exports', () => {
    const make = (r: number, g: number, b: number, share: number): PaletteColor => ({
      r,
      g,
      b,
      share,
      hex: `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`,
      lab: rgbToOklab({ r, g, b }),
    })
    const colors = [make(0, 0, 255, 0.2), make(255, 0, 0, 0.5), make(128, 128, 128, 0.3)]
    expect(sortPalette(colors, 'share').map((c) => c.hex)).toEqual(['#ff0000', '#808080', '#0000ff'])
    expect(sortPalette(colors, 'hue').map((c) => c.hex)).toEqual(['#ff0000', '#0000ff', '#808080'])
    // OKLab lightness: red 0.63, mid grey 0.60, blue 0.45.
    expect(sortPalette(colors, 'lightness').map((c) => c.hex)).toEqual(['#ff0000', '#808080', '#0000ff'])
    const two = colors.slice(0, 2)
    expect(paletteCssVars(two)).toBe(':root {\n  --color-1: #0000ff;\n  --color-2: #ff0000;\n}')
    expect(paletteScss(two, 'rgb')).toBe('$color-1: rgb(0 0 255);\n$color-2: rgb(255 0 0);')
    expect(paletteTailwind(two)).toContain(
      "        palette: {\n          1: '#0000ff',\n          2: '#ff0000',\n        },",
    )
    expect(JSON.parse(paletteJson(two))[1]).toMatchObject({ hex: '#ff0000', share: 0.5 })
    expect(paletteGpl(two, 'Test')).toBe(
      'GIMP Palette\nName: Test\nColumns: 2\n#\n  0   0 255\t#0000ff\n255   0   0\t#ff0000\n',
    )
  })
})

describe('placeholders and textures', () => {
  it('labels and sizes a placeholder', () => {
    expect(defaultLabel(1200, 630)).toBe('1200 × 630')
    const svg = placeholderSvg({
      width: 1200,
      height: 630,
      background: '#eeeeee',
      foreground: '#333333',
      label: '',
      fontSize: 0,
    })
    expect(svg).toContain('>1200 × 630</text>')
    expect(svg).toContain('viewBox="0 0 1200 630"')
    expect(
      placeholderSvg({ width: 10, height: 10, background: '#000', foreground: '#fff', label: '<b>', fontSize: 12 }),
    ).toContain('&lt;b&gt;')
    // 70% of 1200 over 10 chars * 0.58 → 145, capped by 630 / 3 = 210.
    expect(
      placeholderFontSize({ width: 1200, height: 630, background: '', foreground: '', label: '', fontSize: 0 }),
    ).toBe(145)
  })

  it('makes deterministic grain that tiles without a seam', () => {
    const base = {
      width: 64,
      height: 64,
      color: false,
      intensity: 1,
      opacity: 0.5,
      scale: 8,
      seamless: true,
      seed: 9,
      base: null,
    }
    const a = noisePixels(base)
    expect(a).toEqual(noisePixels(base))
    expect(a[3]).toBe(128)
    // Mono grain has equal channels.
    expect(a[0]).toBe(a[1])
    // The last column flows into the first as smoothly as any two neighbours.
    let edge = 0
    let inner = 0
    for (let y = 0; y < 64; y += 1) {
      edge = Math.max(edge, Math.abs(a[(y * 64 + 63) * 4] - a[y * 64 * 4]))
      inner = Math.max(inner, Math.abs(a[(y * 64 + 31) * 4] - a[(y * 64 + 32) * 4]))
    }
    expect(edge).toBeLessThanOrEqual(Math.max(inner, 1) * 1.5 + 2)
    const onBase = noisePixels({ ...base, base: { r: 100, g: 100, b: 100 } })
    expect(onBase[3]).toBe(255)
  })

  it('builds pattern tiles and a CSS background', () => {
    const tile = patternTileSvg({ kind: 'dots', size: 20, foreground: '#112233', background: '#ffffff', thickness: 3 })
    expect(tile).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><rect width="20" height="20" fill="#ffffff"/><circle cx="10" cy="10" r="3" fill="#112233"/></svg>',
    )
    expect(svgDataUri('<svg a="#1">')).toBe("data:image/svg+xml,%3Csvg a='%231'%3E")
    // Markup that already has single quotes keeps its double quotes, encoded.
    expect(svgDataUri(`<svg a="b 'c'" d="50%">`)).toBe("data:image/svg+xml,%3Csvg a=%22b 'c'%22 d=%2250%25%22%3E")
    const css = patternCssSnippet({
      kind: 'grid',
      size: 16,
      foreground: '#000000',
      background: '#fafafa',
      thickness: 1,
    })
    expect(css.split('\n')[0]).toBe('background-color: #fafafa;')
    expect(css).toContain('url("data:image/svg+xml,%3Csvg')
    expect(css).toContain('background-size: 16px 16px;')
    for (const kind of ['stripes', 'diagonal', 'checks', 'waves', 'cross'] as const) {
      const svg = patternTileSvg({ kind, size: 24, foreground: '#000', background: 'transparent', thickness: 2 })
      expect(new DOMParser().parseFromString(svg, 'image/svg+xml').getElementsByTagName('parsererror')).toHaveLength(0)
      expect(svg).not.toContain('<rect width="24" height="24"')
    }
  })
})

const EDITOR_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<!-- made in an editor -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" width="100" height="50" version="1.1">
  <metadata><x>m</x></metadata>
  <title>Logo</title>
  <sodipodi:namedview id="nv" />
  <g id="layer1" inkscape:label="Layer" data-name="Layer">
    <rect x="0" y="0" width="10.123456" height="20.5000" fill="#FFFFFF" stroke="rgb(255, 0, 0)" fill-opacity="1" opacity="1" />
    <path d="M 10.0000,20.5000 L 30.25 , -40.75 Z" stroke-width="1" />
  </g>
  <g></g>
  <defs></defs>
</svg>`

describe('svg optimizer', () => {
  it('formats numbers, paths, and colours', () => {
    expect(formatNumber(0.5, 3)).toBe('.5')
    expect(formatNumber(-0.0001, 3)).toBe('0')
    expect(formatNumber(10.123456, 2)).toBe('10.12')
    expect(formatNumber(-0.26, 1)).toBe('-.3')
    expect(roundNumbers('translate(10.5555 -3.14159)', 2)).toBe('translate(10.56 -3.14)')
    expect(compactPath('M 10,20 L 30 -40 Z')).toBe('M10 20L30-40Z')
    expect(compactPath('M .5 .5 L 1 1')).toBe('M.5.5L1 1')
    expect(shortenColor('#FFFFFF')).toBe('#fff')
    expect(shortenColor('#1C5E41')).toBe('#1c5e41')
    expect(shortenColor('rgb(28, 94, 65)')).toBe('#1c5e41')
    expect(shortenColor('rgb(100%, 0%, 0%)')).toBe('#f00')
    expect(shortenColor('url(#a)')).toBe('url(#a)')
    expect(savingPercent(200, 150)).toBe(25)
  })

  it('strips editor clutter and keeps the drawing', () => {
    const { output, before, after } = optimizeSvg(EDITOR_SVG)
    expect(after).toBeLessThan(before)
    expect(output).not.toContain('<?xml')
    expect(output).not.toContain('<!--')
    expect(output).not.toContain('metadata')
    expect(output).not.toMatch(/inkscape|sodipodi|data-name/)
    expect(output).not.toContain('<defs')
    expect(output).not.toContain('version=')
    expect(output).toContain('<title>Logo</title>')
    expect(output).toContain('viewBox="0 0 100 50"')
    expect(output).toContain('<rect width="10.123" height="20.5" fill="#fff" stroke="#f00"/>')
    expect(output).toContain('<path d="M10 20.5L30.25-40.75Z"/>')
    // Only one empty group goes; the layer with children stays.
    expect(output.match(/<g/g)).toHaveLength(1)
    expect(output.startsWith('<svg')).toBe(true)
  })

  it('honours the optional passes', () => {
    const withTitle = optimizeSvg(EDITOR_SVG, { ...DEFAULT_SVG_OPTIONS, titleDesc: true, unusedIds: true })
    expect(withTitle.output).not.toContain('<title>')
    expect(withTitle.output).not.toContain('id="layer1"')
    const keepDecl = optimizeSvg(EDITOR_SVG, { ...DEFAULT_SVG_OPTIONS, xmlDeclaration: false })
    expect(keepDecl.output.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
    const keepIds = optimizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g"/></defs><rect fill="url(#g)" id="r"/></svg>',
      { ...DEFAULT_SVG_OPTIONS, unusedIds: true },
    )
    expect(keepIds.output).toContain('id="g"')
    expect(keepIds.output).not.toContain('id="r"')
    // stroke-width="1" stays when a parent sets a different width.
    const inherited = optimizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><g stroke-width="4"><path d="M0 0" stroke-width="1"/></g></svg>',
    )
    expect(inherited.output).toContain('<path d="M0 0" stroke-width="1"/>')
    expect(() => optimizeSvg('<svg><g></svg>')).toThrow(/well-formed/)
    expect(() => optimizeSvg('<html xmlns="http://www.w3.org/1999/xhtml"/>')).toThrow(/<svg>/)
  })

  const RISKY = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="10" height="10" onload="alert(1)">
  <script>alert(2)</script>
  <style>@import url(https://example.com/a.css); text { font-family: 'Fancy Sans', serif }</style>
  <a href="javascript:alert(3)"><rect width="5" height="5" onclick="x()"/></a>
  <a href="https://example.com"><circle r="2"/></a>
  <foreignObject width="5" height="5"><div xmlns="http://www.w3.org/1999/xhtml">hi</div></foreignObject>
  <use xlink:href="sprites.svg#icon"/>
  <use href="#local" id="u"/>
  <image href="data:image/png;base64,AAAA" id="local"/>
  <text font-family="Mono One">t</text>
</svg>`

  it('reports what an SVG contains and anything unsafe', () => {
    const report = inspectSvg(RISKY)
    expect(report.width).toBe('10')
    expect(report.viewBox).toBeNull()
    expect(report.counts.find(([tag]) => tag === 'use')?.[1]).toBe(2)
    expect(report.ids).toEqual(['u', 'local'])
    expect(report.fonts).toEqual(expect.arrayContaining(['Fancy Sans', 'serif', 'Mono One']))
    expect(report.external).toEqual(
      expect.arrayContaining(['https://example.com/a.css', 'https://example.com', 'sprites.svg#icon']),
    )
    const issueKinds = report.issues.map((i) => i.kind)
    expect(issueKinds).toEqual(
      expect.arrayContaining([
        'Script',
        'Event handler',
        'javascript: URL',
        'foreignObject',
        'External link',
        'External <use>',
        'External stylesheet or font',
      ]),
    )
    expect(issueKinds.filter((k) => k === 'Event handler')).toHaveLength(2)
  })

  it('makes an SVG safe', () => {
    const safe = makeSvgSafe(RISKY)
    expect(inspectSvg(safe).issues).toEqual([])
    expect(safe).not.toMatch(/script|onload|onclick|javascript:|foreignObject|example\.com|sprites\.svg/)
    expect(safe).toContain('href="#local"')
    expect(safe).toContain('data:image/png;base64,AAAA')
  })
})

/* ---------- A tiny font, built byte by byte ---------- */

class Bytes {
  private out: number[] = []
  u8(n: number) {
    this.out.push(n & 255)
    return this
  }
  u16(n: number) {
    return this.u8(n >> 8).u8(n)
  }
  i16(n: number) {
    return this.u16(n < 0 ? n + 0x10000 : n)
  }
  u32(n: number) {
    return this.u16(Math.floor(n / 0x10000)).u16(n & 0xffff)
  }
  tag(s: string) {
    for (const ch of s) this.u8(ch.charCodeAt(0))
    return this
  }
  bytes(b: Uint8Array) {
    b.forEach((n) => this.u8(n))
    return this
  }
  pad(to: number) {
    while (this.out.length < to) this.u8(0)
    return this
  }
  get length() {
    return this.out.length
  }
  done() {
    return Uint8Array.from(this.out)
  }
}

function nameTable(records: [number, string][]): Uint8Array {
  const strings = new Bytes()
  const recs = new Bytes()
  for (const [id, text] of records) {
    const start = strings.length
    for (const ch of text) strings.u16(ch.charCodeAt(0))
    recs
      .u16(3)
      .u16(1)
      .u16(0x409)
      .u16(id)
      .u16(strings.length - start)
      .u16(start)
  }
  // A Mac Roman record for the family that should lose to the Windows one.
  const macStart = strings.length
  strings.tag('MacName')
  recs.u16(1).u16(0).u16(0).u16(1).u16(7).u16(macStart)
  const count = records.length + 1
  return new Bytes()
    .u16(0)
    .u16(count)
    .u16(6 + count * 12)
    .bytes(recs.done())
    .bytes(strings.done())
    .done()
}

function cmapFormat4(): Uint8Array {
  // Segments: A–C via delta, a–b via glyphIdArray (b maps to 0), and the 0xFFFF terminator.
  const ends = [0x43, 0x62, 0xffff]
  const starts = [0x41, 0x61, 0xffff]
  const deltas = [1 - 0x41, 0, 1]
  const ranges = [0, 4, 0]
  const sub = new Bytes().u16(4).u16(0).u16(0).u16(6).u16(4).u16(1).u16(2)
  ends.forEach((n) => sub.u16(n))
  sub.u16(0)
  starts.forEach((n) => sub.u16(n))
  deltas.forEach((n) => sub.i16(n))
  ranges.forEach((n) => sub.u16(n))
  sub.u16(5).u16(0)
  return sub.done()
}

function cmapTable(withFormat12: boolean): Uint8Array {
  const f4 = cmapFormat4()
  const f12 = new Bytes().u16(12).u16(0).u32(28).u32(0).u32(1).u32(0x1f600).u32(0x1f602).u32(10).done()
  const count = withFormat12 ? 2 : 1
  const header = new Bytes().u16(0).u16(count)
  const first = 4 + count * 8
  header.u16(3).u16(1).u32(first)
  if (withFormat12)
    header
      .u16(3)
      .u16(10)
      .u32(first + f4.length)
  header.bytes(f4)
  if (withFormat12) header.bytes(f12)
  return header.done()
}

function fontTables(withFormat12: boolean): Record<string, Uint8Array> {
  const name = nameTable([
    [0, 'Copyright Test'],
    [1, 'Test Sans'],
    [2, 'Bold'],
    [4, 'Test Sans Bold'],
    [5, 'Version 1.002'],
    [9, 'A. Designer'],
    [13, 'Open Font License'],
    [256, 'Heaviness'],
  ])
  const head = new Bytes().pad(18).u16(2048).pad(44).u16(2).pad(54).done()
  const maxp = new Bytes().u32(0x5000).u16(321).done()
  const os2 = new Bytes().u16(4).u16(0).u16(700).u16(5).pad(62).u16(1).pad(78).done()
  const fvar = new Bytes()
    .u16(1)
    .u16(0)
    .u16(16)
    .u16(2)
    .u16(1)
    .u16(20)
    .u16(0)
    .u16(0)
    .tag('wght')
    .u32(100 * 65536)
    .u32(400 * 65536)
    .u32(900 * 65536)
    .u16(0)
    .u16(256)
    .done()
  return { name, head, maxp, 'OS/2': os2, fvar, cmap: cmapTable(withFormat12) }
}

function buildSfnt(tables: Record<string, Uint8Array>): ArrayBuffer {
  const tags = Object.keys(tables).sort()
  const out = new Bytes().u32(0x00010000).u16(tags.length).u16(0).u16(0).u16(0)
  let offset = 12 + tags.length * 16
  const placed: [Uint8Array, number][] = []
  for (const tag of tags) {
    out.tag(tag.padEnd(4, ' ')).u32(0).u32(offset).u32(tables[tag].length)
    placed.push([tables[tag], offset])
    offset += Math.ceil(tables[tag].length / 4) * 4
  }
  for (const [data, at] of placed) out.pad(at).bytes(data)
  return out.done().buffer as ArrayBuffer
}

function buildWoff(tables: Record<string, Uint8Array>): ArrayBuffer {
  const tags = Object.keys(tables).sort()
  const blobs = tags.map((tag) => {
    const packed = new Uint8Array(deflateSync(tables[tag]))
    return packed.length < tables[tag].length ? packed : tables[tag]
  })
  const out = new Bytes().tag('wOFF').u32(0x00010000).u32(0).u16(tags.length).u16(0).u32(0).u16(1).u16(0)
  out.u32(0).u32(0).u32(0).u32(0).u32(0)
  let offset = 44 + tags.length * 20
  const placed: [Uint8Array, number][] = []
  tags.forEach((tag, i) => {
    out.tag(tag.padEnd(4, ' ')).u32(offset).u32(blobs[i].length).u32(tables[tag].length).u32(0)
    placed.push([blobs[i], offset])
    offset += Math.ceil(blobs[i].length / 4) * 4
  })
  for (const [data, at] of placed) out.pad(at).bytes(data)
  return out.done().buffer as ArrayBuffer
}

const nodeInflate = async (data: Uint8Array) => new Uint8Array(inflateSync(data))

describe('font metadata', () => {
  it('recognises font formats from the first bytes', () => {
    expect(detectFontFormat(Uint8Array.from([0, 1, 0, 0]))).toBe('ttf')
    expect(detectFontFormat(new TextEncoder().encode('OTTO'))).toBe('otf')
    expect(detectFontFormat(new TextEncoder().encode('wOFF'))).toBe('woff')
    expect(detectFontFormat(new TextEncoder().encode('wOF2'))).toBe('woff2')
    expect(detectFontFormat(new TextEncoder().encode('ttcf'))).toBe('collection')
    expect(detectFontFormat(new TextEncoder().encode('%PDF'))).toBe('unknown')
  })

  it('reads names, metrics, axes, and the character map from a TTF', async () => {
    const meta = await readFontMeta(buildSfnt(fontTables(true)), nodeInflate)
    expect(meta.format).toBe('ttf')
    expect(meta.names).toMatchObject({
      family: 'Test Sans',
      subfamily: 'Bold',
      fullName: 'Test Sans Bold',
      version: 'Version 1.002',
      designer: 'A. Designer',
      license: 'Open Font License',
      copyright: 'Copyright Test',
    })
    expect(meta.glyphCount).toBe(321)
    expect(meta.unitsPerEm).toBe(2048)
    expect(meta.weightClass).toBe(700)
    expect(meta.widthClass).toBe(5)
    expect(meta.italic).toBe(true)
    expect(meta.axes).toEqual([{ tag: 'wght', name: 'Heaviness', min: 100, default: 400, max: 900 }])
    // Format 12 wins when present.
    expect(meta.codePoints).toEqual([0x1f600, 0x1f601, 0x1f602])
    expect(meta.tables).toEqual(['OS/2', 'cmap', 'fvar', 'head', 'maxp', 'name'])
  })

  it('reads a format 4 cmap with deltas and a glyph id array', () => {
    const tables = readSfntTables(buildSfnt(fontTables(false)))
    expect(parseCmap(tables.get('cmap')!)).toEqual([0x41, 0x42, 0x43, 0x61])
  })

  it('inflates WOFF tables and refuses WOFF2 plainly', async () => {
    const woff = await readFontMeta(buildWoff(fontTables(false)), nodeInflate)
    expect(woff.format).toBe('woff')
    expect(woff.names.family).toBe('Test Sans')
    expect(woff.glyphCount).toBe(321)
    expect(woff.codePoints).toEqual([0x41, 0x42, 0x43, 0x61])
    const woff2 = new TextEncoder().encode('wOF2xxxxxxxxxxxxxxxx').buffer as ArrayBuffer
    await expect(readFontMeta(woff2, nodeInflate)).rejects.toThrow(/WOFF2/)
  })
})

describe('layout maths', () => {
  const phone: Viewport = { width: 390, height: 844, toolbars: 100, toolbarsShown: true }

  it('converts viewport units', () => {
    expect(unitSize('vw', phone)).toBe(3.9)
    expect(unitSize('vh', phone)).toBe(8.44)
    expect(unitSize('svh', phone)).toBe(7.44)
    expect(unitSize('dvh', phone)).toBe(7.44)
    expect(unitSize('dvh', { ...phone, toolbarsShown: false })).toBe(8.44)
    expect(unitSize('vmin', phone)).toBe(3.9)
    expect(unitSize('vmax', phone)).toBe(8.44)
    expect(toPx(50, 'vw', phone)).toBe(195)
    expect(fromPx(195, 'vw', phone)).toBe(50)
  })

  it('snaps to a grid and builds a scale', () => {
    expect(snapToGrid(27, 8)).toEqual({ down: 24, up: 32, nearest: 24, onGrid: false })
    expect(snapToGrid(29, 8).nearest).toBe(32)
    expect(snapToGrid(32, 8)).toEqual({ down: 32, up: 32, nearest: 32, onGrid: true })
    expect(gridScale(8, 4)).toEqual([8, 16, 24, 32])
    expect(() => snapToGrid(5, 0)).toThrow()
  })

  it('splits by the golden ratio and builds a type scale', () => {
    const { a, b } = goldenSplit(100)
    expect(a).toBeCloseTo(61.803, 3)
    expect(b).toBeCloseTo(38.197, 3)
    expect(a / b).toBeCloseTo(PHI, 6)
    const scale = typeScale(16, 1.25, 1, 2)
    expect(scale.map((s) => s.step)).toEqual([2, 1, 0, -1])
    expect(scale.map((s) => s.size)).toEqual([25, 20, 16, 12.8])
  })

  it('names and exports a spacing scale', () => {
    expect(tshirtNames(7)).toEqual(['xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl'])
    expect(tshirtNames(3)).toEqual(['xs', 'sm', 'md'])
    expect(tshirtNames(14)[0]).toBe('3xs')
    const linear = spacingScale({
      base: 4,
      mode: 'linear',
      step: 4,
      count: 4,
      names: 'numeric',
      unit: 'px',
      rootSize: 16,
    })
    expect(linear.map((t) => t.value)).toEqual(['4px', '8px', '12px', '16px'])
    const ratio = spacingScale({
      base: 4,
      mode: 'ratio',
      step: 2,
      count: 3,
      names: 'tshirt',
      unit: 'rem',
      rootSize: 16,
    })
    expect(ratio).toEqual([
      { name: 'xs', px: 4, value: '0.25rem' },
      { name: 'sm', px: 8, value: '0.5rem' },
      { name: 'md', px: 16, value: '1rem' },
    ])
    expect(spacingCss(ratio)).toBe(':root {\n  --space-xs: 0.25rem;\n  --space-sm: 0.5rem;\n  --space-md: 1rem;\n}')
    expect(spacingTailwind(linear)).toContain("        '1': '4px',")
    expect(spacingTailwind(ratio)).toContain("        xs: '0.25rem',")
    expect(JSON.parse(spacingJson(ratio))).toEqual({ xs: '0.25rem', sm: '0.5rem', md: '1rem' })
  })
})

describe('css studio additions', () => {
  it('builds text shadows', () => {
    expect(textShadowCss({ preset: 'layered', color: '#f00', accent: '#00f', size: 3, angle: 0 })).toBe(
      '3px 0 0 #f00, 6px 0 0 #00f',
    )
    const long = textShadowCss({ preset: 'long', color: '#000', accent: '', size: 3, angle: 90 })
    expect(long).toBe('0 1px 0 #000, 0 2px 0 #000, 0 3px 0 #000, 0 5px 3.5px rgba(0, 0, 0, 0.3)')
    expect(textShadowCss({ preset: 'neon', color: '#0ff', accent: '', size: 8, angle: 0 })).toBe(
      '0 0 2px #fff, 0 0 4px #fff, 0 0 8px #0ff, 0 0 16px #0ff, 0 0 32px #0ff',
    )
    const outline = textShadowCss({ preset: 'outline', color: '#111', accent: '', size: 2, angle: 0 }).split(', ')
    expect(outline).toHaveLength(8)
    expect(outline).toContain('-2px -2px 0 #111')
    expect(outline).toContain('0 2px 0 #111')
  })

  it('does neumorphism shadow maths', () => {
    expect(shiftLuminance('#e0e0e0', -0.15)).toBe('#bebebe')
    expect(shiftLuminance('#e0e0e0', 0.15)).toBe('#ffffff')
    expect(tint('#000000', 0.5)).toBe('#808080')
    const opts = {
      shape: 'flat' as const,
      color: '#e0e0e0',
      size: 200,
      radius: 50,
      distance: 20,
      intensity: 0.15,
      blur: 60,
    }
    expect(neumorphismParts(opts)).toEqual({
      background: '#e0e0e0',
      boxShadow: '20px 20px 60px #bebebe, -20px -20px 60px #ffffff',
      borderRadius: '50px',
    })
    expect(neumorphismParts({ ...opts, shape: 'pressed' }).boxShadow).toBe(
      'inset 20px 20px 60px #bebebe, inset -20px -20px 60px #ffffff',
    )
    expect(neumorphismParts({ ...opts, shape: 'concave' }).background).toBe('linear-gradient(145deg, #cacaca, #f0f0f0)')
    expect(neumorphismParts({ ...opts, shape: 'convex' }).background).toBe('linear-gradient(145deg, #f0f0f0, #cacaca)')
    expect(neumorphismCss(opts)).toContain('width: 200px;\nheight: 200px;\nborder-radius: 50px;')
    expect(() => neumorphismCss({ ...opts, color: 'red' })).toThrow()
  })

  it('builds neo-brutal cards and buttons', () => {
    const card = brutalCss({
      target: 'card',
      border: 3,
      offsetX: 6,
      offsetY: 6,
      radius: 0,
      background: '#fff',
      text: '#000',
      ink: '#111',
    })
    expect(card).toContain('border: 3px solid #111;')
    expect(card).toContain('box-shadow: 6px 6px 0 0 #111;')
    expect(card).not.toContain(':hover')
    const btn = brutalCss({
      target: 'button',
      border: 2,
      offsetX: 4,
      offsetY: 4,
      radius: 4,
      background: '#ff0',
      text: '#000',
      ink: '#000',
    })
    expect(btn.startsWith('.button {')).toBe(true)
    expect(btn).toContain('.button:hover {\n  transform: translate(-2px, -2px);\n  box-shadow: 6px 6px 0 0 #000;')
    expect(btn).toContain('.button:active {\n  transform: translate(4px, 4px);\n  box-shadow: 0 0 0 0 #000;')
  })

  it('generates button CSS with hover, active, and focus states', () => {
    const base = {
      color: '#1c5e41',
      text: '#ffffff',
      padX: 20,
      padY: 10,
      radius: 8,
      fontSize: 16,
      fontWeight: 600,
    }
    const solid = buttonCss({ ...base, variant: 'solid' }, '.cta')
    expect(solid).toContain('.cta {')
    expect(solid).toContain('padding: 10px 20px;')
    expect(solid).toContain('background: #1c5e41;')
    expect(solid).toContain(`.cta:hover {\n  background: ${tint('#1c5e41', -0.12)};`)
    expect(solid).toContain('.cta:focus-visible {')
    expect(buttonCss({ ...base, variant: 'outline' })).toContain('border: 2px solid #1c5e41;')
    expect(buttonCss({ ...base, variant: 'ghost' })).toContain('background: transparent;')
    expect(buttonCss({ ...base, variant: 'soft' })).toContain(`background: ${tint('#1c5e41', 0.85)};`)
    expect(buttonCss({ ...base, variant: 'brutal' })).toContain('box-shadow: 4px 4px 0 0 #111;')
  })

  it('encodes feTurbulence grain as a data URI', () => {
    const opts = { baseFrequency: 0.65, octaves: 3, opacity: 0.4, background: '#eeeeee' }
    const uri = noiseDataUri(opts)
    expect(uri.startsWith('data:image/svg+xml,%3Csvg')).toBe(true)
    expect(uri).toContain("baseFrequency='0.65'")
    expect(uri).toContain("numOctaves='3'")
    expect(uri).toContain("filter='url(%23n)'")
    expect(uri).not.toMatch(/[<>#"]/)
    expect(noiseCss(opts)).toBe(
      `background-color: #eeeeee;\nbackground-image: url("${uri}");\nbackground-size: 240px 240px;`,
    )
  })
})
