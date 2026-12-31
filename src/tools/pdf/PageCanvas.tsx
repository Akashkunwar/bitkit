import { useEffect, useRef } from 'react'
import type { PDFPageProxy } from 'pdfjs-dist'
import type { PageView } from './usePageView'

/** Safari gives back an empty canvas above this many pixels. */
const MAX_PIXELS = 16_000_000

/**
 * Draws a page as wide as it is shown. The last picture stays up until the next is ready, so nothing flickers.
 * `once` is for a picture that will not be drawn again in another size.
 */
export function PageCanvas({ view, width, once }: { view: PageView; width: number; once?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawnOnce = useRef(false)

  useEffect(() => {
    let task: ReturnType<PDFPageProxy['render']> | null = null
    let left = false
    const draw = async () => {
      const { page, viewport, rotation } = view
      const ratio = Math.min(
        window.devicePixelRatio || 1,
        Math.sqrt(MAX_PIXELS / (width * ((width * viewport.height) / viewport.width))),
      )
      const scaled = page.getViewport({
        scale: (width * ratio) / viewport.width,
        rotation: (page.rotate + rotation) % 360,
      })
      const paper = document.createElement('canvas')
      paper.width = Math.max(1, Math.round(scaled.width))
      paper.height = Math.max(1, Math.round(scaled.height))
      const ctx = paper.getContext('2d')
      if (!ctx) return
      try {
        task = page.render({ canvas: paper, canvasContext: ctx, viewport: scaled })
        await task.promise
        const canvas = canvasRef.current
        if (left || !canvas) return
        canvas.width = paper.width
        canvas.height = paper.height
        canvas.getContext('2d')?.drawImage(paper, 0, 0)
        drawnOnce.current = true
        // Every scan drawn small would otherwise stay in memory at its full size.
        if (once) page.cleanup()
      } catch {
        /* stopped, because something newer is drawn */
      } finally {
        paper.width = 0
        paper.height = 0
      }
    }
    // While someone pinches, the size changes many times a second.
    const timer = window.setTimeout(() => void draw(), drawnOnce.current ? 140 : 0)
    return () => {
      left = true
      window.clearTimeout(timer)
      task?.cancel()
    }
  }, [view, width, once])

  return <canvas ref={canvasRef} draggable={false} aria-hidden="true" />
}
