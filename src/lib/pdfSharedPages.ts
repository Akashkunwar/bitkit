/**
 * Some programs repeat a page by naming it twice in the list of pages. Readers
 * show that, but pdf.js stops with "Pages tree contains circular reference",
 * and turning or cropping one of the two would change the other as well. Here
 * each place gets a page of its own. Words and pictures stay shared.
 */
import { PDFArray, type PDFDict, PDFName, PDFPageLeaf, PDFPageTree, PDFRef, type PDFDocument } from '@cantoo/pdf-lib'

const N = (value: string) => PDFName.of(value)

/** Returns how many pages got a copy. Call it before the pages are asked for. */
export function splitSharedPages(doc: PDFDocument): number {
  const { context, catalog } = doc
  const seen = new Set<PDFRef>()
  const above = new Set<PDFRef>()
  let copies = 0

  const copyOf = (node: PDFDict, parent: PDFRef): PDFRef => {
    const own = new Map(node.entries())
    own.set(N('Parent'), parent)
    const isPage = node instanceof PDFPageLeaf
    const copy = isPage ? PDFPageLeaf.fromMapWithContext(own, context) : PDFPageTree.fromMapWithContext(own, context)
    if (isPage) copies += 1
    return context.register(copy)
  }

  const walk = (ref: PDFRef, depth: number) => {
    const node = context.lookup(ref)
    if (!(node instanceof PDFPageTree) || depth > 60) return
    const list = context.lookup(node.get(N('Kids')))
    if (!(list instanceof PDFArray)) return
    above.add(ref)
    let kids = list
    for (let i = 0; i < list.size(); i += 1) {
      let kid = list.get(i)
      if (!(kid instanceof PDFRef)) continue
      const target = context.lookup(kid)
      // A branch inside itself is damage and has no end. pdf-lib and pdf.js report it.
      if (above.has(kid) || !(target instanceof PDFPageLeaf || target instanceof PDFPageTree)) continue
      if (seen.has(kid)) {
        kid = copyOf(target, ref)
        if (kids === list) node.set(N('Kids'), (kids = list.clone(context)))
        kids.set(i, kid)
      }
      seen.add(kid as PDFRef)
      walk(kid as PDFRef, depth + 1)
    }
    above.delete(ref)
  }

  const root = catalog.get(N('Pages'))
  if (root instanceof PDFRef) walk(root, 0)
  return copies
}

/** The same file with a page of its own for every place. */
export async function withOwnPages(bytes: Uint8Array): Promise<Uint8Array> {
  const { loadPdf } = await import('./pdfLoad')
  const { doc, encrypted } = await loadPdf(bytes, false)
  if (encrypted) throw new Error('This PDF is locked.')
  return doc.save({ updateFieldAppearances: false })
}
