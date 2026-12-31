/**
 * Saves what can be saved of a damaged PDF, in the order that keeps most of it:
 * read the parts and write them down again with a new index, look for the parts
 * one by one when the file has lost its order, and at last draw the pages the
 * way pdf.js still shows them.
 */
import {
  PDFArray,
  PDFContext,
  PDFDict,
  PDFDocument,
  PDFInvalidObject,
  PDFName,
  PDFNumber,
  PDFObjectParser,
  PDFObjectStreamParser,
  PDFRawStream,
  PDFRef,
  decodePDFRawStream,
  type PDFObject,
} from '@cantoo/pdf-lib'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { N, dictAt, documentOn, nameAt, numberAt, saveClean } from './pdfObjects'

export type Damage = 'start' | 'end' | 'index' | 'pages' | 'parts' | 'content'

export type RepairNote = {
  /** Kept as they are, or saved only as a picture of the page. */
  way: 'kept' | 'mixed' | 'drawn'
  pages: number
  /** Counted from 1: pages that had to be drawn as pictures. */
  drawn: number[]
  /** Pages with nothing on them. They may have been empty before. */
  empty: number[]
  /** How many pages the file itself says it had, when that is more than were found. */
  expected: number | null
  damage: Damage[]
}

export type NotPdf = 'nothing' | 'web' | 'zip' | 'picture' | 'locked' | 'lost'

/** The file cannot be saved, with the reason. */
export class RepairError extends Error {
  kind: NotPdf
  constructor(kind: NotPdf) {
    super(`Not repairable: ${kind}`)
    this.name = 'RepairError'
    this.kind = kind
  }
}

const latin = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes)

/** Files that only carry the name of a PDF. A failed download is often a web page or empty. */
export function notPdf(bytes: Uint8Array): NotPdf | null {
  if (!bytes.some((byte) => byte !== 0)) return 'nothing'
  const start = latin(bytes.subarray(0, 1024))
  if (start.includes('%PDF-')) return null
  if (/^\s*(?:\uFEFF|ï»¿)?\s*<(?:!doctype html|html|head|\?xml)/i.test(start)) return 'web'
  if (start.startsWith('PK\u0003\u0004')) return 'zip'
  if (/^(?:ÿØÿ|\u0089PNG|GIF8|RIFF....WEBP)/s.test(start)) return 'picture'
  return null
}

/** What is wrong with the frame of the file, before any part of it is read. */
export function findDamage(bytes: Uint8Array): Damage[] {
  const found: Damage[] = []
  if (!latin(bytes.subarray(0, 1024)).startsWith('%PDF-')) found.push('start')
  const tail = latin(bytes.subarray(-2048))
  if (!tail.includes('%%EOF')) found.push('end')
  const at = /startxref\s+(\d+)(?![\s\S]*startxref)/.exec(tail)
  const there = at ? latin(bytes.subarray(Number(at[1]), Number(at[1]) + 40)) : ''
  if (!/^\s*(?:xref|\d+\s+\d+\s+obj)/.test(there)) found.push('index')
  return found
}

type Found = { doc: PDFDocument; damage: Damage[]; expected: number | null }

const bad = (object: PDFObject | undefined) => object instanceof PDFInvalidObject

async function readInOrder(bytes: Uint8Array): Promise<PDFContext | null> {
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
    return doc.context
  } catch {
    return null
  }
}

/** Finds every "12 0 obj" by its words and reads from there, whatever lies between. */
async function readByParts(bytes: Uint8Array): Promise<PDFContext> {
  const context = PDFContext.create()
  const text = latin(bytes)
  const heads = [...text.matchAll(/(?<!\d)(\d{1,10})\s+(\d{1,5})\s+obj\b/g)]
  let until = 0
  for (const [i, head] of heads.entries()) {
    // Inside a part that was read already, such as a PDF attached to this one.
    if (head.index < until) continue
    const from = head.index + head[0].length
    const next = heads[i + 1]?.index ?? bytes.length
    const ref = PDFRef.of(Number(head[1]), Number(head[2]))
    let read = false
    // A part whose end is lost must not swallow the ones behind it.
    for (const end of [bytes.length, next]) {
      try {
        const parser = PDFObjectParser.forBytes(bytes.subarray(from, end), context)
        const object = parser.parseObject()
        context.assign(ref, object)
        if (object instanceof PDFRawStream) {
          until = from + object.contents.length
          if (nameAt(context, object.dict.get(N('Type'))) === 'ObjStm') {
            await PDFObjectStreamParser.forStream(object).parseIntoContext()
          }
        }
        read = true
        break
      } catch {
        // Tried again with less.
      }
    }
    if (read) continue
    // The file was cut off inside this one. The start of it is still good.
    const body = /\bstream\r?\n/.exec(text.slice(from, Math.min(next, from + 4000)))
    if (!body) continue
    try {
      const dict = PDFObjectParser.forBytes(bytes.subarray(from, from + body.index), context).parseObject()
      if (dict instanceof PDFDict) {
        context.assign(ref, PDFRawStream.of(dict, bytes.slice(from + body.index + body[0].length, next)))
      }
    } catch {
      // Nothing of it can be used.
    }
  }
  for (const match of text.matchAll(/trailer\s*<</g)) {
    try {
      const dict = PDFObjectParser.forBytes(bytes.subarray(match.index + 7), context).parseObject()
      if (dict instanceof PDFDict) takeTrailer(context, dict)
    } catch {
      // The catalogue is looked for by its type.
    }
  }
  for (const [, object] of context.enumerateIndirectObjects()) {
    if (object instanceof PDFRawStream && nameAt(context, object.dict.get(N('Type'))) === 'XRef') {
      takeTrailer(context, object.dict)
    }
  }
  return context
}

function takeTrailer(context: PDFContext, dict: PDFDict): void {
  for (const key of ['Root', 'Info', 'Encrypt'] as const) {
    const value = dict.get(N(key))
    if (value) context.trailerInfo[key] = value
  }
}

const isDict = (object: PDFObject | undefined, type: string): object is PDFDict =>
  object instanceof PDFDict && nameAt(object.context, object.get(N('Type'))) === type

const INHERITED = ['Resources', 'MediaBox', 'CropBox', 'Rotate']

/** Puts a sound catalogue and list of pages on the parts that were read. Null when there is no page at all. */
function assemble(context: PDFContext): Found | null {
  let parts = 0
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!bad(object)) continue
    context.delete(ref)
    parts += 1
  }
  const all = context.enumerateIndirectObjects()
  let catalog = dictAt(context, context.trailerInfo.Root)
  if (!isDict(catalog ?? undefined, 'Catalog')) {
    catalog = null
    for (const [ref, object] of all) {
      if (!isDict(object, 'Catalog')) continue
      catalog = object
      context.trailerInfo.Root = ref
    }
  }

  const pages: PDFRef[] = []
  const seen = new Set<PDFObject>()
  let broken = false
  const walk = (value: PDFObject | undefined, given: Map<string, PDFObject>, depth: number) => {
    const node = dictAt(context, value)
    if (!node || depth > 60 || seen.has(node)) {
      broken = true
      return
    }
    const own = new Map(given)
    for (const key of INHERITED) {
      const entry = node.get(N(key))
      if (entry) own.set(key, entry)
    }
    const kids = context.lookup(node.get(N('Kids')))
    if (kids instanceof PDFArray) {
      seen.add(node)
      for (const kid of kids.asArray()) walk(kid, own, depth + 1)
      return
    }
    if (nameAt(context, node.get(N('Type'))) === 'Pages') {
      broken = true
      return
    }
    seen.add(node)
    for (const [key, entry] of own) node.set(N(key), entry)
    pages.push(value instanceof PDFRef ? value : context.register(node))
  }
  const root = dictAt(context, catalog?.get(N('Pages')))
  const claimed = numberAt(context, root?.get(N('Count')))
  if (catalog) walk(catalog.get(N('Pages')), new Map(), 0)
  else broken = true

  // Pages that the list lost. They are added only when the list is damaged: a
  // sound one leaves out what somebody deleted.
  if (broken || !pages.length) {
    const known = new Set(pages.map((ref) => context.lookup(ref)))
    const lost = all.filter(([, object]) => isDict(object, 'Page') && !known.has(object))
    for (const [ref] of lost.sort(([a], [b]) => a.objectNumber - b.objectNumber)) pages.push(ref)
    broken = true
  }
  if (!pages.length) return null

  if (broken || !root) {
    const list = context.obj({ Type: 'Pages', Kids: pages, Count: pages.length })
    const listRef = context.register(list)
    for (const ref of pages) dictAt(context, ref)!.set(N('Parent'), listRef)
    if (!catalog) {
      catalog = context.obj({ Type: 'Catalog' })
      context.trailerInfo.Root = context.register(catalog)
    }
    catalog.set(N('Pages'), listRef)
  }
  for (const ref of pages) {
    const page = dictAt(context, ref)!
    page.set(N('Type'), PDFName.of('Page'))
    const box = context.lookup(page.get(N('MediaBox')))
    const sound =
      box instanceof PDFArray &&
      box.size() === 4 &&
      box.asArray().every((side) => context.lookup(side) instanceof PDFNumber)
    if (!sound) page.set(N('MediaBox'), context.obj([0, 0, 595.28, 841.89]))
    if (!dictAt(context, page.get(N('Resources')))) page.set(N('Resources'), context.obj({}))
  }

  const damage: Damage[] = []
  if (broken) damage.push('pages')
  if (parts) damage.push('parts')
  if (mendStreams(context)) damage.push('content')
  // The list of pages is read again when the document is opened on these parts.
  const doc = documentOn(reread(context))
  if (doc.getPageCount() !== pages.length) return null
  return { doc, damage, expected: claimed && claimed > pages.length ? claimed : null }
}

/** pdf-lib gives catalogues and lists of pages their own kind of dictionary as it reads them. The new ones need it too. */
function reread(context: PDFContext): PDFContext {
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (object.constructor !== PDFDict) continue
    const type = nameAt(context, (object as PDFDict).get(N('Type')))
    if (type !== 'Catalog' && type !== 'Pages' && type !== 'Page') continue
    const parser = PDFObjectParser.forBytes(new TextEncoder().encode(`<< /Type /${type} >>`), context)
    const kind = parser.parseObject() as PDFDict
    for (const [key, value] of (object as PDFDict).entries()) kind.set(key, value)
    context.assign(ref, kind)
  }
  return context
}

/** Packed data ends with a sum over what was packed. The decoder does not look at it and stops quietly at a bad spot. */
function sumFits(plain: Uint8Array, packed: Uint8Array): boolean {
  let a = 1
  let b = 0
  for (let i = 0; i < plain.length;) {
    for (const end = Math.min(i + 3800, plain.length); i < end; i += 1) {
      a += plain[i]
      b += a
    }
    a %= 65521
    b %= 65521
  }
  const sum = [b >> 8, b & 255, a >> 8, a & 255]
  // A line break may stand between the sum and the end.
  for (let end = packed.length; end >= packed.length - 2 && end >= 4; end -= 1) {
    if (sum.every((byte, i) => packed[end - 4 + i] === byte)) return true
  }
  return false
}

/** Drawing instructions and fonts that end too early are cut to the part that can still be read. */
function mendStreams(context: PDFContext): number {
  let mended = 0
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue
    const filter = context.lookup(object.dict.get(N('Filter')))
    const only = filter instanceof PDFArray ? (filter.size() === 1 ? context.lookup(filter.get(0)) : undefined) : filter
    if (only !== N('FlateDecode')) continue
    const stream = decodePDFRawStream(object) as unknown as {
      decode: () => Uint8Array
      buffer?: Uint8Array
      bufferLength?: number
    }
    let kept: Uint8Array
    try {
      kept = stream.decode()
      // With settings the data is changed once more after unpacking, so the sum cannot be compared.
      if (object.dict.has(N('DecodeParms')) || sumFits(kept, object.contents)) continue
    } catch {
      kept = stream.buffer?.slice(0, stream.bufferLength ?? 0) ?? new Uint8Array()
    }
    const fresh = context.flateStream(kept)
    for (const [key, value] of object.dict.entries()) {
      if (!['/Length', '/Filter', '/DecodeParms'].includes(key.asString())) fresh.dict.set(key, value)
    }
    context.assign(ref, fresh)
    mended += 1
  }
  return mended
}

/** How many of the pages have something on them, by asking pdf.js for their instructions. Null for a page it cannot read. */
async function drawnOn(doc: PDFDocumentProxy, page: number): Promise<boolean | null> {
  try {
    const { fnArray } = await (await doc.getPage(page)).getOperatorList()
    return fnArray.length > 0
  } catch {
    return null
  }
}

export type RepairOptions = {
  open: (bytes: Uint8Array) => Promise<PDFDocumentProxy>
  close: (doc: PDFDocumentProxy | null) => Promise<void>
  signal?: AbortSignal
  progress?: (done: number, total: number) => void
}

export async function repairPdf(
  bytes: Uint8Array,
  { open, close, signal, progress }: RepairOptions,
): Promise<{ bytes: Uint8Array; note: RepairNote }> {
  const wrong = notPdf(bytes)
  if (wrong) throw new RepairError(wrong)
  const damage = new Set(findDamage(bytes))

  const read = await readInOrder(bytes)
  let found = read && !read.trailerInfo.Encrypt ? assemble(read) : null
  if (!found || found.damage.length || found.expected) {
    const context = await readByParts(bytes)
    if (context.trailerInfo.Encrypt || read?.trailerInfo.Encrypt) throw new RepairError('locked')
    const other = assemble(context)
    if (other && other.doc.getPageCount() > (found?.doc.getPageCount() ?? 0)) found = other
  }
  signal?.throwIfAborted()

  let saved = found ? await saveClean(found.doc) : null
  const original = { doc: null as PDFDocumentProxy | null, tried: false }
  const source = async () => {
    if (!original.tried) {
      original.tried = true
      original.doc = await open(bytes).catch(() => null)
    }
    return original.doc
  }

  let check: PDFDocumentProxy | null = null
  try {
    check = saved ? await open(saved).catch(() => null) : null
    const count = check?.numPages ?? 0
    const pagesLost = !check || found?.expected || found?.damage.includes('pages')
    const better = pagesLost ? ((await source())?.numPages ?? 0) > count : false
    const drawn: number[] = []
    const empty: number[] = []
    let doc = found?.doc ?? null

    if (better || !check || !doc) {
      const from = await source()
      if (!from) throw new RepairError('lost')
      doc = await PDFDocument.create({ updateMetadata: false })
      for (let n = 1; n <= from.numPages; n += 1) drawn.push(n)
    } else {
      for (let n = 1; n <= count; n += 1) {
        signal?.throwIfAborted()
        progress?.(n, count)
        if (await drawnOn(check, n)) continue
        const from = count === (await source())?.numPages ? await source() : null
        if (from && (await drawnOn(from, n))) drawn.push(n)
        else empty.push(n)
      }
    }

    if (drawn.length) {
      const [{ pageAsPicture, replaceWithPicture }, { createTextLayer }] = await Promise.all([
        import('./pdfPagePicture'),
        import('./pdfTextLayer'),
      ])
      const from = (await source())!
      const layer = createTextLayer(doc)
      const fresh = doc !== found?.doc
      for (const [done, n] of [...drawn].entries()) {
        signal?.throwIfAborted()
        progress?.(done, drawn.length)
        try {
          const picture = await pageAsPicture(from, n, { dpi: 170, quality: 0.85, lenient: true })
          const page = fresh ? doc.addPage([picture.width, picture.height]) : doc.getPage(n - 1)
          await replaceWithPicture(page, layer, picture)
        } catch {
          if (fresh) doc.addPage([595.28, 841.89])
          drawn.splice(drawn.indexOf(n), 1)
          empty.push(n)
        }
      }
      if (fresh && !drawn.length) throw new RepairError('lost')
      layer.finish()
      saved = await saveClean(doc)
      if (fresh) damage.add('pages')
    }
    if (!saved) throw new RepairError('lost')
    for (const kind of found?.damage ?? []) damage.add(kind)
    const pages = doc.getPageCount()
    return {
      bytes: saved,
      note: {
        way: !drawn.length ? 'kept' : drawn.length + empty.length >= pages ? 'drawn' : 'mixed',
        pages,
        drawn,
        empty: empty.sort((a, b) => a - b),
        expected: found?.expected && found.expected > pages ? found.expected : null,
        damage: [...damage],
      },
    }
  } finally {
    await close(check)
    await close(original.doc)
  }
}
