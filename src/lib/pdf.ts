import { plain, safeHref, type DocBlock, type ImageBlock, type Run } from './docBlocks'
import { documentToPdf, type PdfOptions } from './docPdf'
import { addressBytes, imageBlock } from './docPicture'
import { listNumber } from './listNumber'
import { extractTitle } from './markdown'

export type { PdfOptions }

type Inline = { bold: boolean; italic: boolean; mono: boolean; href?: string }

const BASE: Inline = { bold: false, italic: false, mono: false }

const BLOCKS =
  'address,article,aside,blockquote,center,dd,details,div,dl,dt,fieldset,figcaption,figure,footer,h1,h2,h3,h4,h5,h6,' +
  'header,hr,li,main,nav,ol,p,pre,section,summary,table,tbody,td,tfoot,th,thead,tr,ul'
const isBlock = (el: Element) => el.matches(BLOCKS)

const isHidden = (el: HTMLElement) => el.hidden || el.style.display === 'none'

function inlineFor(el: HTMLElement, current: Inline): Inline {
  const tag = el.tagName.toLowerCase()
  if (tag === 'strong' || tag === 'b' || tag === 'th') return { ...current, bold: true }
  if (tag === 'em' || tag === 'i') return { ...current, italic: true }
  if (tag === 'code' || tag === 'kbd' || tag === 'samp') return { ...current, mono: true }
  if (tag === 'a') return { ...current, href: safeHref(el.getAttribute('href')) ?? current.href }
  return current
}

function collectRuns(node: Node, style: Inline, out: Run[]): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = (node.textContent ?? '').replace(/[\t\r\n\f ]+/g, ' ')
    if (text)
      out.push({
        text,
        ...(style.bold ? { bold: true } : {}),
        ...(style.italic ? { italic: true } : {}),
        ...(style.mono ? { mono: true } : {}),
        ...(style.href ? { href: style.href } : {}),
      })
    return
  }
  if (!(node instanceof HTMLElement) || isHidden(node)) return
  if (node.tagName === 'BR') {
    out.push({ text: '\n' })
    return
  }
  // Paragraphs inside a cell or a list item start a line of their own.
  const apart = isBlock(node) && out.some((run) => run.text.trim())
  if (apart) out.push({ text: '\n' })
  const next = inlineFor(node, style)
  node.childNodes.forEach((child) => collectRuns(child, next, out))
}

const sameStyle = (a: Run, b: Run) =>
  !!a.bold === !!b.bold && !!a.italic === !!b.italic && !!a.mono === !!b.mono && a.href === b.href

function runsFrom(nodes: Node[], style = BASE): Run[] {
  const out: Run[] = []
  for (const node of nodes) collectRuns(node, style, out)
  // Collapse the runs so a paragraph of plain text is one segment, not a hundred.
  const merged: Run[] = []
  for (const run of out) {
    const last = merged[merged.length - 1]
    if (last && (sameStyle(last, run) || run.text === '\n')) last.text += run.text
    else merged.push({ ...run })
  }
  for (const run of merged) run.text = run.text.replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n')
  while (merged.length && !merged[0].text.trim()) merged.shift()
  while (merged.length && !merged[merged.length - 1].text.trim()) merged.pop()
  if (merged.length) {
    merged[0].text = merged[0].text.replace(/^\s+/, '')
    merged[merged.length - 1].text = merged[merged.length - 1].text.replace(/\s+$/, '')
  }
  return merged.filter((run) => run.text.length)
}

/** Pictures that are in the document itself. One on the web, or named by its file, is never fetched. */
function picturesIn(nodes: Node[]): ImageBlock[] {
  const images = nodes.flatMap((node) =>
    node instanceof HTMLImageElement ? [node] : node instanceof HTMLElement ? [...node.querySelectorAll('img')] : [],
  )
  return images.flatMap((image) => {
    const bytes = addressBytes(image.getAttribute('src') ?? '')
    const side = (name: 'width' | 'height') => {
      const value = /^\s*(\d+(?:\.\d+)?)(?:px)?\s*$/.exec(image.getAttribute(name) || image.style[name] || '')
      return value ? Number(value[1]) : undefined
    }
    const block = bytes && imageBlock(bytes, image.getAttribute('alt') ?? '', side('width'), side('height'))
    return block ? [block] : []
  })
}

function paragraph(nodes: Node[], out: DocBlock[]): void {
  const runs = runsFrom(nodes)
  if (runs.length) out.push({ kind: 'p', runs })
  out.push(...picturesIn(nodes))
}

/** Tables that only hold a page together, as nearly every e-mail has. Their cells are read as parts of the page. */
function isLayout(table: HTMLElement): boolean {
  if (/^(?:presentation|none)$/.test(table.getAttribute('role') ?? '') || table.querySelector('table')) return true
  const rows = [...table.querySelectorAll('tr')]
  return !table.querySelector('th') && rows.every((row) => row.children.length < 2)
}

function readTable(table: HTMLElement, out: DocBlock[]): void {
  const rich: Run[][][] = []
  let header = false
  for (const row of table.querySelectorAll('tr')) {
    const cells = [...row.querySelectorAll<HTMLTableCellElement>('th,td')]
    if (!cells.length) continue
    if (!rich.length && row.querySelector('th')) header = true
    // Two columns under one wide heading stay under it.
    rich.push(
      cells.flatMap((cell) => [
        runsFrom([...cell.childNodes]),
        ...Array.from({ length: Math.min(100, Math.max(1, cell.colSpan || 1)) - 1 }, () => [] as Run[]),
      ]),
    )
  }
  if (rich.length) {
    const rows = rich.map((row) => row.map(plain))
    const styled = rich.some((row) =>
      row.some((cell) => cell.some((run) => run.bold || run.italic || run.mono || run.href)),
    )
    out.push({ kind: 'table', rows, header, ...(styled ? { rich } : {}) })
  }
  out.push(...picturesIn([table]))
}

const LIST_TYPES: Record<string, string> = { a: 'lowerLetter', A: 'upperLetter', i: 'lowerRoman', I: 'upperRoman' }

function readList(list: HTMLElement, out: DocBlock[], depth: number): void {
  const ordered = list.tagName === 'OL'
  const format = LIST_TYPES[list.getAttribute('type') ?? ''] ?? 'decimal'
  let index = Number(list.getAttribute('start') || 1) || 1
  for (const li of list.children) {
    if (!(li instanceof HTMLElement) || li.tagName !== 'LI') continue
    const isList = (el: Element) => el.tagName === 'UL' || el.tagName === 'OL'
    const nested = [...li.querySelectorAll<HTMLElement>('ul,ol')].filter(
      (el) => el.parentElement?.closest('ul,ol') === list,
    )
    const clone = li.cloneNode(true) as HTMLElement
    clone.querySelectorAll('ul,ol').forEach((el) => el.remove())
    const runs = runsFrom([...clone.childNodes])
    if (runs.length) {
      index = parseInt(li.getAttribute('value') ?? '') || index
      out.push({ kind: 'li', runs, depth: Math.min(8, depth), marker: ordered ? `${listNumber(index, format)}.` : '•' })
      index += 1
    }
    out.push(...picturesIn([clone]))
    for (const sub of nested) if (isList(sub)) readList(sub, out, depth + 1)
  }
}

function walk(node: Node, out: DocBlock[], depth: number): void {
  if (!(node instanceof HTMLElement)) return
  if (isHidden(node)) return
  const tag = node.tagName.toLowerCase()

  if (/^h[1-6]$/.test(tag)) {
    const runs = runsFrom([...node.childNodes])
    if (runs.length) out.push({ kind: 'h', level: Math.min(4, Number(tag[1])) as 1 | 2 | 3 | 4, runs })
    out.push(...picturesIn([node]))
    return
  }
  if (tag === 'pre') {
    const text = (node.innerText || node.textContent || '').replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '')
    if (text) out.push({ kind: 'pre', text })
    return
  }
  if (tag === 'ul' || tag === 'ol') {
    readList(node, out, depth)
    return
  }
  if (tag === 'table' && !isLayout(node)) {
    readTable(node, out)
    return
  }
  if (tag === 'hr') {
    out.push({ kind: 'break' })
    return
  }
  // Words can stand straight in a container, with or without paragraphs beside them.
  let line: Node[] = []
  const flush = () => {
    if (line.length) paragraph(line, out)
    line = []
  }
  for (const child of node.childNodes) {
    const holdsBlocks = child instanceof HTMLElement && (isBlock(child) || child.querySelector(BLOCKS) !== null)
    if (!holdsBlocks) {
      line.push(child)
      continue
    }
    flush()
    walk(child, out, depth)
  }
  flush()
}

/** Parses rendered HTML into the shared block model. */
export function blocksFromHtml(html: string): DocBlock[] {
  // A document of its own loads nothing. In the page, even an unattached element fetches its pictures.
  const host = document.implementation.createHTMLDocument('').body
  host.innerHTML = html
  const out: DocBlock[] = []
  walk(host, out, 0)
  return out
}

export async function markdownHtmlToPdf(html: string, source: string, opts: PdfOptions): Promise<Blob> {
  return documentToPdf(blocksFromHtml(html), { ...opts, title: opts.header || extractTitle(source) })
}
