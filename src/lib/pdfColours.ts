/**
 * Pages without colour, inverted, or with darker text on whiter paper.
 *
 * The page itself is left alone. A few see-through sheets are laid over it that
 * change how the colours below them are shown, so text stays text and nothing
 * gets blurry. The same sums on pixels are used for the preview, and for pages
 * that are saved as pictures.
 */
import type { PDFPage } from '@cantoo/pdf-lib'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { FlattenReport } from './pdfFlatten'
import { loadPdfLib } from './pdfLib'
import { loadPdf } from './pdfLoad'
import { parsePageRange } from './pdfPages'

export type ColourLook = {
  grey: boolean
  invert: boolean
  /** How much of the light grey in the paper becomes white, 0 to 100. */
  whiter: number
  /** How much darker everything that is not white gets, 0 to 100. */
  darker: number
}

export const NO_CHANGE: ColourLook = { grey: false, invert: false, whiter: 0, darker: 0 }

export const changesNothing = ({ grey, invert, whiter, darker }: ColourLook) =>
  !grey && !invert && whiter <= 0 && darker <= 0

/** The share of the scale that is cut off at the light and at the dark end. */
const cuts = ({ whiter, darker }: ColourLook) => ({
  light: (Math.min(100, Math.max(0, whiter)) / 100) * 0.6,
  dark: (Math.min(100, Math.max(0, darker)) / 100) * 0.7,
})

/** Changes pixels in place. */
export function recolour(data: Uint8ClampedArray, look: ColourLook): void {
  const { light, dark } = cuts(look)
  const curve = new Float32Array(256)
  for (let i = 0; i < 256; i += 1) {
    const lifted = Math.min(1, i / 255 / (1 - light))
    curve[i] = 255 * Math.max(0, 1 - (1 - lifted) / (1 - dark))
  }
  for (let i = 0; i < data.length; i += 4) {
    let [r, g, b] = [curve[data[i]], curve[data[i + 1]], curve[data[i + 2]]]
    if (look.grey) r = g = b = 0.3 * r + 0.59 * g + 0.11 * b
    data[i] = look.invert ? 255 - r : r
    data[i + 1] = look.invert ? 255 - g : g
    data[i + 2] = look.invert ? 255 - b : b
  }
}

export function recolourCanvas(canvas: HTMLCanvasElement, look: ColourLook): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx || !canvas.width || !canvas.height) return
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  recolour(image.data, look)
  ctx.putImageData(image, 0, 0)
}

/** Every sheet laid over the page: how it mixes with what is below, and its own shade of grey. */
function sheets(look: ColourLook): { blend: string; grey: number }[] {
  const { light, dark } = cuts(look)
  return [
    ...(light ? [{ blend: 'ColorDodge', grey: light }] : []),
    ...(dark ? [{ blend: 'ColorBurn', grey: 1 - dark }] : []),
    ...(look.grey ? [{ blend: 'Saturation', grey: 0.5 }] : []),
    ...(look.invert ? [{ blend: 'Difference', grey: 1 }] : []),
  ]
}

async function cover(page: PDFPage, look: ColourLook): Promise<void> {
  const [{ PDFName, PDFArray }, { sealContent }] = await Promise.all([loadPdfLib(), import('./pdfObjects')])
  const { context } = page.doc
  const { x, y, width, height } = page.getMediaBox()
  const area = `${x - 1} ${y - 1} ${width + 2} ${height + 2} re f`
  // The sheets mix with what is on the page. Bare paper is nothing at all, so it is painted white first.
  sealContent(page)
  const contents = page.node.Contents()
  const paper = context.register(context.flateStream(`q 1 1 1 rg ${area} Q\n`))
  if (contents instanceof PDFArray) contents.insert(0, paper)
  else page.node.set(PDFName.of('Contents'), context.obj([paper]))
  const ops = sheets(look).map(({ blend, grey }) => {
    const state = page.node.newExtGState(
      'Tint',
      context.obj({ Type: 'ExtGState', BM: blend, CA: 1, ca: 1, SMask: 'None' }),
    )
    return `q ${state.asString()} gs ${grey} ${grey} ${grey} rg ${area} Q`
  })
  page.node.addContentStream(context.register(context.flateStream(`${ops.join('\n')}\n`)))
  page.node.set(PDFName.of('Group'), context.obj({ S: 'Transparency', CS: 'DeviceRGB', I: true }))
}

/** 0-based numbers of the pages a range means. An empty range means all of them. */
export function pagesOf(range: string, count: number): number[] {
  return range.trim() ? parsePageRange(range.trim(), count) : Array.from({ length: count }, (_, i) => i)
}

export type ColourNote = {
  pages: number
  /** Fields, comments and drawings that had to become part of the page, to change with it. */
  flattened: number
  /** Comments whose words are not in the new file. */
  unlisted: number
  signatures: number
}

const noteOf = (chosen: number[], flat: FlattenReport): ColourNote => ({
  pages: chosen.length,
  flattened: flat.fields + flat.marks,
  unlisted: flat.unlisted,
  signatures: flat.signatures,
})

export async function recolourPdf(
  bytes: Uint8Array,
  look: ColourLook,
  range = '',
): Promise<{ bytes: Uint8Array; note: ColourNote }> {
  const { doc } = await loadPdf(bytes)
  const pages = doc.getPages()
  const chosen = pagesOf(range, pages.length)
  const [{ flattenDocument }, { saveClean }] = await Promise.all([import('./pdfFlatten'), import('./pdfObjects')])
  const flat = await flattenDocument(doc, { fields: true, marks: true })
  for (const index of chosen) await cover(pages[index], look)
  return {
    bytes: await saveClean(doc),
    note: noteOf(chosen, flat),
  }
}

/** The chosen pages as pictures, their words kept as invisible text. The others stay as they are. */
export async function recolourAsPictures(
  bytes: Uint8Array,
  look: ColourLook,
  range: string,
  options: {
    open: (bytes: Uint8Array) => Promise<PDFDocumentProxy>
    close: (doc: PDFDocumentProxy | null) => Promise<void>
    signal?: AbortSignal
    progress?: (done: number, total: number) => void
  },
): Promise<{ bytes: Uint8Array; note: ColourNote }> {
  const [{ doc }, { flattenDocument }, { saveClean }, { createTextLayer }, { pageAsPicture, replaceWithPicture }] =
    await Promise.all([
      loadPdf(bytes),
      import('./pdfFlatten'),
      import('./pdfObjects'),
      import('./pdfTextLayer'),
      import('./pdfPagePicture'),
    ])
  const pages = doc.getPages()
  const chosen = pagesOf(range, pages.length)
  const flat = await flattenDocument(doc, { fields: true, marks: true })
  const layer = createTextLayer(doc)
  // Drawn from the flattened file, because pdf.js leaves out marks that came without a picture of their own.
  const source = await options.open(await doc.save({ updateFieldAppearances: false }))
  try {
    for (const [done, index] of chosen.entries()) {
      options.signal?.throwIfAborted()
      options.progress?.(done, chosen.length)
      const picture = await pageAsPicture(source, index + 1, {
        dpi: 200,
        quality: 0.8,
        paint: (canvas) => recolourCanvas(canvas, look),
      })
      await replaceWithPicture(pages[index], layer, picture)
    }
  } finally {
    await options.close(source)
  }
  if (chosen.length) layer.finish()
  return {
    bytes: await saveClean(doc),
    note: noteOf(chosen, flat),
  }
}
