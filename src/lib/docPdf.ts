import { blocksToText, cellRuns, type DocBlock, type ImageBlock, type Run, type TableBlock } from './docBlocks'
import { openPaper, type PaperFamily, type PaperPicture, type PaperStyle, type PdfPaper } from './pdfPaper'
import { planSections, type PageDirection, type TableFit, type WideTables } from './tableFit'
import { dropControls, toLatinTwins, unsupportedChars } from './winAnsi'

export type PdfOptions = {
  pageSize: 'a4' | 'letter'
  marginMm: number
  header?: string
  footer?: string
  /** Printed top-left on page one when no header is given. */
  title?: string
  /** `auto` turns only the pages with a table that is too wide for a standing page. Standing when left out. */
  direction?: PageDirection
  /** Smaller letters for a wide table, or the columns that do not fit on pages of their own. */
  wide?: WideTables
}

/** Letters in a table, in points, and the room around them in millimetres. */
const TABLE_SIZE = 9
const CELL_PAD = 1.6

type Seg = { text: string; font: PaperFamily; style: PaperStyle; width: number; href?: string }

function styleOf(run: Run, base: PaperStyle): PaperStyle {
  const bold = run.bold || base === 'bold' || base === 'bolditalic'
  const italic = run.italic || base === 'italic' || base === 'bolditalic'
  if (bold && italic) return 'bolditalic'
  if (bold) return 'bold'
  if (italic) return 'italic'
  return 'normal'
}

/**
 * Wraps a run of styled text into lines of positioned segments.
 *
 * PdfPaper.split knows one font at a time, so mixed bold and italic text has
 * to be measured token by token. Tokens wider than the column
 * (a long URL, say) are hard-split rather than allowed to run off the page.
 */
function layoutRuns(
  doc: PdfPaper,
  runs: Run[],
  maxWidth: number,
  size: number,
  base: PaperStyle,
  keepIndent = false,
): Seg[][] {
  doc.setSize(size)
  const lines: Seg[][] = []
  let line: Seg[] = []
  let width = 0

  const push = () => {
    // Trailing spaces would otherwise shift the next line's start.
    while (line.length && !line[line.length - 1].text.trim()) line.pop()
    lines.push(line)
    line = []
    width = 0
  }

  for (const run of runs) {
    const font = run.mono ? 'courier' : 'helvetica'
    const style = styleOf(run, base)
    const { href } = run
    doc.setFont(style, font)
    for (const raw of run.text.split(/(\n|[^\S\n]+)/)) {
      if (!raw) continue
      if (raw === '\n') {
        push()
        continue
      }
      const token = raw.replaceAll('\t', '    ')
      let w = doc.measure(token)
      if (w > maxWidth && token.trim()) {
        // Hard-split an unbreakable token so it cannot escape the column.
        for (const piece of doc.split(token, maxWidth)) {
          const pw = doc.measure(piece)
          if (width + pw > maxWidth && line.length) push()
          line.push({ text: piece, font, style, width: pw, href })
          width += pw
        }
        continue
      }
      if (width + w > maxWidth && line.length) {
        if (!token.trim()) continue
        push()
        w = doc.measure(token)
      }
      if (!line.length && !token.trim() && !(keepIndent && !lines.length)) continue
      line.push({ text: token, font, style, width: w, href })
      width += w
    }
  }
  if (line.length) push()
  return lines.length ? lines : [[]]
}

/** Text as the built-in fonts will draw it. */
function latinText(text: string): string {
  return toLatinTwins(dropControls(text))
}

function latinBlock(block: DocBlock): DocBlock {
  if (block.kind === 'break' || block.kind === 'image') return block
  if (block.kind === 'pre') return { ...block, text: latinText(block.text) }
  const latinRuns = (runs: Run[]) => runs.map((run) => ({ ...run, text: latinText(run.text) }))
  if (block.kind === 'table') {
    return {
      ...block,
      rows: block.rows.map((row) => row.map(latinText)),
      ...(block.rich ? { rich: block.rich.map((row) => row.map(latinRuns)) } : {}),
    }
  }
  const runs = latinRuns(block.runs)
  return block.kind === 'li' ? { ...block, runs, marker: latinText(block.marker) } : { ...block, runs }
}

function latinOptions(opts: PdfOptions): PdfOptions {
  const clean = (text?: string) => (text ? latinText(text).replace(/\s+/g, ' ') : text)
  return { ...opts, header: clean(opts.header), footer: clean(opts.footer), title: clean(opts.title) }
}

/** Characters the built-in PDF fonts have no letter for, in order of first use. */
export function undrawableChars(text: string): string[] {
  return unsupportedChars(latinText(text))
}

function undrawableIn(blocks: DocBlock[], opts: PdfOptions): string[] {
  return undrawableChars([opts.header || opts.title || '', opts.footer ?? '', blocksToText(blocks)].join('\n'))
}

/**
 * Blocks into a PDF, whatever script they are in.
 *
 * Latin text goes through the fonts built into every PDF reader, which gives a
 * tiny file. Anything else is drawn with the browser's fonts instead. The
 * built-in fonts must never be handed a character they lack: it would not show
 * as a gap, it would show as different letters.
 */
export async function documentToPdf(
  blocks: DocBlock[],
  opts: PdfOptions,
  onProgress?: (page: number, total: number) => void,
): Promise<Blob> {
  const ready = blocks.some((block) => block.kind === 'image')
    ? await (await import('./docPicture')).drawablePictures(blocks)
    : blocks
  if (!undrawableIn(ready, opts).length) return blocksToPdf(ready, opts)
  const { blocksToBrowserPdf } = await import('./docPdfBrowser')
  return blocksToBrowserPdf(ready, opts, onProgress)
}

/** Latin text only. Use `documentToPdf` unless the text is known to be plain Latin. */
export async function blocksToPdf(source: DocBlock[], options: PdfOptions): Promise<Blob> {
  const missing = undrawableIn(source, options)
  if (missing.length) {
    throw new Error(`The built-in PDF fonts cannot draw ${missing.slice(0, 6).join(' ')}.`)
  }
  const opts = latinOptions(options)
  const margin = Math.max(6, opts.marginMm)
  const doc = await openPaper({ size: opts.pageSize, title: opts.header || opts.title })
  const sides = [doc.width, doc.height]
  // Letters are measured one by one in any case, so each only once.
  const letters = new Map<string, number>()
  const measure = (text: string) => {
    let width = 0
    for (const letter of text) {
      let one = letters.get(letter)
      if (one === undefined) letters.set(letter, (one = doc.measure(letter)))
      width += one
    }
    return width
  }
  doc.setFont('normal').setSize(TABLE_SIZE)
  const sections = planSections(source.map(latinBlock), {
    ...{ standing: sides[0] - margin * 2, lying: sides[1] - margin * 2, pad: CELL_PAD, measure },
    ...{ direction: opts.direction, wide: opts.wide },
  })
  const heading = opts.header || opts.title || ''

  let y = margin
  let pageNum = 1
  let maxWidth = 0
  let bottom = 0
  const top = margin + (heading ? 4 : 0)

  const measurePage = () => {
    maxWidth = doc.width - margin * 2
    bottom = doc.height - margin - 6
    if (maxWidth < 16 || bottom - margin < 16) throw new Error('Those margins leave no room for text.')
    y = top
  }

  const paintChrome = () => {
    if (heading) {
      doc.setFont('bold')
      doc.setSize(10)
      doc.setInk(90)
      doc.text(
        layoutRuns(doc, [{ text: heading }], maxWidth, 10, 'bold')[0]
          .map((part) => part.text)
          .join(''),
        margin,
        margin - 3,
      )
      doc.setInk(0)
    }
    doc.setFont('normal')
    doc.setSize(9)
    doc.setInk(120)
    const label = opts.footer ? `${opts.footer}  ·  ${pageNum}` : String(pageNum)
    doc.text(label, doc.width / 2, doc.height - margin + 4, 'center')
    doc.setInk(0)
  }

  const newPage = (landscape?: boolean) => {
    paintChrome()
    doc.addPage(landscape)
    pageNum += 1
    measurePage()
  }

  const ensure = (need: number) => {
    if (y + need > bottom && y > top) newPage()
  }

  /** One line of text. The size has to be set. */
  const drawLine = (line: Seg[], start: number, at: number, size: number) => {
    let x = start
    for (let s = 0; s < line.length;) {
      // One call for words in the same font, so they are copied as one piece.
      const { font, style, href } = line[s]
      let text = ''
      let width = 0
      for (; s < line.length && line[s].font === font && line[s].style === style && line[s].href === href; s += 1) {
        text += line[s].text
        width += line[s].width
      }
      doc.setFont(style, font)
      doc.text(text, x, at)
      if (href) {
        const height = size * 0.353
        doc.setRule(0, size * 0.018)
        doc.line(x, at + height * 0.13, x + width, at + height * 0.13)
        doc.link(href, x, at - height * 0.85, width, height * 1.15)
      }
      x += width
    }
  }

  const drawLines = (lines: Seg[][], size: number, leading: number, indent = 0, firstPrefix = '', prefixWidth = 5) => {
    lines.forEach((line, i) => {
      ensure(leading)
      doc.setSize(size)
      if (i === 0 && firstPrefix) {
        doc.setFont('normal')
        doc.text(firstPrefix, margin + Math.max(0, indent - prefixWidth), y)
      }
      drawLine(line, margin + indent, y, size)
      y += leading
    })
  }

  const drawTable = (table: TableBlock, { widths, scale }: TableFit) => {
    const size = TABLE_SIZE * scale
    const pad = CELL_PAD * Math.max(0.6, scale)
    const leading = 4.4 * scale
    const total = widths.reduce((sum, width) => sum + width, 0)

    const layoutRow = (index: number) => {
      const bold = table.header && index === 0
      const cells = widths.map((width, c) => {
        const runs = cellRuns(table, index, c)
        return layoutRuns(doc, runs, Math.max(1, width - pad * 2), size, bold ? 'bold' : 'normal')
      })
      return { bold, cells, count: Math.max(1, ...cells.map((lines) => lines.length)) }
    }

    /** The lines `from` to `to` of a row, with its box. */
    const paintRow = ({ bold, cells }: ReturnType<typeof layoutRow>, from: number, to: number) => {
      const height = (to - from) * leading + pad * 2
      // `y` is where letters stand, and the box begins above them.
      const above = y - leading + 1.4 * scale - 0.4
      doc.setRule(200, 0.15)
      if (bold) {
        doc.setFill(243, 245, 245)
        doc.box(margin, above, total, height, 'filled')
      }
      let x = margin
      cells.forEach((lines, c) => {
        doc.setSize(size)
        lines.slice(from, to).forEach((line, i) => {
          const width = line.reduce((sum, part) => sum + part.width, 0)
          const start = table.right?.[c] ? x + widths[c] - pad - width : x + pad
          drawLine(line, start, y + pad - 0.6 + i * leading, size)
        })
        x += widths[c]
      })
      doc.setRule(200, 0.15)
      doc.box(margin, above, total, height)
      let rule = margin
      for (let c = 0; c < widths.length - 1; c += 1) {
        rule += widths[c]
        doc.line(rule, above, rule, above + height)
      }
      y += height
    }
    const heightOf = (count: number) => count * leading + pad * 2

    const head = table.header && table.rows.length > 1 ? layoutRow(0) : null
    const again = head && heightOf(head.count) < (bottom - top) / 3 ? head : null
    const turnPage = () => {
      newPage()
      y += 2
      if (again) paintRow(again, 0, again.count)
    }

    y += 2
    table.rows.forEach((_, index) => {
      const row = index === 0 && head ? head : layoutRow(index)
      // The names of the columns do not stay alone at the foot of a page.
      const need = heightOf(row.count) + (index === 0 && head ? leading + pad * 2 : 0)
      const whole = bottom - top - 2 - (again ? heightOf(again.count) : 0)
      if (y + need > bottom && y > top + 2.1 && need <= whole) {
        if (index === 0) {
          newPage()
          y += 2
        } else turnPage()
      }
      // A row that no page can hold goes on from page to page.
      let from = 0
      while (from < row.count) {
        const room = Math.floor((bottom - y - pad * 2) / leading)
        if (row.count - from <= room || (room < 1 && y <= top + 2.1)) {
          paintRow(row, from, row.count)
          break
        }
        if (room >= 1) {
          paintRow(row, from, from + room)
          from += room
        }
        turnPage()
      }
    })
    y += 3 * Math.max(0.6, scale)
  }

  const pictures = new Map<string, PaperPicture | null>()
  const drawImage = async (block: ImageBlock) => {
    if (!pictures.has(block.src)) pictures.set(block.src, await doc.readPicture(block.src))
    const picture = pictures.get(block.src)
    if (!picture) {
      if (block.alt)
        drawLines(layoutRuns(doc, [{ text: `[${block.alt}]`, italic: true }], maxWidth, 11, 'normal'), 11, 5.6)
      return
    }
    const [wide, high] = [(block.width * 25.4) / 96, (block.height * 25.4) / 96]
    const share = Math.min(1, maxWidth / wide, (bottom - top) / high)
    ensure(high * share)
    // Text stands on `y`, a picture hangs from it.
    const above = y - 3.5
    doc.picture(picture, margin, above, wide * share, high * share)
    y = above + high * share + 7.5
  }

  for (const [n, section] of sections.entries()) {
    if (n) newPage(section.landscape)
    else {
      if (section.landscape) doc.turn()
      measurePage()
    }
    for (const block of section.blocks) {
      if (block.kind === 'h') {
        const size = block.level === 1 ? 17 : block.level === 2 ? 14 : block.level === 3 ? 12 : 11
        y += block.level === 1 ? 4 : 3
        const lines = layoutRuns(doc, block.runs, maxWidth, size, 'bold')
        // With the first line of what it stands over.
        ensure(lines.length * size * 0.52 + 8)
        drawLines(lines, size, size * 0.52)
        y += 1.5
      } else if (block.kind === 'pre') {
        y += 2
        // Code keeps its own lines and indentation.
        const lines = block.text
          .replace(/\r\n?/g, '\n')
          .replaceAll('\t', '    ')
          .split('\n')
          .flatMap((text) => layoutRuns(doc, [{ text, mono: true }], maxWidth, 9, 'normal', true))
        drawLines(lines, 9, 4.4)
        y += 2
      } else if (block.kind === 'li') {
        doc.setFont('normal').setSize(11)
        const mark = Math.max(5, doc.measure(block.marker) + 1.5)
        const indent = block.depth * 5 + mark
        drawLines(layoutRuns(doc, block.runs, maxWidth - indent, 11, 'normal'), 11, 5.6, indent, block.marker, mark)
        y += 0.8
      } else if (block.kind === 'table') {
        drawTable(block, section.fits.get(block)!)
      } else if (block.kind === 'image') {
        await drawImage(block)
      } else {
        drawLines(layoutRuns(doc, block.runs, maxWidth, 11, 'normal'), 11, 5.6)
        y += 2.2
      }
    }
  }

  paintChrome()
  return doc.finish()
}

/**
 * What to tell a visitor before a PDF that needs the browser's fonts: the look
 * is right, the file is larger. Null when the built-in fonts cover everything.
 */
export function nonLatinWarning(text: string, language: 'en' | 'hi' = 'en'): string | null {
  const missing = undrawableChars(text)
  if (!missing.length) return null
  // Vowel signs and accents have no shape on their own, so show whole letters.
  const letters = missing.filter((ch) => !/\p{M}/u.test(ch))
  const sample = (letters.length ? letters : missing).slice(0, 6).join(' ')
  return language === 'hi'
    ? `PDF के अपने फ़ॉन्ट में ये अक्षर नहीं हैं: ${sample}। इसलिए पन्ने आपके ब्राउज़र के फ़ॉन्ट से बनेंगे और हर अक्षर सही दिखेगा। टेक्स्ट चुन और खोज सकेंगे, बस फ़ाइल थोड़ी बड़ी होगी।`
    : `The built-in PDF fonts do not have these characters: ${sample}. The pages will be drawn with your browser's fonts instead, so every letter looks right. You can still select and search the text, but the file is larger.`
}
