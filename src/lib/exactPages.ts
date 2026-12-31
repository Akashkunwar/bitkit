/**
 * Pages that look like the file they come from: Word documents with their own
 * fonts, colours and page setup, and slides. They are laid out once and then
 * drawn one at a time, for a preview or for a PDF.
 */
import { layoutDocx, writePageNumbers } from './docxLayout'
import { rasterizeHtml } from './domRaster'
import {
  cutPages,
  layoutRoom,
  lineSpans,
  mergeSpans,
  sheetsToPdf,
  type PageCut,
  type Sheet,
  type Span,
} from './pagePdf'
import { fitSlide, SLIDE_CSS, slideElement, type SlideDeck } from './slides'

export type ExactPages = {
  count: number
  /** Lays out one page. Whoever asks for it has to remove its element. */
  sheetAt: (index: number) => Sheet
  css: string
  /** Elements whose last word stands apart from what follows. */
  holders: string
  /** Every word on the pages. */
  text: string
  /** Canvas pixels for each CSS pixel in a PDF. */
  scale: number
  close: () => void
}

const WORD_ROOM = `.docx-room { all: initial; display: block; }
.docx-wrapper { background: none !important; padding: 0 !important; display: block !important; }
.docx-wrapper > section.docx { margin: 0 !important; box-shadow: none !important; }`

const box = (el: Element) => el.getBoundingClientRect()

/** What a cut must not go through: lines, table rows and pictures. */
function spansOf(items: HTMLElement[], origin: number, pageHeight: number): Span[] {
  return items.flatMap((item) => {
    const rows = item.tagName === 'TABLE' ? [...(item as HTMLTableElement).rows] : []
    if (rows.length) {
      return rows.flatMap((row) => {
        const rect = box(row)
        if (rect.height > pageHeight * 0.6) return lineSpans(row, origin)
        return [{ top: rect.top - origin, bottom: rect.bottom - origin }]
      })
    }
    const pictures = [...item.querySelectorAll('img, svg, table')]
      .map(box)
      .filter((rect) => rect.height > 1 && rect.height <= pageHeight)
      .map((rect) => ({ top: rect.top - origin, bottom: rect.bottom - origin }))
    const lines = mergeSpans([...lineSpans(item, origin), ...pictures])
    if (lines.length) {
      const heading = /heading|title/i.test(item.className)
      return heading ? lines.map((line) => ({ ...line, keepWithNext: true })) : lines
    }
    return []
  })
}

type WordPage = { section: HTMLElement; items: HTMLElement[]; cut: PageCut | null; width: number; height: number }

export async function openWordPages(bytes: Uint8Array): Promise<ExactPages> {
  const { css: own, body, sections } = await layoutDocx(bytes, true)
  const css = `${own}\n${WORD_ROOM}`
  const { root, close } = layoutRoom(css)
  // Fonts that come with the file only load from the page itself.
  const fonts = document.createElement('style')
  fonts.textContent = [...own.matchAll(/@font-face\s*\{[^}]*\}/g)].map(([rule]) => rule).join('\n')
  if (fonts.textContent) document.head.append(fonts)
  const shut = () => {
    fonts.remove()
    close()
  }
  try {
    body.className = 'docx-room'
    root.append(body)
    if (fonts.textContent) await Promise.allSettled([...document.fonts].map((font) => font.load()))
    await document.fonts?.ready
    await Promise.all([...body.querySelectorAll('img')].map((image) => image.decode().catch(() => undefined)))
    const text = body.textContent ?? ''

    const pages = sections.flatMap((section): WordPage[] => {
      const style = getComputedStyle(section)
      const height = parseFloat(style.minHeight) || section.offsetHeight
      const page = { section, width: section.offsetWidth, height }
      const articles = [...section.children].filter(
        (one) => one.tagName === 'ARTICLE' || one.tagName === 'OL',
      ) as HTMLElement[]
      const columns = articles.some((one) => /^\d+$/.test(getComputedStyle(one).columnCount))
      if (section.scrollHeight <= height + 2 || columns) {
        return [{ ...page, height: Math.max(height, section.scrollHeight), items: [], cut: null }]
      }
      const items = articles.flatMap((one) => [...one.children] as HTMLElement[])
      const room = height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
      const cuts = cutPages(spansOf(items, box(section).top, room), room)
      return cuts.map((cut) => ({ ...page, items, cut }))
    })

    const sheetAt = (n: number): Sheet => {
      const { section, items, cut, width, height } = pages[n]
      const holder = document.createElement('div')
      holder.className = 'docx-room'
      const wrapper = document.createElement('div')
      wrapper.className = 'docx-wrapper'
      holder.append(wrapper)
      let clip: HTMLElement | undefined
      if (!cut) {
        wrapper.append(section.cloneNode(true))
      } else {
        const sheet = section.cloneNode(false) as HTMLElement
        Object.assign(sheet.style, { height: `${height}px`, minHeight: '0' })
        const corner = box(section)
        const padTop = parseFloat(getComputedStyle(section).paddingTop)
        const shown = new Set(
          items.filter(
            (item) => box(item).bottom - corner.top > cut.top + 0.5 && box(item).top - corner.top < cut.bottom - 0.5,
          ),
        )
        for (const part of section.children as HTMLCollectionOf<HTMLElement>) {
          const list = part.tagName === 'OL'
          if (part.tagName !== 'ARTICLE' && !list) {
            sheet.append(part.cloneNode(true))
            continue
          }
          const copy = part.cloneNode(false) as HTMLElement
          Object.assign(copy.style, {
            ...{ position: 'absolute', margin: '0', padding: '0', overflow: 'hidden', left: '0', width: `${width}px` },
            ...{ top: `${padTop}px`, height: `${Math.ceil(cut.bottom - cut.top) + 1}px` },
          })
          for (const item of part.children as HTMLCollectionOf<HTMLElement>) {
            const seen = shown.has(item)
            // What is on other pages stays as an empty shell, because the numbers of a list are counted from it.
            const one = item.cloneNode(seen) as HTMLElement
            const rect = box(item)
            Object.assign(one.style, {
              ...{ position: 'absolute', margin: '0', left: `${rect.left - corner.left}px`, width: `${rect.width}px` },
              top: `${rect.top - corner.top - cut.top}px`,
              ...(seen ? {} : { visibility: 'hidden', top: '0', height: '0', minHeight: '0', overflow: 'hidden' }),
            })
            copy.append(one)
          }
          sheet.append(copy)
          if (!list) clip = copy
        }
        wrapper.append(sheet)
        for (const header of sheet.querySelectorAll<HTMLElement>(':scope > footer')) header.style.marginTop = 'auto'
      }
      writePageNumbers(holder, n + 1, pages.length)
      holder.style.width = `${width}px`
      root.append(holder)
      clip?.classList.add('body')
      return { element: holder, ...(clip ? { body: clip } : {}), width, height }
    }
    return { count: pages.length, sheetAt, css, holders: 'p, td, th, li', text, scale: 3, close: shut }
  } catch (error) {
    shut()
    throw error
  }
}

export function openSlidePages(deck: SlideDeck): ExactPages {
  const { root, close } = layoutRoom(SLIDE_CSS)
  return {
    count: deck.slides.length,
    sheetAt: (index) => {
      const element = slideElement(deck, deck.slides[index])
      root.append(element)
      fitSlide(element)
      return { element, width: deck.width, height: deck.height }
    },
    css: SLIDE_CSS,
    holders: '.para, .mark, td',
    text: deck.slides
      .flatMap((slide) => slide.shapes.flatMap((shape) => shape.text?.paras ?? []))
      .map((para) => para.runs.map((run) => run.text).join(''))
      .join('\n'),
    // About 2500 dots across, whatever the size of the slide.
    scale: Math.min(3, Math.max(1, 2560 / deck.width)),
    close,
  }
}

export async function pageCanvas(pages: ExactPages, index: number, scale: number): Promise<HTMLCanvasElement> {
  const { element, width, height } = pages.sheetAt(index)
  try {
    return await rasterizeHtml(element, { css: pages.css, width, height, scale, background: '#ffffff' })
  } finally {
    element.remove()
  }
}

export function exactPdf(
  pages: ExactPages,
  options: { title?: string; onProgress?: (page: number, total: number) => void } = {},
): Promise<Blob> {
  const { css, holders, scale } = pages
  return sheetsToPdf(pages.count, pages.sheetAt, { ...options, css, holders, scale })
}

const wordsIn = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) ?? []

/** How many words of a document the exact pages do not show, as with text in shapes that cannot be drawn. */
export function missingWords(whole: string, shown: string): number {
  // Compared without spaces, since a word can be cut up differently in the two.
  const there = wordsIn(shown).join('')
  const seen = new Map<string, boolean>()
  let missing = 0
  for (const word of wordsIn(whole)) {
    if (word.length < 3) continue
    if (!seen.has(word)) seen.set(word, there.includes(word))
    if (!seen.get(word)) missing += 1
  }
  return missing
}
