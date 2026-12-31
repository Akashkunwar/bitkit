import { describe, expect, it } from 'vitest'
import { drawingPolicy } from '../lib/diagram/engine'
import { drawingToSvg, pngScale } from '../lib/diagram/drawingFile'
import { asksForMore, sealCss, sealDrawing } from '../lib/diagram/sealDrawing'

const EVIL = 'https://evil.example.com'

function seal(inside: string): string {
  const doc = new DOMParser().parseFromString(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${inside}</svg>`,
    'text/html',
  )
  const svg = doc.querySelector('svg')!
  sealDrawing(svg)
  return svg.outerHTML
}

describe('a drawing that contacts nobody', () => {
  it.each([
    `<image href="${EVIL}/a.png"></image>`,
    `<image xlink:href="//evil.example.com/a.png"></image>`,
    `<use href="${EVIL}/a.svg#x"></use>`,
    `<foreignObject><div><img src="${EVIL}/a.png"></div></foreignObject>`,
    `<foreignObject><div style="background:url(${EVIL}/a.png)">x</div></foreignObject>`,
    `<foreignObject><link rel="stylesheet" href="${EVIL}/a.css"><iframe src="${EVIL}"></iframe></foreignObject>`,
    `<foreignObject><video poster="${EVIL}/a.png"></video><table background="${EVIL}/a.png"></table></foreignObject>`,
    `<style>@import url("${EVIL}/a.css"); .a{fill:red}</style>`,
    `<style>@import "${EVIL}/a.css";</style>`,
    `<style>.a{fill:url(${EVIL}/a.svg#g)}</style>`,
    `<style>@font-face{font-family:x;src:url(${EVIL}/a.woff)}</style>`,
    `<style>.a{background:image-set("${EVIL}/a.png" 1x)}</style>`,
    `<style>.a{background:\\75\\72\\6c(${EVIL}/a.png)}</style>`,
    `<style>.a{--x:url(${EVIL}/a.png);background:var(--x)}</style>`,
    `<rect fill="url(${EVIL}/a.svg#g)"></rect>`,
    `<rect style="cursor:url(${EVIL}/a.cur),auto;fill:red"></rect>`,
    `<image href="#a"><set attributeName="href" to="${EVIL}/a.png"></set></image>`,
    `<filter><feImage href="${EVIL}/a.png"></feImage></filter>`,
    `<script href="${EVIL}/a.js"></script>`,
  ])('drops %s', (inside) => {
    expect(seal(inside)).not.toMatch(/evil/)
  })

  it('keeps what a normal drawing is made of', () => {
    const inside =
      '<style>#d .node rect{fill:#ececff;stroke:#9370db}#d:not(.x) .edge{marker-end:url(#arrow)}@keyframes dash{to{stroke-dashoffset:0}}</style>' +
      '<g transform="translate(4, 5) rotate(45)"><path d="M0,0L5,5" marker-end="url(#arrow)" style="fill:none;stroke:rgb(1, 2, 3)"></path></g>' +
      '<image href="data:image/png;base64,AAAA"></image>' +
      '<a href="https://example.com/page"><text>more</text></a>' +
      '<foreignObject><div style="display: table-cell; line-height: 1.5"><span class="nodeLabel"><p>Hello <b>you</b></p></span></div></foreignObject>'
    const sealed = seal(inside)
    for (const part of [
      '#d:not(.x) .edge{marker-end:url(#arrow)}',
      '@keyframes dash{to{stroke-dashoffset:0}}',
      'marker-end="url(#arrow)"',
      'translate(4, 5) rotate(45)',
      'data:image/png;base64,AAAA',
      'href="https://example.com/page"',
      'display: table-cell; line-height: 1.5',
      '<b>you</b>',
    ])
      expect(sealed).toContain(part)
  })

  it('lets no link run code', () => {
    expect(seal('<a href="javascript:alert(1)"><text>x</text></a><g onclick="alert(1)"></g>')).not.toMatch(/alert/)
  })

  it('takes out only the declaration that loads something', () => {
    expect(sealCss(`.a{fill:red;background:url(${EVIL}/a);stroke:blue}`)).toBe('.a{fill:red;stroke:blue}')
    expect(sealCss(`fill:red;background:url("${EVIL}/a")`)).toBe('fill:red;')
    expect(sealCss('fill:url( "#a" );mask:url(#b)')).toBe('fill:url( "#a" );mask:url(#b)')
    expect(sealCss('@media print{.a{fill:red}}')).toBe('@media print{.a{fill:red}}')
  })

  it('draws under a policy that names only the app itself', () => {
    const policy = drawingPolicy('https://app.example')
    expect(policy).toContain("default-src 'none'")
    expect(policy.match(/https?:[^ ;]+/g)).toEqual(['https://app.example'])
    expect(policy).not.toMatch(/connect-src|unsafe-eval|script-src[^;]*unsafe|\*/)
  })
})

describe('telling the visitor what was left out', () => {
  it.each([
    'flowchart TD\n A["<img src=x>"]',
    'flowchart TD\n A@{ img: "https://a.example/x.png" }',
    'flowchart TD\n A@{ img: //a.example/x.png }',
    '%%{init: {"themeCSS": ".a{}"}}%%\npie',
    'classDiagram\n style A fill:url(https://a.example)',
    'flowchart TD\n A["`![x](https://a.example/x.png)`"]',
  ])('speaks up for %s', (code) => expect(asksForMore(code)).toBe(true))

  it.each([
    'flowchart TD\n A[Image] --> B[Style guide]',
    'flowchart TD\n A@{ img: "data:image/png;base64,AA" }',
    'flowchart TD\n click A "https://a.example"',
    'pie title Images\n "img" : 4',
  ])('stays quiet for %s', (code) => expect(asksForMore(code)).toBe(false))
})

describe('saving a drawing', () => {
  it('gives the file a size of its own and a white sheet', () => {
    const saved = drawingToSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100%" style="max-width: 9px" viewBox="-8 -8 300.2 120"/>',
    )
    expect(saved).toContain('width="301"')
    expect(saved).toContain('height="120"')
    expect(saved).toContain('background: #ffffff')
    expect(saved).not.toContain('max-width')
  })

  it('makes a huge drawing smaller instead of failing', () => {
    expect(pngScale(300, 200)).toBe(2)
    expect(pngScale(20_000, 100) * 20_000).toBeLessThanOrEqual(8192)
    const scale = pngScale(9000, 9000)
    expect((9000 * scale) ** 2).toBeLessThanOrEqual(40_000_001)
  })
})
