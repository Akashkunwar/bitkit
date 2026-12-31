/**
 * PDF/A, the kind of PDF that archives, courts and universities ask for: it
 * carries everything needed to show it, and nothing that can change it.
 *
 * `checkPdfa` looks for the common reasons a file is turned away. It is not the
 * whole standard: whether every letter of a font is sound, for one, takes a
 * validator such as veraPDF. `convertToPdfa` puts right what it can in place,
 * and draws a page as a picture where that is the only safe way.
 */
import {
  PDFArray,
  PDFDict,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFStream,
  decodePDFRawStream,
  type PDFContext,
  type PDFDocument,
  type PDFObject,
  type PDFPage,
} from '@cantoo/pdf-lib'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { sweep, type HiddenKind } from './pdfClean'
import { scanContent } from './pdfContent'
import { flattenDocument, type FlattenReport } from './pdfFlatten'
import { loadPdf } from './pdfLoad'
import { N, annotationsOf, arrayAt, dictAt, everyDict, nameAt, numberAt, saveClean } from './pdfObjects'
import { fontFiller, isEmbedded, type FontLoader } from './pdfStandardFonts'

/** 2 allows see-through parts and layers. 1 is the oldest, and what some offices still ask for. */
export type Level = '2b' | '1b'

export type IssueKind =
  | 'label'
  | 'fonts'
  | 'profile'
  | 'cmyk'
  | 'scripts'
  | 'files'
  | 'marks'
  | 'layers'
  | 'transparency'
  | 'jpx'
  | 'streams'
  | 'id'

export type Issue = { kind: IssueKind; count: number; samples: string[]; pages: number[] }

export type PdfaCheck = {
  pages: number
  /** What the file says about itself, such as "2B". */
  claims: string | null
  issues: Issue[]
}

/** What the pages use, as far as PDF/A cares. */
type Use = { fonts: Set<PDFDict>; cmyk: boolean; transparency: boolean; jpx: boolean; groups: PDFDict[] }

const PRINT = 4
/** Hidden, invisible, not shown and shown on touch: nothing in an archive may play hide and seek. */
const HIDING = 1 | 2 | 32 | 256

const refused = new Set(['ResetForm', 'Hide', 'SetOCGState', 'Trans', 'GoTo3DView'])

function isCmyk(context: PDFContext, space: PDFObject | undefined, depth = 0): boolean {
  const value = context.lookup(space)
  if (value instanceof PDFName) return value === N('DeviceCMYK') || value === N('CMYK')
  if (!(value instanceof PDFArray) || depth > 8) return false
  const kind = nameAt(context, value.get(0))
  if (kind === 'DeviceCMYK') return true
  if (kind === 'Indexed' || kind === 'Pattern') return isCmyk(context, value.get(1), depth + 1)
  // Printing inks by name bring a way to show them in ordinary colours.
  if (kind === 'Separation' || kind === 'DeviceN') return isCmyk(context, value.get(2), depth + 1)
  return false
}

function pageUse(doc: PDFDocument, page: PDFPage): Use {
  const { context } = doc
  const use: Use = { fonts: new Set(), cmyk: false, transparency: false, jpx: false, groups: [] }
  const seen = new Set<PDFObject>()

  const readContent = (bytes: Uint8Array) =>
    void scanContent(bytes, (word, _start, _end, operands) => {
      if (word === 'k' || word === 'K') use.cmyk = true
      const [first] = operands
      if ((word === 'cs' || word === 'CS') && first?.kind === 'name' && first.value === 'DeviceCMYK') use.cmyk = true
    })
  const content = (stream: PDFObject | undefined) => {
    try {
      if (stream instanceof PDFRawStream) readContent(decodePDFRawStream(stream).decode())
      else if (stream instanceof PDFStream) readContent(stream.getContents())
    } catch {
      // Damaged content is shown as far as it goes, here as in a reader.
    }
  }
  const group = (dict: PDFDict) => {
    const value = dictAt(context, dict.get(N('Group')))
    if (!value) return
    if (nameAt(context, value.get(N('S'))) === 'Transparency') use.groups.push(dict)
    if (isCmyk(context, value.get(N('CS')))) use.cmyk = true
  }
  const entries = (resources: PDFDict, key: string) =>
    [...(dictAt(context, resources.get(N(key)))?.values() ?? [])].map((value) => context.lookup(value))

  const read = (resources: PDFDict | null, depth: number) => {
    if (!resources || seen.has(resources) || depth > 20) return
    seen.add(resources)
    for (const font of entries(resources, 'Font')) {
      if (!(font instanceof PDFDict)) continue
      use.fonts.add(font)
      if (nameAt(context, font.get(N('Subtype'))) === 'Type3')
        read(dictAt(context, font.get(N('Resources'))), depth + 1)
    }
    if (entries(resources, 'ColorSpace').some((space) => isCmyk(context, space))) use.cmyk = true
    for (const state of entries(resources, 'ExtGState')) {
      if (!(state instanceof PDFDict)) continue
      const mask = context.lookup(state.get(N('SMask')))
      const blend = context.lookup(state.get(N('BM')))
      const mode = nameAt(context, blend instanceof PDFArray ? blend.get(0) : blend)
      if (
        (mask && mask !== N('None')) ||
        (mode && mode !== 'Normal' && mode !== 'Compatible') ||
        ['ca', 'CA'].some((key) => (numberAt(context, state.get(N(key))) ?? 1) < 1)
      )
        use.transparency = true
    }
    const shadings = entries(resources, 'Shading')
    for (const pattern of entries(resources, 'Pattern')) {
      const dict = pattern instanceof PDFStream ? pattern.dict : pattern
      if (!(dict instanceof PDFDict) || seen.has(dict)) continue
      seen.add(dict)
      shadings.push(context.lookup(dict.get(N('Shading'))))
      if (pattern instanceof PDFStream) {
        content(pattern)
        read(dictAt(context, dict.get(N('Resources'))), depth + 1)
      }
    }
    for (const shading of shadings) {
      const dict = shading instanceof PDFStream ? shading.dict : shading
      if (dict instanceof PDFDict && isCmyk(context, dict.get(N('ColorSpace')))) use.cmyk = true
    }
    for (const object of entries(resources, 'XObject')) {
      if (!(object instanceof PDFStream) || seen.has(object)) continue
      seen.add(object)
      const { dict } = object
      if (nameAt(context, dict.get(N('Subtype'))) === 'Image') {
        if (isCmyk(context, dict.get(N('ColorSpace')))) use.cmyk = true
        if (context.lookup(dict.get(N('SMask')))) use.transparency = true
        const filter = context.lookup(dict.get(N('Filter')))
        const filters = filter instanceof PDFArray ? filter.asArray() : [filter]
        if (filters.some((name) => nameAt(context, name) === 'JPXDecode')) use.jpx = true
      } else {
        group(dict)
        content(object)
        read(dictAt(context, dict.get(N('Resources'))), depth + 1)
      }
    }
  }

  group(page.node)
  const contents = page.node.Contents()
  if (contents instanceof PDFArray) for (const part of contents.asArray()) content(context.lookup(part))
  else content(contents)
  read(page.node.Resources() ?? null, 0)
  for (const mark of annotationsOf(page)) {
    const looks = dictAt(context, mark.get(N('AP')))
    const normal = context.lookup(looks?.get(N('N')))
    const states = normal instanceof PDFDict ? normal.values().map((value) => context.lookup(value)) : [normal]
    for (const look of states) {
      if (!(look instanceof PDFStream) || seen.has(look)) continue
      seen.add(look)
      group(look.dict)
      content(look)
      read(dictAt(context, look.dict.get(N('Resources'))), 1)
    }
  }
  return use
}

/** Ways of packing data, and parts of it kept elsewhere, that PDF/A does not take. */
function badStreams(context: PDFContext): PDFRawStream[] {
  return context.enumerateIndirectObjects().flatMap(([, object]) => {
    if (!(object instanceof PDFRawStream)) return []
    const filter = context.lookup(object.dict.get(N('Filter')))
    const filters = (filter instanceof PDFArray ? filter.asArray() : [filter]).map((name) => nameAt(context, name))
    const bad = filters.includes('LZWDecode') || filters.includes('Crypt') || object.dict.has(N('F'))
    return bad ? [object] : []
  })
}

function claimOf(doc: PDFDocument): string | null {
  const stream = doc.context.lookup(doc.catalog.get(N('Metadata')))
  if (!(stream instanceof PDFStream)) return null
  let text = ''
  try {
    const bytes = stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : stream.getContents()
    text = new TextDecoder().decode(bytes)
  } catch {
    return null
  }
  const read = (key: string) => new RegExp(`pdfaid:${key}(?:\\s*=\\s*["']|>)\\s*(\\w+)`).exec(text)?.[1]
  const part = read('part')
  return part ? `${part}${read('conformance') ?? ''}`.toUpperCase() : null
}

async function inspect(doc: PDFDocument, bytes: Uint8Array, level: Level): Promise<PdfaCheck> {
  const { context, catalog } = doc
  const issues = new Map<IssueKind, Issue>()
  const note = (kind: IssueKind, sample?: string | null, page?: number, count = 1) => {
    const issue = issues.get(kind) ?? { kind, count: 0, samples: [], pages: [] }
    issues.set(kind, issue)
    issue.count += count
    if (sample && issue.samples.length < 6 && !issue.samples.includes(sample)) issue.samples.push(sample)
    if (page && !issue.pages.includes(page)) issue.pages.push(page)
  }

  const claims = claimOf(doc)
  // A newer or stricter kind also holds everything the asked one does, except that 1 is a kind of its own.
  if (!claims || (level === '1b' ? claims[0] !== '1' : !/^[23]/.test(claims))) note('label')
  const fonts = new Set<PDFDict>()
  doc.getPages().forEach((page, index) => {
    const use = pageUse(doc, page)
    for (const font of use.fonts) {
      if (isEmbedded(context, font)) continue
      const name = nameAt(context, font.get(N('BaseFont')))?.replace(/^[A-Z]{6}\+/, '') ?? '?'
      note('fonts', name, index + 1, fonts.has(font) ? 0 : 1)
      fonts.add(font)
    }
    if (use.cmyk && !hasInkProfile(doc)) note('cmyk', null, index + 1)
    if (level === '1b' && (use.transparency || use.groups.length)) note('transparency', null, index + 1)
    if (level === '1b' && use.jpx) note('jpx', null, index + 1)
    for (const mark of annotationsOf(page)) {
      const kind = nameAt(context, mark.get(N('Subtype')))
      if (kind === 'Popup') continue
      const flags = numberAt(context, mark.get(N('F'))) ?? 0
      const looks = dictAt(context, mark.get(N('AP')))?.has(N('N'))
      if (!(flags & PRINT) || flags & HIDING || (kind !== 'Link' && !looks)) note('marks', null, index + 1)
    }
  })
  if (
    dictAt(context, catalog.get(N('AcroForm')))
      ?.get(N('NeedAppearances'))
      ?.toString() === 'true'
  )
    note('marks')
  if (!profileOf(doc)) note('profile')

  const hidden = sweep(doc, bytes, new Set())
  if (hidden.scripts.count) note('scripts', null, undefined, hidden.scripts.count)
  if (hidden.files.count) {
    note('files', null, undefined, hidden.files.count)
    issues.get('files')!.samples = hidden.files.samples
  }
  if (level === '1b' && catalog.has(N('OCProperties'))) note('layers')
  const streams = badStreams(context).length
  if (streams) note('streams', null, undefined, streams)
  if (!context.lookup(context.trailerInfo.ID)) note('id')
  return { pages: doc.getPageCount(), claims, issues: [...issues.values()] }
}

function profileOf(doc: PDFDocument): PDFDict | null {
  for (const entry of arrayAt(doc.context, doc.catalog.get(N('OutputIntents')))?.asArray() ?? []) {
    const intent = dictAt(doc.context, entry)
    const profile = doc.context.lookup(intent?.get(N('DestOutputProfile')))
    if (nameAt(doc.context, intent?.get(N('S'))) === 'GTS_PDFA1' && profile instanceof PDFStream) return profile.dict
  }
  return null
}

const hasInkProfile = (doc: PDFDocument) => numberAt(doc.context, profileOf(doc)?.get(N('N'))) === 4

export async function checkPdfa(bytes: Uint8Array, level: Level): Promise<PdfaCheck> {
  const { doc } = await loadPdf(bytes, false)
  return inspect(doc, bytes, level)
}

export type PdfaNote = {
  before: PdfaCheck
  /** The same check on the new file. Nothing should be left. */
  after: PdfaCheck
  /** Fonts put into the file. */
  fonts: number
  /** Pages saved as pictures, counted from 1. */
  drawn: number[]
  flat: FlattenReport
}

export type PdfaOptions = {
  level: Level
  loadFont: FontLoader
  open: (bytes: Uint8Array) => Promise<PDFDocumentProxy>
  close: (doc: PDFDocumentProxy | null) => Promise<void>
  signal?: AbortSignal
  progress?: (done: number, total: number) => void
}

const OUT: ReadonlySet<HiddenKind> = new Set<HiddenKind>(['scripts', 'files', 'layers'])

export async function convertToPdfa(
  bytes: Uint8Array,
  { level, loadFont, open, close, signal, progress }: PdfaOptions,
): Promise<{ bytes: Uint8Array; note: PdfaNote }> {
  const before = await checkPdfa(bytes, level)
  const { doc } = await loadPdf(bytes, false)
  const { context, catalog } = doc
  sweep(doc, bytes, OUT)
  const flat = await flattenDocument(doc, { fields: true, marks: true, links: true })
  tidy(doc, level)

  const fill = fontFiller(doc, loadFont)
  const filled = new Map<PDFDict, boolean>()
  const drawn: number[] = []
  for (const [index, page] of doc.getPages().entries()) {
    signal?.throwIfAborted()
    const use = pageUse(doc, page)
    let asPicture = use.cmyk || (level === '1b' && (use.transparency || use.jpx))
    if (!asPicture) {
      for (const font of use.fonts) {
        if (isEmbedded(context, font)) continue
        if (!filled.has(font)) filled.set(font, await fill(font))
        if (!filled.get(font)) asPicture = true
      }
    }
    if (asPicture) drawn.push(index + 1)
    // Many programs mark every page as able to hold see-through parts. Without any, the mark can go.
    else if (level === '1b') for (const owner of use.groups) owner.delete(N('Group'))
  }

  if (drawn.length) {
    const [{ createTextLayer }, { pageAsPicture, replaceWithPicture }] = await Promise.all([
      import('./pdfTextLayer'),
      import('./pdfPagePicture'),
    ])
    // Drawn from the file as it is now, where forms and comments are part of the pages already.
    const source = await open(await doc.save({ updateFieldAppearances: false }))
    try {
      const layer = createTextLayer(doc)
      for (const [done, n] of drawn.entries()) {
        signal?.throwIfAborted()
        progress?.(done, drawn.length)
        await replaceWithPicture(doc.getPage(n - 1), layer, await pageAsPicture(source, n, { dpi: 200, quality: 0.85 }))
      }
      layer.finish()
    } finally {
      await close(source)
    }
  }

  for (const key of ['Metadata', 'OutputIntents', 'Version', 'Extensions']) catalog.delete(N(key))
  doc.convertToPDFA({ conformance: level === '1b' ? '1B' : '2B' })
  const saved = await saveClean(doc, { useObjectStreams: level !== '1b' })
  return {
    bytes: saved,
    note: {
      before,
      after: await checkPdfa(saved, level),
      fonts: [...filled.values()].filter(Boolean).length,
      drawn,
      flat,
    },
  }
}

/** Takes out or sets right the small things that make a validator say no and that nobody sees. */
function tidy(doc: PDFDocument, level: Level): void {
  const { context, catalog } = doc
  for (const page of doc.getPages()) {
    page.node.delete(N('PresSteps'))
    for (const mark of annotationsOf(page)) {
      mark.set(N('F'), PDFNumber.of(PRINT))
      mark.delete(N('AP'))
    }
  }
  for (const key of ['Requirements', 'NeedsRendering', 'OCProperties', 'Perms', 'Legal']) catalog.delete(N(key))
  const names = dictAt(context, catalog.get(N('Names')))
  names?.delete(N('AlternatePresentations'))

  everyDict(context, (dict) => {
    // Descriptions of other parts must follow rules of their own, and nothing shows them.
    if (dict !== catalog) dict.delete(N('Metadata'))
    for (const key of ['A', 'OpenAction']) {
      if (refused.has(nameAt(context, dictAt(context, dict.get(N(key)))?.get(N('S'))) ?? '')) dict.delete(N(key))
    }
    const kind = nameAt(context, dict.get(N('Subtype')))
    if (kind === 'Image' || kind === 'Form') {
      for (const key of ['OPI', 'Alternates', 'Ref', 'PS']) dict.delete(N(key))
      if (dict.has(N('Interpolate'))) dict.set(N('Interpolate'), context.obj(false))
    }
    if (kind === 'Image' && level === '1b') dict.delete(N('OC'))
    const type = nameAt(context, dict.get(N('Type')))
    for (const value of dictAt(context, dict.get(N('ExtGState')))?.values() ?? []) {
      for (const key of ['TR', 'TR2', 'HTP']) dictAt(context, value)?.delete(N(key))
    }
    // Lists of the letters in a font. Optional since part 2, and often wrong.
    if (type === 'FontDescriptor' && level !== '1b') {
      dict.delete(N('CIDSet'))
      dict.delete(N('CharSet'))
    }
    if (kind === 'CIDFontType2' && !dict.has(N('CIDToGIDMap'))) dict.set(N('CIDToGIDMap'), PDFName.of('Identity'))
  })

  const bad = new Set(badStreams(context))
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || !bad.has(object)) continue
    const fresh = object.dict.has(N('F'))
      ? context.flateStream(new Uint8Array())
      : context.flateStream(decodePDFRawStream(object).decode())
    for (const [key, value] of object.dict.entries()) {
      if (!['/Length', '/Filter', '/DecodeParms', '/F', '/FFilter', '/FDecodeParms'].includes(key.asString()))
        fresh.dict.set(key, value)
    }
    context.assign(ref, fresh)
  }
}
