/**
 * Reading Word (.docx) files into document blocks.
 *
 * Kept: words with bold, italics and links, headings, lists with their numbers,
 * tables, pictures, text boxes, foot and end notes, and text that sits in
 * content controls. Columns, colours, fonts, page headers and charts are not,
 * and what was left out is counted so that the page can say so.
 */
import { blockText, plain, safeHref, type DocBlock, type ImageBlock, type Run } from './docBlocks'
import { cutPicture, imageBlock, type Cut } from './docPicture'
import { listNumber } from './listNumber'
import {
  attr,
  choices,
  descendants,
  emuToPx,
  isOldContainer,
  kid,
  kids,
  lose,
  numberAttr,
  OfficeError,
  OfficePackage,
  parseXml,
  type Lost,
  type Relation,
} from './officeXml'

export type ReadDocument = { blocks: DocBlock[]; lost: Lost }

type Level = { ordered: boolean; format: string; text: string | null; start: number }
type Numbering = { levels: Map<string, Level>; family: Map<string, string> }
type Style = { heading: 1 | 2 | 3 | 4 | null; bold?: boolean; italic?: boolean; numId?: string; ilvl?: string }
type Note = { kind: 'footnote' | 'endnote'; id: string }

type Word = {
  numbering: Numbering
  counters: Map<string, number[]>
  styles: Map<string, Style>
  relations: Map<string, Relation>
  picture: (path: string) => Uint8Array | null
  /** Notes in the order the text refers to them. */
  notes: Note[]
  lost: Lost
  /** Pictures that are cropped or turned are redrawn once everything is read. */
  cuts: Map<ImageBlock, { cut: Cut; turn: 0 | 90 | 180 | 270 }>
}

/** Word writes `<w:b/>` for on and `<w:b w:val="0"/>` for off. */
function toggled(el: Element | null, name: string): boolean | undefined {
  const mark = kid(el, name)
  if (!mark) return undefined
  const value = attr(mark, 'val')
  return value === null || !['0', 'false', 'off', 'none'].includes(value)
}

function readNumbering(root: Element | null): Numbering {
  const numbering: Numbering = { levels: new Map(), family: new Map() }
  const abstract = new Map<string, Map<string, Level>>()
  const readLevel = (lvl: Element): Level => {
    const format = attr(kid(lvl, 'numFmt'), 'val') ?? 'bullet'
    return {
      format,
      ordered: format !== 'bullet' && format !== 'none',
      text: attr(kid(lvl, 'lvlText'), 'val'),
      start: numberAttr(kid(lvl, 'start'), 'val') ?? 1,
    }
  }
  for (const one of kids(root, 'abstractNum')) {
    const levels = new Map(kids(one, 'lvl').map((lvl) => [attr(lvl, 'ilvl') ?? '0', readLevel(lvl)]))
    abstract.set(attr(one, 'abstractNumId') ?? '', levels)
  }
  for (const num of kids(root, 'num')) {
    const id = attr(num, 'numId') ?? ''
    const base = attr(kid(num, 'abstractNumId'), 'val') ?? ''
    // Lists that share a definition go on counting, unless one says to start again.
    let own = false
    for (const [ilvl, level] of abstract.get(base) ?? []) numbering.levels.set(`${id}:${ilvl}`, level)
    for (const override of kids(num, 'lvlOverride')) {
      const ilvl = attr(override, 'ilvl') ?? '0'
      const full = kid(override, 'lvl')
      const level = full ? readLevel(full) : numbering.levels.get(`${id}:${ilvl}`)
      const start = numberAttr(kid(override, 'startOverride'), 'val')
      if (level) numbering.levels.set(`${id}:${ilvl}`, start === null ? level : { ...level, start })
      own ||= start !== null || !!full
    }
    numbering.family.set(id, own ? `own ${id}` : base)
  }
  return numbering
}

/** The number in front of a paragraph, such as "2.1" or "b)". Null for a paragraph outside any list. */
function markerFor(word: Word, numId: string | null, ilvl: string): { marker: string; depth: number } | null {
  if (!numId || numId === '0') return null
  const depth = Math.min(8, Math.max(0, Number(ilvl) || 0))
  const level = word.numbering.levels.get(`${numId}:${depth}`)
  if (!level?.ordered) return { marker: '•', depth }
  const family = word.numbering.family.get(numId) ?? numId
  const counts = word.counters.get(family) ?? []
  word.counters.set(family, counts)
  counts[depth] = counts[depth] === undefined ? level.start : counts[depth] + 1
  // A new item starts every list below it again.
  counts.length = depth + 1
  const marker = (level.text ?? `%${depth + 1}.`).replace(/%(\d)/g, (_, digit: string) => {
    const at = Number(digit) - 1
    const other = word.numbering.levels.get(`${numId}:${at}`)
    return listNumber(counts[at] ?? other?.start ?? 1, other?.format ?? 'decimal')
  })
  return { marker: marker.trim() || `${counts[depth]}.`, depth }
}

export function headingLevel(name: string | null): 1 | 2 | 3 | 4 | null {
  if (!name) return null
  const normalised = name.replace(/([a-z])([A-Z0-9])/g, '$1 $2').trim()
  if (/^title$/i.test(normalised)) return 1
  if (/^subtitle$/i.test(normalised)) return 2
  const match = /^heading\s*([1-9])$/i.exec(normalised)
  return match ? (Math.min(4, Number(match[1])) as 1 | 2 | 3 | 4) : null
}

/** Style ids are translated in some versions of Word ("berschrift1"), and the names are not. */
function readStyles(root: Element | null): Map<string, Style> {
  const found = new Map(kids(root, 'style').map((style) => [attr(style, 'styleId') ?? '', style]))
  const styles = new Map<string, Style>()
  const read = (id: string, trail: string[]): Style => {
    const known = styles.get(id)
    if (known) return known
    const style = found.get(id)
    if (!style || trail.includes(id)) return { heading: null }
    const base = attr(kid(style, 'basedOn'), 'val')
    const parent = base ? read(base, [...trail, id]) : { heading: null }
    const name = attr(kid(style, 'name'), 'val')
    const outline = numberAttr(kid(style, 'pPr', 'outlineLvl'), 'val')
    const byOutline = outline !== null && outline < 9 ? (Math.min(4, outline + 1) as 1 | 2 | 3 | 4) : null
    const rPr = kid(style, 'rPr')
    const numPr = kid(style, 'pPr', 'numPr')
    const made: Style = {
      heading: headingLevel(name) ?? headingLevel(id) ?? byOutline ?? (outline === null ? parent.heading : null),
      bold: toggled(rPr, 'b') ?? parent.bold,
      italic: toggled(rPr, 'i') ?? parent.italic,
      numId: attr(kid(numPr, 'numId'), 'val') ?? parent.numId,
      ilvl: attr(kid(numPr, 'ilvl'), 'val') ?? parent.ilvl,
    }
    styles.set(id, made)
    return made
  }
  for (const id of found.keys()) read(id, [])
  return styles
}

/** Signs from the fonts Symbol and Wingdings, which few devices have. */
export const SYMBOLS: Record<string, string> = {
  ...{ f0b7: '•', f0a7: '▪', f0a8: '☐', f06e: '■', f076: '❖', f0d8: '➢', f0e0: '→', f0fc: '✓', f0f0: '⇒' },
  ...{ f0fe: '☑', f0fd: '☒', f0fb: '✗', f071: '❑', f06f: '□', f0df: '←', f0e8: '➔', f0b0: '°', f0b1: '±' },
  ...{
    f0b4: '×',
    f0b8: '÷',
    f061: 'α',
    f062: 'β',
    f06d: 'μ',
    f070: 'π',
    f0d2: '®',
    f0d3: '©',
    f0d4: '™',
    f0a3: '≤',
    f0b3: '≥',
  },
}

type Inline = Run | { block: DocBlock; before: boolean } | 'page'

const isRun = (item: Inline): item is Run => item !== 'page' && !('block' in item)

/** A field in the text, such as a link or a page number: first its code, then what it shows. */
type Field = { code: string; showing: boolean; href?: string }

const PASS_THROUGH = new Set([
  'ins',
  'moveTo',
  'smartTag',
  'customXml',
  'sdt',
  'sdtContent',
  'dir',
  'bdo',
  'oMathPara',
  'rt',
])
const REMOVED = new Set(['del', 'moveFrom'])

/** Everything in one paragraph: its words, and the pictures and text boxes that hang on it. */
function readInline(word: Word, p: Element, base: Style): Inline[] {
  const out: Inline[] = []
  const fields: Field[] = []

  const put = (text: string, rPr: Element | null, href?: string) => {
    if (!text) return
    const code = fields.some((field) => !field.showing)
    if (code || toggled(rPr, 'vanish')) return
    const style = word.styles.get(attr(kid(rPr, 'rStyle'), 'val') ?? '')
    const bold = toggled(rPr, 'b') ?? style?.bold ?? base.bold ?? false
    const italic = toggled(rPr, 'i') ?? style?.italic ?? base.italic ?? false
    const link = safeHref(href ?? [...fields].reverse().find((field) => field.href)?.href)
    const run: Run = {
      text,
      ...(bold ? { bold } : {}),
      ...(italic ? { italic } : {}),
      ...(link ? { href: link } : {}),
    }
    const last = out[out.length - 1]
    if (last && isRun(last) && !!last.bold === bold && !!last.italic === italic && last.href === link) last.text += text
    else out.push(run)
  }

  const hasText = () => out.some((item) => isRun(item) && item.text.trim())

  const readRun = (r: Element, href?: string) => {
    const rPr = kid(r, 'rPr')
    const walk = (nodes: Element[]) => {
      for (const node of nodes) {
        switch (node.localName) {
          case 't':
            put(node.textContent ?? '', rPr, href)
            break
          case 'tab':
          case 'ptab':
            put('\t', rPr, href)
            break
          case 'noBreakHyphen':
            put('-', rPr, href)
            break
          case 'cr':
            put('\n', rPr, href)
            break
          case 'br':
            if (attr(node, 'type') === 'page') out.push('page')
            else put('\n', rPr, href)
            break
          case 'sym': {
            const code = (attr(node, 'char') ?? '').toLowerCase()
            const at = parseInt(code, 16)
            put(SYMBOLS[code] ?? (at >= 0xf000 ? '•' : at ? String.fromCodePoint(at) : ''), rPr, href)
            break
          }
          case 'footnoteReference':
          case 'endnoteReference': {
            const kind = node.localName === 'endnoteReference' ? 'endnote' : 'footnote'
            word.notes.push({ kind, id: attr(node, 'id') ?? '' })
            put(`[${word.notes.length}]`, rPr)
            break
          }
          case 'fldChar': {
            const type = attr(node, 'fldCharType')
            const field = fields[fields.length - 1]
            if (type === 'begin') {
              fields.push({ code: '', showing: false })
              const box = kid(node, 'ffData', 'checkBox')
              if (box) {
                fields[fields.length - 1].showing = true
                put((toggled(box, 'checked') ?? toggled(box, 'default')) ? '☑' : '☐', rPr)
              }
            } else if (type === 'separate' && field) {
              field.showing = true
              field.href = linkOf(field.code)
            } else if (type === 'end') fields.pop()
            break
          }
          case 'instrText':
            if (fields.length) fields[fields.length - 1].code += node.textContent ?? ''
            break
          case 'AlternateContent':
            for (const choice of choices(node)) {
              const size = out.length
              const lost = JSON.stringify(word.lost)
              walk(choice)
              if (out.length > size || JSON.stringify(word.lost) !== lost) break
            }
            break
          case 'drawing':
          case 'pict':
          case 'object':
            for (const block of drawingBlocks(word, node)) out.push({ block, before: !hasText() })
            break
          case 'ruby':
            for (const part of kids(kid(node, 'rubyBase'), 'r')) readRun(part, href)
            break
        }
      }
    }
    walk(kids(r))
  }

  const walk = (node: Element, href?: string) => {
    for (const child of kids(node)) {
      const name = child.localName
      if (name === 'r') readRun(child, href)
      else if (name === 'hyperlink') {
        const relation = word.relations.get(attr(child, 'r:id') ?? attr(child, 'id') ?? '')
        const place = attr(child, 'anchor')
        walk(
          child,
          relation?.external ? relation.target + (place && !relation.target.includes('#') ? `#${place}` : '') : href,
        )
      } else if (name === 'fldSimple') walk(child, linkOf(attr(child, 'instr') ?? '') ?? href)
      else if (name === 'oMath') put(mathText(child), null, href)
      else if (name === 'AlternateContent') {
        const holder = choices(child)[0]
        for (const part of holder ?? []) if (part.localName === 'r') readRun(part, href)
      } else if (PASS_THROUGH.has(name)) walk(child, href)
      else if (REMOVED.has(name)) continue
    }
  }
  walk(p)
  return out
}

/** The address in a field such as `HYPERLINK "https://example.com" \o "Tip"`. */
export function linkOf(code: string): string | undefined {
  const found = /^\s*HYPERLINK\s+(?:"([^"]+)"|([^\s\\]\S*))/i.exec(code)
  return found?.[1] ?? found?.[2]
}

/** A sum in one line: fractions with a slash, powers with ^. */
function mathText(node: Element): string {
  const inside = (el: Element | null) => (el ? kids(el).map(mathText).join('') : '')
  const wrapped = (text: string) => (/^[\p{L}\p{N}.]*$/u.test(text) ? text : `(${text})`)
  switch (node.localName) {
    case 't':
      return node.textContent ?? ''
    case 'f':
      return `${wrapped(inside(kid(node, 'num')))}/${wrapped(inside(kid(node, 'den')))}`
    case 'sSup':
      return `${inside(kid(node, 'e'))}^${wrapped(inside(kid(node, 'sup')))}`
    case 'sSub':
      return `${inside(kid(node, 'e'))}_${wrapped(inside(kid(node, 'sub')))}`
    case 'rad':
      return `${inside(kid(node, 'deg'))}√${wrapped(inside(kid(node, 'e')))}`
    case 'nary':
      return `${attr(kid(node, 'naryPr', 'chr'), 'val') ?? '∫'}${wrapped(inside(kid(node, 'sub')))}${wrapped(inside(kid(node, 'sup')))} ${inside(kid(node, 'e'))}`
    case 'd':
      return `(${kids(node, 'e').map(inside).join(', ')})`
    default:
      return inside(node)
  }
}

/** Children with every "one of these" replaced by the first choice. */
function flat(el: Element): Element[] {
  return kids(el).flatMap((child) => (child.localName === 'AlternateContent' ? (choices(child)[0] ?? []) : [child]))
}

function pointsToPx(value: string | undefined): number | undefined {
  const found = /^(-?[\d.]+)\s*(pt|in|cm|mm|px|pc)?$/i.exec(value?.trim() ?? '')
  if (!found) return undefined
  const unit = { pt: 96 / 72, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, px: 1, pc: 16 }[(found[2] ?? 'px').toLowerCase()]!
  return Number(found[1]) * unit
}

const cutOf = (el: Element | null): Cut => {
  const side = (name: string) => (numberAttr(el, name) ?? 0) / 100_000
  return { left: side('l'), top: side('t'), right: side('r'), bottom: side('b') }
}

/** The pictures and text boxes of one drawing. */
function drawingBlocks(word: Word, drawing: Element): DocBlock[] {
  const out: DocBlock[] = []
  const place = kid(drawing, 'inline') ?? kid(drawing, 'anchor')
  const about = kid(place, 'docPr')
  if (attr(about, 'hidden') === '1') return out
  const description = attr(about, 'descr') || attr(about, 'title') || ''
  const extent = kid(place, 'extent')
  const whole = { width: numberAttr(extent, 'cx'), height: numberAttr(extent, 'cy') }
  const pictures = descendants(place, 'pic').length
  let told = false

  const addPicture = (id: string | null, alt: string, width?: number, height?: number, cut?: Cut, angle = 0) => {
    const path = word.relations.get(id ?? '')
    const bytes = path && !path.external ? word.picture(path.target) : null
    const image = bytes ? imageBlock(bytes, alt, width, height) : null
    if (!image) {
      lose(word.lost, path?.external ? 'webPictures' : 'pictures')
      told = true
      return
    }
    const turn = ((((Math.round(angle / 90) * 90) % 360) + 360) % 360) as 0 | 90 | 180 | 270
    if (turn || (cut && Object.values(cut).some(Boolean))) {
      word.cuts.set(image, { cut: cut ?? { left: 0, top: 0, right: 0, bottom: 0 }, turn })
    }
    out.push(image)
  }

  const visit = (node: Element) => {
    for (const child of flat(node)) {
      switch (child.localName) {
        case 'pic': {
          const blip = descendants(child, 'blip')[0] ?? null
          const own = kid(child, 'spPr', 'xfrm')
          const size = kid(own, 'ext')
          const single = pictures === 1
          const width = (single ? whole.width : null) ?? numberAttr(size, 'cx')
          const height = (single ? whole.height : null) ?? numberAttr(size, 'cy')
          const angle = (numberAttr(own, 'rot') ?? 0) / 60_000
          addPicture(
            attr(blip, 'r:embed') ?? attr(blip, 'r:link'),
            description || attr(kid(child, 'nvPicPr', 'cNvPr'), 'descr') || '',
            width ? emuToPx(width) : undefined,
            height ? emuToPx(height) : undefined,
            cutOf(kid(child, 'blipFill', 'srcRect')),
            angle,
          )
          break
        }
        case 'imagedata': {
          // The older way to place a picture, with its size written like CSS.
          const css = attr(child.parentElement, 'style') ?? ''
          const length = (name: string) =>
            pointsToPx(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, 'i').exec(css)?.[1])
          const alt = attr(child.parentElement, 'alt') || attr(child, 'title') || ''
          addPicture(attr(child, 'r:id') ?? attr(child, 'r:embed'), alt, length('width'), length('height'))
          break
        }
        case 'txbxContent':
          out.push(...readBlocks(word, child))
          break
        case 'chart':
          lose(word.lost, 'charts')
          told = true
          break
        case 'relIds':
          lose(word.lost, 'diagrams')
          told = true
          break
        default:
          visit(child)
      }
    }
  }
  visit(drawing)
  // A ruled line across the page is no loss.
  const shapes = descendants(drawing, 'wsp', 'shape', 'rect', 'oval', 'line', 'roundrect')
  if (!out.length && !told && shapes.some((shape) => attr(shape, 'hr') === null)) lose(word.lost, 'drawings')
  return out
}

function readParagraph(word: Word, p: Element): DocBlock[] {
  const out: DocBlock[] = []
  const pPr = kid(p, 'pPr')
  const styleId = attr(kid(pPr, 'pStyle'), 'val')
  const style = word.styles.get(styleId ?? '') ?? { heading: headingLevel(styleId) }
  const numPr = kid(pPr, 'numPr')
  const outline = numberAttr(kid(pPr, 'outlineLvl'), 'val')
  const level = style.heading ?? (outline !== null && outline < 9 ? (Math.min(4, outline + 1) as 1 | 2 | 3 | 4) : null)

  if (toggled(pPr, 'pageBreakBefore')) out.push({ kind: 'break' })
  const items = readInline(word, p, level ? { heading: level } : style)
  const words = items.some((item) => isRun(item) && item.text.trim())
  const listed = words
    ? markerFor(
        word,
        attr(kid(numPr, 'numId'), 'val') ?? style.numId ?? null,
        attr(kid(numPr, 'ilvl'), 'val') ?? style.ilvl ?? '0',
      )
    : null

  let runs: Run[] = []
  let first = true
  const flush = () => {
    if (runs.some((run) => run.text.trim())) {
      const marker = first ? listed : null
      if (level) {
        const number = marker && marker.marker !== '•' ? [{ text: `${marker.marker} ` }] : []
        out.push({ kind: 'h', level, runs: number.length ? joinRuns([...number, ...runs]) : runs })
      } else if (marker) out.push({ kind: 'li', runs, depth: Math.min(4, marker.depth), marker: marker.marker })
      else out.push({ kind: 'p', runs })
      first = false
    }
    runs = []
  }
  for (const item of items) if (typeof item === 'object' && 'block' in item && item.before) out.push(item.block)
  for (const item of items) {
    if (item === 'page') {
      flush()
      out.push({ kind: 'break' })
    } else if (isRun(item)) runs.push(item)
  }
  flush()
  for (const item of items) if (typeof item === 'object' && 'block' in item && !item.before) out.push(item.block)
  return out
}

export function joinRuns(runs: Run[]): Run[] {
  const out: Run[] = []
  for (const run of runs) {
    const last = out[out.length - 1]
    if (last && !!last.bold === !!run.bold && !!last.italic === !!run.italic && last.href === run.href)
      last.text += run.text
    else out.push({ ...run })
  }
  return out
}

/** What a cell says as one line of runs, and the pictures in it, which go below the table. */
function readCell(word: Word, tc: Element): { runs: Run[]; images: DocBlock[] } {
  const runs: Run[] = []
  const images: DocBlock[] = []
  for (const block of readBlocks(word, tc)) {
    if (block.kind === 'image') images.push(block)
    if (block.kind === 'image' || block.kind === 'break') continue
    const own: Run[] =
      block.kind === 'table' || block.kind === 'pre'
        ? [{ text: blockText(block).replaceAll('\t', ' ') }]
        : block.kind === 'li'
          ? [{ text: `${block.marker} ` }, ...block.runs]
          : block.runs
    if (runs.length && own.length) runs.push({ text: '\n' })
    runs.push(...own)
  }
  const joined = joinRuns(runs)
  if (joined.length) {
    joined[0].text = joined[0].text.trimStart()
    joined[joined.length - 1].text = joined[joined.length - 1].text.trimEnd()
  }
  return { runs: joined.filter((run) => run.text), images }
}

function unwrapped(el: Element, wanted: string): Element[] {
  return kids(el).flatMap((child) => {
    if (child.localName === wanted) return [child]
    return ['sdt', 'sdtContent', 'customXml', 'ins'].includes(child.localName) ? unwrapped(child, wanted) : []
  })
}

function readTable(word: Word, tbl: Element): DocBlock[] {
  const rich: Run[][][] = []
  const images: DocBlock[] = []
  let header = false
  for (const tr of unwrapped(tbl, 'tr')) {
    const trPr = kid(tr, 'trPr')
    if (kid(trPr, 'del')) continue
    const row: Run[][] = Array.from({ length: numberAttr(kid(trPr, 'gridBefore'), 'val') ?? 0 }, () => [])
    for (const tc of unwrapped(tr, 'tc')) {
      const tcPr = kid(tc, 'tcPr')
      const merge = kid(tcPr, 'vMerge')
      const cell = readCell(word, tc)
      images.push(...cell.images)
      // The rest of a cell that goes on over several rows is empty.
      row.push(merge && attr(merge, 'val') !== 'restart' ? [] : cell.runs)
      const span = Math.min(200, numberAttr(kid(tcPr, 'gridSpan'), 'val') ?? 1)
      for (let i = 1; i < span; i += 1) row.push([])
    }
    if (!row.length) continue
    if (!rich.length) {
      const filled = row.flat().filter((run) => run.text.trim())
      header =
        !!toggled(trPr, 'tblHeader') || styledHeader(tbl) || (filled.length > 0 && filled.every((run) => run.bold))
    }
    rich.push(row)
  }
  if (!rich.length) return images
  const width = Math.max(...rich.map((row) => row.length))
  for (const row of rich) while (row.length < width) row.push([])
  header &&= rich.length > 1
  const rows = rich.map((row) => row.map(plain))
  const styled = rich.some((row, r) =>
    row.some((cell) => cell.some((run) => run.href || ((run.bold || run.italic) && !(header && r === 0)))),
  )
  return [{ kind: 'table', rows, header, ...(styled ? { rich } : {}) }, ...images]
}

/** Table styles draw the first row differently, unless the table says not to. A plain grid does not. */
function styledHeader(tbl: Element): boolean {
  const tblPr = kid(tbl, 'tblPr')
  const style = attr(kid(tblPr, 'tblStyle'), 'val')
  if (!style || /^(?:TableGrid|TableNormal|a|a\d+)$/i.test(style)) return false
  const look = kid(tblPr, 'tblLook')
  const first = attr(look, 'firstRow')
  return first === null ? (parseInt(attr(look, 'val') ?? '0', 16) & 0x20) !== 0 : first === '1' || first === 'true'
}

/** Paragraphs and tables, wherever they sit: Word wraps them in content controls, tracked changes and more. */
function readBlocks(word: Word, holder: Element): DocBlock[] {
  return kids(holder).flatMap((node): DocBlock[] => {
    const name = node.localName
    if (name === 'p') return readParagraph(word, node)
    if (name === 'tbl') return readTable(word, node)
    if (name === 'AlternateContent') {
      for (const choice of choices(node)) {
        const blocks = choice.flatMap((one) =>
          one.localName === 'p' ? readParagraph(word, one) : readBlocks(word, one),
        )
        if (blocks.length) return blocks
      }
      return []
    }
    return PASS_THROUGH.has(name) ? readBlocks(word, node) : []
  })
}

type Parts = {
  numbering?: Element | null
  styles?: Element | null
  relations?: Map<string, Relation>
  picture?: Word['picture']
  note?: (note: Note, word: Word) => DocBlock[]
  notesTitle?: string
}

function readBody(root: Element, parts: Parts): ReadDocument & Pick<Word, 'cuts'> {
  const word: Word = {
    numbering: readNumbering(parts.numbering ?? null),
    counters: new Map(),
    styles: readStyles(parts.styles ?? null),
    relations: parts.relations ?? new Map(),
    picture: parts.picture ?? (() => null),
    notes: [],
    lost: {},
    cuts: new Map(),
  }
  const blocks = readBlocks(word, descendants(root, 'body')[0] ?? root)
  if (word.notes.length && parts.note) {
    const listed: DocBlock[] = []
    // A note can refer to another one, so the list may grow while it is read.
    for (let i = 0; i < word.notes.length; i += 1) {
      const [first, ...rest] = parts.note(word.notes[i], word)
      const lead = { text: `[${i + 1}] ` }
      if (first && 'runs' in first) {
        const [start, ...others] = first.runs
        listed.push(
          { kind: 'p', runs: joinRuns([lead, { ...start, text: start.text.trimStart() }, ...others]) },
          ...rest,
        )
      } else if (first) listed.push({ kind: 'p', runs: [lead] }, first, ...rest)
    }
    if (listed.length) blocks.push({ kind: 'h', level: 3, runs: [{ text: parts.notesTitle ?? 'Notes' }] }, ...listed)
  }
  return { blocks, lost: word.lost, cuts: word.cuts }
}

export function docxBlocksFromXml(documentXml: string, numberingXml: string | null = null): DocBlock[] {
  const root = parseXml(documentXml)
  if (!root) throw new Error('That .docx has an unreadable document part.')
  return readBody(root, { numbering: numberingXml ? parseXml(numberingXml) : null }).blocks
}

export async function readWordFile(bytes: Uint8Array, language: 'en' | 'hi' = 'en'): Promise<ReadDocument> {
  const pack = await OfficePackage.open(bytes)
  const main =
    [...pack.relations('').values()].find((one) => one.type === 'officeDocument')?.target ?? 'word/document.xml'
  const source = pack.text(main) ?? pack.text('word/document.xml')
  if (source === null) {
    throw new OfficeError(
      'That file is not a Word .docx (no word/document.xml inside). A legacy .doc has to be re-saved as .docx first.',
      'यह Word की .docx फ़ाइल नहीं है। पुरानी .doc फ़ाइल को पहले .docx में सेव करें।',
    )
  }
  const root = parseXml(source)
  if (!root) {
    throw new OfficeError(
      'This Word file is damaged and could not be read. Open it in Word or Google Docs and save it again.',
      'यह Word फ़ाइल ख़राब है और पढ़ी नहीं जा सकी। इसे Word या Google Docs में खोलकर फिर से सेव करें।',
    )
  }
  const relations = pack.relations(main)
  const part = (type: string) => [...relations.values()].filter((one) => one.type === type && !one.external)
  const xmlOf = (type: string) => {
    const path = part(type)[0]?.target
    return path ? pack.xml(path) : null
  }
  const notes = { footnote: part('footnotes')[0]?.target, endnote: part('endnotes')[0]?.target }
  const roots = {
    footnote: notes.footnote ? pack.xml(notes.footnote) : null,
    endnote: notes.endnote ? pack.xml(notes.endnote) : null,
  }

  const { blocks, lost, cuts } = readBody(root, {
    numbering: xmlOf('numbering'),
    styles: xmlOf('styles'),
    relations,
    picture: (path) => pack.bytes(path),
    notesTitle: language === 'hi' ? 'टिप्पणियाँ' : 'Notes',
    note: ({ kind, id }, word) => {
      const note = kids(roots[kind], kind).find((one) => attr(one, 'id') === id)
      if (!note) return []
      // A note has links and pictures of its own.
      return readBlocks({ ...word, relations: pack.relations(notes[kind]!) }, note)
    },
  })

  const running = [...part('header'), ...part('footer')].filter(({ target }) =>
    descendants(pack.xml(target), 't').some((t) => /\p{L}/u.test(t.textContent ?? '')),
  )
  if (running.length) lose(lost, 'headers')
  lose(lost, 'comments', kids(xmlOf('comments'), 'comment').length)

  const done: DocBlock[] = []
  for (const block of blocks) {
    const cut = block.kind === 'image' ? cuts.get(block) : undefined
    done.push(cut && block.kind === 'image' ? await cutPicture(block, cut.cut, cut.turn) : block)
  }
  return { blocks: done, lost }
}

export async function readDocx(bytes: Uint8Array): Promise<DocBlock[]> {
  if (isOldContainer(bytes)) throw new Error('That file is not a Word .docx.')
  return (await readWordFile(bytes)).blocks
}
