/**
 * Pulls images embedded in a PDF out as files. This is not a render of the
 * page — a photo placed in a document comes back on its own, and a page of
 * text comes back with nothing.
 */

import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import { openPdfJs } from './pdfJs'
import { pdfjs } from './pdfjsRuntime'

export type RawImage = {
  width: number
  height: number
  /** Packed pixels, laid out as `kind` says. Absent when `bitmap` is set. */
  data?: Uint8ClampedArray | Uint8Array | null
  bitmap?: ImageBitmap | null
  kind?: number
  /** The PDF object the picture came from, the same on every page that shows it. */
  ref?: string
}

export type ExtractOptions = {
  password?: string
  signal?: AbortSignal
  onProgress?: (pagesDone: number, pageCount: number) => void
}

export type ExtractResult = {
  files: File[]
  /** True when the PDF holds a picture that could not be read, so `files` is not all of them. */
  incomplete: boolean
}

/**
 * Waits for one picture to be decoded. Null means it could not be.
 *
 * pdf.js moves a picture seen on more than one page out of the page's own store
 * and into the document's, and marks its id with "g_". Asking the wrong store
 * never fails: it waits for ever.
 */
function decodedImage(page: PDFPageProxy, id: string): Promise<RawImage | null> {
  const store = id.startsWith('g_') ? page.commonObjs : page.objs
  return new Promise((resolve) => {
    store.get(id, (image: unknown) => resolve((image as RawImage | null) ?? null))
  })
}

/** Small inline pictures have no object number, so their own pixels identify them. */
function inlineKey(image: RawImage): string {
  return `inline ${image.width}x${image.height} ${new TextDecoder('latin1').decode(image.data ?? undefined)}`
}

type Operators = { fnArray: number[]; argsArray: unknown[][] }

/**
 * The commands that paint a picture. A picture that fills a shape or a tiled
 * background is not painted by the page itself: its commands sit inside the
 * colour the page paints with.
 */
function* paintedImages({ fnArray, argsArray }: Operators): Generator<{ inline: boolean; image: unknown }> {
  const { OPS } = pdfjs
  for (let i = 0; i < fnArray.length; i += 1) {
    const fn = fnArray[i]
    const args = argsArray[i]
    if (fn === OPS.paintImageXObject) yield { inline: false, image: args[0] }
    else if (fn === OPS.paintInlineImageXObject) yield { inline: true, image: args[0] }
    else if ((fn === OPS.setFillColorN || fn === OPS.setStrokeColorN) && args[0] === 'TilingPattern') {
      yield* paintedImages(args[2] as Operators)
    }
  }
}

/** Every picture in the document, once each. Yields null for one that cannot be decoded. */
export async function* embeddedImages(
  doc: PDFDocumentProxy,
  onProgress?: ExtractOptions['onProgress'],
): AsyncGenerator<RawImage | null> {
  const yielded = new Set<string>()
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
    const page = await doc.getPage(pageNumber)
    const ops = await page.getOperatorList()
    const idsOnPage = new Set<string>()
    for (const painted of paintedImages(ops)) {
      let image: RawImage | null
      let key: string | undefined
      if (painted.inline) {
        image = painted.image as RawImage
        key = inlineKey(image)
      } else {
        const id = String(painted.image)
        if (idsOnPage.has(id)) continue
        idsOnPage.add(id)
        image = await decodedImage(page, id)
        key = image?.ref
      }
      if (key) {
        if (yielded.has(key)) continue
        yielded.add(key)
      }
      yield image
    }
    page.cleanup()
    onProgress?.(pageNumber, doc.numPages)
  }
}

/** Unpacks pdf.js pixel data into RGBA. */
export function toRgba(image: RawImage): Uint8ClampedArray<ArrayBuffer> {
  const { width, height, data, kind } = image
  if (!data) throw new Error('This image has no pixel data.')
  const out = new Uint8ClampedArray(width * height * 4)
  if (kind === pdfjs.ImageKind.RGBA_32BPP) {
    out.set(data.subarray(0, out.length))
  } else if (kind === pdfjs.ImageKind.RGB_24BPP) {
    for (let s = 0, d = 0; d < out.length; s += 3, d += 4) {
      out[d] = data[s]
      out[d + 1] = data[s + 1]
      out[d + 2] = data[s + 2]
      out[d + 3] = 255
    }
  } else if (kind === pdfjs.ImageKind.GRAYSCALE_1BPP) {
    // One bit per pixel, a set bit is white, and each row starts on a new byte.
    const rowBytes = (width + 7) >> 3
    for (let y = 0, d = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1, d += 4) {
        const value = data[y * rowBytes + (x >> 3)] & (0x80 >> (x & 7)) ? 255 : 0
        out[d] = value
        out[d + 1] = value
        out[d + 2] = value
        out[d + 3] = 255
      }
    }
  } else {
    throw new Error('This image uses a pixel layout BitKit cannot unpack.')
  }
  return out
}

async function toPng(image: RawImage): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable.')
    if (image.bitmap) ctx.drawImage(image.bitmap, 0, 0)
    else ctx.putImageData(new ImageData(toRgba(image), image.width, image.height), 0, 0)
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG encode failed.'))), 'image/png')
    })
  } finally {
    // Safari holds on to canvas memory until the canvas is emptied.
    canvas.width = 0
    canvas.height = 0
  }
}

async function collect(doc: PDFDocumentProxy, onProgress: ExtractOptions['onProgress']): Promise<ExtractResult> {
  const files: File[] = []
  let incomplete = false
  for await (const image of embeddedImages(doc, onProgress)) {
    try {
      if (!image) throw new Error('This image could not be decoded.')
      const blob = await toPng(image)
      files.push(new File([blob], `image-${files.length + 1}.png`, { type: 'image/png' }))
    } catch (err) {
      // One bad picture must not cost the visitor the good ones.
      console.warn('Skipped an embedded image', err)
      incomplete = true
    }
  }
  return { files, incomplete }
}

function rejectOnAbort(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
}

export async function extractEmbeddedImages(data: Uint8Array, options: ExtractOptions = {}): Promise<ExtractResult> {
  const { password, signal, onProgress } = options
  const doc = await openPdfJs(pdfjs, data, password)
  try {
    signal?.throwIfAborted()
    const work = collect(doc, (done, total) => {
      if (!signal?.aborted) onProgress?.(done, total)
    })
    return await (signal ? Promise.race([work, rejectOnAbort(signal)]) : work)
  } finally {
    // This copy of the document is ours alone, so close it and its worker.
    await doc.loadingTask.destroy()
  }
}
