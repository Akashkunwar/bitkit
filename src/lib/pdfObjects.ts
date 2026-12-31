/** Small readers for the objects inside a PDF, shared by the tools that change a file from within. */
import {
  PDFArray,
  PDFCatalog,
  PDFContentStream,
  PDFContext,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFPageTree,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
  decodePDFRawStream,
  type PDFObject,
  type PDFPage,
} from '@cantoo/pdf-lib'
import { scanContent } from './pdfContent'

export const N = (value: string) => PDFName.of(value)

/** The dictionary behind a value, also when it is the head of a stream. */
export function dictAt(context: PDFContext, value: PDFObject | undefined): PDFDict | null {
  const found = value && context.lookup(value)
  if (found instanceof PDFDict) return found
  return found instanceof PDFStream ? found.dict : null
}

export function arrayAt(context: PDFContext, value: PDFObject | undefined): PDFArray | null {
  const found = value && context.lookup(value)
  return found instanceof PDFArray ? found : null
}

export function nameAt(context: PDFContext, value: PDFObject | undefined): string | null {
  const found = value && context.lookup(value)
  return found instanceof PDFName ? found.decodeText() : null
}

export function numberAt(context: PDFContext, value: PDFObject | undefined): number | null {
  const found = value && context.lookup(value)
  return found instanceof PDFNumber ? found.asNumber() : null
}

/** Written text. Null for anything else, and for text that cannot be read. */
export function textAt(context: PDFContext, value: PDFObject | undefined): string | null {
  const found = value && context.lookup(value)
  if (!(found instanceof PDFString || found instanceof PDFHexString)) return null
  try {
    return found.decodeText()
  } catch {
    return null
  }
}

export function numbersAt(context: PDFContext, value: PDFObject | undefined): number[] | null {
  const list = arrayAt(context, value)
  return list ? list.asArray().map((item) => numberAt(context, item) ?? 0) : null
}

/** The notes, links and form boxes of a page, with their place in its list. */
export function annotationsOf(page: PDFPage): PDFDict[] {
  const { context } = page.doc
  return (arrayAt(context, page.node.get(N('Annots')))?.asArray() ?? []).flatMap(
    (entry) => dictAt(context, entry) ?? [],
  )
}

/** Whether this box of a form holds a digital signature. */
export function isSigned(doc: PDFDocument, box: PDFDict): boolean {
  let at: PDFDict | null = box
  let [kind, value] = [false, false]
  for (let depth = 0; at && depth < 32; depth += 1) {
    kind ||= nameAt(doc.context, at.get(N('FT'))) === 'Sig'
    value ||= Boolean(dictAt(doc.context, at.get(N('V'))))
    at = dictAt(doc.context, at.get(N('Parent')))
  }
  return kind && value
}

/** How many digital signatures the pages carry. */
export function countSignatures(doc: PDFDocument): number {
  return doc
    .getPages()
    .flatMap(annotationsOf)
    .filter((note) => isSigned(doc, note)).length
}

/** Keeps only the annotations that `keep` says yes to. */
export function filterAnnotations(page: PDFPage, keep: (note: PDFDict) => boolean): number {
  const { context } = page.doc
  const list = arrayAt(context, page.node.get(N('Annots')))
  if (!list) return 0
  const left = list.asArray().filter((entry) => {
    const note = dictAt(context, entry)
    return note && keep(note)
  })
  const taken = list.size() - left.length
  if (!left.length) page.node.delete(N('Annots'))
  else if (taken) page.node.set(N('Annots'), context.obj(left))
  return taken
}

/** pdf-lib keeps writing into the stream it made first. This makes it start a new one. */
export function startAfresh(page: PDFPage): void {
  const inner = page as unknown as { contentStream?: unknown; contentStreamRef?: unknown }
  inner.contentStream = undefined
  inner.contentStreamRef = undefined
}

/** Everything a page draws, unpacked and as one. */
export function contentOf(page: PDFPage): Uint8Array {
  const { context } = page.doc
  const contents = context.lookup(page.node.get(N('Contents')))
  const streams = contents instanceof PDFArray ? contents.asArray().map((entry) => context.lookup(entry)) : [contents]
  const parts = streams.flatMap((stream) => {
    if (stream instanceof PDFRawStream) return [decodePDFRawStream(stream).decode(), Uint8Array.of(10)]
    // Drawn just now, and not packed yet.
    if (stream instanceof PDFContentStream) return [stream.getUnencodedContents(), Uint8Array.of(10)]
    return stream instanceof PDFStream ? [stream.getContents(), Uint8Array.of(10)] : []
  })
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

/**
 * Call before drawing on top of a page. pdf-lib undoes one saved state after
 * the old content, but some programs leave several open, or close one too many.
 * What is drawn next would then be moved and scaled along with them.
 */
export function sealContent(page: PDFPage): void {
  const { context } = page.doc
  let open = 0
  let deficit = 0
  try {
    ;({ open, deficit } = scanContent(contentOf(page)))
  } catch {
    // Damaged content is drawn as far as it goes.
  }
  page.node.normalize()
  const contents = context.lookup(page.node.get(N('Contents')))
  if (!(contents instanceof PDFArray) || (!open && !deficit)) return
  if (deficit) contents.insert(0, context.register(context.stream('q\n'.repeat(deficit))))
  if (deficit + open > 0) contents.push(context.register(context.stream('Q\n'.repeat(deficit + open))))
}

/** Every dictionary of the file, those inside other objects and at the head of streams included. */
export function everyDict(context: PDFContext, visit: (dict: PDFDict) => void): void {
  const walk = (value: PDFObject) => {
    if (value instanceof PDFDict) {
      visit(value)
      for (const inner of value.values()) walk(inner)
    } else if (value instanceof PDFArray) for (const inner of value.asArray()) walk(inner)
    else if (value instanceof PDFStream) walk(value.dict)
  }
  for (const [, object] of context.enumerateIndirectObjects()) walk(object)
}

/**
 * Deletes every object that nothing in the document leads to any more.
 *
 * pdf-lib writes out all it knows, so a comment or an attachment that was only
 * unhooked would still be in the saved file. Call it after the last change,
 * once fonts and pictures are written with `flush`.
 */
export async function dropUnused(doc: PDFDocument): Promise<number> {
  await doc.flush()
  const { context } = doc
  const seen = new Set<PDFObject>()
  const waiting: (PDFObject | undefined)[] = [
    context.trailerInfo.Root,
    context.trailerInfo.Info,
    context.trailerInfo.ID,
  ]
  while (waiting.length) {
    const value = waiting.pop()
    if (!value || seen.has(value)) continue
    if (value instanceof PDFRef) {
      seen.add(value)
      waiting.push(context.lookup(value))
    } else if (value instanceof PDFStream) {
      seen.add(value)
      waiting.push(...value.dict.values())
    } else if (value instanceof PDFDict) {
      seen.add(value)
      waiting.push(...value.values())
    } else if (value instanceof PDFArray) {
      seen.add(value)
      waiting.push(...value.asArray())
    }
  }
  let dropped = 0
  for (const [ref] of context.enumerateIndirectObjects()) {
    if (seen.has(ref)) continue
    context.delete(ref)
    dropped += 1
  }
  return dropped
}

/**
 * Saves only what is still in use. pdf-lib would look through the form once
 * more at the end, also when that form has just been taken out.
 */
export async function saveClean(doc: PDFDocument, options: { useObjectStreams?: boolean } = {}): Promise<Uint8Array> {
  await dropUnused(doc)
  return doc.save({ updateFieldAppearances: false, ...options })
}

/** pdf-lib builds documents only from bytes. This opens one on objects that are in memory already. */
export function documentOn(context: PDFContext): PDFDocument {
  type Maker = new (context: PDFContext, ignoreEncryption: boolean, updateMetadata: boolean) => PDFDocument
  return new (PDFDocument as unknown as Maker)(context, true, false)
}

/** A copy that is still a catalogue or a list of pages, which their own `clone` forgets. */
function sameKind(value: PDFObject, context: PDFContext): PDFObject {
  if (value instanceof PDFCatalog) return PDFCatalog.fromMapWithContext(new Map(value.entries()), context)
  if (value instanceof PDFPageTree) return PDFPageTree.fromMapWithContext(new Map(value.entries()), context)
  return value.clone(context)
}

/** A second document with the same objects, for work that uses one up. Pictures and fonts are shared, not copied. */
export function twinOf(doc: PDFDocument): PDFDocument {
  const from = doc.context
  const to = PDFContext.create()
  const deep = <T extends PDFObject>(value: T): T => {
    const copy = sameKind(value, to) as T
    if (copy instanceof PDFDict) for (const [key, inner] of copy.entries()) copy.set(key, deep(inner))
    else if (copy instanceof PDFArray) copy.asArray().forEach((inner, i) => copy.set(i, deep(inner)))
    else if (copy instanceof PDFStream) for (const [key, inner] of copy.dict.entries()) copy.dict.set(key, deep(inner))
    return copy
  }
  for (const [ref, object] of from.enumerateIndirectObjects()) to.assign(ref, deep(object))
  to.header = from.header
  to.largestObjectNumber = from.largestObjectNumber
  Object.assign(to.trailerInfo, from.trailerInfo)
  return documentOn(to)
}
