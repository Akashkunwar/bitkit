import { useCallback, useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { destroyPdfJs } from '../../lib/pdfJs'
import { useUnsavedWork } from '../../lib/unsaved'

/** How many times the width of its box a page can get. */
export const ZOOMS = [1, 1.5, 2.2, 3]

/**
 * React undoes the effects of the side that is not on show, as if it had been
 * left. What must outlive that, the open PDF and the warning about unsaved
 * work, is therefore held by the page.
 */
export type SideProps = {
  /** Holds an opened PDF, and closes the one before it. */
  keepDoc: (doc: PDFDocumentProxy | null) => void
  onWork: (work: unknown) => void
}

export function useSide(): SideProps {
  const [work, onWork] = useState<unknown>(null)
  const held = useRef<PDFDocumentProxy | null>(null)
  useUnsavedWork(work)
  const keepDoc = useCallback((doc: PDFDocumentProxy | null) => {
    void destroyPdfJs(held.current)
    held.current = doc
  }, [])
  useEffect(() => () => keepDoc(null), [keepDoc])
  return { keepDoc, onWork }
}
