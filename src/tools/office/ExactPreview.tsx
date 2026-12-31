import { useEffect, useRef, useState } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { canvasToBlob } from '../../lib/domRaster'
import type { ExactPages } from '../../lib/exactPages'
import { useI18n } from '../../lib/i18n'

const AT_ONCE = 6

type Props = {
  /** Opens the pages. A new function means other pages. */
  open: () => Promise<ExactPages>
  /** Which words mean a page: slides or pages. */
  slides: boolean
  /** Words of the file, to see whether any are not on the pages. */
  onReady: (pages: ExactPages) => void
}

/** The pages as they will be in the PDF, a few at a time. */
export function ExactPreview({ open, slides, onReady }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [urls, setUrls] = useState<string[]>([])
  const [count, setCount] = useState<number | null>(null)
  const [wanted, setWanted] = useState(AT_ONCE)
  const [error, setError] = useState<string | null>(null)
  const pages = useRef<Promise<ExactPages> | null>(null)
  const made = useRef<string[]>([])
  const ready = useRef(onReady)
  ready.current = onReady

  useEffect(() => {
    let live = true
    setUrls([])
    setCount(null)
    setError(null)
    setWanted(AT_ONCE)
    const opened = open()
    pages.current = opened
    opened.then(
      (one) => {
        if (!live) return
        setCount(one.count)
        ready.current(one)
      },
      (reason: unknown) => {
        if (live) setError(reason instanceof Error ? reason.message : String(reason))
      },
    )
    return () => {
      live = false
      pages.current = null
      void opened.then((one) => one.close()).catch(() => undefined)
      for (const url of made.current) URL.revokeObjectURL(url)
      made.current = []
    }
  }, [open])

  useEffect(() => {
    if (count === null) return undefined
    let live = true
    void (async () => {
      const one = await pages.current
      if (!one) return
      const { pageCanvas } = await import('../../lib/exactPages')
      for (let i = made.current.length; i < Math.min(wanted, count); i += 1) {
        const canvas = await pageCanvas(one, i, 1.5)
        const blob = await canvasToBlob(canvas, 'image/jpeg', 0.88)
        canvas.width = 0
        canvas.height = 0
        if (!live) return
        const url = URL.createObjectURL(blob)
        made.current = [...made.current, url]
        setUrls(made.current)
      }
    })().catch((reason: unknown) => {
      if (live) setError(reason instanceof Error ? reason.message : String(reason))
    })
    return () => {
      live = false
    }
  }, [count, wanted])

  if (error) return <ErrorText>{error}</ErrorText>
  const due = Math.min(wanted, count ?? 1)
  return (
    <>
      <ol className="office-pages" data-slides={slides || undefined}>
        {urls.map((url, i) => (
          <li key={url}>
            <img
              src={url}
              alt={
                slides
                  ? L(`Slide ${i + 1} of ${count}`, `स्लाइड ${i + 1}, कुल ${count}`)
                  : L(`Page ${i + 1} of ${count}`, `पन्ना ${i + 1}, कुल ${count}`)
              }
            />
          </li>
        ))}
      </ol>
      {urls.length < due ? (
        <p className="hint office-drawing" role="status">
          <span className="spinner" aria-hidden="true" /> {L('Drawing the pages…', 'पन्ने बनाए जा रहे हैं…')}
        </p>
      ) : count !== null && count > wanted ? (
        <button type="button" className="btn" onClick={() => setWanted((now) => now + AT_ONCE * 2)}>
          {L(`Show more (${count - wanted} left)`, `और दिखाएँ (${count - wanted} बाकी)`)}
        </button>
      ) : null}
    </>
  )
}
