import { describe, expect, it } from 'vitest'
import { blocksToText, type DocBlock } from '../lib/docBlocks'
import { decodeHeader, readEml } from '../lib/eml'
import { readEpub } from '../lib/epubBlocks'
import { readOdt } from '../lib/odf'
import { fileToBlocks } from '../lib/office'
import { zipStore } from '../lib/zip'

const text = (value: string) => new TextEncoder().encode(value)
const pack = (files: Record<string, string | Uint8Array>) =>
  zipStore(Object.entries(files).map(([name, data]) => ({ name, data: typeof data === 'string' ? text(data) : data })))
const PNG64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=='
const PNG = Uint8Array.from(atob(PNG64), (ch) => ch.charCodeAt(0))
const kinds = (blocks: DocBlock[]) => blocks.map((block) => block.kind)

describe('OpenDocument text', () => {
  const NS =
    'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink"'
  const odt = (body: string, more: Record<string, string | Uint8Array> = {}) =>
    pack({
      'content.xml': `<office:document-content ${NS}><office:automatic-styles>
        <style:style style:name="T1" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>
        <style:style style:name="P2" style:family="paragraph"><style:paragraph-properties fo:break-before="page"/></style:style>
        <text:list-style style:name="L1"><text:list-level-style-number text:level="1" style:num-format="1" style:num-suffix="."/><text:list-level-style-bullet text:level="2" text:bullet-char="•"/></text:list-style>
      </office:automatic-styles><office:body><office:text>${body}</office:text></office:body></office:document-content>`,
      ...more,
    })

  it('reads headings, emphasis, lists, tables, pictures, links and notes', async () => {
    const { blocks, lost } = await readOdt(
      odt(
        `<text:tracked-changes><text:p>Old words</text:p></text:tracked-changes>
        <text:h text:outline-level="2">Plan</text:h>
        <text:p>One<text:s text:c="2"/><text:span text:style-name="T1">bold</text:span><text:line-break/><text:a xlink:href="https://example.com/">link</text:a><text:note><text:note-citation>1</text:note-citation><text:note-body><text:p>Below</text:p></text:note-body></text:note></text:p>
        <text:list text:style-name="L1"><text:list-item><text:p>first</text:p><text:list><text:list-item><text:p>inner</text:p></text:list-item></text:list></text:list-item><text:list-item><text:p>second</text:p></text:list-item></text:list>
        <text:p text:style-name="P2"><draw:frame svg:width="2.54cm" svg:height="1.27cm"><draw:image xlink:href="Pictures/a.png"/><svg:desc>Dot</svg:desc></draw:frame></text:p>
        <table:table><table:table-header-rows><table:table-row><table:table-cell><text:p>A</text:p></table:table-cell><table:table-cell table:number-columns-repeated="2"><text:p>B</text:p></table:table-cell></table:table-row></table:table-header-rows><table:table-row><table:table-cell><text:p>1</text:p></table:table-cell></table:table-row></table:table>`,
        { 'Pictures/a.png': PNG },
      ),
    )
    expect(kinds(blocks)).toEqual(['h', 'p', 'li', 'li', 'li', 'break', 'image', 'table', 'h', 'p'])
    expect(blocks[1]).toMatchObject({
      runs: [
        { text: 'One  ' },
        { text: 'bold', bold: true },
        { text: '\n' },
        { text: 'link', href: 'https://example.com/' },
        { text: '[1]' },
      ],
    })
    expect(blocks.flatMap((block) => (block.kind === 'li' ? [`${block.depth}${block.marker}`] : []))).toEqual([
      '01.',
      '1•',
      '02.',
    ])
    const image = blocks[6]
    expect(image.kind === 'image' && [image.alt, Math.round(image.width), Math.round(image.height)]).toEqual([
      'Dot',
      96,
      48,
    ])
    expect(blocks[7]).toMatchObject({
      rows: [
        ['A', 'B', 'B'],
        ['1', '', ''],
      ],
      header: true,
    })
    expect(blocksToText(blocks)).not.toContain('Old words')
    expect(lost).toEqual({})
  })

  it('says when a file is locked', async () => {
    const locked = odt('', { 'META-INF/manifest.xml': '<m:manifest xmlns:m="x"><m:encryption-data/></m:manifest>' })
    await expect(readOdt(locked)).rejects.toThrow(/locked with a password/)
  })
})

describe('e-mail', () => {
  it('reads names in any script', () => {
    expect(decodeHeader('=?UTF-8?B?4KSo4KSu4KS4?= =?UTF-8?B?4KWN4KSk4KWH?= <a@b.c>')).toBe('नमस्ते <a@b.c>')
    expect(decodeHeader('=?iso-8859-1?Q?Caf=E9_bar?=')).toBe('Café bar')
  })

  const LINES = [
    'From: =?UTF-8?Q?Asha_R=C4=81o?= <asha@example.com>',
    'To: team@example.com',
    'Subject: Plan for',
    ' Monday',
    'Date: Mon, 1 Jan 2024 10:00:00 +0530',
    'Content-Type: multipart/mixed; boundary="out er"',
    '',
    'ignored',
    '--out er',
    'Content-Type: multipart/related; boundary=in',
    '',
    '--in',
    'Content-Type: multipart/alternative; boundary=alt',
    '',
    '--alt',
    'Content-Type: text/plain; charset=utf-8',
    '',
    'Plain twin',
    '--alt',
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    '<p>Caf=C3=A9 =',
    'time</p><img src=3D"cid:dot@x" width=3D"40"><img src=3D"https://t.example/p.gif" width=3D"1" height=3D"1"><script>bad()</script>',
    '--alt--',
    '--in',
    'Content-Type: image/png; name="dot.png"',
    'Content-ID: <dot@x>',
    'Content-Transfer-Encoding: base64',
    '',
    PNG64,
    '--in--',
    '--out er',
    'Content-Type: application/pdf',
    "Content-Disposition: attachment; filename*=UTF-8''%E0%A4%AC%E0%A4%BF%E0%A4%B2.pdf",
    'Content-Transfer-Encoding: base64',
    '',
    'JVBERg==',
    '--out er--',
  ]

  it('takes the best form of the message, its pictures and the names of what is attached', () => {
    const { blocks, lost } = readEml(text(LINES.join('\r\n')))
    expect(kinds(blocks)).toEqual(['h', 'table', 'p', 'image', 'h', 'li'])
    const all = blocksToText(blocks)
    expect(all).toContain('Plan for Monday')
    expect(all).toContain('From\tAsha Rāo <asha@example.com>')
    expect(all).toContain('Café time')
    expect(all).not.toMatch(/Plain twin|bad\(\)|ignored/)
    expect(all).toContain('बिल.pdf (4 B)')
    expect(lost).toEqual({ attachments: 1 })
  })

  it('joins the lines of a message that says it broke them itself', () => {
    const mail =
      'From: a@example.org\nContent-Type: text/plain; format=flowed\n\nOne long \nline.\nNext.\n\n> said \n> before\nreply\n-- \nAsha\n'
    const { blocks } = readEml(text(mail))
    expect(blocksToText(blocks)).toContain('One long line.\nNext.')
    expect(blocksToText(blocks)).toContain('> said before\nreply\n--\nAsha')
  })

  it('keeps the lines of a plain message and refuses what is no message', () => {
    const { blocks } = readEml(text('Subject: Hi\n\nline one\nline two https://example.com/x.\n\nBye'))
    expect(blocks[1]).toEqual({
      kind: 'p',
      runs: [
        { text: 'line one\nline two ' },
        { text: 'https://example.com/x', href: 'https://example.com/x' },
        { text: '.' },
      ],
    })
    expect(() => readEml(text('Just some words\n\nand more'))).toThrow(/does not look like a saved e-mail/)
  })
})

describe('EPUB', () => {
  const book = (more: Record<string, string | Uint8Array> = {}) =>
    pack({
      mimetype: 'application/epub+zip',
      'META-INF/container.xml': '<container><rootfiles><rootfile full-path="OEBPS/a.opf"/></rootfiles></container>',
      'OEBPS/a.opf':
        '<package xmlns="http://www.idpf.org/2007/opf"><manifest><item id="a" href="t/one.xhtml"/><item id="b" href="t/two.xhtml"/></manifest><spine><itemref idref="b"/><itemref idref="a"/></spine></package>',
      'OEBPS/t/one.xhtml':
        '<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Last</h1><p>End.</p><script>bad()</script></body></html>',
      'OEBPS/t/two.xhtml':
        '<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>First</h1><p>It <b>was</b> late.</p><hr/><p><img src="../i/dot.png" alt="Dot"/></p><p><img src="../i/gone.png"/></p></body></html>',
      'OEBPS/i/dot.png': PNG,
      ...more,
    })

  it('puts the parts in reading order, each on a page of its own, with pictures', async () => {
    const { blocks, lost } = await readEpub(book())
    expect(kinds(blocks)).toEqual(['h', 'p', 'image', 'break', 'h', 'p'])
    expect(blocks[0]).toMatchObject({ runs: [{ text: 'First' }] })
    expect(blocksToText(blocks)).not.toContain('bad()')
    expect(lost).toEqual({ pictures: 1 })
  })

  it('explains copy protection', async () => {
    const locked = book({
      'META-INF/encryption.xml':
        '<encryption><EncryptedData><EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/></EncryptedData></encryption>',
    })
    await expect(readEpub(locked)).rejects.toThrow(/copy protection/)
  })
})

describe('plain text', () => {
  const read = async (value: string) => {
    const bytes = text(value)
    const file = {
      name: 'a.txt',
      type: '',
      size: bytes.length,
      arrayBuffer: async () => bytes.slice().buffer,
      slice: () => file,
    }
    return (await fileToBlocks(file as unknown as File)).blocks
  }
  it('keeps the lines of an address and joins the ones a mail program broke', async () => {
    expect(await read('12 Hill Road\nMumbai\n400050')).toEqual([
      { kind: 'p', runs: [{ text: '12 Hill Road\nMumbai\n400050' }] },
    ])
    const long = 'word '.repeat(13).trim()
    expect(await read(`${long}\n${long}\nend`)).toEqual([{ kind: 'p', runs: [{ text: `${long} ${long} end` }] }])
  })
})

describe('words added to a document', () => {
  const mail = (body: string) => {
    const bytes = text(`From: a@example.com\nSubject: Hi\n\n${body}`)
    return {
      name: 'a.eml',
      type: '',
      size: bytes.length,
      arrayBuffer: async () => bytes.slice().buffer,
    } as unknown as File
  }

  it('are in Hindi only where the document is, so an English one keeps the small PDF', async () => {
    expect(blocksToText((await fileToBlocks(mail('Hello there'), 'hi')).blocks)).not.toMatch(/[\u0900-\u097f]/)
    expect(blocksToText((await fileToBlocks(mail('नमस्ते'), 'hi')).blocks)).toMatch(/विषय|से|भेज/)
    expect(blocksToText((await fileToBlocks(mail('नमस्ते'), 'en')).blocks)).toContain('From')
  })
})
