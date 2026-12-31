import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { destroyPdfJs, openPdf } from '../../lib/pdfJs'
import { renderPageThumb } from '../../lib/pdfRaster'
import type { Source } from './sheets'

type Wish = { source: string; page: number; show: (url: string | null) => void }

export type Thumbs = {
  /** Draws the page once the element is near the screen. Returns what to call when it goes away. */
  watch: (element: Element, source: string, page: number, show: (url: string | null) => void) => () => void
  /** The open file, shared with the small copies. Do not close it. */
  open: (source: string) => Promise<PDFDocumentProxy>
}

const WIDTH = 170

/**
 * Small copies of pages, drawn one after the other and only when they come
 * into view. A file of a thousand pages is opened once and never drawn whole.
 */
export function useThumbs(sources: readonly Source[]): Thumbs {
  const files = useRef(new Map<string, Source>())
  const docs = useRef(new Map<string, Promise<PDFDocumentProxy>>())
  const urls = useRef(new Map<string, string>())
  const wishes = useRef(new Map<Element, Wish>())
  const queue = useRef<Element[]>([])
  const busy = useRef(false)
  const watcher = useRef<IntersectionObserver | null>(null)

  const close = useCallback((id: string) => {
    const doc = docs.current.get(id)
    docs.current.delete(id)
    void doc?.then(destroyPdfJs, () => undefined)
  }, [])

  const open = useCallback((id: string) => {
    let doc = docs.current.get(id)
    if (!doc) {
      const source = files.current.get(id)
      doc = source ? openPdf(source.bytes) : Promise.reject(new Error('This file is gone.'))
      docs.current.set(id, doc)
      doc.catch(() => docs.current.delete(id))
    }
    return doc
  }, [])

  // Before the cards ask for their pictures.
  useMemo(() => {
    files.current = new Map(sources.map((source) => [source.id, source]))
  }, [sources])
  useEffect(() => {
    for (const id of docs.current.keys()) if (!files.current.has(id)) close(id)
  }, [sources, close])

  const work = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    while (queue.current.length) {
      const element = queue.current.shift()!
      const wish = wishes.current.get(element)
      if (!wish) continue
      const { source, page, show } = wish
      const key = `${source}.${page}`
      try {
        let url = urls.current.get(key)
        if (!url) {
          url = await renderPageThumb(await open(source), page + 1, WIDTH)
          urls.current.set(key, url)
        }
        show(url)
      } catch {
        // The page keeps its number and can still be used.
        if (files.current.has(source)) show(null)
      }
    }
    busy.current = false
  }, [open])

  const watch = useCallback<Thumbs['watch']>(
    (element, source, page, show) => {
      const file = files.current.get(source)
      const ready = file?.thumb ?? urls.current.get(`${source}.${page}`)
      if (ready) {
        show(ready)
        return () => undefined
      }
      watcher.current ??= new IntersectionObserver(
        (entries) => {
          for (const { target, isIntersecting } of entries) {
            const at = queue.current.indexOf(target)
            if (isIntersecting && at < 0) queue.current.push(target)
            // Scrolled past before its turn came.
            else if (!isIntersecting && at >= 0) queue.current.splice(at, 1)
          }
          void work()
        },
        { rootMargin: '300px 0px' },
      )
      wishes.current.set(element, { source, page, show })
      watcher.current.observe(element)
      return () => {
        wishes.current.delete(element)
        watcher.current?.unobserve(element)
      }
    },
    [work],
  )

  useEffect(() => {
    const [open, made] = [docs.current, urls.current]
    return () => {
      watcher.current?.disconnect()
      watcher.current = null
      queue.current = []
      for (const id of open.keys()) close(id)
      for (const url of made.values()) URL.revokeObjectURL(url)
      made.clear()
    }
  }, [close])

  return useMemo(() => ({ watch, open }), [watch, open])
}
