/**
 * What a PDF carries besides its pages, and taking it out.
 *
 * One pass does both. It counts everything it knows, and removes the kinds it
 * was asked to, so what is listed and what is taken out cannot drift apart.
 */
import {
  type PDFDict,
  PDFRawStream,
  PDFRef,
  PDFString,
  decodePDFRawStream,
  type PDFDocument,
  type PDFObject,
} from '@cantoo/pdf-lib'
import { stripJpeg } from './exifStrip'
import { scanContent } from './pdfContent'
import { loadPdf } from './pdfLoad'
import {
  N,
  annotationsOf,
  arrayAt,
  contentOf,
  dictAt,
  everyDict,
  filterAnnotations,
  nameAt,
  saveClean,
  textAt,
} from './pdfObjects'

export const HIDDEN_KINDS = ['scripts', 'files', 'comments', 'links', 'details', 'layers', 'versions'] as const
export type HiddenKind = (typeof HIDDEN_KINDS)[number]

export type Finding = {
  count: number
  /** A few of them in words: file names, addresses, names of authors. */
  samples: string[]
}
export type Findings = Record<HiddenKind, Finding>

/** Actions that run something, send something or start another program. */
const ACTIVE = new Set([
  'JavaScript',
  'Launch',
  'SubmitForm',
  'ImportData',
  'Rendition',
  'Movie',
  'Sound',
  'RichMediaExecute',
])
/** Actions that lead out of the document. */
const OUTWARD = new Set(['URI', 'GoToR', 'GoToE', 'Thread'])
const CARRIERS = new Set(['FileAttachment', 'Sound', 'Movie', 'Screen', '3D', 'RichMedia'])
const DETAIL_KEYS = ['Metadata', 'PieceInfo', 'LastModified', 'Thumb', 'SpiderInfo']

const FIRST_DETAILS = ['Author', 'Title', 'Subject', 'Keywords', 'Company', 'Creator']
const SAMPLES = 5

export function noFindings(): Findings {
  return Object.fromEntries(HIDDEN_KINDS.map((kind) => [kind, { count: 0, samples: [] }])) as unknown as Findings
}

export function addFindings(all: Findings, more: Findings): Findings {
  const sum = noFindings()
  for (const kind of HIDDEN_KINDS) {
    sum[kind].count = all[kind].count + more[kind].count
    sum[kind].samples = [...new Set([...all[kind].samples, ...more[kind].samples])].slice(0, SAMPLES)
  }
  return sum
}

/** Counts what the pages do not show, and removes the kinds in `take`. Save with `saveClean`, or the removed parts stay in the file. */
export function sweep(doc: PDFDocument, bytes: Uint8Array, take: ReadonlySet<HiddenKind>): Findings {
  const { context, catalog } = doc
  const found = noFindings()
  const note = (kind: HiddenKind, sample?: string | null, count = 1) => {
    const entry = found[kind]
    entry.count += count
    const text = sample?.replace(/\s+/g, ' ').trim()
    if (text && entry.samples.length < SAMPLES && !entry.samples.includes(text)) entry.samples.push(text.slice(0, 120))
  }
  const drop = (kind: HiddenKind, dict: PDFDict, key: string) => {
    if (take.has(kind)) dict.delete(N(key))
  }

  /** The kind an action belongs to, or null for a harmless one such as "go to page 3". */
  const kindOf = (action: PDFDict): HiddenKind | null => {
    const type = nameAt(context, action.get(N('S'))) ?? ''
    return ACTIVE.has(type) ? 'scripts' : OUTWARD.has(type) ? 'links' : null
  }
  const wordsOf = (action: PDFDict): string => {
    const file = action.get(N('F'))
    const uri = textAt(context, action.get(N('URI')))
    const named = dictAt(context, file)
    const path = textAt(context, file) ?? textAt(context, named?.get(N('UF'))) ?? textAt(context, named?.get(N('F')))
    return uri ?? path ?? nameAt(context, action.get(N('S'))) ?? ''
  }
  /** Follows an action and those chained to it. */
  const checkAction = (owner: PDFDict, key: string) => {
    let action = dictAt(context, owner.get(N(key)))
    const seen = new Set<PDFDict>()
    let bad = false
    const waiting: PDFDict[] = action ? [action] : []
    while ((action = waiting.pop() ?? null)) {
      if (seen.has(action)) continue
      seen.add(action)
      const kind = kindOf(action)
      if (kind) {
        note(kind, wordsOf(action))
        bad ||= take.has(kind)
      }
      const next = action.get(N('Next'))
      const list = arrayAt(context, next)?.asArray() ?? [next]
      for (const item of list) {
        const step = dictAt(context, item)
        if (step) waiting.push(step)
      }
    }
    if (bad) owner.delete(N(key))
  }

  // ---- links and comments on the pages
  for (const page of doc.getPages()) {
    for (const mark of annotationsOf(page)) {
      const kind = nameAt(context, mark.get(N('Subtype'))) ?? ''
      if (CARRIERS.has(kind)) {
        const file = dictAt(context, mark.get(N('FS')))
        note('files', textAt(context, file?.get(N('UF'))) ?? textAt(context, file?.get(N('F'))) ?? kind)
      } else if (kind !== 'Widget' && kind !== 'Link' && kind !== 'Popup') {
        note('comments', textAt(context, mark.get(N('Contents'))))
      }
    }
    filterAnnotations(page, (mark) => {
      const kind = nameAt(context, mark.get(N('Subtype'))) ?? ''
      if (kind === 'Widget') return true
      if (kind === 'Link') {
        const action = dictAt(context, mark.get(N('A')))
        const about = action && kindOf(action)
        // A link without its target is an invisible box that does nothing.
        return !about || !take.has(about)
      }
      return !take.has(CARRIERS.has(kind) ? 'files' : 'comments')
    })
  }

  // ---- attached files and named scripts
  const names = dictAt(context, catalog.get(N('Names')))
  const leaves = (tree: PDFObject | undefined, visit: (name: string, value: PDFObject) => void, depth = 0) => {
    const node = dictAt(context, tree)
    if (!node || depth > 20) return
    const list = arrayAt(context, node.get(N('Names')))?.asArray() ?? []
    for (let i = 0; i + 1 < list.length; i += 2) visit(textAt(context, list[i]) ?? '', list[i + 1])
    for (const kid of arrayAt(context, node.get(N('Kids')))?.asArray() ?? []) leaves(kid, visit, depth + 1)
  }
  if (names) {
    leaves(names.get(N('EmbeddedFiles')), (name, value) => {
      const file = dictAt(context, value)
      note('files', textAt(context, file?.get(N('UF'))) ?? textAt(context, file?.get(N('F'))) ?? name)
    })
    leaves(names.get(N('JavaScript')), (name) => note('scripts', name || 'JavaScript'))
    leaves(names.get(N('Renditions')), (name) => note('files', name))
    drop('files', names, 'EmbeddedFiles')
    drop('files', names, 'Renditions')
    drop('scripts', names, 'JavaScript')
    drop('links', names, 'URLS')
  }
  drop('files', catalog, 'Collection')

  // ---- scripts in the form
  const form = dictAt(context, catalog.get(N('AcroForm')))
  if (form?.has(N('XFA'))) {
    note('scripts', 'XFA')
    drop('scripts', form, 'XFA')
  }
  if (form) drop('scripts', form, 'CO')

  // ---- who wrote it, with what, and when
  const info = dictAt(context, context.trailerInfo.Info)
  const keys = info?.keys().map((key) => key.decodeText()) ?? []
  // The names of people first, because only a few are shown.
  const weight = (key: string) => (FIRST_DETAILS.indexOf(key) + FIRST_DETAILS.length + 1) % (FIRST_DETAILS.length + 1)
  for (const key of keys.sort((one, two) => weight(one) - weight(two))) {
    const value = textAt(context, info!.get(N(key)))
    const date = /^D:(\d{4})(\d{2})(\d{2})/.exec(value ?? '')
    if (value?.trim()) note('details', `${key}: ${date ? date.slice(1).join('-') : value}`)
  }
  // ---- things that can sit in any object
  everyDict(context, (dict) => {
    if (dict.has(N('AA'))) {
      const events = dictAt(context, dict.get(N('AA')))
      if (events?.keys().length) note('scripts', 'JavaScript', events.keys().length)
      drop('scripts', dict, 'AA')
    }
    for (const key of ['A', 'OpenAction']) if (dictAt(context, dict.get(N(key)))?.has(N('S'))) checkAction(dict, key)
    if (dict.has(N('AF'))) drop('files', dict, 'AF')
    if (nameAt(context, dict.get(N('Type'))) === 'Catalog' && dict.has(N('URI'))) drop('links', dict, 'URI')
    for (const key of DETAIL_KEYS) {
      if (!dict.has(N(key))) continue
      if (key !== 'LastModified') note('details', key === 'Metadata' ? 'XMP' : undefined)
      drop('details', dict, key)
    }
  })

  if (take.has('details')) {
    delete context.trailerInfo.Info
    // The two halves of the id tell that two files come from the same original.
    delete context.trailerInfo.ID
  }
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || nameAt(context, object.dict.get(N('Filter'))) !== 'DCTDecode') continue
    let clean: Uint8Array
    try {
      clean = stripJpeg(object.contents)
    } catch {
      continue
    }
    // A camera writes the place and time into its photos. Smaller differences are only padding.
    if (object.contents.length - clean.length < 200) continue
    note('details', 'EXIF')
    if (!take.has('details')) continue
    object.dict.set(N('Length'), context.obj(clean.length))
    context.assign(ref, PDFRawStream.of(object.dict, clean))
  }

  clearLayers(doc, take.has('layers'), (name) => note('layers', name))

  const older = olderVersions(bytes)
  if (older) note('versions', null, older)
  return found
}

/** How many earlier states of the document are still in the file. Each "save" of some programs adds one at the end. */
export function olderVersions(bytes: Uint8Array): number {
  const text = new TextDecoder('latin1').decode(bytes)
  const ends = text.match(/startxref\s+\d+\s+%%EOF/g)?.length ?? 0
  // A file made for quick viewing on the web has two ends from the start.
  return Math.max(0, ends - (/\/Linearized\s/.test(text.slice(0, 2048)) ? 2 : 1))
}

// ---------------------------------------------------------------- hidden layers

const PAINT_PATH = new Set(['S', 's', 'f', 'F', 'f*', 'B', 'B*', 'b', 'b*'])
const PAINT = new Set(['Tj', 'TJ', 'Do', 'sh', 'BI'])

/** Takes what hidden layers draw off the pages, and then the list of layers, so that nothing can be switched on again. */
function clearLayers(doc: PDFDocument, remove: boolean, note: (name: string) => void): void {
  const { context, catalog } = doc
  const list = dictAt(context, catalog.get(N('OCProperties')))
  const setting = dictAt(context, list?.get(N('D')))
  if (!list) return
  const groups = arrayAt(context, list.get(N('OCGs')))?.asArray() ?? []
  const refs = (key: string) => new Set(arrayAt(context, setting?.get(N(key)))?.asArray() ?? [])
  const [on, off] = [refs('ON'), refs('OFF')]
  const base = nameAt(context, setting?.get(N('BaseState')))
  const hidden = new Set(groups.filter((group) => off.has(group) || (base === 'OFF' && !on.has(group))))
  if (!hidden.size) return
  for (const group of hidden) note(textAt(context, dictAt(context, group)?.get(N('Name'))) ?? '')
  if (!remove) return

  const isHidden = (value: PDFObject | undefined): boolean => {
    if (!value) return false
    if (hidden.has(value)) return true
    // A rule over several layers. It hides its part when all the layers it names are hidden.
    const members = dictAt(context, value)?.get(N('OCGs'))
    if (!members) return false
    const several = arrayAt(context, members)?.asArray() ?? [members]
    return several.length > 0 && several.every((member) => hidden.has(member))
  }

  const cleaned = new Set<PDFObject>()
  const clean = (bytes: Uint8Array, resources: PDFDict | null): Uint8Array | null => {
    const properties = dictAt(context, resources?.get(N('Properties')))
    const pictures = dictAt(context, resources?.get(N('XObject')))
    const nested: boolean[] = []
    const cuts: { start: number; end: number; text: string }[] = []
    scanContent(bytes, (word, start, end, operands) => {
      if (word === 'BDC' || word === 'BMC') {
        const [tag, props] = operands
        const layer = tag?.kind === 'name' && tag.value === 'OC' && props?.kind === 'name' && word === 'BDC'
        nested.push(layer && isHidden(properties?.get(N(props.value))))
      } else if (word === 'EMC') nested.pop()
      else if (word === 'Do' && operands[0]?.kind === 'name') {
        const picture = pictures?.get(N(operands[0].value))
        if (nested.includes(true) || isHidden(dictAt(context, picture)?.get(N('OC'))))
          cuts.push({ start, end, text: '' })
      } else if (nested.includes(true)) {
        if (PAINT_PATH.has(word)) cuts.push({ start, end, text: 'n' })
        else if (PAINT.has(word)) cuts.push({ start, end, text: '' })
        else if (word === "'" || word === '"') cuts.push({ start, end, text: 'T*' })
      }
    })
    if (!cuts.length) return null
    const parts: Uint8Array[] = []
    let at = 0
    for (const { start, end, text } of cuts) {
      parts.push(bytes.subarray(at, start), new TextEncoder().encode(` ${text} `))
      at = end
    }
    parts.push(bytes.subarray(at))
    return concat(parts)
  }

  const cleanForms = (resources: PDFDict | null) => {
    for (const value of dictAt(context, resources?.get(N('XObject')))?.values() ?? []) {
      const form = context.lookup(value)
      if (!(form instanceof PDFRawStream) || nameAt(context, form.dict.get(N('Subtype'))) !== 'Form') continue
      if (cleaned.has(form) || !(value instanceof PDFRef)) continue
      cleaned.add(form)
      const inner = dictAt(context, form.dict.get(N('Resources'))) ?? resources
      const bytes = clean(decodePDFRawStream(form).decode(), inner)
      cleanForms(inner)
      if (!bytes) continue
      const stream = context.flateStream(bytes)
      for (const [key, entry] of form.dict.entries()) {
        if (!['/Length', '/Filter', '/DecodeParms'].includes(key.asString())) stream.dict.set(key, entry)
      }
      cleaned.add(stream)
      context.assign(value, stream)
    }
  }

  for (const page of doc.getPages()) {
    filterAnnotations(page, (mark) => !isHidden(mark.get(N('OC'))))
    const resources = page.node.Resources() ?? null
    // A layer can begin in one part and end in the next, so the parts are read as one.
    const bytes = clean(contentOf(page), resources)
    if (bytes) page.node.set(N('Contents'), context.register(context.flateStream(bytes)))
    cleanForms(resources)
  }
  catalog.delete(N('OCProperties'))
  // The pages still point at the layers to mark where one began. Only their names tell anything.
  for (const group of groups) {
    const layer = dictAt(context, group)
    layer?.set(N('Name'), PDFString.of('Layer'))
    layer?.delete(N('Usage'))
  }
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

// ---------------------------------------------------------------- for the page

export type HiddenReport = { pages: number; found: Findings }

const nothing: ReadonlySet<HiddenKind> = new Set()

async function open(bytes: Uint8Array): Promise<PDFDocument> {
  const { doc } = await loadPdf(bytes, false)
  return doc
}

export async function findHidden(bytes: Uint8Array): Promise<HiddenReport> {
  const doc = await open(bytes)
  return { pages: doc.getPageCount(), found: sweep(doc, bytes, nothing) }
}

export type CleanNote = {
  removed: Findings
  /** What the new file still carries, read from the new file itself. */
  left: Findings
}

export async function cleanPdf(
  bytes: Uint8Array,
  take: ReadonlySet<HiddenKind>,
): Promise<{ bytes: Uint8Array; note: CleanNote }> {
  const doc = await open(bytes)
  // Counted first and taken out after, because half of what is found goes with something else.
  const removed = sweep(doc, bytes, nothing)
  for (const kind of HIDDEN_KINDS) if (kind !== 'versions' && !take.has(kind)) removed[kind] = { count: 0, samples: [] }
  sweep(doc, bytes, take)
  const saved = await saveClean(doc)
  const { found: left } = await findHidden(saved)
  return { bytes: saved, note: { removed, left } }
}
