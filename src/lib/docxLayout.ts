/**
 * A Word file laid out as it looks, through docx-preview: fonts, colours,
 * tables, pictures, headers and footers.
 */
import { cleanSheet, dropElementLoads } from './cleanHtml'
import { stripExternalImages } from './domRaster'
import { countNotes, tidyPart, tidyStyles } from './docxTidy'
import { attr, descendants, kid, parseXml } from './officeXml'
import { zipStore } from './zip'
import { unzip } from './zipRead'

/**
 * Word draws bullets from the Symbol and Wingdings fonts at private-use code
 * points (U+F0B7 is Word's round bullet). Browsers have neither font, so the
 * bullets vanish; this maps the common ones to real Unicode characters and
 * drops the font request.
 */
const SYMBOL_BULLETS: Record<string, string> = {
  '\uf0b7': '•',
  '\uf0a7': '▪',
  '\uf0a8': '□',
  '\uf06e': '■',
  '\uf076': '❖',
  '\uf0d8': '➢',
  '\uf0e0': '→',
  '\uf0fc': '✓',
  '\uf0f0': '⇒',
}

export function normalizeDocxCss(css: string): string {
  return css
    .replace(/[\uf000-\uf0ff]/g, (ch) => SYMBOL_BULLETS[ch] ?? '•')
    .replace(/font-family:\s*["']?(?:Symbol|Wingdings[^;"']*)["']?\s*;?/gi, '')
}

/** Stand for the number of the page and of all pages until these are known. */
export const PAGE_MARK = '\ue0a1'
export const PAGES_MARK = '\ue0a2'

const markFor = (code: string) =>
  /^\s*PAGE\b/i.test(code) ? PAGE_MARK : /^\s*(?:NUMPAGES|SECTIONPAGES)\b/i.test(code) ? PAGES_MARK : null

/** A header holds the page number it had when the file was last saved. This puts a mark in its place. */
export function markPageNumbers(source: string): string {
  const root = parseXml(source)
  if (!root) return source
  const { namespaceURI: ns, prefix, ownerDocument: page } = root
  const name = (local: string) => (prefix ? `${prefix}:${local}` : local)
  let changed = false
  const write = (runs: Element[], mark: string, before: Element | null, parent: Element) => {
    changed = true
    const texts = runs.flatMap((run) => descendants(run, 't'))
    texts.forEach((text, i) => (text.textContent = i ? '' : mark))
    if (texts.length) return
    const run = page.createElementNS(ns, name('r'))
    const text = page.createElementNS(ns, name('t'))
    text.textContent = mark
    run.append(text)
    parent.insertBefore(run, before)
  }
  for (const field of descendants(root, 'fldSimple')) {
    const mark = markFor(attr(field, 'instr') ?? '')
    if (mark) write([...field.children], mark, null, field)
  }
  const open: { code: string; shown: Element[]; showing: boolean }[] = []
  for (const run of descendants(root, 'r')) {
    const kind = attr(kid(run, 'fldChar'), 'fldCharType')
    const last = open[open.length - 1]
    if (kind === 'begin') open.push({ code: '', shown: [], showing: false })
    else if (!last) continue
    else if (kind === 'separate') last.showing = true
    else if (kind === 'end') {
      open.pop()
      const mark = markFor(last.code)
      if (mark && run.parentElement) write(last.shown, mark, run, run.parentElement)
    } else if (last.showing) last.shown.push(run)
    else last.code += kid(run, 'instrText')?.textContent ?? ''
  }
  return changed ? new XMLSerializer().serializeToString(page) : source
}

async function tidyFile(bytes: Uint8Array, pageNumbers: boolean): Promise<Uint8Array> {
  const files = await unzip(bytes)
  const encoder = new TextEncoder()
  const read = (data: Uint8Array) => new TextDecoder().decode(data)
  const styles = files.find(({ name }) => /^word\/styles\d*\.xml$/.test(name))
  const styleRoot = styles ? parseXml(read(styles.data)) : null
  for (const file of files) {
    const kind = /^word\/(document|header|footer|footnotes|endnotes)\d*\.xml$/.exec(file.name)?.[1]
    if (!kind) continue
    const source = read(file.data)
    const marked = pageNumbers && /header|footer/.test(kind) ? markPageNumbers(source) : source
    file.data = encoder.encode(tidyPart(marked, styleRoot))
  }
  if (styles) styles.data = encoder.encode(tidyStyles(read(styles.data)))
  return zipStore(files)
}

/** Puts the numbers where the marks are. */
export function writePageNumbers(root: Node, page: number, total: number): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const text = walker.currentNode as Text
    if (!/[\ue0a1\ue0a2]/.test(text.data)) continue
    text.data = text.data.replaceAll(PAGE_MARK, String(page)).replaceAll(PAGES_MARK, String(total))
  }
}

export type DocxLayout = { css: string; body: HTMLElement; sections: HTMLElement[] }

/** The pages as elements that are not in the document yet. Nothing in them loads anything. */
export async function layoutDocx(bytes: Uint8Array, pageNumbers = false): Promise<DocxLayout> {
  const { renderAsync } = await import('docx-preview')
  const source = await tidyFile(bytes, pageNumbers)
  // Kept out of the page until cleaned: the CSS holds text straight from the
  // file, and once in the page it could load from a server the file names.
  const styles = document.createElement('div')
  const body = document.createElement('div')
  await renderAsync(source, body, styles, {
    className: 'docx',
    inWrapper: true,
    ignoreWidth: false,
    ignoreHeight: false,
    ignoreFonts: false,
    breakPages: true,
    ignoreLastRenderedPageBreak: false,
    experimental: true,
    trimXmlDeclaration: true,
    useBase64URL: true,
    renderHeaders: true,
    renderFooters: true,
    renderFootnotes: true,
    renderEndnotes: true,
    renderChanges: false,
    renderComments: false,
    // AltChunks render as unsandboxed srcdoc iframes. A Word file could then script this origin.
    renderAltChunks: false,
  })
  const css = [...styles.querySelectorAll('style'), ...body.querySelectorAll('style')]
    .map((s) => cleanSheet(normalizeDocxCss(s.textContent ?? ''), 'docx'))
    .join('\n')
  for (const style of body.querySelectorAll('style')) style.remove()
  stripExternalImages(body)
  dropElementLoads(body)
  const sections = [...body.querySelectorAll<HTMLElement>('section.docx')]
  if (!sections.length) throw new Error('No pages found in this Word file.')
  countNotes(sections)
  // A file with no page setup (some generators skip it) gets Word's default
  // A4 page and 1-inch margins instead of text running edge to edge.
  for (const section of sections) {
    if (section.style.width) continue
    Object.assign(section.style, { boxSizing: 'border-box', width: '210mm', minHeight: '297mm', padding: '25.4mm' })
    // The header and the footer stand in the margins, half an inch from the edge of the page.
    for (const strip of section.querySelectorAll<HTMLElement>(':scope > header, :scope > footer')) {
      const side = strip.localName === 'header' ? 'marginTop' : 'marginBottom'
      Object.assign(strip.style, { [side]: '-12.7mm', minHeight: '12.7mm' })
    }
  }
  return { css, body, sections }
}
