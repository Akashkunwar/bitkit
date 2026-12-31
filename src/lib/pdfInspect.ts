/**
 * A structural report of a PDF: what is inside it and what makes it heavy.
 *
 * Everything here reads pdf-lib's low-level object table
 * (`context.enumerateIndirectObjects()`) and walks the dictionaries directly,
 * so it sees fonts, images, attachments, and actions whether or not a page
 * uses them. Nothing is rendered. Word counts need the text layer, which the
 * tool reads with pdf.js and passes in through `textStats`.
 */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
  decodePDFRawStream,
  type PDFObject,
} from '@cantoo/pdf-lib'
import { requirePages } from './pdfLoad'
import { mendUnlockedText } from './pdfStrings'
import type {
  AttachmentInfo,
  EncryptionInfo,
  FontInfo,
  ImageInfo,
  InspectReport,
  PageSizeGroup,
  SafetyInfo,
  SizeBreakdown,
} from './pdfInspectReport'

export * from './pdfInspectReport'

// ---------------------------------------------------------------- paper names

const NAMED_SIZES: [string, number, number][] = [
  ['A0', 841, 1189],
  ['A1', 594, 841],
  ['A2', 420, 594],
  ['A3', 297, 420],
  ['A4', 210, 297],
  ['A5', 148, 210],
  ['A6', 105, 148],
  ['B4', 250, 353],
  ['B5', 176, 250],
  ['Letter', 215.9, 279.4],
  ['Legal', 215.9, 355.6],
  ['Tabloid', 279.4, 431.8],
  ['Executive', 184.2, 266.7],
  ['16:9 slide', 254, 142.9],
  ['4:3 slide', 254, 190.5],
]

const PT_TO_MM = 25.4 / 72

/** A paper name for a size in points, within 2 mm, either orientation. */
export function paperName(widthPt: number, heightPt: number): string | null {
  const w = widthPt * PT_TO_MM
  const h = heightPt * PT_TO_MM
  for (const [name, a, b] of NAMED_SIZES) {
    if ((Math.abs(w - a) <= 2 && Math.abs(h - b) <= 2) || (Math.abs(w - b) <= 2 && Math.abs(h - a) <= 2)) return name
  }
  return null
}

const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places

export function groupPageSizes(sizes: { width: number; height: number }[]): PageSizeGroup[] {
  const groups = new Map<string, PageSizeGroup>()
  sizes.forEach((size, index) => {
    const w = round(size.width, 1)
    const h = round(size.height, 1)
    const key = `${Math.round(w)}x${Math.round(h)}`
    let group = groups.get(key)
    if (!group) {
      group = {
        widthPt: w,
        heightPt: h,
        widthMm: round(w * PT_TO_MM, 1),
        heightMm: round(h * PT_TO_MM, 1),
        widthIn: round(w / 72, 2),
        heightIn: round(h / 72, 2),
        name: paperName(w, h),
        orientation: Math.abs(w - h) < 1 ? 'square' : w > h ? 'landscape' : 'portrait',
        pages: [],
      }
      groups.set(key, group)
    }
    group.pages.push(index + 1)
  })
  return [...groups.values()].sort((a, b) => b.pages.length - a.pages.length)
}

// ---------------------------------------------------------------- helpers

function nameOf(obj: PDFObject | undefined): string | null {
  return obj instanceof PDFName ? obj.decodeText() : null
}

function textOf(obj: PDFObject | undefined): string | null {
  if (obj instanceof PDFString || obj instanceof PDFHexString) {
    try {
      return obj.decodeText()
    } catch {
      return null
    }
  }
  return nameOf(obj)
}

function numberOf(obj: PDFObject | undefined): number | null {
  return obj instanceof PDFNumber ? obj.asNumber() : null
}

const N = (name: string) => PDFName.of(name)

/** Every dictionary reachable inside one object without following references. */
function eachDict(obj: PDFObject, visit: (dict: PDFDict) => void, depth = 0): void {
  if (depth > 40) return
  if (obj instanceof PDFStream) {
    eachDict(obj.dict, visit, depth + 1)
    return
  }
  if (obj instanceof PDFDict) {
    visit(obj)
    for (const value of obj.values()) {
      if (value instanceof PDFDict || value instanceof PDFArray || value instanceof PDFStream) {
        eachDict(value, visit, depth + 1)
      }
    }
    return
  }
  if (obj instanceof PDFArray) {
    for (const value of obj.asArray()) {
      if (value instanceof PDFDict || value instanceof PDFArray) eachDict(value, visit, depth + 1)
    }
  }
}

/** The Flate-compressed bytes the file actually spends on a stream. */
function streamBytes(obj: PDFObject | undefined): number {
  if (obj instanceof PDFRawStream) return obj.getContentsSize()
  if (obj instanceof PDFStream) return obj.getContentsSize()
  return 0
}

function filterNames(dict: PDFDict): string[] {
  const filter = dict.get(N('Filter'))
  if (filter instanceof PDFName) return [filter.decodeText()]
  if (filter instanceof PDFArray) return filter.asArray().flatMap((f) => (f instanceof PDFName ? [f.decodeText()] : []))
  return []
}

const CODECS: Record<string, string> = {
  DCTDecode: 'JPEG',
  JPXDecode: 'JPEG 2000',
  JBIG2Decode: 'JBIG2',
  CCITTFaxDecode: 'CCITT fax',
  FlateDecode: 'Flate (lossless)',
  LZWDecode: 'LZW',
  RunLengthDecode: 'Run-length',
  ASCII85Decode: 'ASCII85',
  ASCIIHexDecode: 'ASCII hex',
}

export function codecName(filters: string[]): string {
  if (!filters.length) return 'Uncompressed'
  // The last filter is the one closest to the pixels.
  const main = [...filters].reverse().find((f) => !f.startsWith('ASCII')) ?? filters[filters.length - 1]
  return CODECS[main] ?? main
}

function colorSpaceName(doc: PDFDocument, value: PDFObject | undefined, depth = 0): string {
  const cs = value instanceof PDFRef ? doc.context.lookup(value) : value
  if (cs instanceof PDFName) return cs.decodeText()
  if (cs instanceof PDFArray && cs.size() && depth < 4) {
    const family = nameOf(cs.get(0)) ?? 'Unknown'
    if (family === 'ICCBased') {
      const stream = doc.context.lookup(cs.get(1))
      const n = stream instanceof PDFStream ? numberOf(stream.dict.get(N('N'))) : null
      return n === 4 ? 'ICCBased (CMYK)' : n === 1 ? 'ICCBased (Gray)' : 'ICCBased (RGB)'
    }
    if (family === 'Indexed') return `Indexed (${colorSpaceName(doc, cs.get(1), depth + 1)})`
    if (family === 'Separation') return `Separation (${nameOf(cs.get(1)) ?? 'spot'})`
    if (family === 'DeviceN') return 'DeviceN'
    return family
  }
  return 'Unknown'
}

const PERMISSION_BITS: [number, string][] = [
  [3, 'Print'],
  [4, 'Change the content'],
  [5, 'Copy text and images'],
  [6, 'Add comments'],
  [9, 'Fill in forms'],
  [10, 'Accessibility extraction'],
  [11, 'Assemble pages'],
  [12, 'High-resolution print'],
]

export function describeEncryption(dict: PDFDict | null): EncryptionInfo {
  if (!dict) return { encrypted: false }
  const v = numberOf(dict.get(N('V'))) ?? 0
  const r = numberOf(dict.get(N('R'))) ?? undefined
  const length = numberOf(dict.get(N('Length'))) ?? (v === 1 ? 40 : 128)
  let method = `Unknown (${nameOf(dict.get(N('Filter'))) ?? 'no filter'})`
  if (nameOf(dict.get(N('Filter'))) === 'Standard') {
    if (v === 5) method = 'AES-256'
    else if (v === 4) {
      const cf = dict.get(N('CF'))
      const stmf = nameOf(dict.get(N('StmF'))) ?? 'StdCF'
      const handler = cf instanceof PDFDict ? cf.get(N(stmf)) : undefined
      const cfm = handler instanceof PDFDict ? nameOf(handler.get(N('CFM'))) : null
      method = cfm === 'AESV2' ? 'AES-128' : cfm === 'AESV3' ? 'AES-256' : 'RC4 128-bit'
    } else if (v === 1) method = 'RC4 40-bit (weak)'
    else if (v === 2 || v === 3) method = `RC4 ${length}-bit (weak)`
  }
  const p = numberOf(dict.get(N('P')))
  const denied = p === null ? [] : PERMISSION_BITS.filter(([bit]) => !(p & (1 << (bit - 1)))).map(([, label]) => label)
  return { encrypted: true, method, revision: r, denied }
}

const INFO_KEYS = ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer', 'CreationDate', 'ModDate']

/** "D:20240102030405+05'30'" → "2024-01-02 03:04:05 +05:30". */
export function formatPdfDate(raw: string): string {
  const m = /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Z+-])?(\d{2})?'?(\d{2})?/.exec(raw)
  if (!m) return raw
  const [, y, mo = '01', d = '01', h = '00', mi = '00', s = '00', tz, tzh, tzm] = m
  const zone = !tz ? '' : tz === 'Z' ? ' UTC' : ` ${tz}${tzh ?? '00'}:${tzm ?? '00'}`
  return `${y}-${mo}-${d} ${h}:${mi}:${s}${zone}`
}

function readHeaderVersion(bytes: Uint8Array): string | null {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024))
  return /%PDF-(\d+\.\d+)/.exec(head)?.[1] ?? null
}

function countRaw(bytes: Uint8Array, pattern: RegExp): number {
  // Scanned in overlapping chunks so a long file never becomes one huge string.
  const chunk = 1 << 20
  const overlap = 32
  const decoder = new TextDecoder('latin1')
  let count = 0
  for (let start = 0; start < bytes.length; start += chunk) {
    const text = decoder.decode(bytes.subarray(start, Math.min(bytes.length, start + chunk + overlap)))
    // A match that starts in the overlap belongs to the next chunk.
    for (const m of text.matchAll(pattern)) if (m.index < chunk) count += 1
  }
  return count
}

function countFields(
  doc: PDFDocument,
  kids: PDFArray,
  seen: Set<PDFObject>,
  depth = 0,
): { fields: number; signatures: number } {
  let fields = 0
  let signatures = 0
  if (depth > 20) return { fields, signatures }
  for (const kid of kids.asArray()) {
    const field = doc.context.lookup(kid)
    if (!(field instanceof PDFDict) || seen.has(field)) continue
    seen.add(field)
    const children = field.lookup(N('Kids'))
    const childFields =
      children instanceof PDFArray
        ? children.asArray().filter((k) => {
            const child = doc.context.lookup(k)
            return child instanceof PDFDict && child.has(N('T'))
          })
        : []
    if (childFields.length && children instanceof PDFArray) {
      const inner = countFields(doc, children, seen, depth + 1)
      fields += inner.fields
      signatures += inner.signatures
    } else {
      fields += 1
      if (nameOf(field.get(N('FT'))) === 'Sig') signatures += 1
    }
  }
  return { fields, signatures }
}

function readAttachment(doc: PDFDocument, spec: PDFObject | undefined, fallbackName: string): AttachmentInfo | null {
  const dict = spec instanceof PDFRef ? doc.context.lookup(spec) : spec
  if (!(dict instanceof PDFDict)) return null
  const name = textOf(dict.lookup(N('UF'))) ?? textOf(dict.lookup(N('F'))) ?? fallbackName
  const description = textOf(dict.lookup(N('Desc'))) ?? ''
  const ef = dict.lookup(N('EF'))
  if (!(ef instanceof PDFDict)) return { name, description, size: 0, mime: '', data: null }
  const stream = doc.context.lookup(ef.get(N('UF')) ?? ef.get(N('F')))
  if (!(stream instanceof PDFRawStream)) return { name, description, size: 0, mime: '', data: null }
  let data: Uint8Array | null = null
  try {
    data = filterNames(stream.dict).length ? decodePDFRawStream(stream).decode() : stream.getContents()
  } catch {
    data = null
  }
  const params = stream.dict.lookup(N('Params'))
  const declared = params instanceof PDFDict ? numberOf(params.lookup(N('Size'))) : null
  const mime = (nameOf(stream.dict.get(N('Subtype'))) ?? '').replace(/#2F/gi, '/')
  return { name, description, size: data?.length ?? declared ?? stream.getContentsSize(), mime, data }
}

function walkNameTree(doc: PDFDocument, node: PDFObject | undefined, out: [string, PDFObject][], depth = 0): void {
  const dict = node instanceof PDFRef ? doc.context.lookup(node) : node
  if (!(dict instanceof PDFDict) || depth > 20) return
  const names = dict.lookup(N('Names'))
  if (names instanceof PDFArray) {
    for (let i = 0; i + 1 < names.size(); i += 2) {
      out.push([textOf(names.lookup(i)) ?? `file-${out.length + 1}`, names.get(i + 1)])
    }
  }
  const kids = dict.lookup(N('Kids'))
  if (kids instanceof PDFArray) for (const kid of kids.asArray()) walkNameTree(doc, kid, out, depth + 1)
}

// ---------------------------------------------------------------- the report

/** A file that only forbids changes needs no password. Without the right one, names and contents stay scrambled. */
export async function inspectPdfBytes(bytes: Uint8Array, password = ''): Promise<InspectReport> {
  const options = { updateMetadata: false, throwOnInvalidObject: false }
  const raw = await PDFDocument.load(bytes, { ...options, ignoreEncryption: true })
  if (raw.isEncrypted) mendUnlockedText()
  const opened = raw.isEncrypted ? await PDFDocument.load(bytes, { ...options, password }).catch(() => null) : null
  const scrambled = raw.isEncrypted && !opened
  const doc = opened ?? raw
  if (!doc.isEncrypted) requirePages(doc)
  const ctx = doc.context
  const notes: string[] = []
  const catalog = doc.catalog
  const encryptDict = raw.context.lookup(raw.context.trailerInfo.Encrypt)
  const encryption = describeEncryption(encryptDict instanceof PDFDict ? encryptDict : null)
  if (scrambled) {
    notes.push('The file is encrypted, so metadata text and stream contents read here may be scrambled.')
  }

  // Pages, as a reader shows them: crop box, turned by /Rotate.
  const pages = doc.getPages()
  const shown = pages.map((page) => {
    const box = page.getCropBox()
    const turned = page.getRotation().angle % 180 !== 0
    return turned ? { width: box.height, height: box.width } : { width: box.width, height: box.height }
  })

  // Info dictionary.
  const info: Record<string, string> = {}
  // Opening with a password puts an empty dictionary in the place of this one.
  const infoDict = ctx.lookup(raw.context.trailerInfo.Info)
  if (infoDict instanceof PDFDict && !scrambled) {
    for (const key of INFO_KEYS) {
      const value = textOf(infoDict.lookup(N(key)))
      if (value) info[key] = key.endsWith('Date') ? formatPdfDate(value) : value
    }
  }

  // Classify every indirect object once.
  const objects = new Map<string, number>()
  const fontFileRefs = new Set<PDFRef>()
  const contentRefs = new Set<PDFRef>()
  const maskRefs = new Set<PDFRef>()
  const fonts = new Map<string, FontInfo>()
  const images: ImageInfo[] = []
  const colorSpaces = new Set<string>()
  const safety: SafetyInfo = {
    javascript: 0,
    openAction: catalog.has(N('OpenAction')),
    additionalActions: 0,
    launch: 0,
    uri: 0,
    submitForm: 0,
    importData: 0,
    remoteGoTo: 0,
  }
  const sizes: SizeBreakdown = { images: 0, fonts: 0, content: 0, other: 0 }

  for (const page of pages) {
    const contents = page.node.get(N('Contents'))
    if (contents instanceof PDFRef) contentRefs.add(contents)
    else if (contents instanceof PDFArray) {
      for (const ref of contents.asArray()) if (ref instanceof PDFRef) contentRefs.add(ref)
    }
  }

  const indirect = ctx.enumerateIndirectObjects()

  const fontEmbedded = (font: PDFDict): boolean => {
    const subtype = nameOf(font.get(N('Subtype')))
    if (subtype === 'Type3') return true
    let target = font
    if (subtype === 'Type0') {
      const descendants = font.lookup(N('DescendantFonts'))
      const first = descendants instanceof PDFArray ? ctx.lookup(descendants.get(0)) : null
      if (first instanceof PDFDict) target = first
    }
    const descriptor = target.lookup(N('FontDescriptor'))
    if (!(descriptor instanceof PDFDict)) return false
    return ['FontFile', 'FontFile2', 'FontFile3'].some((key) => descriptor.has(N(key)))
  }

  const fontType = (font: PDFDict): string => {
    const subtype = nameOf(font.get(N('Subtype'))) ?? 'Unknown'
    if (subtype !== 'Type0') return subtype
    const descendants = font.lookup(N('DescendantFonts'))
    const first = descendants instanceof PDFArray ? ctx.lookup(descendants.get(0)) : null
    const cid = first instanceof PDFDict ? nameOf(first.get(N('Subtype'))) : null
    return cid ? `Type0 (${cid})` : 'Type0'
  }

  const seenFontDicts = new Set<PDFDict>()
  const addFont = (font: PDFDict) => {
    if (seenFontDicts.has(font)) return
    seenFontDicts.add(font)
    const subtype = nameOf(font.get(N('Subtype')))
    // CID fonts are reported through their Type0 parent.
    if (subtype === 'CIDFontType0' || subtype === 'CIDFontType2') return
    const name = nameOf(font.get(N('BaseFont'))) ?? (subtype === 'Type3' ? 'Type 3 font' : 'Unnamed font')
    const entry: FontInfo = {
      name: name.replace(/^[A-Z]{6}\+/, ''),
      type: fontType(font),
      subset: /^[A-Z]{6}\+/.test(name),
      embedded: fontEmbedded(font),
      count: 1,
    }
    const key = `${entry.name}|${entry.type}|${entry.subset}|${entry.embedded}`
    const existing = fonts.get(key)
    if (existing) existing.count += 1
    else fonts.set(key, entry)
  }

  for (const [, obj] of indirect) {
    eachDict(obj, (dict) => {
      const type = nameOf(dict.get(N('Type')))
      if (type === 'Font') addFont(dict)
      if (type === 'FontDescriptor') {
        for (const key of ['FontFile', 'FontFile2', 'FontFile3']) {
          const ref = dict.get(N(key))
          if (ref instanceof PDFRef) fontFileRefs.add(ref)
        }
      }
      for (const key of ['SMask', 'Mask']) {
        const ref = dict.get(N(key))
        if (ref instanceof PDFRef) maskRefs.add(ref)
      }
      const cs = dict.get(N('ColorSpace'))
      if (cs instanceof PDFName || cs instanceof PDFArray || cs instanceof PDFRef) {
        const resolved = cs instanceof PDFRef ? ctx.lookup(cs) : cs
        // A resources /ColorSpace is a dictionary of named spaces; an image's is the space itself.
        if (resolved instanceof PDFDict) {
          for (const value of resolved.values()) colorSpaces.add(colorSpaceName(doc, value))
        } else colorSpaces.add(colorSpaceName(doc, cs))
      }
      const action = nameOf(dict.get(N('S')))
      if (action === 'JavaScript' || dict.has(N('JS'))) safety.javascript += 1
      else if (action === 'Launch') safety.launch += 1
      else if (action === 'URI') safety.uri += 1
      else if (action === 'SubmitForm') safety.submitForm += 1
      else if (action === 'ImportData') safety.importData += 1
      else if (action === 'GoToR' || action === 'GoToE') safety.remoteGoTo += 1
      if (dict.has(N('AA'))) safety.additionalActions += 1
    })
  }

  for (const [ref, obj] of indirect) {
    let label: string
    if (obj instanceof PDFStream) {
      const type = nameOf(obj.dict.get(N('Type')))
      const subtype = nameOf(obj.dict.get(N('Subtype')))
      const size = streamBytes(obj) + obj.dict.sizeInBytes()
      if (subtype === 'Image') {
        label = 'Image'
        sizes.images += size
        const filters = filterNames(obj.dict)
        images.push({
          width: numberOf(obj.dict.lookup(N('Width'))) ?? 0,
          height: numberOf(obj.dict.lookup(N('Height'))) ?? 0,
          codec: codecName(filters),
          bitsPerComponent: numberOf(obj.dict.lookup(N('BitsPerComponent'))),
          colorSpace: obj.dict.has(N('ColorSpace'))
            ? colorSpaceName(doc, obj.dict.get(N('ColorSpace')))
            : obj.dict.has(N('ImageMask'))
              ? 'Stencil mask'
              : filters.includes('JPXDecode')
                ? 'Embedded in JPEG 2000'
                : 'Unknown',
          bytes: streamBytes(obj),
          mask: maskRefs.has(ref) || obj.dict.has(N('ImageMask')),
        })
      } else if (fontFileRefs.has(ref)) {
        label = 'Font file'
        sizes.fonts += size
      } else if (contentRefs.has(ref) || subtype === 'Form') {
        label = subtype === 'Form' ? 'Form XObject' : 'Page content'
        sizes.content += size
      } else {
        label = type ?? (subtype ? `Stream (${subtype})` : 'Stream')
        if (type === 'EmbeddedFile') label = 'Embedded file'
        if (type === 'Metadata') label = 'XMP metadata'
      }
    } else if (obj instanceof PDFDict) {
      const type = nameOf(obj.get(N('Type')))
      const subtype = nameOf(obj.get(N('Subtype')))
      label =
        type === 'Annot' && subtype ? `Annotation (${subtype})` : (type ?? (obj.has(N('S')) ? 'Action' : 'Dictionary'))
      if (type === 'Font' || type === 'FontDescriptor') sizes.fonts += obj.sizeInBytes()
    } else if (obj instanceof PDFArray) label = 'Array'
    else label = 'Other'
    objects.set(label, (objects.get(label) ?? 0) + 1)
  }
  sizes.other = Math.max(0, bytes.length - sizes.images - sizes.fonts - sizes.content)

  // Attachments: the EmbeddedFiles name tree plus file-attachment annotations.
  const attachments: AttachmentInfo[] = []
  const names = catalog.lookup(N('Names'))
  if (names instanceof PDFDict) {
    const entries: [string, PDFObject][] = []
    walkNameTree(doc, names.get(N('EmbeddedFiles')), entries)
    for (const [name, spec] of entries) {
      const found = readAttachment(doc, spec, name)
      if (found) attachments.push(found)
    }
    if (names.has(N('JavaScript'))) safety.javascript = Math.max(safety.javascript, 1)
  }
  for (const page of pages) {
    const annots = page.node.lookup(N('Annots'))
    if (!(annots instanceof PDFArray)) continue
    for (const a of annots.asArray()) {
      const annot = ctx.lookup(a)
      if (annot instanceof PDFDict && nameOf(annot.get(N('Subtype'))) === 'FileAttachment') {
        const found = readAttachment(doc, annot.get(N('FS')), `attachment-${attachments.length + 1}`)
        if (found) attachments.push(found)
      }
    }
  }

  // Forms.
  const acro = catalog.lookup(N('AcroForm'))
  let forms = { fields: 0, signatures: 0, xfa: false }
  if (acro instanceof PDFDict) {
    const fields = acro.lookup(N('Fields'))
    const counted = fields instanceof PDFArray ? countFields(doc, fields, new Set()) : { fields: 0, signatures: 0 }
    forms = { ...counted, xfa: acro.has(N('XFA')) }
  }

  const markInfo = catalog.lookup(N('MarkInfo'))
  const tagged =
    catalog.has(N('StructTreeRoot')) || (markInfo instanceof PDFDict && String(markInfo.get(N('Marked'))) === 'true')

  const objectStreams = countRaw(bytes, /\/Type\s*\/ObjStm/g)
  if (objectStreams) {
    notes.push(
      `${objectStreams} object stream${objectStreams === 1 ? '' : 's'} pack small objects together; their bytes count as "other".`,
    )
  }
  const objectList = [...objects.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count)

  return {
    fileSize: bytes.length,
    version: readHeaderVersion(bytes),
    catalogVersion: nameOf(catalog.get(N('Version'))),
    pageCount: pages.length,
    pageSizes: groupPageSizes(shown),
    info,
    xmp: catalog.has(N('Metadata')),
    tagged,
    outline: catalog.has(N('Outlines')),
    encryption,
    scrambled,
    fonts: [...fonts.values()].sort((a, b) => a.name.localeCompare(b.name)),
    images,
    attachments,
    colorSpaces: [...colorSpaces].filter((c) => c !== 'Unknown').sort(),
    forms,
    safety,
    objects: objectList,
    objectTotal: indirect.length,
    objectStreams,
    sizes,
    notes,
  }
}
