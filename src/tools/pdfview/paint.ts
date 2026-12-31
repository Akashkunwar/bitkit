import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { renderRatio } from '../../lib/pdfView'

/** Renders a page into an off-screen canvas and copies it over, so a zoom never flashes blank. */
export async function paint(
  doc: PDFDocumentProxy,
  pageNumber: number,
  target: HTMLCanvasElement,
  scale: number,
  rotation: number,
  cssW: number,
  cssH: number,
  onTask: (task: RenderTask) => void,
): Promise<void> {
  const page = await doc.getPage(pageNumber)
  const ratio = renderRatio(cssW, cssH, window.devicePixelRatio || 1)
  const viewport = page.getViewport({ scale: scale * ratio, rotation })
  const off = document.createElement('canvas')
  off.width = Math.max(1, Math.floor(viewport.width))
  off.height = Math.max(1, Math.floor(viewport.height))
  const ctx = off.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, off.width, off.height)
  const task = page.render({ canvas: off, canvasContext: ctx, viewport })
  onTask(task)
  await task.promise
  target.width = off.width
  target.height = off.height
  target.getContext('2d')?.drawImage(off, 0, 0)
  off.width = 0
  off.height = 0
}
