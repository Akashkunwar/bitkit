/**
 * Reading OpenDocument files, the kind LibreOffice saves: text (.odt) and
 * spreadsheets (.ods). Presentations (.odp) are in `slidesOdp.ts`.
 */
import { plain, safeHref, type DocBlock, type Run } from './docBlocks'
import { imageBlock } from './docPicture'
import { joinRuns, type ReadDocument } from './docxRead'
import { listNumber } from './listNumber'
import { attr, descendants, kid, kids, lose, numberAttr, OfficeError, OfficePackage, type Lost } from './officeXml'

/** "2.5cm" in CSS pixels. */
export function odfLength(value: string | null): number | undefined {
  const found = /^(-?[\d.]+)(cm|mm|in|pt|pc|px)$/.exec(value?.trim() ?? '')
  if (!found) return undefined
  const unit = { cm: 96 / 2.54, mm: 96 / 25.4, in: 96, pt: 96 / 72, pc: 16, px: 1 }[found[2] as 'cm']
  return Number(found[1]) * unit
}

export async function openOdf(bytes: Uint8Array): Promise<OfficePackage> {
  const pack = await OfficePackage.open(bytes)
  if (/<(?:\w+:)?encryption-data\b/.test(pack.text('META-INF/manifest.xml') ?? '')) {
    throw new OfficeError(
      'This file is locked with a password. Open it in LibreOffice, save it without the password, and try again.',
      'यह फ़ाइल पासवर्ड से बंद है। इसे LibreOffice में खोलें, बिना पासवर्ड सेव करें और फिर कोशिश करें।',
    )
  }
  return pack
}

/** Styles by family and name, with what they take over from their parents. */
export class OdfStyles {
  private readonly styles = new Map<string, Element>()
  readonly lists = new Map<string, Element>()

  constructor(...roots: (Element | null)[]) {
    for (const root of roots) {
      for (const holder of [...kids(root, 'styles'), ...kids(root, 'automatic-styles')]) {
        for (const style of kids(holder)) {
          const name = attr(style, 'style:name') ?? ''
          if (style.localName === 'list-style') this.lists.set(name, style)
          else if (style.localName === 'style') this.styles.set(`${attr(style, 'style:family')}:${name}`, style)
          else if (style.localName === 'default-style') this.styles.set(`${attr(style, 'style:family')}:`, style)
        }
      }
    }
  }

  /** The style itself, then what it is based on, then the standard of its kind. */
  chain(family: string, name: string | null): Element[] {
    const out: Element[] = []
    let at = name
    while (at) {
      const style = this.styles.get(`${family}:${at}`)
      if (!style || out.includes(style)) break
      out.push(style)
      at = attr(style, 'style:parent-style-name')
    }
    const standard = this.styles.get(`${family}:`)
    return standard ? [...out, standard] : out
  }

  /** The nearest value of an attribute such as `fo:font-weight` in `text-properties`. */
  value(family: string, name: string | null, group: string, property: string): string | null {
    for (const style of this.chain(family, name)) {
      const value = kids(style, group)
        .map((one) => one.getAttribute(property))
        .find((one) => one !== null)
      if (value !== undefined) return value ?? null
    }
    return null
  }
}

const boldOf = (value: string | null) => value !== null && (value === 'bold' || Number(value) >= 600)

type Text = {
  pack: OfficePackage
  styles: OdfStyles
  lost: Lost
  notes: DocBlock[][]
  /** The last number of each list, for lists that go on after a paragraph. */
  counts: Map<string, number[]>
  lastList: string
}

type Look = { bold: boolean; italic: boolean; href?: string }

/** The words of one paragraph, with the pictures and text boxes that hang on it. */
function readInline(text: Text, node: Element, look: Look): { runs: Run[]; hung: DocBlock[] } {
  const runs: Run[] = []
  const hung: DocBlock[] = []
  const put = (value: string, { bold, italic, href }: Look) => {
    if (!value) return
    runs.push({ text: value, ...(bold ? { bold } : {}), ...(italic ? { italic } : {}), ...(href ? { href } : {}) })
  }
  const walk = (el: Element, style: Look) => {
    for (const child of el.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        // Line breaks and rows of spaces in the file mean one space. Real ones have tags of their own.
        put((child.textContent ?? '').replace(/[\t\r\n ]+/g, ' '), style)
        continue
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue
      const inner = child as Element
      const prefix = inner.prefix
      switch (inner.localName) {
        case 's':
          put(' '.repeat(Math.min(200, numberAttr(inner, 'c') ?? 1)), style)
          break
        case 'tab':
          put('\t', style)
          break
        case 'line-break':
          put('\n', style)
          break
        case 'span': {
          const name = attr(inner, 'text:style-name')
          const weight = text.styles.value('text', name, 'text-properties', 'fo:font-weight')
          const slant = text.styles.value('text', name, 'text-properties', 'fo:font-style')
          if (text.styles.value('text', name, 'text-properties', 'text:display') === 'none') break
          walk(inner, {
            ...style,
            bold: weight === null ? style.bold : boldOf(weight),
            italic: slant === null ? style.italic : /italic|oblique/.test(slant),
          })
          break
        }
        case 'a':
          if (prefix === 'draw') hung.push(...readDrawing(text, inner))
          else walk(inner, { ...style, href: safeHref(attr(inner, 'xlink:href')) })
          break
        case 'note': {
          const number = text.notes.push([])
          put(`[${number}]`, { bold: false, italic: false })
          text.notes[number - 1] = readBody(text, kid(inner, 'note-body'), 0)
          break
        }
        case 'annotation':
          lose(text.lost, 'comments')
          break
        case 'annotation-end':
        case 'tracked-changes':
        case 'ruby-text':
        case 'hidden-text':
          break
        case 'frame':
        case 'custom-shape':
        case 'rect':
        case 'ellipse':
        case 'line':
        case 'polygon':
        case 'polyline':
        case 'path':
        case 'connector':
        case 'g':
          hung.push(...readDrawing(text, inner))
          break
        default:
          walk(inner, style)
      }
    }
  }
  walk(node, look)
  const joined = joinRuns(runs)
  if (joined.length) {
    joined[0].text = joined[0].text.replace(/^ +/, '')
    joined[joined.length - 1].text = joined[joined.length - 1].text.replace(/ +$/, '')
  }
  return { runs: joined.filter((run) => run.text), hung }
}

/** The bytes a picture tag stands for, wherever the file keeps them. */
export function odfPicture(pack: OfficePackage, image: Element): Uint8Array | null {
  const inline = kid(image, 'binary-data')?.textContent
  if (inline) {
    try {
      return Uint8Array.from(atob(inline.replace(/\s+/g, '')), (ch) => ch.charCodeAt(0))
    } catch {
      return null
    }
  }
  return pack.bytes((attr(image, 'xlink:href') ?? '').replace(/^\.\//, ''))
}

function readDrawing(text: Text, node: Element): DocBlock[] {
  if (node.localName === 'g' || node.localName === 'a') return kids(node).flatMap((child) => readDrawing(text, child))
  const width = odfLength(attr(node, 'svg:width'))
  const height = odfLength(attr(node, 'svg:height'))
  if (node.localName === 'frame') {
    const box = kid(node, 'text-box')
    if (box) return readBody(text, box, 0)
    const object = kid(node, 'object') ?? kid(node, 'object-ole')
    const alt = (kid(node, 'desc') ?? kid(node, 'title'))?.textContent ?? ''
    // A picture can be there in several formats. The first one that can be shown will do.
    for (const image of kids(node, 'image')) {
      const bytes = odfPicture(text.pack, image)
      const block = bytes && imageBlock(bytes, alt, width, height)
      if (block) return [block]
    }
    const table = kid(node, 'table')
    if (table) return readTable(text, table)
    const web = kids(node, 'image').some((image) => /^https?:/i.test(attr(image, 'xlink:href') ?? ''))
    lose(text.lost, object ? 'charts' : web ? 'webPictures' : 'pictures')
    return []
  }
  const inside = readBody(text, node, 0)
  if (!inside.length) lose(text.lost, 'drawings')
  return inside
}

const STARTS_PAGE = /^(?:page|even-page|odd-page)$/

function readParagraph(text: Text, node: Element): DocBlock[] {
  const out: DocBlock[] = []
  const name = attr(node, 'text:style-name')
  const { styles } = text
  const named = styles.chain('paragraph', name)
  const breaks = (side: string) => {
    const own = named[0] && kid(named[0], 'paragraph-properties')?.getAttribute(`fo:break-${side}`)
    return STARTS_PAGE.test(own ?? '')
  }
  if (breaks('before')) out.push({ kind: 'break' })
  const names = named.map((style) => attr(style, 'style:name') ?? '')
  const outline = node.localName === 'h' ? (numberAttr(node, 'outline-level') ?? 1) : null
  const level = outline ?? (names.includes('Title') ? 1 : names.includes('Subtitle') ? 2 : null)
  const { runs, hung } = readInline(text, node, {
    bold: level === null && boldOf(styles.value('paragraph', name, 'text-properties', 'fo:font-weight')),
    italic: /italic|oblique/.test(styles.value('paragraph', name, 'text-properties', 'fo:font-style') ?? ''),
  })
  if (runs.some((run) => run.text.trim())) {
    if (level) out.push({ kind: 'h', level: Math.min(4, Math.max(1, level)) as 1 | 2 | 3 | 4, runs })
    else out.push({ kind: 'p', runs })
  }
  out.push(...hung)
  if (breaks('after')) out.push({ kind: 'break' })
  return out
}

const ODF_FORMATS: Record<string, string> = { i: 'lowerRoman', I: 'upperRoman', a: 'lowerLetter', A: 'upperLetter' }

function readList(text: Text, list: Element, depth: number, inherited: string | null): DocBlock[] {
  const styleName = attr(list, 'text:style-name') ?? inherited
  const style = styleName ? text.styles.lists.get(styleName) : undefined
  const levels = new Map(kids(style ?? null).map((level) => [numberAttr(level, 'level') ?? 1, level]))
  const level = levels.get(depth + 1)
  const ordered = level?.localName === 'list-level-style-number' && !!attr(level, 'style:num-format')
  const id = attr(list, 'xml:id') ?? ''
  const before =
    attr(list, 'text:continue-list') ?? (attr(list, 'text:continue-numbering') === 'true' ? text.lastList : null)
  const counts =
    depth === 0 ? [...((before !== null && text.counts.get(before)) || [])] : (text.counts.get(text.lastList) ?? [])
  if (depth === 0) text.lastList = id || `list ${text.counts.size}`
  text.counts.set(text.lastList, counts)
  if (before === null) counts.length = Math.min(counts.length, depth)

  const markerOf = (): string => {
    if (!ordered || !level) return '•'
    const show = Math.max(1, numberAttr(level, 'display-levels') ?? 1)
    const numbers = Array.from({ length: Math.min(show, depth + 1) }, (_, i) => {
      const at = depth + 1 - Math.min(show, depth + 1) + i
      const format = attr(levels.get(at + 1) ?? null, 'style:num-format') ?? '1'
      return listNumber(counts[at] ?? 1, ODF_FORMATS[format] ?? 'decimal')
    })
    return `${attr(level, 'style:num-prefix') ?? ''}${numbers.join('.')}${attr(level, 'style:num-suffix') ?? ''}`.trim()
  }

  return kids(list).flatMap((item): DocBlock[] => {
    if (item.localName !== 'list-item' && item.localName !== 'list-header') return []
    let marked = item.localName === 'list-header'
    return kids(item).flatMap((child): DocBlock[] => {
      if (child.localName === 'list') return readList(text, child, depth + 1, styleName)
      if (child.localName !== 'p' && child.localName !== 'h') return readBody(text, child, depth)
      return readParagraph(text, child).map((block): DocBlock => {
        if (marked || (block.kind !== 'p' && block.kind !== 'h')) return block
        marked = true
        const start =
          numberAttr(item, 'start-value') ??
          (counts[depth] === undefined ? numberAttr(level ?? null, 'start-value') : null)
        counts[depth] = start ?? (counts[depth] ?? 0) + 1
        counts.length = depth + 1
        const marker = markerOf()
        if (block.kind === 'h')
          return marker === '•' ? block : { ...block, runs: joinRuns([{ text: `${marker} ` }, ...block.runs]) }
        return { kind: 'li', runs: block.runs, depth: Math.min(4, depth), marker }
      })
    })
  })
}

function rowsOf(table: Element): { row: Element; header: boolean }[] {
  return kids(table).flatMap((child) => {
    if (child.localName === 'table-row') return [{ row: child, header: false }]
    if (child.localName === 'table-header-rows') return rowsOf(child).map((one) => ({ ...one, header: true }))
    return ['table-rows', 'table-row-group'].includes(child.localName) ? rowsOf(child) : []
  })
}

function readTable(text: Text, table: Element): DocBlock[] {
  const images: DocBlock[] = []
  const rich: Run[][][] = []
  let header = false
  for (const { row, header: marked } of rowsOf(table)) {
    if (!rich.length) header = marked
    const cells: Run[][] = []
    for (const cell of kids(row)) {
      const runs: Run[] = []
      for (const block of cell.localName === 'table-cell' ? readBody(text, cell, 0) : []) {
        if (block.kind === 'image') images.push(block)
        const own =
          'runs' in block
            ? block.kind === 'li'
              ? [{ text: `${block.marker} ` }, ...block.runs]
              : block.runs
            : block.kind === 'table'
              ? [{ text: block.rows.map((one) => one.join(' ')).join('\n') }]
              : []
        if (runs.length && own.length) runs.push({ text: '\n' })
        runs.push(...own)
      }
      const times = Math.min(200, numberAttr(cell, 'number-columns-repeated') ?? 1)
      for (let i = 0; i < times; i += 1) cells.push(joinRuns(runs))
    }
    const times = Math.min(1000, numberAttr(row, 'number-rows-repeated') ?? 1)
    if (cells.length) for (let i = 0; i < times; i += 1) rich.push(cells)
  }
  if (!rich.length) return images
  const width = Math.max(...rich.map((row) => row.length))
  const full = rich.map((row) => [...row, ...Array.from({ length: width - row.length }, () => [] as Run[])])
  const first = full[0].flat().filter((run) => run.text.trim())
  header = full.length > 1 && (header || (first.length > 0 && first.every((run) => run.bold)))
  const styled = full.some((row, r) =>
    row.flat().some((run) => run.href || ((run.bold || run.italic) && !(header && !r))),
  )
  return [
    { kind: 'table', rows: full.map((row) => row.map(plain)), header, ...(styled ? { rich: full } : {}) },
    ...images,
  ]
}

function readBody(text: Text, holder: Element | null, depth: number): DocBlock[] {
  return kids(holder).flatMap((node): DocBlock[] => {
    switch (node.localName) {
      case 'p':
      case 'h':
        return readParagraph(text, node)
      case 'list':
        return readList(text, node, depth, null)
      case 'table':
        return readTable(text, node)
      case 'tracked-changes':
      case 'annotation':
      case 'sequence-decls':
      case 'variable-decls':
      case 'user-field-decls':
      case 'forms':
        return []
      case 'frame':
      case 'custom-shape':
      case 'g':
        return readDrawing(text, node)
      default:
        return readBody(text, node, depth)
    }
  })
}

const damaged = () =>
  new OfficeError(
    'This OpenDocument file is damaged and could not be read. Open it in LibreOffice and save it again.',
    'यह OpenDocument फ़ाइल ख़राब है और पढ़ी नहीं जा सकी। इसे LibreOffice में खोलकर फिर से सेव करें।',
  )

export async function readOdt(bytes: Uint8Array, language: 'en' | 'hi' = 'en'): Promise<ReadDocument> {
  const pack = await openOdf(bytes)
  const content = pack.xml('content.xml')
  const body = kid(content, 'body', 'text')
  if (!body) throw damaged()
  const styles = pack.xml('styles.xml')
  const lost: Lost = {}
  const text: Text = { pack, styles: new OdfStyles(styles, content), lost, notes: [], counts: new Map(), lastList: '' }
  const blocks = readBody(text, body, 0)
  // The first page starts by itself.
  while (blocks[0]?.kind === 'break') blocks.shift()
  if (text.notes.length) {
    blocks.push({ kind: 'h', level: 3, runs: [{ text: language === 'hi' ? 'टिप्पणियाँ' : 'Notes' }] })
    text.notes.forEach(([first, ...rest], i) => {
      const lead = { text: `[${i + 1}] ` }
      const runs = first && 'runs' in first ? joinRuns([lead, ...first.runs]) : [lead]
      blocks.push({ kind: 'p', runs }, ...(first && !('runs' in first) ? [first] : []), ...rest)
    })
  }
  const running = descendants(styles, 'header', 'footer', 'header-first', 'footer-first', 'header-left', 'footer-left')
  if (running.some((one) => /\p{L}/u.test(one.textContent ?? ''))) lost.headers = 1
  return { blocks, lost }
}

export type SheetTable = { name: string; shown: string[][] }

export async function readOds(bytes: Uint8Array): Promise<{ sheets: SheetTable[]; lost: Lost }> {
  const pack = await openOdf(bytes)
  const content = pack.xml('content.xml')
  const book = kid(content, 'body', 'spreadsheet')
  if (!book) throw damaged()
  const styles = new OdfStyles(pack.xml('styles.xml'), content)
  const lost: Lost = {}
  const sheets: SheetTable[] = []
  for (const table of kids(book, 'table')) {
    if (styles.value('table', attr(table, 'table:style-name'), 'table-properties', 'table:display') === 'false') {
      lose(lost, 'hiddenSheets')
      continue
    }
    const hidden = new Set<number>()
    let column = 0
    for (const one of descendants(table, 'table-column')) {
      const times = numberAttr(one, 'number-columns-repeated') ?? 1
      if (/collapse|filter/.test(attr(one, 'table:visibility') ?? '')) {
        for (let i = 0; i < Math.min(times, 16_384); i += 1) hidden.add(column + i)
      }
      column += times
    }
    const shown: string[][] = []
    let secret = false
    for (const { row } of rowsOf(table)) {
      const cells: string[] = []
      let empty = 0
      for (const cell of kids(row)) {
        const times = numberAttr(cell, 'number-columns-repeated') ?? 1
        const words = kids(cell, 'p')
          .map((p) => cellWords(p))
          .join('\n')
        const value = words || (attr(cell, 'office:value') ?? attr(cell, 'office:string-value') ?? '')
        // Rows end in one empty cell that stands for sixteen thousand of them.
        if (!value) empty += times
        else {
          for (; empty > 0 && cells.length < 16_384; empty -= 1) cells.push('')
          for (let i = 0; i < Math.min(times, 1000); i += 1) cells.push(value)
        }
      }
      if (!cells.length) continue
      if (/collapse|filter/.test(attr(row, 'table:visibility') ?? '')) {
        secret = true
        continue
      }
      if (cells.some((value, c) => value && hidden.has(c))) secret = true
      const seen = cells.filter((_, c) => !hidden.has(c))
      for (let i = 0; i < Math.min(10_000, numberAttr(row, 'number-rows-repeated') ?? 1); i += 1) shown.push(seen)
    }
    if (secret) lose(lost, 'hiddenCells')
    const drawn = descendants(table, 'frame')
    lose(lost, 'charts', drawn.filter((frame) => kid(frame, 'object')).length)
    lose(lost, 'pictures', drawn.filter((frame) => !kid(frame, 'object') && kid(frame, 'image')).length)
    const width = shown.reduce((most, row) => Math.max(most, row.length), 0)
    sheets.push({
      name: attr(table, 'table:name') ?? '',
      shown: shown.map((row) => [...row, ...Array.from({ length: width - row.length }, () => '')]),
    })
  }
  return { sheets, lost }
}

function cellWords(p: Element): string {
  let out = ''
  const walk = (node: Node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) out += (child.textContent ?? '').replace(/[\t\r\n ]+/g, ' ')
      else if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as Element
        if (el.localName === 's') out += ' '.repeat(Math.min(200, numberAttr(el, 'c') ?? 1))
        else if (el.localName === 'tab') out += ' '
        else if (el.localName === 'line-break') out += '\n'
        else if (el.localName !== 'annotation') walk(el)
      }
    }
  }
  walk(p)
  return out
}
