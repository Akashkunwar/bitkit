import { describe, expect, it } from 'vitest'
import { blocksToText, documentTitle, plain } from '../lib/docBlocks'
import { readRtf } from '../lib/rtf'

const HEAD =
  String.raw`{\rtf1\ansi\ansicpg1252\deff0{\fonttbl{\f0\fswiss\fcharset0 Calibri;}{\f1\froman\fcharset204 Times New Roman{\*\falt Tinos};}{\f2\fcharset2 Symbol;}}` +
  String.raw`{\colortbl;\red255\green0\blue0;}{\stylesheet{\s0 Normal;}{\s1\outlinelevel0 heading 1;}}` +
  String.raw`{\info{\title Secret title}{\author Hidden Writer}{\operator Someone}{\creatim\yr2024}}{\*\generator Riched20 10.0;}` +
  String.raw`{\header\pard Page header\par}`

const read = (body: string) => readRtf(`${HEAD}${body}}`)
const text = (body: string) => blocksToText(read(body).blocks).trim()

describe('RTF', () => {
  it('leaves out fonts, styles, the author and the program that wrote it', () => {
    const { blocks, lost } = read(String.raw`\pard\s1 Report\par\pard First line\par`)
    const all = blocksToText(blocks)
    expect(all.trim()).toBe('Report\n\nFirst line')
    expect(documentTitle(blocks)).toBe('Report')
    expect(blocks[0]).toMatchObject({ kind: 'h', level: 1 })
    expect(lost.headers).toBe(1)
  })

  it('reads letters of any script', () => {
    // The second is one letter outside the first plane, written in two halves.
    expect(text(String.raw`\pard \uc1\u2361?\u2367?\u2306?\u2342?\u2368? \u-10179?\u-8704?\par`)).toBe('हिंदी 😀')
    expect(text(String.raw`\pard\f1 \'cf\'f0\'e8\'e2\'e5\'f2\par`)).toBe('Привет')
    expect(text(String.raw`\pard {\uc3\u233 abc}caf\u233\'e9\par`)).toBe('écafé')
    expect(text(String.raw`\pard\f2\'b7\f0  a \{b\} c\\d\~e\par`)).toBe('• a {b} c\\d\u00a0e')
  })

  it('keeps emphasis, lists, links, tables and notes', () => {
    const { blocks } = read(
      String.raw`\pard One {\b bold} word\par` +
        String.raw`{\pard{\listtext\'b7\tab}\ls1\ilvl0 Point\par}` +
        String.raw`\pard{\field{\*\fldinst HYPERLINK "https://example.com/"}{\fldrslt a link}}{\footnote\pard Small print\par}\par` +
        String.raw`\trowd\cellx1000\cellx2000\pard\intbl Name\cell Cost\cell\row\trowd\pard\intbl {\b Tea}\cell 5\cell\row\pard End{\v secret}\par`,
    )
    expect(blocks[0]).toMatchObject({
      kind: 'p',
      runs: [{ text: 'One ' }, { text: 'bold', bold: true }, { text: ' word' }],
    })
    expect(blocks[1]).toMatchObject({ kind: 'li', runs: [{ text: 'Point' }] })
    expect(blocks[2]).toMatchObject({
      kind: 'p',
      runs: [{ text: 'a link', href: 'https://example.com/' }, { text: '[1]' }],
    })
    expect(blocks[3]).toMatchObject({
      kind: 'table',
      rows: [
        ['Name', 'Cost'],
        ['Tea', '5'],
      ],
    })
    expect(blocks[4]).toMatchObject({ kind: 'p', runs: [{ text: 'End' }] })
    expect(plain((blocks[6] as { runs: { text: string }[] }).runs)).toBe('[1] Small print')
  })

  it('shows a picture once and copes with a file that is cut short', () => {
    const png = '89504e470d0a1a0a0000000d4948445200000002000000010806000000'
    const picture =
      String.raw`{\*\shppict{\pict\pngblip\picwgoal1500\pichgoal750 ` +
      png +
      `}}{\\nonshppict{\\pict\\wmetafile8 0100}}`
    const { blocks, lost } = read(`\\pard ${picture} Under it\\par`)
    expect(blocks.filter((block) => block.kind === 'image')).toMatchObject([{ width: 100, height: 50 }])
    expect(lost.pictures).toBeUndefined()
    expect(blocksToText(readRtf(String.raw`{\rtf1 Half a {\b sent`).blocks).trim()).toBe('Half a sent')
    expect(() => readRtf('Just words')).toThrow(/not a Rich Text file/)
  })
})
