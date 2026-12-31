/**
 * Asking for a signature without a server: the request travels inside the PDF.
 *
 * The sender's file gets coloured boxes (annotations, so that they can be taken
 * off again), a record page at the end, and the request itself as data in the
 * catalogue. The signer's copy of BitKit reads the data, draws over the boxes
 * and fills in the signer's line of the record. The document's own pages are
 * only added to.
 *
 * None of this is a digital signature: nothing stops a later change, and no
 * company vouches for anyone. The record page says so.
 */
import type { PDFDocument, PDFFont, PDFOperator, PDFPage } from '@cantoo/pdf-lib'
import { digestHex } from './encode'
import type { Language } from './i18n'
import { embedTextFont, wrapToWidth } from './pdfFonts'
import { loadPdfLib, type PdfLib } from './pdfLib'
import { dateStamp } from './savedSignatures'
import {
  deviceTime,
  readRequestData,
  showTime,
  type Place,
  type PlaceKind,
  type RequestDraft,
  type SignRequest,
} from './signPlaces'
import { siteUrl } from './siteUrl'

const KEY = 'BitKitSignRequest'

/** Where a signer opens the file. In the PDF, so it is the public address and not the copy it was made on. */
export const addressFor = (language: Language): string =>
  `${siteUrl()}${language === 'hi' ? '/hi' : ''}/request-signature`

export type SignTrouble = 'not-pdf' | 'locked' | 'pages-changed' | 'already-signed' | 'finished'

export class SignRequestError extends Error {
  readonly kind: SignTrouble
  constructor(kind: SignTrouble) {
    super(kind)
    this.kind = kind
  }
}

/** One colour for each person, dark enough to read as text on white. */
export const PERSON_COLOURS = [
  '#1d5e45', '#1f4fa3', '#8a3b12', '#6b2d87', '#8c1c3f', '#0b6170', '#5b5a10', '#3d3a8c', '#7a3f5f', '#3f4a52',
] // prettier-ignore

const words = (language: Language) => {
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return {
    kind: { signature: L('Signature', 'हस्ताक्षर'), name: L('Name', 'नाम'), date: L('Date', 'तारीख़') } as Record<
      PlaceKind,
      string
    >,
    heading: L('Signing record', 'हस्ताक्षर का रिकॉर्ड'),
    document: L('Document', 'दस्तावेज़'),
    from: L('Sent by', 'भेजने वाले'),
    message: L('Message', 'संदेश'),
    fingerprint: L('Fingerprint of the file before signing (SHA-256)', 'हस्ताक्षर से पहले की फ़ाइल की पहचान (SHA-256)'),
    how: L(
      'To sign, open this address and choose this file. It stays on your device.',
      'हस्ताक्षर करने के लिए यह पता खोलें और यह फ़ाइल चुनें। फ़ाइल आपके डिवाइस पर ही रहती है।',
    ),
    waiting: L('Has not signed yet', 'अभी हस्ताक्षर नहीं किए'),
    // The name stands last in both, or a name in Urdu would turn the whole line round.
    signedAs: (name: string) => L(`Signed as ${name}`, `हस्ताक्षर करने वाले का नाम: ${name}`),
    clock: (time: string) => L(`${time}, by the clock of their device`, `${time}, उनके डिवाइस की घड़ी से`),
    limits: L(
      'Each person filled in their own line on their own device. Nobody checked who they are, and the file can still be changed. This is a plain electronic signature, not a certified digital one.',
      'हर व्यक्ति ने अपनी लाइन अपने डिवाइस पर भरी। किसी ने उनकी पहचान नहीं जाँची, और फ़ाइल अब भी बदली जा सकती है। यह सादा इलेक्ट्रॉनिक हस्ताक्षर है, प्रमाणित डिजिटल हस्ताक्षर नहीं।',
    ),
  }
}

const hex = (value: string): [number, number, number] => [
  parseInt(value.slice(1, 3), 16) / 255,
  parseInt(value.slice(3, 5), 16) / 255,
  parseInt(value.slice(5, 7), 16) / 255,
]

async function load(bytes: Uint8Array): Promise<{ lib: PdfLib; doc: PDFDocument }> {
  const lib = await loadPdfLib()
  let doc: PDFDocument
  try {
    doc = await lib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
    doc.getPageCount()
  } catch {
    throw new SignRequestError('not-pdf')
  }
  if (doc.isEncrypted) throw new SignRequestError('locked')
  return { lib, doc }
}

/** Whether the file carries a certified signature, which any change to the file would break. */
export async function hasDigitalSignature(bytes: Uint8Array): Promise<boolean> {
  const { lib, doc } = await load(bytes)
  const form = doc.catalog.lookup(lib.PDFName.of('AcroForm'))
  const flags = form instanceof lib.PDFDict ? form.lookup(lib.PDFName.of('SigFlags')) : undefined
  return flags instanceof lib.PDFNumber && (flags.asNumber() & 1) === 1
}

/** The request inside a file, or null when it holds none. */
export async function readRequest(bytes: Uint8Array): Promise<SignRequest | null> {
  const { lib, doc } = await load(bytes)
  return stored(lib, doc)
}

function stored(lib: PdfLib, doc: PDFDocument): SignRequest | null {
  const stream = doc.catalog.lookup(lib.PDFName.of(KEY))
  if (!(stream instanceof lib.PDFRawStream)) return null
  let request: SignRequest | null
  try {
    request = readRequestData(JSON.parse(new TextDecoder().decode(lib.decodePDFRawStream(stream).decode())))
  } catch {
    return null
  }
  if (request && doc.getPageCount() !== lastPage(request) + 1) throw new SignRequestError('pages-changed')
  return request
}

const lastPage = ({ rows }: SignRequest) => Math.max(...rows.map((row) => row.page))

function store(lib: PdfLib, doc: PDFDocument, request: SignRequest): void {
  const stream = doc.context.flateStream(new Uint8Array(new TextEncoder().encode(JSON.stringify(request))))
  const key = lib.PDFName.of(KEY)
  const old = doc.catalog.get(key)
  if (old instanceof lib.PDFRef) doc.context.assign(old, stream)
  else doc.catalog.set(key, doc.context.register(stream))
}

// ---------------------------------------------------------------- a page the way a reader shows it

type View = { width: number; height: number; matrix: [number, number, number, number, number, number] }

/** The page as shown, and the matrix from there (points from its bottom left) to the page's own space. */
export function viewOf(page: PDFPage): View {
  const { x, y, width, height } = page.getCropBox()
  switch (((page.getRotation().angle % 360) + 360) % 360) {
    case 90:
      return { width: height, height: width, matrix: [0, 1, -1, 0, x + width, y] }
    case 180:
      return { width, height, matrix: [-1, 0, 0, -1, x + width, y + height] }
    case 270:
      return { width: height, height: width, matrix: [0, -1, 1, 0, x, y + height] }
    default:
      return { width, height, matrix: [1, 0, 0, 1, x, y] }
  }
}

type Rect = { x: number; y: number; w: number; h: number }

export const inView = (place: Pick<Place, 'x' | 'y' | 'w' | 'h'>, view: View): Rect => ({
  x: place.x * view.width,
  y: (1 - place.y - place.h) * view.height,
  w: place.w * view.width,
  h: place.h * view.height,
})

/** Runs what is drawn inside in the page's shown direction, whichever way the page is stored. */
function upright(lib: PdfLib, page: PDFPage, view: View, draw: () => void): void {
  page.pushOperators(lib.pushGraphicsState(), lib.concatTransformationMatrix(...view.matrix))
  draw()
  page.pushOperators(lib.popGraphicsState())
}

/** Text as large as the box allows, up to `most`. */
function sizeFor(font: PDFFont, text: string, box: { w: number; h: number }, most: number): number {
  const wide = font.widthOfTextAtSize(text, 10) / 10
  return Math.max(3, Math.min(most, box.h * 0.68, wide ? (box.w - 6) / wide : most))
}

// ---------------------------------------------------------------- the boxes, before they are signed

const boxName = (person: number) => `bitkit-sign-${person}`

function addBox(
  lib: PdfLib,
  doc: PDFDocument,
  page: PDFPage,
  rect: Rect,
  person: number,
  label: string,
  font: PDFFont,
) {
  const view = viewOf(page)
  const colour = lib.rgb(...hex(PERSON_COLOURS[person % PERSON_COLOURS.length]))
  const size = sizeFor(font, label, rect, 10)
  const operators: PDFOperator[] = [
    ...lib.drawRectangle({
      x: 0.5,
      y: 0.5,
      width: rect.w - 1,
      height: rect.h - 1,
      borderWidth: 1,
      borderColor: colour,
      color: lib.rgb(1, 0.98, 0.86),
      rotate: lib.degrees(0),
      xSkew: lib.degrees(0),
      ySkew: lib.degrees(0),
    }),
    ...lib.drawLinesOfText([font.encodeText(label)], {
      x: 4,
      y: (rect.h - size * 0.7) / 2,
      size,
      font: 'F',
      lineHeight: size,
      color: colour,
      rotate: lib.degrees(0),
      xSkew: lib.degrees(0),
      ySkew: lib.degrees(0),
    }),
  ]
  const [a, b, c, d, e, f] = view.matrix
  const look = doc.context.formXObject(operators, {
    BBox: [0, 0, rect.w, rect.h],
    Matrix: [a, b, c, d, 0, 0],
    Resources: { Font: { F: font.ref } },
  })
  const corner = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f]
  const [x1, y1] = corner(rect.x, rect.y)
  const [x2, y2] = corner(rect.x + rect.w, rect.y + rect.h)
  const box = doc.context.obj({
    Type: 'Annot',
    Subtype: 'Square',
    Rect: [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)],
    NM: lib.PDFString.of(boxName(person)),
    Contents: lib.PDFHexString.fromText(label),
    // Printed too, and not to be moved.
    F: 4 | 64 | 128,
    AP: { N: doc.context.register(look) },
  })
  page.node.addAnnot(doc.context.register(box))
}

/** Takes one person's boxes off every page. */
function dropBoxes(lib: PdfLib, doc: PDFDocument, person: number): void {
  const name = boxName(person)
  for (const page of doc.getPages()) {
    const list = page.node.Annots()
    if (!list) continue
    for (let i = list.size() - 1; i >= 0; i -= 1) {
      const ref = list.get(i)
      const note = doc.context.lookup(ref)
      if (!(note instanceof lib.PDFDict)) continue
      const label = note.lookup(lib.PDFName.of('NM'))
      if (!(label instanceof lib.PDFString || label instanceof lib.PDFHexString) || label.decodeText() !== name)
        continue
      const looks = note.lookup(lib.PDFName.of('AP'))
      const look = looks instanceof lib.PDFDict ? looks.get(lib.PDFName.of('N')) : undefined
      if (look instanceof lib.PDFRef) doc.context.delete(look)
      list.remove(i)
      if (ref instanceof lib.PDFRef) doc.context.delete(ref)
    }
  }
}

// ---------------------------------------------------------------- the record page

const PAPER: [number, number] = [595.28, 841.89]
const MARGIN = 50
const ROW = 74
/** Kept free at the foot of the last page for the note about what this is worth. */
const FOOT = 84

type Fonts = { plain: PDFFont; bold: PDFFont }

function drawRecord(lib: PdfLib, doc: PDFDocument, request: Omit<SignRequest, 'rows'>, { plain, bold }: Fonts) {
  const say = words(request.language)
  const ink = lib.rgb(0.08, 0.1, 0.1)
  const soft = lib.rgb(0.36, 0.4, 0.4)
  const width = PAPER[0] - MARGIN * 2
  let page = doc.addPage(PAPER)
  let y = PAPER[1] - MARGIN
  const room = (needed: number) => {
    if (y - needed >= MARGIN) return
    page = doc.addPage(PAPER)
    y = PAPER[1] - MARGIN
  }
  const write = (text: string, size: number, font: PDFFont, color = ink) => {
    for (const line of wrapToWidth(font, text, size, width)) {
      room(size * 1.5)
      y -= size * 1.45
      page.drawText(line, { x: MARGIN, y, size, font, color })
    }
  }
  const fact = (label: string, value: string) => {
    if (!value.trim()) return
    y -= 8
    write(label, 9, plain, soft)
    write(value, 11, plain)
  }

  write(say.heading, 20, bold)
  fact(say.document, request.title)
  fact(say.from, request.from)
  fact(say.message, request.message)
  fact(say.fingerprint, request.fingerprint)
  y -= 8
  write(say.how, 10, plain, soft)
  room(18)
  y -= 16
  const link = lib.rgb(0.07, 0.31, 0.64)
  const address = addressFor(request.language)
  page.drawText(address, { x: MARGIN, y, size: 10, font: plain, color: link })
  page.node.addAnnot(
    doc.context.register(
      doc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [MARGIN, y - 4, MARGIN + plain.widthOfTextAtSize(address, 10), y + 12],
        Border: [0, 0, 0],
        A: { Type: 'Action', S: 'URI', URI: lib.PDFString.of(address) },
      }),
    ),
  )
  y -= 14

  const rows = request.people.map((name, person) => {
    room(ROW + (person === request.people.length - 1 ? FOOT : 0))
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: MARGIN + width, y },
      thickness: 0.7,
      color: lib.rgb(0.8, 0.82, 0.8),
    })
    const row = { page: doc.getPageCount() - 1, y: y - ROW }
    page.drawText(name, {
      x: MARGIN,
      y: y - 20,
      size: Math.min(12, sizeFor(bold, name, { w: 300, h: 100 }, 12)),
      font: bold,
      color: lib.rgb(...hex(PERSON_COLOURS[person % PERSON_COLOURS.length])),
    })
    addBox(lib, doc, page, { x: MARGIN, y: y - 52, w: 200, h: 22 }, person, say.waiting, plain)
    y -= ROW
    return row
  })
  page.drawLine({
    start: { x: MARGIN, y },
    end: { x: MARGIN + width, y },
    thickness: 0.7,
    color: lib.rgb(0.8, 0.82, 0.8),
  })
  y -= 8
  write(say.limits, 9, plain, soft)
  return rows
}

// ---------------------------------------------------------------- the two jobs

export const fingerprintOf = (bytes: Uint8Array): Promise<string> =>
  digestHex(bytes as Uint8Array<ArrayBuffer>, 'SHA-256')

/** The sender's file with the boxes, the record page and the request in it. */
export async function makeRequest(bytes: Uint8Array, draft: RequestDraft): Promise<Uint8Array> {
  const { lib, doc } = await load(bytes)
  const say = words(draft.language)
  const people = draft.people.map((name) => name.trim())
  const request: Omit<SignRequest, 'rows'> = {
    title: draft.title.trim(),
    from: draft.from.trim(),
    message: draft.message.trim(),
    language: draft.language,
    pages: doc.getPageCount(),
    fingerprint: await fingerprintOf(bytes),
    people,
    places: draft.places,
    signed: people.map(() => null),
  }
  const label = ({ kind, person }: Place) => `${say.kind[kind]}: ${people[person]}`
  const fonts: Fonts = {
    plain: await embedTextFont(doc, [
      request.title,
      request.from,
      request.message,
      ...draft.places.map(label),
      say.document,
      say.from,
      say.message,
      say.fingerprint,
      say.how,
      say.waiting,
      say.limits,
    ]),
    bold: await embedTextFont(doc, [say.heading, ...people], { bold: true }),
  }
  for (const place of draft.places) {
    const page = doc.getPage(place.page)
    addBox(lib, doc, page, inView(place, viewOf(page)), place.person, label(place), fonts.plain)
  }
  store(lib, doc, { ...request, rows: drawRecord(lib, doc, request, fonts) })
  return doc.save()
}

export type Signer = {
  person: number
  /** As typed by the signer, which may be fuller than what the sender wrote. */
  name: string
  /** A PNG of the ink with nothing behind it. */
  picture: string
}

/** The file with one person's signature in their boxes and in the record. */
export async function addSignature(
  bytes: Uint8Array,
  { person, name, picture }: Signer,
  now: Date,
): Promise<{ bytes: Uint8Array; request: SignRequest }> {
  const { lib, doc } = await load(bytes)
  const request = stored(lib, doc)
  if (!request) throw new SignRequestError('not-pdf')
  if (request.signed.every(Boolean)) throw new SignRequestError('finished')
  if (request.signed[person]) throw new SignRequestError('already-signed')

  const say = words(request.language)
  const at = deviceTime(now)
  const typed = name.trim()
  const day = dateStamp(at.slice(0, 10), 'long', request.language)
  const lines = [say.signedAs(typed), say.clock(showTime(at))]
  const font = await embedTextFont(doc, [typed, day, ...lines])
  const image = await doc.embedPng(picture)
  const ink = lib.rgb(0.06, 0.13, 0.12)

  /** As large as fits, standing on the bottom of the box. */
  const drawInk = (page: PDFPage, { x, y, w, h }: Rect) => {
    const scale = Math.min(w / image.width, h / image.height)
    page.drawImage(image, { x, y, width: image.width * scale, height: image.height * scale })
  }

  dropBoxes(lib, doc, person)
  const { sealContent } = await import('./pdfObjects')
  for (const place of request.places) {
    if (place.person !== person) continue
    const page = doc.getPage(place.page)
    const view = viewOf(page)
    const box = inView(place, view)
    sealContent(page)
    upright(lib, page, view, () => {
      if (place.kind === 'signature') return drawInk(page, box)
      const text = place.kind === 'name' ? typed : day
      const size = sizeFor(font, text, box, 13)
      page.drawText(text, { x: box.x + 3, y: box.y + (box.h - size * 0.7) / 2, size, font, color: ink })
    })
  }

  const row = request.rows[person]
  const page = doc.getPage(row.page)
  lines.forEach((text, index) => {
    const size = sizeFor(font, text, { w: 330, h: 100 }, 10)
    page.drawText(text, { x: MARGIN, y: row.y + ROW - 38 - index * 15, size, font, color: ink })
  })
  drawInk(page, { x: PAPER[0] - MARGIN - 150, y: row.y + 10, w: 150, h: ROW - 20 })

  const next: SignRequest = {
    ...request,
    signed: request.signed.map((mark, index) => (index === person ? { name: typed, at } : mark)),
  }
  store(lib, doc, next)
  return { bytes: await doc.save(), request: next }
}
