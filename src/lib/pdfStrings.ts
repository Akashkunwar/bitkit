/** Two repairs to how pdf-lib treats the texts of a locked PDF: titles, names, addresses, answers in forms. */
import {
  PDFArray,
  PDFCatalog,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFObjectParser,
  PDFPageLeaf,
  PDFPageTree,
  PDFStream,
  PDFString,
  type PDFDocument,
  type PDFObject,
  type PDFRef,
} from '@cantoo/pdf-lib'

type Reader = { cryptoFactory?: unknown; parseString: (ref?: PDFRef) => PDFString }

let mended = false

/**
 * pdf-lib keeps an unlocked text as if it had been written that way in the
 * file. A bracket or backslash in it then ends the text too early when it is
 * saved, and can make the new file unreadable. Call before opening with a password.
 */
export function mendUnlockedText(): void {
  if (mended) return
  mended = true
  const reader = PDFObjectParser.prototype as unknown as Reader
  const read = reader.parseString
  reader.parseString = function (this: Reader, ref) {
    const text = read.call(this, ref)
    if (!this.cryptoFactory || !ref) return text
    return PDFString.of(
      text
        .asString()
        .replace(/[\\()]/g, '\\$&')
        .replace(/\r/g, '\\r'),
    )
  }
}

function holdsText(value: PDFObject): boolean {
  if (value instanceof PDFString || value instanceof PDFHexString) return true
  if (value instanceof PDFDict) return value.values().some(holdsText)
  return value instanceof PDFArray && value.asArray().some(holdsText)
}

/**
 * pdf-lib locks only what lies in packed parts of the file. The first object,
 * pages and the heads of streams are written openly, so texts in them could be
 * read without the password and came out empty with it. This moves them to
 * parts of their own. Call before `encrypt`.
 */
export function packTexts(doc: PDFDocument): void {
  const { context } = doc
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    const dict = object instanceof PDFStream ? object.dict : object
    if (!(dict instanceof PDFDict)) continue
    const isSignature = dict.lookup(PDFName.of('Type')) === PDFName.of('Sig')
    const open =
      object instanceof PDFStream ||
      dict instanceof PDFCatalog ||
      dict instanceof PDFPageTree ||
      dict instanceof PDFPageLeaf ||
      ref.generationNumber > 0 ||
      isSignature
    if (!open) continue
    for (const [key, value] of dict.entries()) {
      // The one text that is never locked.
      if (isSignature && key === PDFName.of('Contents')) continue
      if (holdsText(value)) dict.set(key, context.register(value))
    }
  }
}
