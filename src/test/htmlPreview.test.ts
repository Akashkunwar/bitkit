import { describe, expect, it } from 'vitest'
import { htmlPreview, PREVIEW_SANDBOX } from '../lib/htmlPreview'

/** Pasting an email into the HTML preview loaded its pictures and told the sender (TECH-057). */

const read = (page: string) => new DOMParser().parseFromString(page, 'text/html')

describe('the HTML preview', () => {
  it('puts a policy that blocks other sites before anything that could load', () => {
    for (const html of [
      '<img src="https://far.test/a.png">',
      '<!-- note --><!DOCTYPE html><html><head><link rel="stylesheet" href="https://far.test/a.css"></head></html>',
      '<head><meta http-equiv="Content-Security-Policy" content="img-src *"><style>@import "https://far.test/a.css"</style>',
    ]) {
      const { page } = htmlPreview(html)
      const first = read(page).head.firstElementChild!
      expect(first.getAttribute('http-equiv')).toBe('Content-Security-Policy')
      expect(first.getAttribute('content')).toContain("default-src 'none'")
      expect(first.getAttribute('content')).not.toMatch(/https?:/)
    }
    expect(PREVIEW_SANDBOX).not.toMatch(/allow-(?:scripts|same-origin|forms|top)/)
  })

  it('opens the door to pictures, styles and fonts only when asked', () => {
    const { page } = htmlPreview('<img src="https://far.test/a.png">', { remote: true })
    const policy = read(page).head.firstElementChild!.getAttribute('content')!
    expect(policy).toMatch(/img-src [^;]*https:/)
    expect(policy).toMatch(/default-src 'none'/)
    expect(policy).toMatch(/media-src data: blob:;/)
  })

  it.each([
    ['a picture', '<img src="https://a.test/x.png">'],
    ['a responsive picture', '<img srcset="data.png 1x, https://a.test/x.png 2x">'],
    ['no protocol', '<img src="//a.test/x.png">'],
    ['a stylesheet', '<link rel="stylesheet" href="https://a.test/x.css">'],
    ['an import', '<style>@import url(//a.test/x.css);</style>'],
    ['a table background', '<table background="https://a.test/x.png"><tr><td>x</td></tr></table>'],
    ['an inline style', '<p style="background:url(&quot;//a.test/x.png&quot;)">x</p>'],
    ['image-set', '<style>p{background:image-set("https://a.test/x.png" 1x)}</style>'],
    ['a video poster', '<video poster="https://a.test/x.png" src="https://b.test/x.mp4"></video>'],
    ['a drawing', '<svg><image xlink:href="https://a.test/x.png"/></svg>'],
    ['a base address', '<base href="https://a.test/mail/"><img src="x.png">'],
    ['a template', '<div><template shadowrootmode="open"><img src="https://a.test/x.png"></template></div>'],
    ['a filter in a drawing', '<svg><rect mask="url(https://a.test/x.svg#m)"/></svg>'],
    ['a moving drawing', '<svg><image><set attributeName="href" to="https://a.test/x.png"/></image></svg>'],
    ['an address in CSS codes', '<style>p{background:url(\\68ttps://a.test/x.png)}</style>'],
  ])('names the site behind %s', (_name, html) => {
    expect(htmlPreview(html).hosts).toEqual(['a.test'])
  })

  it('names nobody when nothing would be loaded', () => {
    const html =
      '<!-- <img src="https://a.test/x"> --><a href="https://a.test/">link</a><img src="logo.png">' +
      '<img src="data:image/gif;base64,AA=="><svg xmlns="http://www.w3.org/2000/svg"><use href="#x"/></svg>' +
      '<iframe src="https://a.test/"></iframe><script src="https://a.test/x.js"></script>'
    const { page, hosts } = htmlPreview(html)
    expect(hosts).toEqual([])
    expect(read(page).querySelector('iframe, script')!.hasAttribute('src')).toBe(false)
  })

  it('takes out what a policy does not stop', () => {
    const { page } = htmlPreview(
      '<link rel="preconnect" href="https://a.test"><link rel="dns-prefetch" href="//b.test">' +
        '<meta http-equiv="Refresh" content="0;url=https://c.test"><meta name="referrer" content="unsafe-url">' +
        '<template><link rel=preconnect href="https://d.test"></template><a href="#x" ping="https://e.test">x</a>',
    )
    expect(page).not.toMatch(/[a-e]\.test|unsafe-url/)
    expect(page).toContain('x-dns-prefetch-control')
  })

  it('leaves a style sheet only its style', () => {
    const { page } = htmlPreview(
      '<link rel="stylesheet preconnect" href="https://a.test/a.css"><link rel="Alternate StyleSheet" href="b.css">' +
        '<meta http-equiv="content-security-policy" content="img-src \'none\'">',
      { remote: true },
    )
    const doc = read(page)
    expect([...doc.querySelectorAll('link')].map((link) => link.rel)).toEqual(['stylesheet', 'alternate stylesheet'])
    // A second policy would go on blocking what was just allowed.
    expect(doc.querySelectorAll('[http-equiv="Content-Security-Policy" i]')).toHaveLength(1)
  })

  it('finds xlink:href as a browser keeps it, in a namespace', () => {
    const { page, hosts } = htmlPreview(
      '<base href="https://a.test/d/"><svg><image xlink:href="x.png"/><a xlink:href="https://b.test/">x</a></svg>',
    )
    expect(hosts).toEqual(['a.test'])
    expect(page).toContain('xlink:href="https://a.test/d/x.png"')
  })

  it('opens links in a new tab and keeps links inside the page', () => {
    const { page } = htmlPreview(
      '<base href="https://a.test/dir/" target="_top"><a href="#part">in</a><a href="b.html" target="_self">out</a>' +
        '<a href="javascript:alert(1)">bad</a><a href="mailto:x@example.com">mail</a>',
    )
    const [inside, out, bad, mail] = read(page).querySelectorAll('a')
    expect([inside.getAttribute('href'), inside.target]).toEqual(['#part', ''])
    expect([out.getAttribute('href'), out.target, out.rel]).toEqual([
      'https://a.test/dir/b.html',
      '_blank',
      'noopener noreferrer',
    ])
    expect(bad.hasAttribute('href')).toBe(false)
    expect(mail.target).toBe('_blank')
    expect(read(page).querySelectorAll('base')).toHaveLength(1)
  })

  it('leaves the page itself as it was', () => {
    const { page } = htmlPreview(
      '<!doctype html><html lang="hi"><head><title>नमस्ते</title><style>p > b { color: red }</style></head>' +
        '<body class="x" style="margin: 0"><p>एक &lt;b&gt;</p><pre>\n\nsecond line</pre></body></html>',
    )
    expect(page).toMatch(/^<!doctype html>/i)
    const doc = read(page)
    expect(doc.documentElement.lang).toBe('hi')
    expect(doc.body.className).toBe('x')
    expect(doc.querySelector('style')!.textContent).toBe('p > b { color: red }')
    expect(doc.querySelector('p')!.textContent).toBe('एक <b>')
    expect(doc.querySelector('pre')!.textContent).toBe('\nsecond line')
    // Without a doctype a page is meant to follow the old rules.
    expect(htmlPreview('<p>x</p>').page).toMatch(/^<html>/)
  })

  it('survives broken and empty input', () => {
    for (const html of [
      '',
      '<',
      '<img src="https://">',
      '<a href="http://[">x</a>',
      '\0<p',
      '<frameset><frame src=x>',
    ]) {
      expect(htmlPreview(html).hosts).toEqual([])
    }
  })
})
