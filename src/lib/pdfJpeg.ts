/** Puts a JPEG into a PDF with its own bytes, whichever way the camera was held. */
import type { PDFDocument, PDFImage, PDFPage } from '@cantoo/pdf-lib'
import { stripJpeg, walkJpeg } from './exifStrip'
import type { Rect, Rotation } from './pageLayout'
import { loadPdfLib } from './pdfLib'
import { jpegLie } from './picturePage'

export type HeldJpeg = { image: PDFImage; lie: number }

const ICC = 'ICC_PROFILE\0'

/** The colour profile of the file, which a PDF does not look for inside the picture. */
export function jpegProfile(bytes: Uint8Array): Uint8Array | null {
  const parts = walkJpeg(bytes)
    .segments.filter(
      ({ marker, payload }) =>
        marker === 0xe2 && String.fromCharCode(...bytes.subarray(payload, payload + ICC.length)) === ICC,
    )
    .map(({ payload, end }) => ({ at: bytes[payload + 12], data: bytes.subarray(payload + 14, end) }))
    .sort((a, b) => a.at - b.at)
  const size = parts.reduce((sum, { data }) => sum + data.length, 0)
  // A profile starts with 128 bytes of its own; less than that is damage.
  if (size < 128) return null
  const out = new Uint8Array(size)
  let at = 0
  for (const { data } of parts) {
    out.set(data, at)
    at += data.length
  }
  return out
}

/** Null when this JPEG has to be drawn afresh. The place it was taken and other hidden details stay out. */
export async function holdJpeg(doc: PDFDocument, bytes: Uint8Array): Promise<HeldJpeg | null> {
  const lie = jpegLie(bytes)
  if (!lie) return null
  const { PDFName, PDFRawStream } = await loadPdfLib()
  const image = await doc.embedJpg(stripJpeg(bytes)).catch(() => null)
  if (!image) return null
  const profile = jpegProfile(bytes)
  if (!profile) return { image, lie }
  await image.embed()
  const stream = doc.context.lookup(image.ref)
  if (stream instanceof PDFRawStream) {
    const gray = stream.dict.get(PDFName.of('ColorSpace')) === PDFName.of('DeviceGray')
    const icc = doc.context.register(
      doc.context.flateStream(profile, { N: gray ? 1 : 3, Alternate: gray ? 'DeviceGray' : 'DeviceRGB' }),
    )
    stream.dict.set(PDFName.of('ColorSpace'), doc.context.obj([PDFName.of('ICCBased'), icc]))
  }
  return { image, lie }
}

type Matrix = [number, number, number, number, number, number]

/** Where the unit square of a picture goes for each EXIF number, with y up. */
const LIES: Record<number, Matrix> = {
  1: [1, 0, 0, 1, 0, 0],
  2: [-1, 0, 0, 1, 1, 0],
  3: [-1, 0, 0, -1, 1, 1],
  4: [1, 0, 0, -1, 0, 1],
  5: [0, -1, -1, 0, 1, 1],
  6: [0, -1, 1, 0, 0, 1],
  7: [0, 1, 1, 0, 0, 0],
  8: [0, 1, -1, 0, 1, 0],
}
const TURNS: Record<Rotation, Matrix> = { 0: LIES[1], 90: LIES[6], 180: LIES[3], 270: LIES[8] }

/** First `a`, then `b`. */
const then = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
]

/** From the unit square to `box`, upright and then turned to the right by `rotation`. */
export function jpegMatrix(lie: number, rotation: Rotation, box: Rect): Matrix {
  return then(then(LIES[lie] ?? LIES[1], TURNS[rotation]), [box.width, 0, 0, box.height, box.x, box.y])
}

export async function drawJpeg(page: PDFPage, { image, lie }: HeldJpeg, rotation: Rotation, box: Rect): Promise<void> {
  const { concatTransformationMatrix, drawObject, popGraphicsState, pushGraphicsState } = await loadPdfLib()
  const name = page.node.newXObject('Image', image.ref)
  page.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(...jpegMatrix(lie, rotation, box)),
    drawObject(name),
    popGraphicsState(),
  )
}
