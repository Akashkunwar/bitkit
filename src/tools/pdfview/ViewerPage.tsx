import { memo, useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { useI18n } from '../../lib/i18n'
import { pageLinks, type PageLink } from '../../lib/pageLinks'
import { rectToView, viewSize, type Box, type TextItem } from '../../lib/pdfView'
import { paint } from './paint'
import { fillTextLayer } from './textLayer'

export type PageMeta = { width: number; height: number; rotate: number; view: [number, number, number, number] }

type Props = {
  doc: PDFDocumentProxy
  number: number
  meta: PageMeta
  rotation: number
  scale: number
  active: boolean
  highlights: Box[]
  activeHighlight: number
  register: (index: number, el: HTMLDivElement | null) => void
  /** Called once per page that comes near, with whether it has words. */
  onText: (number: number, hasText: boolean) => void
  onFollow: (link: PageLink) => void
}

export const ViewerPage = memo(function ViewerPage({
  doc,
  number,
  meta,
  rotation,
  scale,
  active,
  highlights,
  activeHighlight,
  register,
  onText,
  onFollow,
}: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textRef = useRef<HTMLDivElement>(null)
  const [links, setLinks] = useState<PageLink[]>([])
  const [bare, setBare] = useState(false)
  const rot = (meta.rotate + rotation) % 360
  const size = viewSize(meta.width, meta.height, rot)
  const cssW = Math.max(1, Math.round(size.width * scale))
  const cssH = Math.max(1, Math.round(size.height * scale))

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    if (!active) {
      // Far from view: give the memory back.
      canvas.width = 0
      canvas.height = 0
      return undefined
    }
    let task: RenderTask | null = null
    let cancelled = false
    void paint(doc, number, canvas, scale, rot, cssW, cssH, (t) => {
      task = t
      if (cancelled) t.cancel()
    }).catch(() => {
      /* cancelled or a damaged page; the placeholder stays */
    })
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [doc, number, active, scale, rot, cssW, cssH])

  // Words stay once they are there, so that a selection over many pages holds. Very long files give them back.
  const [wanted, setWanted] = useState(false)
  const keep = doc.numPages <= 300
  useEffect(() => {
    if (active || !keep) setWanted(active)
  }, [active, keep])

  useEffect(() => {
    const layer = textRef.current
    if (!wanted || !layer) return undefined
    const run = new AbortController()
    void (async () => {
      const page = await doc.getPage(number)
      const content = await page.getTextContent()
      if (run.signal.aborted) return
      const items = (content.items as unknown as TextItem[]).filter(({ str }) => typeof str === 'string')
      const hasText = items.some(({ str }) => str.trim())
      setBare(!hasText)
      onText(number, hasText)
      await fillTextLayer(layer, content, page.getViewport({ scale: 1, rotation: rot }), run.signal)
      const annotations = await page.getAnnotations({ intent: 'display' })
      if (!run.signal.aborted) setLinks(pageLinks(annotations, items))
    })().catch(() => {
      /* cancelled, or words that cannot be read; the picture of the page is still there */
    })
    return () => run.abort()
  }, [doc, number, wanted, rot, onText])

  return (
    <div
      className="pvw-page"
      data-index={number - 1}
      ref={(el) => register(number - 1, el)}
      style={{ width: cssW, height: cssH, ['--total-scale-factor' as string]: scale }}
      aria-label={
        bare
          ? L(`Page ${number}, a picture without text`, `पेज ${number}, बिना टेक्स्ट की तस्वीर`)
          : L(`Page ${number}`, `पेज ${number}`)
      }
      role="group"
    >
      <canvas ref={canvasRef} style={{ width: cssW, height: cssH }} aria-hidden="true" />
      <div ref={textRef} className="pvw-text" />
      {links.map((link, i) => {
        const place = rectToView(link.rect, meta.view, rot, scale)
        const outside = link.href?.replace(/^(mailto|tel):/, '')
        const label = outside
          ? L(`${link.text || outside}, opens ${outside}`, `${link.text || outside}, ${outside} खुलेगा`)
          : link.text || L('Go to another page', 'दूसरे पेज पर जाएँ')
        return link.href ? (
          <a
            key={i}
            className="pvw-link"
            style={place}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            title={outside}
            aria-label={label}
          />
        ) : (
          <button
            key={i}
            type="button"
            className="pvw-link"
            style={place}
            aria-label={label}
            onClick={() => onFollow(link)}
          />
        )
      })}
      {highlights.map((box, i) => (
        <span
          key={i}
          className="pvw-hit"
          data-active={i === activeHighlight}
          style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
        />
      ))}
    </div>
  )
})
