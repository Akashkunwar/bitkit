import { useEffect, useState } from 'react'
import { useI18n } from '../../lib/i18n'
import { destroyPdfJs, openPdf } from '../../lib/pdfJs'
import { renderPageThumb } from '../../lib/pdfRaster'

const SHOWN = 6

/** The first pages of the finished file, so that a wrong setting shows before it is printed. */
export function ResultPages({ file }: { file: File }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [thumbs, setThumbs] = useState<string[]>([])
  const [total, setTotal] = useState(0)

  useEffect(() => {
    let live = true
    const urls: string[] = []
    const draw = async () => {
      const doc = await openPdf(new Uint8Array(await file.arrayBuffer()))
      try {
        if (live) setTotal(doc.numPages)
        for (let page = 1; live && page <= Math.min(SHOWN, doc.numPages); page += 1) {
          urls.push(await renderPageThumb(doc, page, 180))
          if (live) setThumbs([...urls])
        }
      } finally {
        await destroyPdfJs(doc)
        if (!live) for (const url of urls) URL.revokeObjectURL(url)
      }
    }
    // Only a look at it: the file itself is made and can be saved.
    draw().catch(() => undefined)
    return () => {
      live = false
      for (const url of urls) URL.revokeObjectURL(url)
      setThumbs([])
    }
  }, [file])

  if (!thumbs.length) return null
  return (
    <div className="ppt-result">
      <p className="field-label">
        {total > SHOWN
          ? L(`The new PDF, first ${SHOWN} of ${total} pages`, `नई PDF, ${total} में से पहले ${SHOWN} पेज`)
          : L(`The new PDF, ${total === 1 ? '1 page' : `${total} pages`}`, `नई PDF, ${total} पेज`)}
      </p>
      <ol>
        {thumbs.map((url, i) => (
          <li key={url}>
            <img src={url} alt={L(`Page ${i + 1}`, `पेज ${i + 1}`)} />
          </li>
        ))}
      </ol>
    </div>
  )
}
