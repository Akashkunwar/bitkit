/** Puts a picture on the clipboard, ready to paste into a chat or a document. */

/** True when the browser can put a picture on the clipboard. */
export function canCopyImages(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.clipboard?.write && typeof ClipboardItem !== 'undefined'
}

/** Clipboards take PNG and little else, so a JPEG or WebP is turned into one first. */
async function asPng(picture: Blob): Promise<Blob> {
  if (picture.type === 'image/png') return picture
  const { decodeImage } = await import('./image/compress')
  const image = await decodeImage(picture)
  const canvas = document.createElement('canvas')
  canvas.width = 'naturalWidth' in image ? image.naturalWidth : image.width
  canvas.height = 'naturalHeight' in image ? image.naturalHeight : image.height
  canvas.getContext('2d')?.drawImage(image, 0, 0)
  if ('close' in image) image.close()
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('empty'))), 'image/png')
  })
}

/** What a canvas shows, as a PNG. */
export function canvasPicture(canvas: HTMLCanvasElement | null | undefined): Promise<Blob | null> {
  return new Promise((resolve) => (canvas ? canvas.toBlob(resolve, 'image/png') : resolve(null)))
}

export type PictureSource = Blob | null | (() => Promise<Blob | null> | Blob | null)

/**
 * Call it straight from a press. The clipboard is opened at once and given the
 * promise of a picture: Safari refuses when the drawing is waited for first.
 * False when nothing could be copied.
 */
export async function copyImage(source: PictureSource): Promise<boolean> {
  if (!canCopyImages()) return false
  // Made inside the promise, so a drawing that throws at once is a failed copy and not a stuck button.
  const drawn = new Promise<Blob | null>((resolve) => resolve(typeof source === 'function' ? source() : source))
  const picture = drawn.then((blob) => {
    if (!blob) throw new Error('nothing to copy')
    return asPng(blob)
  })
  // The clipboard may refuse before the drawing is done, and then nobody is left waiting for it.
  picture.catch(() => undefined)
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })])
    return true
  } catch {
    return false
  }
}
