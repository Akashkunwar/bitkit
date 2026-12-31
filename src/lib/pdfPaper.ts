/**
 * A sheet to write on: text, rules, boxes and pictures at places given in
 * millimetres from the top left corner. Text sizes are in points.
 *
 * Invoices, business documents and exported notes are drawn with it. It loads
 * the PDF library when a sheet is opened, so a page may import this file freely.
 *
 *     const paper = await openPaper({ texts: [invoice.from, invoice.notes] })
 *     paper.setFont('bold').setSize(22).text('Invoice', 18, 22)
 *     const blob = await paper.finish()
 */
import type { Color, PDFDocument, PDFFont, PDFImage, PDFPage } from '@cantoo/pdf-lib'
import { PAGE_SIZES } from './pageLayout'
import { loadPdfLib, type PdfLib } from './pdfLib'
import { addLink } from './pdfLink'
import { dropControls, isWinAnsi, toLatinTwins } from './winAnsi'

/** PDF points in a millimetre. */
const PT = 72 / 25.4
/** Fetched along with any other script, for the labels, numbers and signs a sheet adds itself. */
const BASIC = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + '–—·•'
/** Distance between lines given together, as a share of the letter size. */
const LINE = 1.15

export type PaperStyle = 'normal' | 'bold' | 'italic' | 'bolditalic'
export type PaperFamily = 'helvetica' | 'courier'

export type PaperOptions = {
  size?: 'a4' | 'letter'
  title?: string
  /**
   * Every text that may hold something other than Latin letters. Without any,
   * the fonts built into PDF readers are used and the file stays tiny. With
   * some, the whole sheet is set in Noto Sans, so Hindi names print properly.
   */
  texts?: string[]
  /** More text to have letters for if the sheet turns out to need Noto Sans, but which is no reason to use it. */
  needed?: string[]
}

/** Text as the built-in fonts can draw it. */
const latin = (text: string) => toLatinTwins(dropControls(text))

function needsUnicode(texts: string[]): boolean {
  return texts.some((text) => [...latin(text)].some((ch) => !isWinAnsi(ch)))
}

export type PaperPicture = { width: number; height: number; image: PDFImage }

export class PdfPaper {
  /** Of the page that is being written on, in millimetres. */
  width: number
  height: number
  private page!: PDFPage
  private face!: PDFFont
  private family: PaperFamily = 'helvetica'
  private size = 10
  private ink: Color
  private rule: Color
  private fill: Color
  private ruleWidth = 0.2

  constructor(
    private readonly lib: PdfLib,
    private readonly pdf: PDFDocument,
    private paperSize: readonly [number, number],
    private readonly fonts: Record<PaperFamily, Record<PaperStyle, PDFFont>>,
    private readonly wrap: (
      font: Pick<PDFFont, 'widthOfTextAtSize'>,
      text: string,
      size: number,
      width: number,
    ) => string[],
    /** Set in Noto Sans, which covers more than the built-in fonts. */
    readonly unicode: boolean,
  ) {
    this.width = paperSize[0] / PT
    this.height = paperSize[1] / PT
    this.ink = lib.grayscale(0)
    this.rule = lib.grayscale(0)
    this.fill = lib.grayscale(1)
    this.setFont('normal')
    this.addPage()
  }

  /** Lays the page on its side, or stands it up again. Only before anything is written on it. */
  turn(): this {
    this.pdf.removePage(this.pdf.getPageCount() - 1)
    return this.addPage(this.width < this.height)
  }

  /** Like the page before it, unless it is told to lie or to stand. */
  addPage(landscape?: boolean): this {
    if (landscape !== undefined && landscape !== this.paperSize[0] > this.paperSize[1]) {
      this.paperSize = [this.paperSize[1], this.paperSize[0]]
      this.width = this.paperSize[0] / PT
      this.height = this.paperSize[1] / PT
    }
    this.page = this.pdf.addPage([this.paperSize[0], this.paperSize[1]])
    return this
  }

  setFont(style: PaperStyle, family: PaperFamily = 'helvetica'): this {
    this.family = family
    this.face = this.fonts[family][style]
    return this
  }

  setSize(points: number): this {
    this.size = points
    return this
  }

  /** Greys from 0, black, to 255, white. */
  setInk(grey: number): this {
    this.ink = this.lib.grayscale(grey / 255)
    return this
  }

  setRule(grey: number, width = 0.2): this {
    this.rule = this.lib.grayscale(grey / 255)
    this.ruleWidth = width
    return this
  }

  setFill(red: number, green: number, blue: number): this {
    this.fill = this.lib.rgb(red / 255, green / 255, blue / 255)
    return this
  }

  private clean(text: string): string {
    const plain = this.unicode && this.family === 'helvetica' ? dropControls(text) : latin(text)
    return plain.replaceAll('\t', '    ')
  }

  /**
   * In points. The library's own figure for a built-in font moves pairs such as "Yo" closer together, but the letters
   * are then drawn without that, so text set to the right would stick out past the margin.
   */
  private widthOf(text: string, size: number): number {
    if (this.unicode && this.family === 'helvetica') return this.face.widthOfTextAtSize(text, size)
    let width = 0
    for (const letter of text) width += this.face.widthOfTextAtSize(letter, size)
    return width
  }

  /** Width of one line in the current font and size. */
  measure(text: string): number {
    return this.widthOf(this.clean(text), this.size) / PT
  }

  /** Breaks text into lines that fit. Line breaks already in it stay. */
  split(text: string, width: number): string[] {
    const font = { widthOfTextAtSize: (line: string, size: number) => this.widthOf(line, size) }
    return this.wrap(font, this.clean(text), this.size, width * PT)
  }

  /** `y` is the line the letters stand on. Several lines go below one another. */
  text(lines: string | string[], x: number, y: number, align: 'left' | 'center' | 'right' = 'left'): this {
    const step = (this.size * LINE) / PT
    ;(Array.isArray(lines) ? lines : [lines]).forEach((line, i) => {
      const shown = this.clean(line).replace(/[\r\n]+/g, ' ')
      if (!shown.trim()) return
      const width = align === 'left' ? 0 : this.measure(shown)
      this.page.drawText(shown, {
        x: (x - (align === 'right' ? width : width / 2)) * PT,
        y: this.paperSize[1] - (y + i * step) * PT,
        size: this.size,
        font: this.face,
        color: this.ink,
      })
    })
    return this
  }

  line(x1: number, y1: number, x2: number, y2: number): this {
    this.page.drawLine({
      start: { x: x1 * PT, y: this.paperSize[1] - y1 * PT },
      end: { x: x2 * PT, y: this.paperSize[1] - y2 * PT },
      thickness: this.ruleWidth * PT,
      color: this.rule,
    })
    return this
  }

  box(x: number, y: number, width: number, height: number, kind: 'outline' | 'filled' = 'outline'): this {
    this.page.drawRectangle({
      x: x * PT,
      y: this.paperSize[1] - (y + height) * PT,
      width: width * PT,
      height: height * PT,
      ...(kind === 'filled' ? { color: this.fill } : { borderColor: this.rule, borderWidth: this.ruleWidth * PT }),
    })
    return this
  }

  /** Reads a PNG or JPEG data address. Null when it is neither, or damaged. */
  async readPicture(dataUrl: string): Promise<PaperPicture | null> {
    try {
      const image = dataUrl.startsWith('data:image/png')
        ? await this.pdf.embedPng(dataUrl)
        : dataUrl.startsWith('data:image/jpeg')
          ? await this.pdf.embedJpg(dataUrl)
          : null
      return image && image.width > 0 && image.height > 0 ? { width: image.width, height: image.height, image } : null
    } catch {
      return null
    }
  }

  picture({ image }: PaperPicture, x: number, y: number, width: number, height: number): this {
    this.page.drawImage(image, {
      x: x * PT,
      y: this.paperSize[1] - (y + height) * PT,
      width: width * PT,
      height: height * PT,
    })
    return this
  }

  /** Opens an address when this part of the page is pressed. */
  link(href: string, x: number, y: number, width: number, height: number): this {
    addLink(this.lib, this.page, href, { x: x * PT, y: y * PT, width: width * PT, height: height * PT })
    return this
  }

  async finish(): Promise<Blob> {
    const bytes = await this.pdf.save()
    return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' })
  }
}

export async function openPaper({ size = 'a4', title, texts = [], needed = [] }: PaperOptions = {}): Promise<PdfPaper> {
  const [lib, { embedUnicodeFont, wrapToWidth }] = await Promise.all([loadPdfLib(), import('./pdfFonts')])
  const { PDFDocument, StandardFonts } = lib
  const pdf = await PDFDocument.create()
  pdf.setCreator('BitKit')
  pdf.setProducer('BitKit')
  if (title?.trim()) pdf.setTitle(dropControls(title).trim())

  const built = (name: keyof typeof StandardFonts) => pdf.embedFont(StandardFonts[name])
  const courier = {
    normal: await built('Courier'),
    bold: await built('CourierBold'),
    italic: await built('CourierOblique'),
    bolditalic: await built('CourierBoldOblique'),
  }
  const unicode = needsUnicode(texts)
  let helvetica: Record<PaperStyle, PDFFont>
  if (unicode) {
    // Noto Sans has no slanted letters for most scripts, so italics are drawn upright.
    const all = [...texts, ...needed, BASIC]
    const normal = await embedUnicodeFont(pdf, all)
    const bold = await embedUnicodeFont(pdf, all, { bold: true })
    helvetica = { normal, bold, italic: normal, bolditalic: bold }
  } else {
    helvetica = {
      normal: await built('Helvetica'),
      bold: await built('HelveticaBold'),
      italic: await built('HelveticaOblique'),
      bolditalic: await built('HelveticaBoldOblique'),
    }
  }
  return new PdfPaper(lib, pdf, PAGE_SIZES[size], { helvetica, courier }, wrapToWidth, unicode)
}
