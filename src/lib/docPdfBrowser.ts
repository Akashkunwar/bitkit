/**
 * Document blocks into a PDF, drawn with the browser's own fonts.
 *
 * The fonts built into PDF readers only know Latin letters. For every other
 * script, and for signs such as ₹, the browser lays the text out instead: it
 * already has the fonts and knows how letters join. Each page is drawn as a
 * picture, then the words are written over it invisibly (pdfTextLayer.ts), so
 * the PDF can still be searched, selected and copied from.
 *
 * Pages are cut between lines and table rows, measured before anything is
 * drawn. pagePdf.ts then draws them.
 */
import { cellRuns, plain, type DocBlock, type Run, type TableBlock } from './docBlocks'
import type { PdfOptions } from './docPdf'
import { mmToPx, PAPER_PX } from './docThemes'
import { cutPages, layoutRoom, lineSpans, sheetsToPdf, type PageCut, type Sheet, type Span } from './pagePdf'
import { planSections, type TableFit } from './tableFit'
import { dropControls } from './winAnsi'

export { cutPages, packGrey } from './pagePdf'

/** Canvas pixels per CSS pixel: 3 is 288 DPI, sharp in print. */
const SCALE = 3

/** Room at the sides for the outer half of a table border. */
const BLEED = 2

const FONTS = `Helvetica, Arial, 'Noto Sans', sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji'`
const MONO = `'Courier New', Courier, ui-monospace, monospace`

/** Sizes follow blocksToPdf, so both routes give the same document. */
const CSS = `
.pdf-root, .pdf-page { all: initial; display: block; box-sizing: border-box; font-family: ${FONTS}; font-size: 11pt; line-height: 1.5;
  color: #000; overflow-wrap: anywhere; text-rendering: geometricPrecision; -webkit-text-size-adjust: none; text-size-adjust: none; }
.pdf-root { position: relative; }
.pdf-page { position: relative; overflow: hidden; background: #fff; }
.pdf-page *, .pdf-root * { box-sizing: border-box; }
.b { display: block; margin: 0; white-space: pre-line; }
.p { padding-bottom: 2.2mm; }
.h { font-weight: 700; line-height: 1.35; padding-bottom: 1.5mm; }
.h1 { font-size: 17pt; padding-top: 4mm; }
.h2 { font-size: 14pt; padding-top: 3mm; }
.h3 { font-size: 12pt; padding-top: 3mm; }
.h4 { padding-top: 3mm; }
.li { display: flex; padding-bottom: 0.8mm; }
.li > .m { flex: 0 0 auto; min-width: 5mm; padding-inline-end: 1.5mm; white-space: nowrap; }
.li > .t { flex: 1 1 0; min-width: 0; }
.pre { white-space: pre-wrap; tab-size: 4; font-family: ${MONO}; font-size: 9pt; padding: 2mm 0; }
.mono { font-family: ${MONO}; }
.bold { font-weight: 700; }
.italic { font-style: italic; }
.gap { height: 2.5mm; }
.image { padding-bottom: 2.5mm; }
.image img { display: block; }
a { color: inherit; text-decoration: underline; }
.table { display: table; border-collapse: collapse; width: 100%; font-size: 9pt; line-height: 1.4; table-layout: fixed; overflow-wrap: anywhere; }
.tr { display: table-row; }
.td { display: table-cell; vertical-align: top; border: 0.2mm solid #c8c8c8; padding: 0.38em 0.5em; white-space: pre-line; }
.td.right { text-align: right; }
.tr.head .td { background: #f3f5f5; font-weight: 700; }
.body { position: absolute; overflow: hidden; }
.running { position: absolute; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.running.top { font-size: 10pt; font-weight: 700; color: #5a5a5a; }
.running.foot { font-size: 9pt; color: #787878; text-align: center; }
`

function el(className: string, text?: string): HTMLDivElement {
  const node = document.createElement('div')
  node.className = className
  if (text !== undefined) node.textContent = dropControls(text)
  return node
}

function appendRuns(parent: HTMLElement, runs: Run[]): void {
  for (const run of runs) {
    const span = document.createElement(run.href ? 'a' : 'span')
    if (run.href) span.setAttribute('href', run.href)
    const classes = [run.bold && 'bold', run.italic && 'italic', run.mono && 'mono'].filter(Boolean)
    if (classes.length) span.className = classes.join(' ')
    span.textContent = dropControls(run.text)
    parent.append(span)
  }
}

/** The largest a picture can be shown, in CSS pixels. */
type Room = { width: number; height: number }

function tableElement(block: TableBlock, { widths, scale }: TableFit): HTMLElement {
  const table = el('b table')
  table.style.fontSize = `${9 * scale}pt`
  block.rows.forEach((_, i) => {
    const tr = el(block.header && i === 0 ? 'tr head' : 'tr')
    widths.forEach((width, c) => {
      const td = el(block.right?.[c] ? 'td right' : 'td')
      const runs = cellRuns(block, i, c)
      // Numbers beside each other stay lined up, whatever way the words in them run.
      if (!block.right?.[c]) td.dir = 'auto'
      if (i === 0) td.style.width = `${width}px`
      if (runs.some((run) => run.bold || run.italic || run.mono || run.href)) appendRuns(td, runs)
      else td.textContent = dropControls(plain(runs))
      tr.append(td)
    })
    table.append(tr)
  })
  return table
}

function elementFor(block: Exclude<DocBlock, { kind: 'break' } | TableBlock>, room: Room): HTMLElement {
  if (block.kind === 'image') {
    const holder = el('b image')
    const image = document.createElement('img')
    const share = Math.min(1, room.width / block.width, (room.height - 12) / block.height)
    image.src = block.src
    image.alt = block.alt
    image.style.width = `${block.width * share}px`
    image.style.height = `${block.height * share}px`
    holder.append(image)
    return holder
  }
  if (block.kind === 'li') {
    const item = el('b li')
    const words = block.runs.map((run) => run.text).join('')
    // The marker sits on the side the text starts from.
    item.dir = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(words) ? 'rtl' : 'ltr'
    item.style.paddingInlineStart = `${block.depth * 5}mm`
    const text = el('t')
    appendRuns(text, block.runs)
    item.append(el('m', block.marker), text)
    return item
  }
  const node = el(block.kind === 'pre' ? 'b pre' : block.kind === 'h' ? `b h h${block.level}` : 'b p')
  node.dir = 'auto'
  if (block.kind === 'pre') node.textContent = dropControls(block.text)
  else appendRuns(node, block.runs)
  return node
}

/** Everything in one stretch between page breaks that a page cut must not go through. */
function spansOf(elements: HTMLElement[], origin: number, pageHeight: number): Span[] {
  const out: Span[] = []
  for (const element of elements) {
    const box = element.getBoundingClientRect()
    if (element.classList.contains('table')) {
      const rows = [...(element.children as HTMLCollectionOf<HTMLElement>)]
      const first = rows[0]?.classList.contains('head') && rows.length > 1 ? rows[0].getBoundingClientRect().height : 0
      const head = first < pageHeight / 3 ? first : 0
      rows.forEach((row, i) => {
        const rect = row.getBoundingClientRect()
        const names = i === 0 && first > 0
        const more = i > 0 && head ? { head } : {}
        const inside = rect.height > pageHeight * 0.6 ? lineSpans(row, origin) : []
        if (inside.length) out.push(...inside.map((span) => ({ ...span, ...more })))
        else out.push({ top: rect.top - origin, bottom: rect.bottom - origin, keepWithNext: names, ...more })
      })
      continue
    }
    if (element.classList.contains('image')) {
      out.push({ top: box.top - origin, bottom: element.firstElementChild!.getBoundingClientRect().bottom - origin })
      continue
    }
    const keepWithNext = element.classList.contains('h')
    out.push(...lineSpans(element, origin).map((span) => ({ ...span, keepWithNext })))
  }
  return out
}

/** The part of a block that shows on a page. A long table gives only its rows on that page, under its column names. */
function sliceOf(element: HTMLElement, origin: number, cut: PageCut): HTMLElement | null {
  const box = element.getBoundingClientRect()
  const head = cut.head ?? 0
  let top = box.top - origin
  if (top + box.height <= cut.top || top >= cut.bottom) return null
  let copy: HTMLElement
  if (element.classList.contains('table')) {
    copy = element.cloneNode(false) as HTMLElement
    const rows = [...(element.children as HTMLCollectionOf<HTMLElement>)]
    const shown = rows.filter((row) => {
      const rect = row.getBoundingClientRect()
      return rect.bottom - origin > cut.top + 0.5 && rect.top - origin < cut.bottom - 0.5
    })
    if (!shown.length) return null
    const start = shown[0].getBoundingClientRect().top - origin
    top = start
    if (head && shown[0] !== rows[0] && start <= cut.top + 0.5) {
      copy.append(rows[0].cloneNode(true))
      top -= head
      // The rest of a cut row would show through above the names, so the names cover it.
      if (start < cut.top - 0.5) {
        const names = copy.firstElementChild as HTMLElement
        const cover = `translateY(${cut.top - start}px)`
        for (const cell of names.children as HTMLCollectionOf<HTMLElement>) {
          cell.style.transform = cover
          cell.style.zIndex = '1'
          cell.style.position = 'relative'
        }
      }
    }
    for (const row of shown) copy.append(row.cloneNode(true))
    // The first row sets the widths, and it may be on another page.
    ;[...rows[0].children].forEach((cell, c) => {
      const target = copy.firstElementChild?.children[c] as HTMLElement | undefined
      if (target) target.style.width = `${cell.getBoundingClientRect().width}px`
    })
  } else {
    copy = element.cloneNode(true) as HTMLElement
  }
  copy.style.position = 'absolute'
  copy.style.left = `${BLEED}px`
  copy.style.width = `${box.width}px`
  copy.style.top = `${top - cut.top + head}px`
  return copy
}

export async function blocksToBrowserPdf(
  blocks: DocBlock[],
  opts: PdfOptions,
  onProgress?: (page: number, total: number) => void,
): Promise<Blob> {
  const upright = PAPER_PX[opts.pageSize]
  const margin = mmToPx(Math.max(6, opts.marginMm))
  const heading = dropControls(opts.header || opts.title || '').replace(/\s+/g, ' ')
  const footer = dropControls(opts.footer ?? '').replace(/\s+/g, ' ')
  const bodyTop = margin + (heading ? mmToPx(4) : 0)
  const roomOn = (landscape: boolean) => {
    const [width, height] = landscape ? [upright.height, upright.width] : [upright.width, upright.height]
    return {
      page: { width, height },
      body: { width: width - margin * 2, height: height - margin - mmToPx(6) - bodyTop },
    }
  }

  const pen = document.createElement('canvas').getContext('2d')
  if (pen) pen.font = `12px ${FONTS}`
  const sections = planSections(blocks, {
    ...{ standing: roomOn(false).body.width, lying: roomOn(true).body.width },
    pad: 7,
    measure: (text) => pen?.measureText(text).width ?? text.length * 6.5,
    ...{ direction: opts.direction, wide: opts.wide },
  })
  if (sections.some(({ landscape }) => Object.values(roomOn(landscape).body).some((side) => side < 60))) {
    throw new Error('Those margins leave no room for text.')
  }

  const { root: shadow, close } = layoutRoom(CSS)
  try {
    const parts = sections.map((section) => {
      const { page, body } = roomOn(section.landscape)
      const root = el('pdf-root')
      root.style.width = `${body.width}px`
      const elements = section.blocks.map((block) => {
        const element = block.kind === 'table' ? tableElement(block, section.fits.get(block)!) : elementFor(block, body)
        if (block.kind === 'table') root.append(el('b gap'), element, el('b gap'))
        else root.append(element)
        return element
      })
      shadow.append(root)
      return { root, elements, page, body }
    })
    await document.fonts?.ready
    await Promise.all([...shadow.querySelectorAll('img')].map((image) => image.decode().catch(() => undefined)))

    const pages = parts.flatMap(({ root, elements, page, body }) => {
      const origin = root.getBoundingClientRect().top
      const cuts = cutPages(spansOf(elements, origin, body.height), body.height)
      return (cuts.length ? cuts : [{ top: 0, bottom: 0 }]).map((cut) => ({ elements, origin, cut, page, body }))
    })

    const sheetAt = (n: number): Sheet => {
      const { elements, origin, cut, page, body: room } = pages[n]
      const sheet = el('pdf-page')
      sheet.style.cssText = `width:${page.width}px;height:${page.height}px`

      const body = el('body')
      const height = Math.ceil(cut.bottom - cut.top + (cut.head ?? 0)) + 1
      body.style.cssText = `left:${margin - BLEED}px;top:${bodyTop}px;width:${room.width + BLEED * 2}px;height:${height}px`
      for (const element of elements) {
        const slice = sliceOf(element, origin, cut)
        if (slice) body.append(slice)
      }
      if (heading) {
        const top = el('running top', heading)
        top.dir = 'auto'
        top.style.cssText = `left:${margin}px;width:${room.width}px;top:${margin - mmToPx(3) - 14}px`
        sheet.append(top)
      }
      sheet.append(body)
      const foot = el('running foot', footer ? `${footer}  ·  ${n + 1}` : String(n + 1))
      foot.style.cssText = `left:${margin}px;width:${room.width}px;top:${page.height - margin + mmToPx(4) - 13}px`
      sheet.append(foot)
      shadow.append(sheet)
      return { element: sheet, body, ...page }
    }

    return await sheetsToPdf(pages.length, sheetAt, {
      ...{ css: CSS, scale: SCALE, title: heading, onProgress },
      ...{ holders: '.m, .td, .b, .running', picturesApart: true },
    })
  } finally {
    close()
  }
}
