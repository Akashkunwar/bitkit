/**
 * New pages for the PDF that is open in the editor.
 *
 * They are put at the end of the file itself, so a page keeps its number and
 * everything that draws, searches or saves a page works for the new ones too.
 * The editor's own list of pages says where they are shown.
 */
import { loadPdf } from './pdfLoad'

type Size = { w: number; h: number }

export type NewPages =
  | { kind: 'blank'; page: Size }
  /** One page with the picture as large as fits. The page is turned when that suits the picture. */
  | { kind: 'picture'; page: Size; picture: { dataUrl: string; width: number; height: number } }
  /** Pages of another PDF that is not locked, counted from 0, in the order given. */
  | { kind: 'pdf'; bytes: Uint8Array; pages: number[] }

/** The page size that leaves the least empty paper around a picture, and where the picture goes. */
export function pageForPicture(page: Size, picture: { width: number; height: number }) {
  const [short, long] = [Math.min(page.w, page.h), Math.max(page.w, page.h)]
  const wide = picture.width > picture.height
  const [w, h] = wide ? [long, short] : [short, long]
  const scale = Math.min(w / picture.width, h / picture.height)
  const [width, height] = [picture.width * scale, picture.height * scale]
  return { w, h, x: (w - width) / 2, y: (h - height) / 2, width, height }
}

/** The file with the new pages at its end, and how many there are. */
export async function appendPages(
  source: Uint8Array,
  items: NewPages[],
): Promise<{ bytes: Uint8Array; added: number }> {
  const { carryInto } = await import('./pdfCarry')
  const { doc } = await loadPdf(source)
  const before = doc.getPageCount()
  for (const item of items) {
    if (item.kind === 'blank') doc.addPage([item.page.w, item.page.h])
    else if (item.kind === 'picture') {
      const { dataUrl } = item.picture
      const image = await (dataUrl.startsWith('data:image/jpeg') ? doc.embedJpg(dataUrl) : doc.embedPng(dataUrl))
      const { w, h, ...place } = pageForPicture(item.page, item.picture)
      doc.addPage([w, h]).drawImage(image, place)
    } else {
      const { doc: other } = await loadPdf(item.bytes)
      const carry = carryInto(doc, true)
      for (const page of await carry.copy(other, item.pages)) doc.addPage(page)
      carry.finish()
    }
  }
  const bytes = await doc.save({ updateFieldAppearances: false })
  return { bytes, added: doc.getPageCount() - before }
}
