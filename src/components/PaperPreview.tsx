import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { withoutFileNames } from '../lib/cleanHtml'
import { docThemeCss, mmToPx, PAPER_PX, type DocThemeId, type Paper } from '../lib/docThemes'
import { HtmlFrame } from './HtmlFrame'

type Props = {
  title: string
  /** HTML that has been through renderMarkdown or sanitizeHtml. */
  html: string
  theme: DocThemeId
  paper: Paper
  marginMm: number
  zoom: number
}

/** Screen-only looks: the sheet's shadow, and a dashed line where a page ends. */
const SHEET_CSS = `
.sheet-wrap { display: flex; justify-content: center; padding: 16px; }
.sheet { flex: none; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12), 0 12px 32px -14px rgba(0, 0, 0, 0.35); border-radius: 2px; }
.sheet .page-break { position: relative; height: 0; margin: 2.2em 0; border-top: 2px dashed #c7c9d1; }
.sheet .page-break::after { content: 'Page break'; position: absolute; top: -0.75em; left: 50%; transform: translateX(-50%);
  padding: 0 0.6em; background: #fff; color: #6b7280; font: 600 0.72em system-ui, sans-serif; letter-spacing: 0.04em; text-transform: uppercase; }
`

/** True from the moment the browser starts laying out for print until it is done. */
function usePrinting(): boolean {
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    // The browser takes its copy of the page as soon as this returns, so the change cannot wait.
    const start = () => flushSync(() => setPrinting(true))
    const end = () => setPrinting(false)
    window.addEventListener('beforeprint', start)
    window.addEventListener('afterprint', end)
    return () => {
      window.removeEventListener('beforeprint', start)
      window.removeEventListener('afterprint', end)
    }
  }, [])
  return printing
}

/**
 * A document on a sheet of paper, sealed in a frame.
 *
 * A frame prints as one box that is cut off at the end of the first page, so
 * for printing the same cleaned HTML is laid out in the page itself.
 */
export function PaperPreview({ title, html, theme, paper, marginMm, zoom }: Props) {
  const printing = usePrinting()
  const { width, height } = PAPER_PX[paper]
  if (printing) {
    return <article className="doc-page paper-print" dangerouslySetInnerHTML={{ __html: withoutFileNames(html) }} />
  }
  const sheet = `width:${width}px;min-height:${height}px;padding:${mmToPx(marginMm)}px`
  return (
    <HtmlFrame
      title={title}
      html={`<div class="sheet-wrap" style="zoom:${zoom}"><article class="doc-page sheet" style="${sheet}">${html}</article></div>`}
      css={docThemeCss(theme) + SHEET_CSS}
    />
  )
}
