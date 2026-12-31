/**
 * Puts the words OCR read behind the pages of a scan, so that the PDF can be
 * searched, selected and copied. The scan itself is not touched: its pages are
 * only turned and straightened, never drawn again.
 */
import {
  PDFArray,
  PDFDocument,
  PDFName,
  concatTransformationMatrix,
  degrees,
  popGraphicsState,
  pushGraphicsState,
  type PDFPage,
} from '@cantoo/pdf-lib'
import type { OcrLanguage } from './engineAssets'
import type { OcrWord } from './ocr'
import { uprightSize, type Upright } from './ocrPage'
import type { CarryNotes } from './pdfCarry'
import { annotationsOf, numbersAt, sealContent, startAfresh } from './pdfObjects'
import { openForChange } from './pdfPages'
import { createTextLayer, type LayerWord, type TextLayer } from './pdfTextLayer'

/** A page as it was read. */
export type ReadPage = Upright & {
  words: OcrWord[]
  /** Dots per point of the picture that was read, before it was put upright. */
  scale: number
}

/** The tag a PDF uses for one of Tesseract's languages, so that a screen reader picks the right voice. */
const languageTag = (code: OcrLanguage) => Intl.getCanonicalLocales(code)[0]

const layerWords = (words: OcrWord[], scale: number, drop: number): LayerWord[] =>
  words.map(({ text, x, y, width, height }) => ({
    text,
    x: x / scale,
    y: y / scale + drop,
    width: width / scale,
    height: height / scale,
    space: true,
  }))

type Matrix = [number, number, number, number, number, number]

/** Turns by an angle around a point, counter-clockwise as PDF counts. */
function around(degrees: number, x: number, y: number): Matrix {
  const cos = Math.cos((degrees * Math.PI) / 180)
  const sin = Math.sin((degrees * Math.PI) / 180)
  return [cos, sin, -sin, cos, x - x * cos + y * sin, y - x * sin - y * cos]
}

/** Links, notes and form boxes stand on the page by themselves, so they are taken along. Each keeps its size. */
function moveNotes(page: PDFPage, [a, b, c, d, e, f]: Matrix): void {
  const { context } = page.doc
  const moved = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f]
  for (const note of annotationsOf(page)) {
    const rect = numbersAt(context, note.get(PDFName.of('Rect')))
    if (rect?.length === 4) {
      const [mx, my] = [(rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2]
      const [x, y] = moved(mx, my)
      note.set(PDFName.of('Rect'), context.obj(rect.map((value, i) => value + (i % 2 ? y - my : x - mx))))
    }
    const marks = numbersAt(context, note.get(PDFName.of('QuadPoints')))
    if (marks && marks.length % 2 === 0) {
      const corners = marks.flatMap((x, i) => (i % 2 ? [] : moved(x, marks[i + 1])))
      note.set(PDFName.of('QuadPoints'), context.obj(corners))
    }
  }
}

async function addWords(page: PDFPage, layer: TextLayer, read: ReadPage): Promise<void> {
  const { doc, node } = page
  const media = page.getMediaBox()
  const crop = page.getCropBox()
  // Readers show the part of the crop box that lies on the paper.
  const left = Math.max(media.x, crop.x)
  const bottom = Math.max(media.y, crop.y)
  let box = {
    x: left,
    y: bottom,
    width: Math.min(media.x + media.width, crop.x + crop.width) - left,
    height: Math.min(media.y + media.height, crop.y + crop.height) - bottom,
  }
  if (box.width <= 0 || box.height <= 0) box = media
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2]

  const before = (((Math.round(page.getRotation().angle / 90) % 4) + 4) % 4) as number
  const quarter = (before + read.turn) % 4
  if (read.turn) page.setRotation(degrees(quarter * 90))
  const [shownWidth, shownHeight] = before % 2 ? [box.height, box.width] : [box.width, box.height]
  const upright = uprightSize(shownWidth, shownHeight, read)

  sealContent(page)
  if (read.tilt) {
    node.normalize()
    const contents = doc.context.lookup(node.get(PDFName.of('Contents')))
    if (contents instanceof PDFArray) {
      const matrix = around(read.tilt, cx, cy).map((value) => value.toFixed(6))
      contents.insert(0, doc.context.register(doc.context.stream(`q ${matrix.join(' ')} cm\n`)))
      contents.push(doc.context.register(doc.context.stream('\nQ\n')))
    }
    moveNotes(page, around(read.tilt, cx, cy))
    const [width, height] = quarter % 2 ? [upright.height, upright.width] : [upright.width, upright.height]
    box = { x: cx - width / 2, y: cy - height / 2, width, height }
    page.setMediaBox(box.x, box.y, box.width, box.height)
    page.setCropBox(box.x, box.y, box.width, box.height)
    for (const key of ['TrimBox', 'BleedBox', 'ArtBox']) node.delete(PDFName.of(key))
  }
  startAfresh(page)

  // From the upright page, counted from its lower left corner, to the page as it is stored.
  const [width, height] = quarter % 2 ? [upright.height, upright.width] : [upright.width, upright.height]
  const [x1, y1, x2, y2] = [cx - width / 2, cy - height / 2, cx + width / 2, cy + height / 2]
  const place = [
    [1, 0, 0, 1, x1, y1],
    [0, 1, -1, 0, x2, y1],
    [-1, 0, 0, -1, x2, y2],
    [0, -1, 1, 0, x1, y2],
  ][quarter] as Matrix
  page.pushOperators(pushGraphicsState())
  page.pushOperators(concatTransformationMatrix(...place))
  // The layer measures down from the top of the stored page.
  layer.draw(page, layerWords(read.words, read.scale, page.getHeight() - upright.height))
  page.pushOperators(popGraphicsState())
}

/** Largest page a photo is given: A4, whichever way it lies. */
const PAPER = [595.28, 841.89]

export type PicturePage = {
  jpeg: Uint8Array
  /** Dots of the upright picture the words were read on. */
  width: number
  height: number
  words: OcrWord[]
}

async function drawPicture(page: PDFPage, layer: TextLayer, { jpeg, width, words }: PicturePage): Promise<void> {
  const image = await page.doc.embedJpg(jpeg)
  const size = page.getSize()
  page.drawImage(image, { x: 0, y: 0, ...size })
  layer.draw(page, layerWords(words, width / size.width, 0))
}

function paperFor(width: number, height: number): [number, number] {
  // A screen shows 96 dots an inch, so a screenshot keeps the size it had there.
  const [short, long] = PAPER
  const [w, h] = width > height ? [long, short] : [short, long]
  const k = Math.min(0.75, w / width, h / height)
  return [width * k, height * k]
}

async function finish(doc: PDFDocument, layer: TextLayer, language: OcrLanguage): Promise<Uint8Array> {
  layer.finish()
  if (!doc.catalog.has(PDFName.of('Lang'))) doc.setLanguage(languageTag(language))
  return doc.save({ updateFieldAppearances: false })
}

/** A PDF with one page for each picture. */
export async function picturesToSearchablePdf(pages: PicturePage[], language: OcrLanguage): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const layer = createTextLayer(doc)
  for (const picture of pages) await drawPicture(doc.addPage(paperFor(picture.width, picture.height)), layer, picture)
  return finish(doc, layer, language)
}

/**
 * The same PDF with the words behind its pages. `pages` is by page, counted
 * from 0; the others stay as they are. A page that already had text, but the
 * wrong kind, comes as a picture instead and takes the place of the old one.
 * `notes` says what the file lost, such as a digital signature.
 */
export async function addTextToPdf(
  bytes: Uint8Array,
  pages: ReadonlyMap<number, ReadPage | PicturePage>,
  language: OcrLanguage,
): Promise<{ bytes: Uint8Array; notes: CarryNotes }> {
  const notes: CarryNotes = { signatures: 0, xfa: false }
  const doc = await openForChange(bytes, notes)
  const layer = createTextLayer(doc)
  for (const [index, read] of pages) {
    const page = doc.getPages()[index]
    if ('jpeg' in read) await replacePage(page, layer, read)
    else if (read.words.length || read.turn) await addWords(page, layer, read)
  }
  return { bytes: await finish(doc, layer, language), notes }
}

async function replacePage(page: PDFPage, layer: TextLayer, picture: PicturePage): Promise<void> {
  const { doc, node } = page
  const { width, height } = page.getCropBox()
  // As large as before: the same length along its longer side.
  const k = Math.max(width, height) / Math.max(picture.width, picture.height)
  node.set(PDFName.of('Resources'), doc.context.obj({}))
  node.set(PDFName.of('Contents'), doc.context.obj([]))
  for (const key of ['Group', 'TrimBox', 'BleedBox', 'ArtBox']) node.delete(PDFName.of(key))
  page.setRotation(degrees(0))
  page.setMediaBox(0, 0, picture.width * k, picture.height * k)
  page.setCropBox(0, 0, picture.width * k, picture.height * k)
  startAfresh(page)
  await drawPicture(page, layer, picture)
}
