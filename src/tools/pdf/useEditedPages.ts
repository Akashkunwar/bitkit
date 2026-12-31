import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { PageState } from '../../lib/pdfEdit'
import { destroyPdfJs, openPdf } from '../../lib/pdfJs'
import type { EditedPages, NewSpan, TextEdit } from '../../lib/pdfTextEdit'
import type { PageSource } from './types'

type Built = Pick<EditedPages, 'index' | 'spans'> & { doc: PDFDocumentProxy; pages: Map<string, number> }

/**
 * Pages with changed words are drawn from a second small file that has the
 * changes in it, so what is on screen is what will be saved.
 */
export function useEditedPages(
  doc: PDFDocumentProxy | null,
  /** Another number for every file that is opened. New pages in the same file change `doc`, but not this. */
  file: number,
  source: () => Uint8Array | null,
  pages: PageState[],
  onProblem: (failed: ReadonlySet<readonly TextEdit[]>, error: unknown) => void,
) {
  const [built, setBuilt] = useState<Built | null>(null)
  const latest = useRef({ source, pages, onProblem })
  latest.current = { source, pages, onProblem }
  const edited = pages.filter((page) => page.edits?.length)
  const pending = edited.some((page) => !built?.index.has(page.edits!))

  useEffect(() => {
    if (!doc || !pending) return
    let left = false
    void (async () => {
      const { source, pages } = latest.current
      const bytes = source()
      if (!bytes) return
      const failed = new Set<readonly TextEdit[]>()
      let error: unknown = null
      try {
        const { buildEditedPages } = await import('../../lib/pdfTextEdit')
        const made = await buildEditedPages(bytes, doc, pages, (edits, problem) => {
          failed.add(edits)
          error = problem
        })
        const next = made && !left ? await openPdf(made.bytes) : null
        if (left) return void destroyPdfJs(next)
        if (made && next) {
          const places = new Map(pages.flatMap((p) => (p.edits ? [[p.id, made.index.get(p.edits) ?? 0] as const] : [])))
          setBuilt({ doc: next, index: made.index, spans: made.spans, pages: places })
        }
      } catch (err) {
        if (left) return
        for (const page of pages) if (page.edits?.length) failed.add(page.edits)
        error = err
      }
      if (failed.size) latest.current.onProblem(failed, error)
    })()
    return () => {
      left = true
    }
    // `pages` decides `pending`; every new list of changes needs a new file.
  }, [doc, pending, pages])

  useEffect(() => () => void destroyPdfJs(built?.doc), [built])
  useEffect(() => setBuilt(null), [file])

  return {
    pending,
    /** Where to draw a page from. While a change is being made, the version before it. */
    sourceOf(page: PageState): PageSource | null {
      if (!doc) return null
      const place = page.edits?.length ? (built?.index.get(page.edits) ?? built?.pages.get(page.id)) : undefined
      return built && place !== undefined ? { doc: built.doc, index: place } : { doc, index: page.sourceIndex }
    },
    spansOf: (page: PageState): Map<number, NewSpan> | undefined =>
      page.edits ? built?.spans.get(page.edits) : undefined,
  }
}
