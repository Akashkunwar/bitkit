/**
 * Puts a Word file into the shape docx-preview can draw without losing anything.
 *
 * docx-preview skips text in content controls inside tables and links, starts a
 * page twice where Word wrote both a page break and the place it last broke,
 * keeps going on the same page at a new section, and shows headers only in the
 * section that names them. All of that can be said in plainer XML that it does
 * read, so the file is rewritten before it is drawn.
 */
import { attr, descendants, kid, kids, parseXml } from './officeXml'

/** Stands in front of the number of a foot note until all pages are known. */
export const NOTE_MARK = '\ue0a3'

const WRAPPERS = new Set(['sdt', 'customXml', 'smartTag', 'fldSimple', 'ins', 'moveTo', 'dir', 'bdo'])
const ABOUT = new Set(['sdtPr', 'sdtEndPr', 'customXmlPr', 'smartTagPr', 'fldData'])

/** Takes the wrappers off, so that their paragraphs, rows, cells and words stand where they are read. */
function unwrap(node: Element): void {
  for (const child of [...node.children]) {
    unwrap(child)
    if (!WRAPPERS.has(child.localName)) continue
    const inside = child.localName === 'sdt' ? kids(kid(child, 'sdtContent')) : kids(child)
    child.replaceWith(...inside.filter((one) => !ABOUT.has(one.localName)))
  }
}

const isOn = (el: Element | null) => !!el && !['0', 'false', 'off'].includes(attr(el, 'val') ?? '')

/** Styles whose paragraphs begin a page, by their own setting or by that of the style they are based on. */
function pageStyles(styles: Element | null): Set<string> {
  const all = new Map(kids(styles, 'style').map((style) => [attr(style, 'styleId') ?? '', style]))
  const breaks = (id: string | null, trail: string[]): boolean => {
    const style = id === null || trail.includes(id) ? undefined : all.get(id)
    if (!style) return false
    const own = kid(style, 'pPr', 'pageBreakBefore')
    return own ? isOn(own) : breaks(attr(kid(style, 'basedOn'), 'val'), [...trail, id!])
  }
  return new Set([...all.keys()].filter((id) => breaks(id, [])))
}

type Maker = (local: string, attributes?: Record<string, string>, ...inside: Element[]) => Element

function makerFor(root: Element): Maker {
  const { namespaceURI: ns, prefix, ownerDocument: page } = root
  const name = (local: string) => (prefix ? `${prefix}:${local}` : local)
  return (local, attributes = {}, ...inside) => {
    const el = page.createElementNS(ns, name(local))
    for (const [key, value] of Object.entries(attributes)) el.setAttributeNS(ns, name(key), value)
    el.append(...inside)
    return el
  }
}

const SHOWS = ['drawing', 'pict', 'object', 'sym', 'footnoteReference', 'endnoteReference', 'oMath']

const isBreak = (el: Element) =>
  el.localName === 'lastRenderedPageBreak' || (el.localName === 'br' && attr(el, 'type') === 'page')

/** Breaks, words and pictures of a paragraph in their order. */
function marksOf(p: Element): Element[] {
  return descendants(p, 't', 'br', 'lastRenderedPageBreak', ...SHOWS).filter(
    (el) => isBreak(el) || (el.localName !== 'br' && (el.localName !== 't' || !!el.textContent?.trim())),
  )
}

/** One page for each page: a break Word noted down where it had just broken is no second break. */
function settleBreaks(body: Element, make: Maker, starters: Set<string>): void {
  let fresh = true
  const blocks = kids(body)
  blocks.forEach((p, at) => {
    if (p.localName === 'tbl') fresh = false
    if (p.localName !== 'p') return
    const pPr = kid(p, 'pPr')
    const own = kid(pPr, 'pageBreakBefore')
    const starts = own ? isOn(own) : starters.has(attr(kid(pPr, 'pStyle'), 'val') ?? '')
    own?.remove()
    if (starts && !fresh) {
      const holder = pPr ?? make('pPr')
      if (!pPr) p.prepend(holder)
      // After the style, which has to come first.
      const style = kid(holder, 'pStyle')
      if (style) style.after(make('pageBreakBefore'))
      else holder.prepend(make('pageBreakBefore'))
    }
    if (starts) fresh = true
    marksOf(p).forEach((mark, i) => {
      if (mark.localName !== 'lastRenderedPageBreak') {
        fresh = isBreak(mark)
        return
      }
      const before = blocks[at - 1]
      if (fresh) mark.remove()
      else if (i === 0 && before?.localName === 'p' && !marksOf(before).some(isBreak)) {
        // At the end of the paragraph before, it leaves no empty line behind.
        mark.remove()
        before.append(make('r', {}, mark))
      }
      fresh = true
    })
    const section = kid(pPr, 'sectPr')
    if (section && startsPage(nextSection(blocks, at))) fresh = true
  })
}

function nextSection(blocks: Element[], after: number): Element | null {
  for (const block of blocks.slice(after + 1)) {
    const section = block.localName === 'sectPr' ? block : kid(block, 'pPr', 'sectPr')
    if (section) return section
  }
  return null
}

const startsPage = (section: Element | null) =>
  !!section && !['continuous', 'nextColumn'].includes(attr(kid(section, 'type'), 'val') ?? 'nextPage')

/**
 * A section that only goes on with the one before it, on the same paper and in
 * one column, is made one with it. docx-preview would put it on a new page
 * after a change of paper.
 */
function joinSections(blocks: Element[]): void {
  const paper = (section: Element) => {
    const size = kid(section, 'pgSz')
    return ['w', 'h', 'orient'].map((name) => attr(size, name) ?? '').join(' ')
  }
  const columns = (section: Element) => Number(attr(kid(section, 'cols'), 'num') ?? 1)
  blocks.forEach((block, at) => {
    const section = kid(block, 'pPr', 'sectPr')
    const next = section && nextSection(blocks, at)
    if (!next || startsPage(next) || paper(section) !== paper(next)) return
    if (columns(section) > 1 || columns(next) > 1) return
    const refs = [...kids(section, 'headerReference'), ...kids(section, 'footerReference')]
    if (kids(next, 'headerReference').length || kids(next, 'footerReference').length) return
    next.prepend(...refs)
    for (const name of ['type', 'titlePg']) {
      kid(next, name)?.remove()
      const own = kid(section, name)
      if (own) next.append(own)
    }
    section.remove()
  })
}

/** Headers go on from section to section, and a section begins a page unless it says otherwise. */
function settleSections(body: Element, make: Maker): void {
  const blocks = kids(body)
  joinSections(blocks)
  const last = new Map<string, Element>()
  blocks.forEach((block, at) => {
    const section = block.localName === 'sectPr' ? block : kid(block, 'pPr', 'sectPr')
    if (!section) return
    const own = [...kids(section, 'headerReference'), ...kids(section, 'footerReference')]
    const keyOf = (ref: Element) => `${ref.localName} ${attr(ref, 'type') ?? 'default'}`
    for (const ref of own) last.set(keyOf(ref), ref)
    const named = new Set(own.map(keyOf))
    for (const [key, ref] of last) if (!named.has(key)) section.prepend(ref.cloneNode(true))
    if (block.localName !== 'p' || !startsPage(nextSection(blocks, at))) return
    const turn = make('r', {}, make('br', { type: 'page' }))
    if (!marksOf(block).some(isBreak)) block.append(turn)
    else {
      // docx-preview looks at the first break of a paragraph only, so the end of the section gets one of its own.
      section.remove()
      const small = make('spacing', { before: '0', after: '0', line: '20', lineRule: 'exact' })
      block.after(make('p', {}, make('pPr', {}, small, section), turn))
    }
  })
}

/** The body of the document, or one of its headers, footers and notes. */
export function tidyPart(source: string, styles: Element | null = null): string {
  const root = parseXml(source)
  if (!root) return source
  const make = makerFor(root)
  unwrap(root)
  for (const row of descendants(root, 'tr')) if (kid(row, 'trPr', 'del')) row.remove()
  const body = kid(root, 'body')
  if (body) {
    settleBreaks(body, make, pageStyles(styles))
    settleSections(body, make)
    for (const ref of descendants(body, 'footnoteReference')) {
      const run = ref.parentElement
      if (run?.localName !== 'r') continue
      // Raised twice, the note would be counted twice.
      kid(run, 'rPr', 'vertAlign')?.remove()
      const mark = make('t')
      mark.textContent = NOTE_MARK
      run.before(make('r', {}, mark))
    }
  }
  return new XMLSerializer().serializeToString(root.ownerDocument)
}

/** Paragraphs say themselves where a page begins, so the styles need not. */
export function tidyStyles(source: string): string {
  const root = parseXml(source)
  const breaks = root ? descendants(root, 'pageBreakBefore') : []
  if (!root || !breaks.length) return source
  for (const one of breaks) one.remove()
  return new XMLSerializer().serializeToString(root.ownerDocument)
}

/** docx-preview counts foot notes from 1 on every page. Word goes on counting. */
export function countNotes(sections: HTMLElement[]): void {
  let count = 0
  for (const section of sections) {
    const from = count
    const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT)
    const marks: Text[] = []
    while (walker.nextNode())
      if ((walker.currentNode as Text).data.includes(NOTE_MARK)) marks.push(walker.currentNode as Text)
    for (const mark of marks) {
      count += 1
      const number = mark.parentElement?.nextElementSibling?.querySelector('sup')
      if (number) number.textContent = String(count)
      mark.data = mark.data.replaceAll(NOTE_MARK, '')
    }
    const list = [...section.children].find((one) => one.tagName === 'OL')
    if (list && count > from) list.setAttribute('start', String(from + 1))
  }
}
