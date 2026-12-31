import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useI18n } from '../lib/i18n'
import { appThemeCss, fillFrame, followAnchor, frameShell, FRAME_SANDBOX } from '../lib/safeFrame'
import './html-frame.css'

type Props = {
  /** What the frame holds, read out by screen readers. */
  title: string
  /** HTML that has been through renderMarkdown or sanitizeHtml. */
  html: string
  /** CSS for the document. Left out, it takes on the app's own theme. */
  css?: string
  /** Makes the checkboxes of a checklist work. Gets the number of the one pressed, counted from 0. */
  onTick?: (index: number) => void
}

const TICK_CSS = `
.task-box { cursor: pointer; font-size: 1.25em; line-height: 1; margin-inline-end: 0.15em; }
.task-box:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 3px; }
li:has(> .task-box, > p > .task-box) { list-style: none; margin-inline-start: -1.4em; cursor: pointer; }
@media (pointer: coarse) { li:has(> .task-box, > p > .task-box) { padding-block: 0.6em; min-height: 1.6em; } }
`

const tickBoxes = (doc: Document) => [...doc.querySelectorAll<HTMLElement>('.task-box')]

/** The app theme as CSS, kept up to date while `on`. */
function useAppThemeCss(on: boolean): string {
  const [css, setCss] = useState('')
  useLayoutEffect(() => {
    if (!on) return
    const read = () => setCss(appThemeCss())
    read()
    const observer = new MutationObserver(read)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] })
    return () => observer.disconnect()
  }, [on])
  return css
}

/**
 * Shows someone else's HTML in a sealed frame as tall as its content.
 *
 * Use this for every preview of a note, a Markdown file or a web page. What is
 * inside cannot run code, contact a server, or change how the app looks.
 */
export function HtmlFrame({ title, html, css, onTick }: Props) {
  const { language } = useI18n()
  const ref = useRef<HTMLIFrameElement>(null)
  // Counted, not a flag: moving a frame in the page makes the browser load it again, empty.
  const [loads, setLoads] = useState(0)
  const themeCss = useAppThemeCss(css === undefined)
  const canTick = onTick !== undefined
  const styles = (css ?? themeCss) + (canTick ? TICK_CSS : '')
  const tick = useRef(onTick)
  tick.current = onTick
  /** The box that was ticked from the keyboard, which is drawn anew. */
  const refocus = useRef(-1)

  useLayoutEffect(() => {
    const doc = ref.current?.contentDocument
    if (!loads || !doc?.body) return undefined
    fillFrame(doc, html, styles, language)
    if (!canTick) return undefined
    const boxes = tickBoxes(doc)
    for (const box of boxes) {
      box.setAttribute('role', 'checkbox')
      box.setAttribute('aria-checked', String(box.classList.contains('is-done')))
      box.setAttribute('aria-label', box.parentElement?.textContent?.replace(/[☐☑]/g, '').trim().slice(0, 120) ?? '')
      box.tabIndex = 0
    }
    boxes[refocus.current]?.focus({ preventScroll: true })
    refocus.current = -1
    const press = (event: Event) => {
      const target = event.target as Element | null
      if (event instanceof (doc.defaultView as typeof window).KeyboardEvent) {
        if ((event.key !== ' ' && event.key !== 'Enter') || !target?.classList.contains('task-box')) return
        event.preventDefault()
      }
      if (target?.closest('a')) return
      const box = target?.closest('li')?.querySelector<HTMLElement>(':scope > .task-box, :scope > p > .task-box')
      const index = box ? boxes.indexOf(box) : -1
      if (index < 0) return
      if (event.type === 'keydown') refocus.current = index
      tick.current?.(index)
    }
    doc.addEventListener('click', press)
    doc.addEventListener('keydown', press)
    return () => {
      doc.removeEventListener('click', press)
      doc.removeEventListener('keydown', press)
    }
  }, [loads, html, styles, language, canTick])

  useEffect(() => {
    const frame = ref.current
    const doc = frame?.contentDocument
    if (!loads || !frame || !doc?.body) return
    const fit = () => {
      frame.style.height = `${Math.ceil(doc.body.getBoundingClientRect().height)}px`
    }
    const observer = new ResizeObserver(fit)
    observer.observe(doc.body)
    doc.addEventListener('click', followAnchor)
    return () => {
      observer.disconnect()
      doc.removeEventListener('click', followAnchor)
    }
  }, [loads])

  return (
    <iframe
      ref={ref}
      className="html-frame"
      // A frame is only see-through when both sides agree on light or dark.
      style={{ colorScheme: css === undefined ? undefined : 'light' }}
      title={title}
      sandbox={FRAME_SANDBOX}
      srcDoc={frameShell()}
      onLoad={() => setLoads((n) => n + 1)}
    />
  )
}
