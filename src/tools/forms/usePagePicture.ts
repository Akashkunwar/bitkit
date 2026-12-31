import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'

/** AnnotationMode of pdf.js: draw everything, or everything but the fields to fill in. */
const WITH_FIELDS = 1
const WITHOUT_FIELDS = 2

/** Draws a page on the canvas it returns. Leave the fields out where boxes over the page take their place. */
export function usePagePicture(doc: PDFDocumentProxy | null, page: number, fine: boolean, withFields: boolean) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState<{ width: number; height: number; page: number } | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let task: { cancel: () => void } | null = null
    let live = true
    setFailed(false)
    if (!doc || page >= doc.numPages) return undefined
    void (async () => {
      try {
        const sheet = await doc.getPage(page + 1)
        const { width, height } = sheet.getViewport({ scale: 1 })
        if (!live || !canvas.current) return
        setSize({ width, height, page })
        // Drawn aside first, so that the old page stays until the new one is ready.
        const aside = document.createElement('canvas')
        const viewport = sheet.getViewport({ scale: Math.min((fine ? 2400 : 1500) / width, 4000 / height) })
        aside.width = Math.floor(viewport.width)
        aside.height = Math.floor(viewport.height)
        const drawing = sheet.render({
          canvas: aside,
          canvasContext: aside.getContext('2d')!,
          viewport,
          annotationMode: withFields ? WITH_FIELDS : WITHOUT_FIELDS,
        })
        task = drawing
        await drawing.promise
        const target = canvas.current
        if (live && target) {
          target.width = aside.width
          target.height = aside.height
          target.getContext('2d')?.drawImage(aside, 0, 0)
        }
        aside.width = 0
      } catch (error) {
        if (live) {
          console.warn('Could not draw the page', error)
          setFailed(true)
        }
      }
    })()
    return () => {
      live = false
      task?.cancel()
    }
  }, [doc, page, fine, withFields])
  return { canvas, size: size?.page === page ? size : null, failed }
}
