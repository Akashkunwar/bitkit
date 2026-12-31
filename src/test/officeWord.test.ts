import { describe, expect, it } from 'vitest'
import { blocksToHtml, blocksToMarkdown, blocksToText, countWords, plain, type DocBlock } from '../lib/docBlocks'
import { buildDocx } from '../lib/docx'
import { readWordFile } from '../lib/docxRead'
import { fileToBlocks } from '../lib/office'
import { zipStore } from '../lib/zip'

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const NS =
  `xmlns:w="${W}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
  'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" ' +
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:v="urn:schemas-microsoft-com:vml"'
const text = (value: string) => new TextEncoder().encode(value)
/** One red dot. */
const PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=='),
  (ch) => ch.charCodeAt(0),
)

const p = (inner: string, props = '') => `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${inner}</w:p>`
const r = (value: string) => `<w:r><w:t xml:space="preserve">${value}</w:t></w:r>`

function docx(body: string, more: Record<string, string | Uint8Array> = {}, relations = ''): Uint8Array {
  const files: Record<string, string | Uint8Array> = {
    'word/document.xml': `<?xml version="1.0"?><w:document ${NS}><w:body>${body}</w:body></w:document>`,
    'word/_rels/document.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relations}</Relationships>`,
    ...more,
  }
  return zipStore(
    Object.entries(files).map(([name, data]) => ({ name, data: typeof data === 'string' ? text(data) : data })),
  )
}
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const words = (blocks: DocBlock[]) => blocks.map((block) => ('runs' in block ? plain(block.runs) : block.kind))

describe('Word files', () => {
  it('keeps what stands in content controls, in every place they can be', async () => {
    const sdt = (inner: string) => `<w:sdt><w:sdtPr/><w:sdtContent>${inner}</w:sdtContent></w:sdt>`
    const { blocks } = await readWordFile(
      docx(
        sdt(p(r('A whole paragraph'))) +
          p(r('Dear ') + sdt(r('Asha')) + r(', welcome')) +
          `<w:tbl><w:tr><w:tc>${p(r('Name'))}</w:tc>${sdt(`<w:tc>${p(r('In a cell'))}</w:tc>`)}</w:tr>` +
          sdt(`<w:tr><w:tc>${p(r('In a'))}</w:tc><w:tc>${p(r('row'))}</w:tc></w:tr>`) +
          `</w:tbl>` +
          sdt(sdt(p(r('Two deep')))),
      ),
      'en',
    )
    const whole = blocksToText(blocks)
    for (const piece of ['A whole paragraph', 'Dear Asha, welcome', 'In a cell', 'In a\trow', 'Two deep']) {
      expect(whole).toContain(piece)
    }
  })

  it('writes the words of a text box once, though the file has them twice', async () => {
    const inside = `<w:txbxContent>${p(r('Boxed words'))}</w:txbxContent>`
    const { blocks } = await readWordFile(
      docx(
        p(
          r('Before') +
            `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:inline><a:graphic><a:graphicData><wps:wsp><wps:txbx>${inside}</wps:txbx></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing></mc:Choice>` +
            `<mc:Fallback><w:pict><v:shape><v:textbox>${inside}</v:textbox></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:r>`,
        ),
      ),
      'en',
    )
    expect(blocksToText(blocks).match(/Boxed words/g)).toHaveLength(1)
    expect(blocksToText(blocks)).toContain('Before')
  })

  it('keeps pictures with their size, links and footnotes', async () => {
    const drawing =
      '<w:r><w:drawing><wp:inline><wp:extent cx="1905000" cy="952500"/><wp:docPr id="1" name="x" descr="Our shop"/>' +
      '<a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rId1"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'
    const { blocks, lost } = await readWordFile(
      docx(
        p(drawing) +
          p(
            `<w:hyperlink r:id="rId2">${r('our site')}</w:hyperlink>` +
              r(' and a note') +
              '<w:r><w:footnoteReference w:id="2"/></w:r>',
          ) +
          p(`<w:hyperlink r:id="rId3">${r('a trap')}</w:hyperlink>`),
        {
          'word/media/image1.png': PNG,
          'word/footnotes.xml': `<w:footnotes ${NS}><w:footnote w:id="0" w:type="separator">${p('')}</w:footnote><w:footnote w:id="2">${p(r('Said in 2024'))}</w:footnote></w:footnotes>`,
        },
        `<Relationship Id="rId1" Type="${REL}/image" Target="media/image1.png"/>` +
          `<Relationship Id="rId2" Type="${REL}/hyperlink" Target="https://example.com/" TargetMode="External"/>` +
          `<Relationship Id="rId3" Type="${REL}/hyperlink" Target="javascript:alert(1)" TargetMode="External"/>` +
          `<Relationship Id="rId4" Type="${REL}/footnotes" Target="footnotes.xml"/>`,
      ),
      'en',
    )
    expect(blocks[0]).toMatchObject({ kind: 'image', alt: 'Our shop', width: 200, height: 100 })
    const html = blocksToHtml(blocks)
    expect(html).toContain('<a href="https://example.com/"')
    expect(html).not.toContain('javascript:')
    expect(html).toContain('a trap')
    const lines = words(blocks)
    expect(lines).toContain('our site and a note[1]')
    expect(lines.slice(-2)).toEqual(['Notes', '[1] Said in 2024'])
    expect(lost).toEqual({})
    // And the pictures and links go into a Word file again.
    const again = await readWordFile(buildDocx(blocks), 'en')
    expect(again.blocks[0]).toMatchObject({ kind: 'image', alt: 'Our shop', width: 200, height: 100 })
    expect(blocksToHtml(again.blocks)).toContain('<a href="https://example.com/"')
  })

  it('counts a list on after the text between its points', async () => {
    const item = (value: string) => p(r(value), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>')
    const { blocks } = await readWordFile(
      docx(
        item('one') + p(r('between')) + item('two'),
        {
          'word/numbering.xml': `<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
        },
        `<Relationship Id="rId1" Type="${REL}/numbering" Target="numbering.xml"/>`,
      ),
      'en',
    )
    expect(blocks.flatMap((block) => (block.kind === 'li' ? [block.marker] : []))).toEqual(['1.', '2.'])
  })

  it('leaves deleted text out and says what else is missing', async () => {
    const { blocks, lost } = await readWordFile(
      docx(
        p(r('Kept') + `<w:del><w:r><w:delText>Gone</w:delText></w:r></w:del>` + `<w:ins>${r(' and added')}</w:ins>`),
        { 'word/header1.xml': `<w:hdr ${NS}>${p(r('Private header'))}</w:hdr>` },
        `<Relationship Id="rId9" Type="${REL}/header" Target="header1.xml"/>`,
      ),
      'en',
    )
    expect(blocksToText(blocks).trim()).toBe('Kept and added')
    expect(lost.headers).toBe(1)
  })

  it('tells a locked file and an old one apart', async () => {
    const container = new Uint8Array(600)
    container.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
    const open = (name: string) =>
      fileToBlocks({ name, type: '', arrayBuffer: async () => container.buffer } as unknown as File).then(
        () => '',
        (error: Error) => error.message,
      )
    expect(await open('plan.docx')).toMatch(/password/)
    expect(await open('plan.doc')).toMatch(/save it as \.docx/)
    expect(await open('sums.xls')).toMatch(/save it as \.xlsx/)
  })
})

describe('blocks in other formats', () => {
  const blocks: DocBlock[] = [
    {
      kind: 'p',
      runs: [{ text: 'See ' }, { text: 'this', href: 'https://example.com/a_(b)' }, { text: ' line\nand next' }],
    },
    {
      kind: 'table',
      header: true,
      rows: [
        ['Item', 'Cost'],
        ['Tea', '5'],
      ],
      right: [false, true],
    },
    { kind: 'image', src: 'data:image/png;base64,AAAA', alt: 'A cup', width: 10, height: 10 },
  ]
  it('writes links, breaks, pictures and right-hand columns', () => {
    const markdown = blocksToMarkdown(blocks, () => 'pictures/1.png')
    expect(markdown).toContain('[this](https://example.com/a_%28b%29)')
    expect(markdown).toContain('line  \nand next')
    expect(markdown).toContain('![A cup](pictures/1.png)')
    expect(blocksToMarkdown(blocks)).not.toContain('![')
    expect(blocksToHtml(blocks)).toContain('<td align="right">5</td>')
    expect(blocksToText(blocks)).toContain('[A cup]')
    expect(countWords(blocks)).toBe(9)
  })
})
