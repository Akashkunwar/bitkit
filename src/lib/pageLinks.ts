/** Links on a PDF page: where they lie, where they lead and what they say. The reading itself is pure. */
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { TextItem } from './pdfView'

type Rect = { x: number; y: number; width: number; height: number }

export type PageLink = {
  rect: Rect
  /** An address outside the file. */
  href?: string
  /** A place in this file, as pdf.js gives it. */
  dest?: string | unknown[]
  /** One of the moves readers have a name for, such as NextPage. */
  move?: string
  /** The words under the link. */
  text: string
}

/** Only kinds of address that are safe to press. A PDF can hold any, also scripts and files on the device. */
export function safeHref(address: unknown): string | null {
  if (typeof address !== 'string') return null
  try {
    const { protocol, href } = new URL(address)
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(protocol) ? href : null
  } catch {
    return null
  }
}

/** The words that lie mostly inside `rect`. Letters are taken as equally wide. */
export function wordsIn(items: readonly TextItem[], rect: Rect): string {
  let out = ''
  for (const { str, transform, width, height, hasEOL } of items) {
    const [a, b, c, d, x, y] = transform
    const size = Math.hypot(c, d) || Math.hypot(a, b) || height || 10
    const middle = y + size * 0.3
    if (middle < rect.y || middle > rect.y + rect.height || x + width < rect.x || x > rect.x + rect.width) continue
    const letters = [...str]
    const each = width / (letters.length || 1)
    out += letters
      .filter((_, i) => {
        const at = x + each * (i + 0.5)
        return at >= rect.x && at <= rect.x + rect.width
      })
      .join('')
    if (hasEOL) out += ' '
  }
  return out.replace(/\s+/g, ' ').trim()
}

type Annotation = {
  subtype?: string
  rect?: number[]
  url?: string
  dest?: string | unknown[] | null
  action?: string
}

const MOVES = ['NextPage', 'PrevPage', 'FirstPage', 'LastPage']

export function pageLinks(annotations: readonly unknown[], items: readonly TextItem[]): PageLink[] {
  return (annotations as Annotation[]).flatMap(({ subtype, rect: sides, url, dest, action }): PageLink[] => {
    if (subtype !== 'Link' || !sides || sides.length < 4) return []
    const [x0, y0, x1, y1] = sides
    const rect = { x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) }
    if (!rect.width || !rect.height) return []
    const text = wordsIn(items, rect)
    const href = safeHref(url)
    if (href) return [{ rect, text, href }]
    if (dest && dest.length) return [{ rect, text, dest }]
    return action && MOVES.includes(action) ? [{ rect, text, move: action }] : []
  })
}

/** How far up the page, in its own units, a place asks to be shown. Null for the top. */
export function destTop(dest: readonly unknown[]): number | null {
  const kind = (dest[1] as { name?: string } | undefined)?.name
  const value =
    kind === 'XYZ' ? dest[3] : kind === 'FitH' || kind === 'FitBH' ? dest[2] : kind === 'FitR' ? dest[5] : null
  return typeof value === 'number' ? value : null
}

/** The page, counted from 0, and the height on it. Null when the place is not in the file. */
export async function findDest(
  doc: PDFDocumentProxy,
  dest: string | readonly unknown[],
): Promise<{ page: number; top: number | null } | null> {
  try {
    const place = typeof dest === 'string' ? await doc.getDestination(dest) : dest
    if (!place) return null
    const ref = place[0] as number | Parameters<PDFDocumentProxy['getPageIndex']>[0] | null
    const page = typeof ref === 'number' ? ref : ref ? await doc.getPageIndex(ref) : -1
    return page >= 0 && page < doc.numPages ? { page, top: destTop(place) } : null
  } catch {
    return null
  }
}
