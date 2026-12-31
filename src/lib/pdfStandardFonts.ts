/**
 * Puts a font into files that only name one. Every reader brings its own
 * Helvetica, Times and Courier, so many PDFs leave them out, and look different
 * in twenty years. The fonts used here have the same letter widths, so no line
 * moves.
 */
import {
  PDFArray,
  PDFName,
  PDFNumber,
  type PDFRef,
  StandardFonts,
  type PDFContext,
  type PDFDict,
  type PDFDocument,
} from '@cantoo/pdf-lib'
import { N, dictAt, nameAt } from './pdfObjects'

type Family = 'sans' | 'serif' | 'fixed' | 'symbol' | 'dingbats'
type Style = 0 | 1 | 2 | 3

const FILES: Record<Family, string[]> = {
  sans: [
    'LiberationSans-Regular.ttf',
    'LiberationSans-Bold.ttf',
    'LiberationSans-Italic.ttf',
    'LiberationSans-BoldItalic.ttf',
  ],
  serif: ['FoxitSerif.pfb', 'FoxitSerifBold.pfb', 'FoxitSerifItalic.pfb', 'FoxitSerifBoldItalic.pfb'],
  fixed: ['FoxitFixed.pfb', 'FoxitFixedBold.pfb', 'FoxitFixedItalic.pfb', 'FoxitFixedBoldItalic.pfb'],
  symbol: ['FoxitSymbol.pfb'],
  dingbats: ['FoxitDingbats.pfb'],
}

const METRICS: Record<Family, StandardFonts[]> = {
  sans: [
    StandardFonts.Helvetica,
    StandardFonts.HelveticaBold,
    StandardFonts.HelveticaOblique,
    StandardFonts.HelveticaBoldOblique,
  ],
  serif: [
    StandardFonts.TimesRoman,
    StandardFonts.TimesRomanBold,
    StandardFonts.TimesRomanItalic,
    StandardFonts.TimesRomanBoldItalic,
  ],
  fixed: [
    StandardFonts.Courier,
    StandardFonts.CourierBold,
    StandardFonts.CourierOblique,
    StandardFonts.CourierBoldOblique,
  ],
  symbol: [StandardFonts.Symbol],
  dingbats: [StandardFonts.ZapfDingbats],
}

/** Where the letters of the font files differ from the widths Adobe published. */
const OWN_WIDTHS: Partial<Record<Family, Record<number, number>[]>> = {
  sans: [0, 1, 2, 3].map(() => ({ 0x9f: 667, 0xaf: 552, 0xb1: 549, 0xb5: 576, 0xf7: 549 })),
  serif: [{ 0x80: 722, 0x9f: 722 }, { 0x80: 722, 0x9f: 722 }, { 0x9f: 556 }, { 0x80: 667, 0x9f: 611 }],
  dingbats: [Object.fromEntries(Array.from({ length: 14 }, (_, i) => [0x80 + i, 278]))],
}

/** Which of the known fonts a name means, or null. "ABCDEF+Arial,Bold" and "TimesNewRomanPS-BoldMT" both count. */
export function knownFont(name: string): { family: Family; style: Style } | null {
  const plain = name.replace(/^[A-Z]{6}\+/, '').replace(/[\s_]/g, '')
  const match =
    /^(Arial|Helvetica|LiberationSans|TimesNewRoman|Times|LiberationSerif|CourierNew|Courier|LiberationMono|Symbol|ZapfDingbats)(?:PS|MT|Std|New)*(.*)$/i.exec(
      plain,
    )
  if (!match) return null
  const rest = match[2].replace(/[-,]/g, '')
  if (!/^(?:Roman|Regular|Normal|Bold|Italic|Oblique|MT|PS)*$/i.test(rest)) return null
  const first = match[1].toLowerCase()
  if (first === 'symbol' || first === 'zapfdingbats') {
    return rest ? null : { family: first === 'symbol' ? 'symbol' : 'dingbats', style: 0 }
  }
  const family = /^(?:arial|helv|liberationsans)/.test(first)
    ? 'sans'
    : /^(?:cour|liberationmono)/.test(first)
      ? 'fixed'
      : 'serif'
  return { family, style: ((/bold/i.test(rest) ? 1 : 0) + (/italic|oblique/i.test(rest) ? 2 : 0)) as Style }
}

/** The dictionary that holds the font file, for simple and for composite fonts. */
export function descriptorOf(context: PDFContext, font: PDFDict): PDFDict | null {
  const below = context.lookup(font.get(N('DescendantFonts')))
  const owner = below instanceof PDFArray ? dictAt(context, below.get(0)) : font
  return dictAt(context, owner?.get(N('FontDescriptor')))
}

export function isEmbedded(context: PDFContext, font: PDFDict): boolean {
  if (nameAt(context, font.get(N('Subtype'))) === 'Type3') return true
  const descriptor = descriptorOf(context, font)
  return ['FontFile', 'FontFile2', 'FontFile3'].some((key) => context.lookup(descriptor?.get(N(key))))
}

type Encoder = { encodeUnicodeCodePoint: (point: number) => { code: number; name: string } }

export type FontLoader = (file: string) => Promise<Uint8Array>

/** Fills in fonts of one document. Each file goes in once, however many fonts use it. */
export function fontFiller(doc: PDFDocument, load: FontLoader) {
  const { context } = doc
  const files = new Map<string, PDFRef>()

  /** The width of each character code, and the first and last code that has one. */
  const widthsOf = async (family: Family, style: Style) => {
    const { PDFDocument } = await import('@cantoo/pdf-lib')
    const scratch = await PDFDocument.create({ updateMetadata: false })
    const font = await scratch.embedFont(METRICS[family][style])
    const widths = new Map<number, number>()
    const names = new Map<number, string>()
    // What pdf-lib knows of the font: the code and the name of every letter.
    const { encoding } = (font as unknown as { embedder: { encoding: Encoder } }).embedder
    for (const point of font.getCharacterSet()) {
      const { code, name } = encoding.encodeUnicodeCodePoint(point)
      if (code > 255) continue
      widths.set(code, font.widthOfTextAtSize(String.fromCodePoint(point), 1000))
      names.set(code, name)
    }
    if (family !== 'symbol' && family !== 'dingbats') {
      widths.set(0xa0, widths.get(0x20)!)
      widths.set(0xad, widths.get(0x2d)!)
    }
    for (const [code, width] of Object.entries(OWN_WIDTHS[family]?.[style] ?? {})) widths.set(Number(code), width)
    return { widths, names }
  }

  /** False when the font is not one of the known ones, or is used in a way that could change the text. */
  return async (font: PDFDict): Promise<boolean> => {
    const kind = nameAt(context, font.get(N('Subtype')))
    if (kind !== 'Type1' && kind !== 'TrueType') return false
    const known = knownFont(nameAt(context, font.get(N('BaseFont'))) ?? '')
    if (!known) return false
    const { family, style } = known
    const signs = family === 'symbol' || family === 'dingbats'
    const encoding = nameAt(context, font.get(N('Encoding')))
    if (signs ? font.has(N('Encoding')) : encoding !== 'WinAnsiEncoding') return false

    const { widths, names } = await widthsOf(family, style)
    const first = numberOf(context, font, 'FirstChar') ?? 0
    const given = context.lookup(font.get(N('Widths')))
    if (given instanceof PDFArray) {
      for (let i = 0; i < given.size(); i += 1) {
        const width = context.lookup(given.get(i))
        const ours = widths.get(first + i)
        if (!(width instanceof PDFNumber) || !width.asNumber() || ours === undefined) continue
        // A few signs have another width by design. Letters that differ mean another font under a known name.
        if (Math.abs(width.asNumber() - ours) > 15 && !(first + i in (OWN_WIDTHS[family]?.[style] ?? {}))) return false
      }
    }

    const file = FILES[family][style]
    const trueType = file.endsWith('.ttf')
    let fileRef = files.get(file)
    if (!fileRef) {
      const bytes = await load(file)
      fileRef = context.register(
        context.flateStream(bytes, trueType ? { Length1: bytes.length } : { Subtype: 'Type1C' }),
      )
      files.set(file, fileRef)
    }
    const name = PDFName.of(file.replace(/\.\w+$/, '').replace('-Regular', ''))
    const bold = style === 1 || style === 3
    const italic = style > 1
    const codes = [...widths.keys()]
    const [low, high] = [Math.min(...codes), Math.max(...codes)]
    const descriptor = context.obj({
      Type: 'FontDescriptor',
      FontName: name,
      // Fixed width, serifs, own signs or ordinary letters, slanted.
      Flags: (family === 'fixed' ? 1 : 0) + (family === 'serif' ? 2 : 0) + (signs ? 4 : 32) + (italic ? 64 : 0),
      FontBBox: [-250, -300, 1250, 1000],
      ItalicAngle: italic ? -12 : 0,
      Ascent: family === 'fixed' ? 629 : 905,
      Descent: family === 'fixed' ? -157 : -212,
      CapHeight: family === 'fixed' ? 562 : 716,
      StemV: bold ? 140 : 84,
      MissingWidth: 0,
      [trueType ? 'FontFile2' : 'FontFile3']: fileRef,
    })
    font.set(N('Subtype'), PDFName.of(trueType ? 'TrueType' : 'Type1'))
    font.set(N('BaseFont'), name)
    font.set(N('FirstChar'), PDFNumber.of(low))
    font.set(N('LastChar'), PDFNumber.of(high))
    font.set(
      N('Widths'),
      context.obj(Array.from({ length: high - low + 1 }, (_, i) => Math.round(widths.get(low + i) ?? 0))),
    )
    if (signs) {
      // The files name their letters but do not say which code each has.
      const order = [...names].sort(([a], [b]) => a - b)
      const Differences = order.flatMap(([code, letter]) => [PDFNumber.of(code), PDFName.of(letter)])
      font.set(N('Encoding'), context.obj({ Type: 'Encoding', Differences }))
    }
    font.set(N('FontDescriptor'), context.register(descriptor))
    return true
  }
}

const numberOf = (context: PDFContext, dict: PDFDict, key: string) => {
  const value = context.lookup(dict.get(N(key)))
  return value instanceof PDFNumber ? value.asNumber() : null
}
