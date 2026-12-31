import { describe, expect, it } from 'vitest'
import { countNotes, NOTE_MARK, tidyPart, tidyStyles } from '../lib/docxTidy'
import { descendants, parseXml } from '../lib/officeXml'

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="urn:r"'
const doc = (body: string) => `<w:document ${W}><w:body>${body}</w:body></w:document>`
const p = (text: string, more = '') => `<w:p>${more}<w:r><w:t>${text}</w:t></w:r></w:p>`
const last = (text: string, more = '') => `<w:p>${more}<w:r><w:lastRenderedPageBreak/><w:t>${text}</w:t></w:r></w:p>`
const turn = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
const size = (w = 100, h = 200) => `<w:pgSz w:w="${w}" w:h="${h}"/>`
const ends = (inside: string) => `<w:p><w:pPr><w:sectPr>${inside}</w:sectPr></w:pPr></w:p>`

/** The words of a body with | for each page break, and what the last sections say. */
function pages(source: string): string {
  const root = parseXml(source)!
  return descendants(root, 't', 'br', 'lastRenderedPageBreak', 'pageBreakBefore', 'sectPr')
    .map((el) => (el.localName === 't' ? el.textContent : el.localName === 'sectPr' ? '' : '|'))
    .join('')
}

describe('Word files made ready for drawing', () => {
  it('starts one page where Word noted its own break after a page break', () => {
    expect(pages(tidyPart(doc(p('one') + turn + last('two'))))).toBe('one|two')
    expect(pages(tidyPart(doc(p('one') + turn + '<w:p/>' + last('two'))))).toBe('one|two')
  })

  it('keeps a break that stands by itself and moves it off the start of its paragraph', () => {
    const made = tidyPart(doc(p('one') + last('two')))
    expect(pages(made)).toBe('one|two')
    const [first, second] = descendants(parseXml(made), 'p')
    expect(descendants(first, 'lastRenderedPageBreak')).toHaveLength(1)
    expect(descendants(second, 'lastRenderedPageBreak')).toHaveLength(0)
  })

  it('knows styles that begin a page, and does not begin it twice', () => {
    const styles = `<w:styles ${W}><w:style w:styleId="Big"><w:pPr><w:pageBreakBefore/></w:pPr></w:style><w:style w:styleId="Sub"><w:basedOn w:val="Big"/></w:style><w:style w:styleId="Off"><w:basedOn w:val="Big"/><w:pPr><w:pageBreakBefore w:val="0"/></w:pPr></w:style></w:styles>`
    const styled = (id: string) => `<w:pPr><w:pStyle w:val="${id}"/></w:pPr>`
    const body = p('a', styled('Big')) + p('b', styled('Off')) + last('c', styled('Sub')) + turn + p('d', styled('Big'))
    expect(pages(tidyPart(doc(body), parseXml(styles)))).toBe('ab|c|d')
    expect(tidyStyles(styles)).not.toContain('pageBreakBefore')
  })

  it('begins a page at a new section, unless it goes on', () => {
    const body = (type: string) =>
      p('one') + ends(size()) + last('two') + `<w:sectPr><w:type w:val="${type}"/>${size()}</w:sectPr>`
    expect(pages(tidyPart(doc(body('nextPage'))))).toBe('one|two')
    const joined = tidyPart(
      doc(p('one') + ends(size()) + p('two') + `<w:sectPr><w:type w:val="continuous"/>${size()}</w:sectPr>`),
    )
    expect(pages(joined)).toBe('onetwo')
    expect(descendants(parseXml(joined), 'sectPr')).toHaveLength(1)
  })

  it('hands headers and footers down to later sections', () => {
    const ref = (kind: string, id: string) => `<w:${kind}Reference w:type="default" r:id="${id}"/>`
    const body =
      p('a') +
      ends(ref('header', 'h1') + ref('footer', 'f1') + size()) +
      p('b') +
      ends(ref('header', 'h2') + size(200, 100))
    const root = parseXml(tidyPart(doc(`${body}${p('c')}<w:sectPr>${size()}</w:sectPr>`)))
    const ids = descendants(root, 'sectPr').map((one) =>
      descendants(one, 'headerReference', 'footerReference')
        .map((el) => el.getAttribute('r:id'))
        .sort(),
    )
    expect(ids).toEqual([
      ['f1', 'h1'],
      ['f1', 'h2'],
      ['f1', 'h2'],
    ])
  })

  it('takes rows, cells, links and fields out of their content controls', () => {
    const sdt = (inside: string) =>
      `<w:sdt><w:sdtPr><w:id w:val="1"/></w:sdtPr><w:sdtContent>${inside}</w:sdtContent></w:sdt>`
    const cell = (inside: string) => `<w:tc>${inside}</w:tc>`
    const table = `<w:tbl>${sdt(`<w:tr>${sdt(cell(p('cell')))}${cell(sdt(p('inner')))}</w:tr>`)}<w:tr><w:trPr><w:del/></w:trPr>${cell(p('gone'))}</w:tr></w:tbl>`
    const line = `<w:p><w:hyperlink>${sdt('<w:r><w:t>link</w:t></w:r>')}</w:hyperlink><w:fldSimple w:instr="AUTHOR"><w:r><w:t>field</w:t></w:r></w:fldSimple><w:moveTo><w:r><w:t>moved</w:t></w:r></w:moveTo></w:p>`
    const made = tidyPart(doc(table + line))
    expect(pages(made)).toBe('cellinnerlinkfieldmoved')
    expect(made).not.toMatch(/<w:(?:sdt|sdtPr|id|fldSimple|moveTo)\b/)
    const row = descendants(parseXml(made), 'tr')[0]
    expect([...row.children].map((one) => one.localName)).toEqual(['tc', 'tc'])
  })

  it('counts foot notes once, and on from page to page', () => {
    const note = '<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="2"/></w:r>'
    const made = tidyPart(doc(`<w:p>${note}</w:p>`))
    expect(made).not.toContain('vertAlign')
    expect(made).toContain(NOTE_MARK)
    const page = (notes: number) => {
      const section = document.createElement('section')
      const reference = `<span>${NOTE_MARK}</span><span><sup>1</sup></span>`
      section.innerHTML = `<article><p>x<span><sup>2</sup></span>${reference.repeat(notes)}</p></article><ol>${'<li></li>'.repeat(notes)}</ol>`
      return section
    }
    const all = [page(2), page(1)]
    countNotes(all)
    expect(all.map((one) => [...one.querySelectorAll('sup')].map((sup) => sup.textContent))).toEqual([
      ['2', '1', '2'],
      ['2', '3'],
    ])
    expect(all[1].querySelector('ol')!.getAttribute('start')).toBe('3')
    expect(all[0].textContent).not.toContain(NOTE_MARK)
  })
})
