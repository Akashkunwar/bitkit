/**
 * Keeps removed pages from riding along inside a new PDF.
 *
 * pdf-lib copies every object a page points at. A link to another page, or a
 * form field grouped with fields on other pages, is enough to pull in a page
 * the visitor deleted or blacked out. It is never shown, but its words sit in
 * the saved file for anyone who looks. Government forms do this on every page.
 */
import {
  PDFArray,
  PDFDict,
  PDFName,
  PDFPageLeaf,
  PDFRawStream,
  PDFStream,
  decodePDFRawStream,
  type PDFDocument,
  type PDFObject,
} from '@cantoo/pdf-lib'

const name = (value: string) => PDFName.of(value)

/** Everything a page needs to look right. Anything else can lead outside the page. */
const PAGE_KEYS = [
  'Type',
  'Parent',
  'MediaBox',
  'CropBox',
  'BleedBox',
  'TrimBox',
  'ArtBox',
  'Rotate',
  'UserUnit',
  'Resources',
  'Contents',
  'Annots',
  'Group',
].map(name)

/** What a form widget may take from its field, which also owns the other pages' widgets. */
const FIELD_KEYS = ['FT', 'Ff', 'V', 'DA', 'Q', 'MaxLen', 'Opt'].map(name)

const SAFE_ACTIONS = ['URI', 'GoTo', 'GoToR', 'Named'].map(name)

/** Shared resources that can hold part of another page: its picture, or its words in a marked-content list. */
const SHARED_KINDS = ['XObject', 'Pattern', 'Properties', 'ExtGState', 'Shading'].map(name)

/** The kinds that draw with resources of their own. */
const NESTED_KINDS = ['XObject', 'Pattern'].map(name)

function dictOf(doc: PDFDocument, value: PDFObject | undefined): PDFDict | null {
  const found = doc.context.lookup(value)
  if (found instanceof PDFDict) return found
  return found instanceof PDFStream ? found.dict : null
}

function isolateAnnotation(doc: PDFDocument, annotation: PDFDict): void {
  annotation.delete(name('P'))
  annotation.delete(name('AA'))

  const action = dictOf(doc, annotation.get(name('A')))
  if (action) {
    action.delete(name('Next'))
    action.delete(name('SD'))
    const kind = doc.context.lookup(action.get(name('S')))
    if (!SAFE_ACTIONS.some((safe) => safe === kind)) annotation.delete(name('A'))
  }

  if (doc.context.lookup(annotation.get(name('Subtype'))) !== name('Widget')) return
  const [ownList, ownValue] = [annotation.has(name('Opt')), annotation.has(name('V'))]
  let field = dictOf(doc, annotation.get(name('Parent')))
  for (let depth = 0; field && depth < 32; depth += 1) {
    for (const key of FIELD_KEYS) {
      const value = field.get(key)
      if (value && !annotation.has(key)) annotation.set(key, value)
    }
    field = dictOf(doc, field.get(name('Parent')))
  }
  annotation.delete(name('Parent'))

  // A row of round buttons can span pages. Its list names every choice, and its value may be one on a removed page.
  if (doc.context.lookup(annotation.get(name('FT'))) !== name('Btn')) return
  if (!ownList) annotation.delete(name('Opt'))
  const chosen = doc.context.lookup(annotation.get(name('V')))
  if (!ownValue && chosen !== doc.context.lookup(annotation.get(name('AS')))) annotation.delete(name('V'))
}

function streamText(stream: PDFObject | undefined): string {
  if (stream instanceof PDFRawStream) return new TextDecoder('latin1').decode(decodePDFRawStream(stream).decode())
  return stream instanceof PDFStream ? stream.getContentsString() : ''
}

function namesIn(content: string): Set<PDFName> {
  return new Set([...content.matchAll(/\/([^\s/<>[\](){}%]+)/g)].map((match) => name(match[1])))
}

/** What `content` draws with, including what is used by old forms that borrow these resources. */
function usedNames(doc: PDFDocument, content: string, resources: PDFDict): Set<PDFName> {
  const used = namesIn(content)
  const xObjects = dictOf(doc, resources.get(name('XObject')))
  if (!xObjects) return used
  // A Set also visits what is added while it is being walked.
  for (const key of used) {
    const form = doc.context.lookup(xObjects.get(key))
    if (!(form instanceof PDFStream) || form.dict.has(name('Resources'))) continue
    if (doc.context.lookup(form.dict.get(name('Subtype'))) !== name('Form')) continue
    for (const inner of namesIn(streamText(form))) used.add(inner)
  }
  return used
}

/** Forms and patterns listed in `resources` that bring resources of their own. */
function nestedStreams(doc: PDFDocument, resources: PDFDict): { stream: PDFStream; resources: PDFDict }[] {
  return NESTED_KINDS.flatMap((kind) => dictOf(doc, resources.get(kind))?.values() ?? []).flatMap((part) => {
    const stream = doc.context.lookup(part)
    const own = stream instanceof PDFStream ? dictOf(doc, stream.dict.get(name('Resources'))) : null
    return own ? [{ stream: stream as PDFStream, resources: own }] : []
  })
}

function collectParts(doc: PDFDocument, resources: PDFDict, parts: Set<PDFObject>, seen: Set<PDFDict>): void {
  if (seen.has(resources)) return
  seen.add(resources)
  for (const kind of SHARED_KINDS) for (const part of dictOf(doc, resources.get(kind))?.values() ?? []) parts.add(part)
  for (const inner of nestedStreams(doc, resources)) collectParts(doc, inner.resources, parts, seen)
}

/**
 * Some scanners list every page's picture in one set of resources that all
 * pages share. Leaves `owner` with only those it draws, or that no removed
 * page had.
 */
function dropRemovedParts(
  doc: PDFDocument,
  owner: PDFDict,
  resources: PDFDict,
  readContent: () => string,
  removed: ReadonlySet<PDFObject>,
  seen: Set<PDFDict>,
): void {
  if (seen.has(owner)) return
  seen.add(owner)
  for (const { stream, resources: own } of nestedStreams(doc, resources)) {
    dropRemovedParts(doc, stream.dict, own, () => streamText(stream), removed, seen)
  }
  const listed = SHARED_KINDS.flatMap((kind) => dictOf(doc, resources.get(kind))?.values() ?? [])
  if (!listed.some((part) => removed.has(part))) return
  let used: Set<PDFName>
  try {
    used = usedNames(doc, readContent(), resources)
  } catch {
    return // Unreadable content: better to keep a picture too many than to lose one the page shows.
  }
  const own = resources.clone(doc.context)
  for (const kind of SHARED_KINDS) {
    const parts = dictOf(doc, own.get(kind))?.clone(doc.context)
    if (!parts) continue
    for (const [key, part] of parts.entries()) if (removed.has(part) && !used.has(key)) parts.delete(key)
    own.set(kind, parts)
  }
  owner.set(name('Resources'), own)
}

const annotationsOf = (doc: PDFDocument, page: PDFDict): PDFDict[] => {
  const list = doc.context.lookup(page.get(name('Annots')))
  if (!(list instanceof PDFArray)) return []
  return list.asArray().flatMap((entry) => dictOf(doc, entry) ?? [])
}

/**
 * Page objects that are not in the document's list of pages. pdf-lib makes one
 * for every link when it copies pages, so a file that was merged or reordered
 * before can hold a second, hidden copy of the page that is now removed.
 */
function hiddenPages(doc: PDFDocument, listed: ReadonlySet<PDFDict>): PDFPageLeaf[] {
  return doc.context
    .enumerateIndirectObjects()
    .flatMap(([, object]) => (object instanceof PDFPageLeaf && !listed.has(object) ? [object] : []))
}

/**
 * Cuts every tie from the kept pages to the others. Call it on a freshly
 * loaded document, right before `copyPages`; the document is changed in place.
 */
export function isolatePages(doc: PDFDocument, kept: ReadonlySet<number>): void {
  const pages = doc.getPages()
  if (pages.every((_, index) => kept.has(index))) return

  const removedParts = new Set<PDFObject>()
  const collected = new Set<PDFDict>()
  const keptNotes = new Set(pages.flatMap(({ node }, index) => (kept.has(index) ? annotationsOf(doc, node) : [])))
  const contentsOf = (node: PDFDict) => doc.context.lookup(node.get(name('Contents')))
  const keptContents = new Set(pages.flatMap(({ node }, index) => (kept.has(index) ? [contentsOf(node)] : [])))
  // Compared as objects, since some files list one page twice.
  const keptNodes = new Set<PDFDict>(pages.flatMap(({ node }, index) => (kept.has(index) ? [node] : [])))
  const listed = new Set(pages.map((page) => page.node))
  for (const node of [...listed, ...hiddenPages(doc, listed)]) {
    if (keptNodes.has(node)) continue
    const resources = dictOf(doc, node.getInheritableAttribute(name('Resources')))
    // A hidden copy of a kept page has nothing of its own to take away.
    if (resources && !keptContents.has(contentsOf(node))) collectParts(doc, resources, removedParts, collected)
    // A reply on a kept page points back at the comment it answers.
    for (const note of annotationsOf(doc, node))
      if (!keptNotes.has(note)) note.keys().forEach((key) => note.delete(key))
    for (const key of node.keys()) {
      if (key !== name('Type') && key !== name('Parent') && key !== name('MediaBox')) node.delete(key)
    }
    // Present but empty, or the page would inherit the shared ones again.
    node.set(name('Resources'), doc.context.obj({}))
  }

  const cleaned = new Set<PDFDict>()
  pages.forEach(({ node }, index) => {
    if (!kept.has(index)) return
    for (const key of node.keys()) if (!PAGE_KEYS.includes(key)) node.delete(key)
    for (const note of annotationsOf(doc, node)) isolateAnnotation(doc, note)

    const resources = dictOf(doc, node.getInheritableAttribute(name('Resources')))
    if (!resources) return
    const readContent = () => {
      const contents = doc.context.lookup(node.get(name('Contents')))
      const parts = contents instanceof PDFArray ? contents.asArray().map((ref) => doc.context.lookup(ref)) : [contents]
      return parts.map(streamText).join('\n')
    }
    dropRemovedParts(doc, node, resources, readContent, removedParts, cleaned)
  })
}
