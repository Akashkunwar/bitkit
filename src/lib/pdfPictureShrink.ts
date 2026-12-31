/**
 * Makes the pictures inside a PDF smaller where they stand. Text, links and
 * drawings are not touched, so words can still be selected and searched.
 *
 * pdf.js decodes the pictures, because it knows every kind a PDF may hold: each
 * one is put on a page of its own in a helper file and drawn at the new size.
 */
import {
  PDFArray,
  type PDFDict,
  PDFDocument,
  PDFNumber,
  PDFObjectCopier,
  PDFRawStream,
  type PDFRef,
  PDFStream,
  decodePDFRawStream,
  type PDFObject,
  type PDFPage,
} from '@cantoo/pdf-lib'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { CANVAS_SAFE_MAX } from './image/limits'
import { scanContent, type Value } from './pdfContent'
import { N, annotationsOf, contentOf, dictAt, nameAt, numberAt, numbersAt } from './pdfObjects'
import { renderPageCanvas } from './pdfRaster'

/** Nothing worth saving in a picture below this. */
const SMALLEST = 6000
/** iPhones and iPads give up on a canvas with more dots than this. */
const MOST_DOTS = 16_000_000

/** The scale that is as sharp as asked, and still small enough for a phone to draw. */
export function safeScale(width: number, height: number, scale: number): number {
  const longest = Math.max(width, height, 1)
  return Math.min(scale, CANVAS_SAFE_MAX / longest, Math.sqrt(MOST_DOTS / Math.max(1, width * height)))
}

/**
 * How much smaller to draw a picture. `shown` is its largest size on paper, in
 * points. `size` comes on top: a photo on a page of several metres has few dots
 * for each inch, and a limit could never be met by asking for fewer dots alone.
 */
export function pictureScale(
  { width, height, shown }: { width: number; height: number; shown: { width: number; height: number } | null },
  { dpi, size }: { dpi: number; size: number },
): number {
  const wanted = shown?.width && shown.height ? Math.max(shown.width / width, shown.height / height) * (dpi / 72) : 1
  // A picture is never made larger than it is.
  return safeScale(width, height, Math.min(1, wanted)) * size
}

type Matrix = [number, number, number, number, number, number]
const times = (m: Matrix, [a, b, c, d, e, f]: Matrix): Matrix => [
  m[0] * a + m[2] * b,
  m[1] * a + m[3] * b,
  m[0] * c + m[2] * d,
  m[1] * c + m[3] * d,
  m[0] * e + m[2] * f + m[4],
  m[1] * e + m[3] * f + m[5],
]
const asMatrix = (values: (number | null)[] | null): Matrix | null =>
  values?.length === 6 && values.every((value) => value !== null && Number.isFinite(value)) ? (values as Matrix) : null

/** The largest size, in points, at which each picture is shown anywhere in the file. */
function shownSizes(doc: PDFDocument): Map<PDFStream, { width: number; height: number }> {
  const { context } = doc
  const sizes = new Map<PDFStream, { width: number; height: number }>()
  const busy = new Set<PDFStream>()

  const draw = (stream: PDFStream, resources: PDFDict | null, at: Matrix) => {
    const kind = nameAt(context, stream.dict.get(N('Subtype')))
    if (kind === 'Image') {
      const known = sizes.get(stream) ?? { width: 0, height: 0 }
      known.width = Math.max(known.width, Math.hypot(at[0], at[1]))
      known.height = Math.max(known.height, Math.hypot(at[2], at[3]))
      sizes.set(stream, known)
      return
    }
    if (kind !== 'Form' || busy.has(stream) || busy.size > 12 || !(stream instanceof PDFRawStream)) return
    busy.add(stream)
    const own = asMatrix(numbersAt(context, stream.dict.get(N('Matrix'))))
    const inner = dictAt(context, stream.dict.get(N('Resources'))) ?? resources
    try {
      walk(decodePDFRawStream(stream).decode(), inner, own ? times(at, own) : at)
    } catch {
      // A damaged part shows nothing, so nothing in it has a size.
    }
    busy.delete(stream)
  }

  const walk = (content: Uint8Array, resources: PDFDict | null, start: Matrix) => {
    const objects = dictAt(context, resources?.get(N('XObject')))
    if (!objects) return
    let at = start
    const saved: Matrix[] = []
    const numbers = (values: Value[]) => values.map((value) => (value.kind === 'number' ? value.value : null))
    scanContent(content, (word, _start, _end, operands) => {
      if (word === 'q') saved.push(at)
      else if (word === 'Q') at = saved.pop() ?? at
      else if (word === 'cm') {
        const change = asMatrix(numbers(operands))
        if (change) at = times(at, change)
      } else if (word === 'Do' && operands[0]?.kind === 'name') {
        const target = context.lookup(objects.get(N(operands[0].value)))
        if (target instanceof PDFStream) draw(target, resources, at)
      }
    })
  }

  for (const page of doc.getPages()) {
    const unit = numberAt(context, page.node.get(N('UserUnit'))) ?? 1
    try {
      walk(contentOf(page), page.node.Resources() ?? null, [unit, 0, 0, unit, 0, 0])
    } catch {
      // Its pictures keep their dots and may only lose quality.
    }
    for (const note of annotationsOf(page)) {
      const looks = dictAt(context, note.get(N('AP')))?.get(N('N'))
      const look = context.lookup(looks)
      if (!(look instanceof PDFStream)) continue
      const rect = numbersAt(context, note.get(N('Rect')))
      const box = numbersAt(context, look.dict.get(N('BBox')))
      const stretch = (low: number, high: number) =>
        rect && box && box[high] !== box[low] ? Math.abs((rect[high] - rect[low]) / (box[high] - box[low])) : 1
      draw(look, null, [stretch(0, 2) * unit, 0, 0, stretch(1, 3) * unit, 0, 0])
    }
  }
  return sizes
}

type Target = {
  ref: PDFRef
  /** As it came, which is what every new try is measured against. */
  original: PDFRawStream
  width: number
  height: number
  /** Unknown for a picture inside a pattern, which is then left at its full size. */
  shown: { width: number; height: number } | null
  /** The see-through part of another picture. It has to stay plain grey dots. */
  mask: boolean
}

function targetsIn(doc: PDFDocument): Target[] {
  const { context } = doc
  const shown = shownSizes(doc)
  const objects = context.enumerateIndirectObjects()
  const masks = new Map<PDFObject, PDFStream>()
  for (const [, object] of objects) {
    if (!(object instanceof PDFStream)) continue
    const mask = context.lookup(object.dict.get(N('SMask')))
    if (mask instanceof PDFStream && nameAt(context, object.dict.get(N('Subtype'))) === 'Image') masks.set(mask, object)
  }
  return objects.flatMap(([ref, object]): Target[] => {
    if (!(object instanceof PDFRawStream) || object.contents.length < SMALLEST) return []
    const { dict } = object
    if (nameAt(context, dict.get(N('Subtype'))) !== 'Image') return []
    const [width, height] = [numberAt(context, dict.get(N('Width'))), numberAt(context, dict.get(N('Height')))]
    if (!width || !height || width < 1 || height < 1) return []
    // Black and white pictures are packed far better as they are, and would only get blurry.
    if (dict.has(N('ImageMask')) && String(context.lookup(dict.get(N('ImageMask')))) === 'true') return []
    if (numberAt(context, dict.get(N('BitsPerComponent'))) === 1) return []
    // One colour that means "see through" does not survive as a JPEG.
    if (context.lookup(dict.get(N('Mask'))) instanceof PDFArray) return []
    if (numberAt(context, dict.get(N('SMaskInData')))) return []
    const owner = masks.get(object)
    const own = dictAt(context, owner ? object.dict : dict.get(N('SMask')))
    // Mixed with its background beforehand: both halves have to match to the dot.
    if (own?.has(N('Matte'))) return []
    return [{ ref, original: object, width, height, shown: shown.get(owner ?? object) ?? null, mask: !!owner }]
  })
}

/** A file with one page for each picture, as large as the picture has dots. */
async function helperFile(doc: PDFDocument, targets: Target[]): Promise<Uint8Array> {
  const out = await PDFDocument.create({ updateMetadata: false })
  const copier = PDFObjectCopier.for(doc.context, out.context)
  for (const { original, width, height } of targets) {
    const dict = original.dict.clone(doc.context)
    for (const key of ['SMask', 'Mask', 'Alternates', 'OC', 'Metadata', 'StructParent']) dict.delete(N(key))
    const picture = copier.copy(PDFRawStream.of(dict, original.contents))
    const page: PDFPage = out.addPage([width, height])
    const name = page.node.newXObject('Im', out.context.register(picture))
    const content = out.context.stream(`q ${width} 0 0 ${height} 0 0 cm ${name.asString()} Do Q`)
    page.node.set(N('Contents'), out.context.register(content))
  }
  return out.save({ updateFieldAppearances: false })
}

export type PictureLook = {
  /** Dots for each inch of paper a picture covers. */
  dpi: number
  /** The share of those dots to keep, 0 to 1, when a limit asks for less. */
  size: number
  /** JPEG quality, 0 to 1. */
  quality: number
  grayscale: boolean
}

export type PictureShrinker = {
  /** Pictures that can be made smaller at all. */
  count: number
  /** What they weigh now. */
  bytes: number
  /** Writes them anew at this size and quality. Each try starts from the pictures as they came. */
  apply: (look: PictureLook, progress?: (done: number, total: number) => void, signal?: AbortSignal) => Promise<void>
  /** After the last try: how many came out smaller, and how many could not be read and stay as they were. */
  smaller: () => number
  unreadable: () => number
  close: () => Promise<void>
}

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))

export function greyOut(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const { data } = image
  for (let i = 0; i < data.length; i += 4) {
    // Rec. 601 luma keeps scanned text legible better than a flat average.
    data[i] = data[i + 1] = data[i + 2] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
  }
  ctx.putImageData(image, 0, 0)
}

export async function pictureShrinker(
  doc: PDFDocument,
  {
    open,
    close,
  }: {
    open: (bytes: Uint8Array) => Promise<PDFDocumentProxy>
    close: (doc: PDFDocumentProxy | null) => Promise<void>
  },
): Promise<PictureShrinker> {
  const { context } = doc
  const targets = targetsIn(doc)
  const source = targets.length ? await open(await helperFile(doc, targets)) : null
  const unreadable = new Set<Target>()
  let smaller = 0

  const encode = async (
    index: number,
    { dpi, size: share, quality, grayscale }: PictureLook,
  ): Promise<PDFRawStream | null> => {
    const { original, mask } = targets[index]
    const scale = pictureScale(targets[index], { dpi, size: share })
    // The whole of a soft edge is kept when it would not get smaller in dots.
    if (mask && scale > 0.95) return null
    const { canvas } = await renderPageCanvas(source!, index + 1, scale * 72, { verify: true })
    try {
      const size = { Width: canvas.width, Height: canvas.height, BitsPerComponent: 8 }
      const keep = (stream: PDFRawStream, data: object) => {
        for (const [key, value] of original.dict.entries()) {
          const name = key.decodeText()
          if (['OC', 'StructParent', 'SMask', 'Mask', 'Interpolate', 'Intent', 'Name'].includes(name))
            stream.dict.set(key, value)
        }
        for (const [key, value] of context.obj(data as never as Record<string, never>).entries())
          stream.dict.set(key, value)
        return stream
      }
      if (mask) {
        const { data } = canvas
          .getContext('2d', { willReadFrequently: true })!
          .getImageData(0, 0, canvas.width, canvas.height)
        const grey = new Uint8Array(canvas.width * canvas.height)
        for (let i = 0; i < grey.length; i += 1) grey[i] = data[i * 4]
        return keep(context.flateStream(grey), { Type: 'XObject', Subtype: 'Image', ColorSpace: 'DeviceGray', ...size })
      }
      if (grayscale) greyOut(canvas)
      const blob = await toBlob(canvas, quality)
      if (!blob) return null
      const jpeg = new Uint8Array(await blob.arrayBuffer())
      const dict = context.obj({ Length: PDFNumber.of(jpeg.length) })
      return keep(PDFRawStream.of(dict, jpeg), {
        Type: 'XObject',
        Subtype: 'Image',
        ColorSpace: 'DeviceRGB',
        Filter: 'DCTDecode',
        ...size,
      })
    } finally {
      canvas.width = 0
      canvas.height = 0
    }
  }

  return {
    count: targets.length,
    bytes: targets.reduce((sum, { original }) => sum + original.contents.length, 0),
    smaller: () => smaller,
    unreadable: () => unreadable.size,
    close: () => close(source),
    async apply(look, progress, signal) {
      smaller = 0
      for (const [index, target] of targets.entries()) {
        signal?.throwIfAborted()
        progress?.(index, targets.length)
        const { ref, original } = target
        if (unreadable.has(target)) continue
        let next: PDFRawStream | null = null
        try {
          next = await encode(index, look)
        } catch {
          unreadable.add(target)
        }
        // Colour has to go also when that saves nothing.
        const worth = next && next.contents.length < original.contents.length * 0.95
        const chosen = next && (worth || (look.grayscale && !target.mask)) ? next : original
        if (worth) smaller += 1
        context.assign(ref, chosen)
      }
      progress?.(targets.length, targets.length)
    },
  }
}

/** Packs what some programs leave unpacked, and packs old ways of packing better. Nothing changes on the page. */
export function repackStreams(doc: PDFDocument): number {
  const { context } = doc
  const LOOSE = new Set(['ASCIIHexDecode', 'ASCII85Decode', 'LZWDecode', 'RunLengthDecode', 'AHx', 'A85', 'LZW', 'RL'])
  let saved = 0
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || object.contents.length < 200) continue
    const { dict } = object
    // Search engines and libraries read this block without unpacking it.
    if (nameAt(context, dict.get(N('Type'))) === 'Metadata') continue
    const filter = context.lookup(dict.get(N('Filter')))
    const names =
      filter === undefined
        ? []
        : filter instanceof PDFArray
          ? filter.asArray().map((entry) => nameAt(context, entry))
          : [nameAt(context, filter)]
    if (!names.every((name) => name && LOOSE.has(name))) continue
    try {
      const plain = names.length ? decodePDFRawStream(object).decode() : object.contents
      const packed = context.flateStream(plain)
      if (packed.contents.length >= object.contents.length) continue
      for (const [key, value] of dict.entries()) {
        if (!['/Length', '/Filter', '/DecodeParms', '/F', '/FFilter'].includes(key.asString()))
          packed.dict.set(key, value)
      }
      saved += object.contents.length - packed.contents.length
      context.assign(ref, packed)
    } catch {
      // Stays as it is.
    }
  }
  return saved
}
