import { File as NodeFile } from 'node:buffer'
import { describe, expect, it } from 'vitest'
import type { DocBlock } from '../lib/docBlocks'
import { epubChapters, resolvePath } from '../lib/epubText'
import {
  blockParts,
  findPlace,
  keepPlace,
  readBook,
  textParts,
  type Book,
  type ReadingPlace,
} from '../lib/readAloudFile'
import { zipDeflate } from '../lib/zip'

/** jsdom's own File cannot be read as bytes. */
const File = NodeFile as unknown as typeof globalThis.File

const bytes = (text: string) => new TextEncoder().encode(text)
const page = (body: string) =>
  `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Not read</title><style>p{}</style></head><body>${body}</body></html>`

const CONTAINER =
  '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>'
const opf = (items: string, spine: string, toc = '') =>
  `<package xmlns="http://www.idpf.org/2007/opf"><manifest>${items}</manifest><spine${toc}>${spine}</spine></package>`

const epub = (files: Record<string, string>) =>
  zipDeflate(Object.entries(files).map(([name, text]) => ({ name, data: bytes(text) })))

describe('an EPUB book', () => {
  it('gives the chapters of the table of contents, in reading order', async () => {
    const book = await epub({
      'META-INF/container.xml': CONTAINER,
      'OEBPS/book.opf': opf(
        `<item id="n" href="nav.xhtml" properties="nav"/><item id="b" href="text/two%20b.xhtml"/>
         <item id="a" href="text/one.xhtml"/><item id="c" href="text/three.xhtml"/><item id="ads" href="ads.xhtml"/>`,
        '<itemref idref="a"/><itemref idref="b"/><itemref idref="c"/><itemref idref="ads" linear="no"/>',
      ),
      'OEBPS/nav.xhtml': page(
        `<nav epub:type="landmarks"><a href="text/one.xhtml">Start</a></nav>
         <nav epub:type="toc"><ol><li><a href="text/one.xhtml">First</a></li>
         <li><a href="text/two%20b.xhtml">Second</a></li></ol></nav>`,
      ),
      'OEBPS/text/one.xhtml': page(
        `<h1>First</h1><p>Hello <b>there</b><sup><a epub:type="noteref" href="#n1">1</a></sup>.<br/>Next line.</p>
         <span epub:type="pagebreak">12</span><div>In a box<p>Inside.</p></div>`,
      ),
      'OEBPS/text/two b.xhtml': page('<p>The second.</p>'),
      'OEBPS/text/three.xhtml': page('<p>Still the second.</p>'),
      'OEBPS/ads.xhtml': page('<p>Buy more.</p>'),
    })
    expect(await epubChapters(book)).toEqual([
      { title: 'First', text: 'First\n\nHello there. Next line.\n\nIn a box\n\nInside.' },
      { title: 'Second', text: 'The second.\n\nStill the second.' },
    ])
  })

  it('cuts one file into the chapters that an older table of contents points to', async () => {
    const book = await epub({
      'META-INF/container.xml': CONTAINER,
      'OEBPS/book.opf': opf(
        '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="a" href="all.html"/>',
        '<itemref idref="a"/>',
        ' toc="ncx"',
      ),
      'OEBPS/toc.ncx': `<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap>
        <navPoint><navLabel><text>One</text></navLabel><content src="all.html#c1"/></navPoint>
        <navPoint><navLabel><text>Two</text></navLabel><content src="all.html#c2"/></navPoint></navMap></ncx>`,
      // Not valid XML: an unknown entity and a tag that is never closed.
      'OEBPS/all.html': page('<p>Preface&nbsp;here<h2 id="c1">I</h2><p>Alpha<hr><a name="c2"></a><h2>II</h2><p>Beta'),
    })
    expect(await epubChapters(book)).toEqual([
      { title: '', text: 'Preface here' },
      { title: 'One', text: 'I\n\nAlpha' },
      { title: 'Two', text: 'II\n\nBeta' },
    ])
  })

  it('says so when a book is locked, but not for scrambled fonts', async () => {
    const files = {
      'META-INF/container.xml': CONTAINER,
      'OEBPS/book.opf': opf('<item id="a" href="a.xhtml"/>', '<itemref idref="a"/>'),
      'OEBPS/a.xhtml': page('<p>Words.</p>'),
    }
    const lock = (method: string) =>
      `<encryption xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="${method}"/></enc:EncryptedData></encryption>`
    const read = async (method: string) =>
      readBook(new File([(await epub({ ...files, 'META-INF/encryption.xml': lock(method) })) as BlobPart], 'a.epub'))
    await expect(read('http://www.w3.org/2001/04/xmlenc#aes128-cbc')).rejects.toMatchObject({ code: 'locked' })
    expect((await read('http://www.idpf.org/2008/embedding')).parts[0].text).toBe('Words.')
  })

  it('finds files beside and above the one that names them', () => {
    expect(resolvePath('OEBPS/nav/toc.xhtml', '../text/a%20b.xhtml#x')).toBe('OEBPS/text/a b.xhtml')
    expect(resolvePath('book.opf', './100%.html')).toBe('100%.html')
  })
})

describe('a document', () => {
  const p = (text: string): DocBlock => ({ kind: 'p', runs: [{ text }] })
  const h = (level: 1 | 2 | 3, text: string): DocBlock => ({ kind: 'h', level, runs: [{ text }] })

  it('is cut at the headings it uses more than once', () => {
    const parts = blockParts([h(1, 'Title'), p('Intro'), h(2, 'A'), p('a'), h(3, 'A1'), p('a1'), h(2, 'B'), p('b')])
    expect(parts.map((part) => part.title)).toEqual(['Title', 'A', 'B'])
    expect(parts[1].text).toBe('A\n\na\n\nA1\n\na1')
  })

  it('reads a table row by row', () => {
    const [part] = blockParts([
      {
        kind: 'table',
        header: true,
        rows: [
          ['Name', 'Age'],
          ['Asha', ''],
        ],
      },
    ])
    expect(part.text).toBe('Name, Age\n\nAsha')
  })

  it('finds chapters in plain text, but not in its table of contents', () => {
    const text = 'My book\n\nChapter 1\nChapter 2\n\nChapter 1\n\nHello.\n\nChapter 2: The end\n\nBye.'
    expect(textParts(text).map((part) => part.title)).toEqual(['', 'Chapter 1', 'Chapter 2: The end'])
    expect(textParts('अध्याय १\n\nनमस्ते\n\nअध्याय २\n\nफिर')).toHaveLength(2)
  })

  it('cuts a very long text into parts and loses nothing', () => {
    const text = Array.from({ length: 3000 }, (_, i) => `Sentence number ${i}.`).join('\n\n')
    const parts = textParts(text)
    expect(parts.length).toBeGreaterThan(2)
    expect(parts.map((part) => part.text).join('\n\n')).toBe(text)
    const solid = '好'.repeat(50_000)
    expect(
      textParts(solid)
        .map((part) => part.text)
        .join(''),
    ).toBe(solid)
  })
})

describe('opening a file', () => {
  it('knows the same file under another name', async () => {
    const a = await readBook(new File(['Hello.'], 'a.txt'))
    const b = await readBook(new File(['Hello.'], 'b.txt'))
    expect(a.id).toBe(b.id)
    expect(a.parts).toEqual([{ title: '', text: 'Hello.' }])
  })

  it('says what is wrong with files it cannot use', async () => {
    await expect(readBook(new File([], 'a.txt'))).rejects.toMatchObject({ code: 'empty' })
    await expect(readBook(new File(['  \n '], 'a.txt'))).rejects.toMatchObject({ code: 'empty' })
    await expect(readBook(new File(['not a zip'], 'a.epub'))).rejects.toMatchObject({ code: 'unreadable' })
    await expect(readBook(new File(['x'], 'a.xyz'))).rejects.toMatchObject({ code: 'kind' })
  })
})

describe('the place where reading stopped', () => {
  const book: Book = {
    id: 'x',
    name: 'x',
    kind: 'chapters',
    parts: ['one', 'two'].map((text) => ({ title: '', text })),
  }
  const place = (id: string, part: number, at: number): ReadingPlace => ({ id, part, at, saved: 1 })

  it('is found again, one for each file, and the oldest go', () => {
    let list: ReadingPlace[] = []
    for (let i = 0; i < 40; i += 1) list = keepPlace(list, place(`file${i}`, 0, i))
    list = keepPlace(keepPlace(list, place('x', 0, 1)), place('x', 1, 2))
    expect(list).toHaveLength(30)
    expect(findPlace(list, book)).toMatchObject({ part: 1, at: 2 })
  })

  it('is left out when it is the start or no longer there', () => {
    expect(findPlace([place('x', 0, 0)], book)).toBeNull()
    expect(findPlace([place('x', 5, 0)], book)).toBeNull()
    expect(findPlace([place('x', 1, 900)], book)).toMatchObject({ part: 1, at: 0 })
  })
})
