import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanHtml, cssLoadsNothing } from '../lib/cleanHtml'
import { renderMarkdown, sanitizeHtml } from '../lib/markdown'
import { fillFrame, followAnchor, frameShell, FRAME_SANDBOX, FRAME_STYLE_ID, offlinePolicy } from '../lib/safeFrame'

/**
 * A style block, a table background or a crafted inline style in a note or an
 * opened file made the browser contact another server, and could restyle the
 * whole app (TECH-006).
 */

const FAR = 'https://far.test/'

describe('cleaning HTML from a note or a file', () => {
  const loaders: [string, string][] = [
    // Text comes first: a style block at the very start is dropped with the page's head either way.
    ['a style block', `<p>kept</p><style>@import "${FAR}a.css"; .topbar { background: red }</style>`],
    ['a style block in an SVG', `<p>kept</p><svg><style>@import "${FAR}a.css";</style></svg>`],
    ['a table background', `<table background="${FAR}a.png"><tr><td>kept</td></tr></table>`],
    ['a cell background', `<table><tr><td background="${FAR}a.png">kept</td></tr></table>`],
    ['an inline background', `<p style="background: url(${FAR}a.png)">kept</p>`],
    ['an address without a protocol', `<p style="background-image: url(//far.test/a.png)">kept</p>`],
    ['image-set', `<p style="background-image: image-set('${FAR}a.png' 1x)">kept</p>`],
    ['an escaped url', `<p style="background-image: u\\72l(${FAR}a.png)">kept</p>`],
    ['a custom property', `<p style="--x: url(${FAR}a.png); background: var(--x)">kept</p>`],
    ['a cursor', `<p style="cursor: url(${FAR}a.cur), auto">kept</p>`],
    ['an image', `<img src="${FAR}a.png">kept`],
    ['an image with a broken-up address', `<img src="ht\ntps://far.test/a.png">kept`],
    ['an image with backslashes', `<img src="\\\\far.test\\a.png">kept`],
    [
      'a responsive image',
      `<img src="data:image/gif;base64,AA==" srcset="data:image/gif;base64,AA== 1x, ${FAR}a.png 2x">kept`,
    ],
    ['a picture source', `<picture><source srcset="${FAR}a.png"><img alt=""></picture>kept`],
    ['video', `<video src="${FAR}a.mp4" poster="${FAR}a.png"></video>kept`],
    ['a stylesheet link', `<link rel="stylesheet" href="${FAR}a.css">kept`],
    ['a refresh', `<meta http-equiv="refresh" content="0;url=${FAR}">kept`],
    ['a frame', `<iframe src="${FAR}"></iframe>kept`],
    ['a link that reports clicks', `<a href="#x" ping="${FAR}ping">kept</a>`],
  ]

  it.each(loaders)('removes the address in %s', (_name, html) => {
    for (const clean of [sanitizeHtml(html), renderMarkdown(html)]) {
      expect(clean).not.toMatch(/far\.test/)
      expect(clean).not.toMatch(/<style/i)
      expect(clean).toContain('kept')
    }
  })

  it('leaves the rest of the document alone', () => {
    const clean = cleanHtml(
      `<h1 id="h-one">One</h1><p style="color: red; text-align: center">Red</p>` +
        `<a href="${FAR}page" title="Go">link</a><img src="data:image/gif;base64,AA==" alt="dot" width="4">` +
        `<table border="1"><tr><td colspan="2" align="right" bgcolor="#eee">x</td></tr></table>`,
    )
    expect(clean).toContain('id="h-one"')
    expect(clean).toMatch(/color: red/)
    expect(clean).toMatch(/text-align: center/)
    expect(clean).toContain(`href="${FAR}page"`)
    expect(clean).toContain('src="data:image/gif;base64,AA=="')
    expect(clean).toContain('colspan="2"')
    expect(clean).toContain('bgcolor="#eee"')
  })

  it('does not let a document cover the page around it', () => {
    expect(cleanHtml('<p style="position: fixed; top: 0">x</p>')).not.toContain('fixed')
  })
})

describe('cssLoadsNothing', () => {
  it.each([
    'color: rgb(1 2 3)',
    'width: calc(100% - 2em)',
    'background: linear-gradient(red, blue)',
    'background-image: url("data:image/png;base64,AA==")',
    'background-image: url(data:image/png;base64,AA==)',
    'content: "\\9 "',
    'content: "url(https://far.test) is only text"',
  ])('allows %s', (css) => expect(cssLoadsNothing(css)).toBe(true))

  it.each([
    'background: url(https://far.test/a.png)',
    'background: URL("a.png")',
    'background: image-set("a.png" 1x)',
    'background: src("a.png")',
    'background: -webkit-image-set(url(a.png) 1x)',
    'background: u\\72l(a.png)',
    'background: url(/**/a.png)',
    'background: var(--x)',
    // Quotes inside quotes: read in one go, the middle address is live.
    `content: "x url('data:a" url(https://far.test/a.png) "b')"`,
    `background: url("data:x"), url(https://far.test/a.png)`,
    `content: "\\"" url(https://far.test/a.png) "\\""`,
    `content: "/*" url(https://far.test/a.png) "*/"`,
    'content: "unfinished url(https://far.test/a.png)',
  ])('refuses %s', (css) => expect(cssLoadsNothing(css)).toBe(false))

  it('trusts var() only when told every custom property was checked', () => {
    expect(cssLoadsNothing('color: var(--ink)', { vars: true })).toBe(true)
  })
})

describe('the preview frame', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('is told to contact nobody and to run nothing', () => {
    const policy = offlinePolicy()
    expect(policy).toContain("default-src 'none'")
    expect(policy).not.toMatch(/https?:|\*|script-src|'self'/)
    expect(offlinePolicy({ appFonts: true })).toContain("font-src data: 'self'")
    expect(FRAME_SANDBOX).not.toMatch(/allow-scripts|allow-forms|allow-top-navigation/)
    const shell = frameShell()
    // The policy only covers what comes after it.
    expect(shell.indexOf('Content-Security-Policy')).toBeLessThan(shell.indexOf('<style'))
    expect(shell).toContain('<base href="about:srcdoc" target="_blank">')
  })

  it('shows the document with its own styles and language', () => {
    const doc = new DOMParser().parseFromString(frameShell(), 'text/html')
    fillFrame(doc, '<a href="#h-one">Down</a><a href="https://far.test">Away</a>', '.x { color: red }', 'hi')
    expect(doc.documentElement.lang).toBe('hi')
    expect(doc.getElementById(FRAME_STYLE_ID)!.textContent).toContain('.x { color: red }')
    const [down, away] = doc.querySelectorAll('a')
    expect(down.target).toBe('_self')
    expect(away.target).toBe('')
  })

  it('follows a contents link inside the document', () => {
    document.body.innerHTML = '<a href="#h-caf%C3%A9"><b>Go</b></a><h2 id="h-café">Café</h2>'
    let shown = ''
    document.getElementById('h-café')!.scrollIntoView = function (this: HTMLElement) {
      shown = this.id
    }
    document.body.addEventListener('click', followAnchor)
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    document.querySelector('b')!.dispatchEvent(click)
    document.body.removeEventListener('click', followAnchor)
    expect(shown).toBe('h-café')
    expect(click.defaultPrevented).toBe(true)
  })

  it('is used by every tool that previews somebody else’s HTML', () => {
    const tool = (file: string) => readFileSync(path.resolve(__dirname, '../tools', file), 'utf8')
    for (const file of [
      'notes/NotesTool.tsx',
      'markdown/MarkdownTool.tsx',
      'textpdf/TextPdfTool.tsx',
      'mdkit/MdKitTool.tsx',
    ]) {
      expect(tool(file), file).toMatch(/<(HtmlFrame|PaperPreview)\b/)
      expect(tool(file), file).not.toContain('dangerouslySetInnerHTML')
    }
  })

  it('cleans what the Word converter made before it joins the page', () => {
    // layoutDocx is the only way to that converter, and gives its pages back unattached.
    const lib = path.resolve(__dirname, '../lib')
    const using = readdirSync(lib).filter(
      (file) => file.endsWith('.ts') && /import\('docx-preview'\)/.test(readFileSync(path.join(lib, file), 'utf8')),
    )
    expect(using).toEqual(['docxLayout.ts'])
    const source = readFileSync(path.join(lib, 'docxLayout.ts'), 'utf8')
    const attach = source.indexOf('return { css, body, sections }')
    expect(attach).toBeGreaterThan(0)
    expect(source).not.toContain('document.body')
    for (const step of ['cleanSheet(', 'stripExternalImages(body)', 'dropElementLoads(body)']) {
      const at = source.indexOf(step)
      expect(at, step).toBeGreaterThan(0)
      expect(at, step).toBeLessThan(attach)
    }
  })
})
