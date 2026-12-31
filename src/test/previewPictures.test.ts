import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanHtml, withoutFileNames } from '../lib/cleanHtml'
import { renderMarkdown } from '../lib/markdown'
import { blocksFromHtml } from '../lib/pdf'

/** Two ways a picture in a note could still cause a request after TECH-006. */

describe('an address with slashes missing', () => {
  // A browser reads "https:host/a.png" as a file name on an https page, and as an address anywhere else,
  // such as in a saved copy opened from disk.
  it.each(['https:far.test/a.png', 'http:far.test/a.png', 'https:/far.test/a.png', 'HTTPS:\\far.test/a.png'])(
    'is not mistaken for a file name: %s',
    (src) => {
      expect(cleanHtml(`<img src="${src}" alt="kept">`)).toBe('<img alt="kept">')
      expect(renderMarkdown(`![kept][r]\n\n[r]: ${src}`)).not.toMatch(/far\.test/)
    },
  )

  it.each(['a.png', 'images/a b.png', '../चित्र.png', '/a.png', 'data:image/gif;base64,AA=='])(
    'leaves a real file name or a picture inside the document: %s',
    (src) => expect(cleanHtml(`<img src="${src}">`)).toBe(`<img src="${src}">`),
  )
})

describe('a picture kept by its file name', () => {
  afterEach(() => vi.restoreAllMocks())

  it('is not put in the page, where the browser would ask our own site for it', () => {
    const html = '<p>Hi</p><img src="scan of passport.png" alt="Scan"><img src="data:image/gif;base64,AA==">'
    expect(withoutFileNames(html)).toBe('<p>Hi</p><img alt="Scan"><img src="data:image/gif;base64,AA==">')
  })

  it('is not fetched while a document is read into blocks', () => {
    const owners: Document[] = []
    const { set } = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML')!
    vi.spyOn(Element.prototype, 'innerHTML', 'set').mockImplementation(function (this: Element, value: string) {
      owners.push(this.ownerDocument)
      set!.call(this, value)
    })
    expect(blocksFromHtml('<h1>नमस्ते</h1><p>One <b>two</b><img src="a.png"></p><pre>x\n  y</pre>')).toEqual([
      { kind: 'h', level: 1, runs: [{ text: 'नमस्ते' }] },
      { kind: 'p', runs: [{ text: 'One ' }, { text: 'two', bold: true }] },
      { kind: 'pre', text: 'x\n  y' },
    ])
    expect(owners).not.toContain(document)
  })
})

describe('a link to a Hindi heading', () => {
  it('finds it by the words as written', () => {
    const html = decodeURI(renderMarkdown('[नीचे](#h-अंत-की-बात)\n\n## अंत की बात\n\n## अंत का बात'))
    expect(html).toContain('href="#h-अंत-की-बात"')
    expect(html).toContain('id="h-अंत-की-बात"')
    expect(html).toContain('id="h-अंत-का-बात"')
  })
})
