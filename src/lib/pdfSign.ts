/**
 * Signs a PDF with a certificate. The signature is added behind the end of the
 * file and the rest stays as it is, byte for byte, so that signatures made
 * before stay valid.
 */
import {
  type PDFDict,
  PDFDocument,
  PDFHexString,
  PDFNumber,
  PDFRef,
  PDFString,
  drawText as textOperators,
  drawRectangle,
  rgb,
  degrees,
  type PDFContext,
  type PDFObject,
} from '@cantoo/pdf-lib'
import { makeEnvelope } from './certs/cms'
import type { SigningKey } from './certs/keyFile'
import { embedTextFont, wrapToWidth } from './pdfFonts'
import { N, arrayAt, dictAt, nameAt, numberAt, numbersAt, saveClean, textAt } from './pdfObjects'
import { inView, viewOf } from './signRequest'
import { deviceTime, showTime } from './signPlaces'

export type SignWhere =
  | { kind: 'hidden' }
  /** Shares of the page as a reader shows it, from the top left. `page` counts from 0. */
  | { kind: 'box'; page: number; x: number; y: number; w: number; h: number }
  /** An empty signature field that the file already has. */
  | { kind: 'field'; name: string }

export type SignWords = {
  /** "Digitally signed by", "Date", "Reason" and "Place" in the language of the box. */
  signedBy: string
  date: string
  reason: string
  place: string
}

export type SignRequestOptions = {
  key: SigningKey
  where: SignWhere
  reason?: string
  place?: string
  contact?: string
  words: SignWords
  now?: Date
}

export type SignatureField = { ref: PDFRef; dict: PDFDict; name: string; value: PDFDict | null }

/** Every signature field, signed or not. */
export function signatureFields(doc: PDFDocument): SignatureField[] {
  const { context, catalog } = doc
  const out: SignatureField[] = []
  const seen = new Set<PDFDict>()
  const walk = (value: PDFObject, prefix: string, given: string | null) => {
    const dict = dictAt(context, value)
    if (!dict || !(value instanceof PDFRef) || seen.has(dict)) return
    seen.add(dict)
    const own = textAt(context, dict.get(N('T')))
    const name = own === null || own === undefined ? prefix : prefix ? `${prefix}.${own}` : own
    const kind = nameAt(context, dict.get(N('FT'))) ?? given
    const kids = arrayAt(context, dict.get(N('Kids')))?.asArray() ?? []
    const fields = kids.filter((kid) => dictAt(context, kid)?.has(N('T')))
    for (const kid of fields) walk(kid, name, kind)
    if (!fields.length && kind === 'Sig') out.push({ ref: value, dict, name, value: dictAt(context, dict.get(N('V'))) })
  }
  const form = dictAt(context, catalog.get(N('AcroForm')))
  for (const field of arrayAt(context, form?.get(N('Fields')))?.asArray() ?? []) walk(field, '', null)
  return out
}

/** The box of a field on its page: the field itself, or its only child. */
function widgetOf(context: PDFContext, { ref, dict }: SignatureField): { ref: PDFRef; dict: PDFDict } {
  const kid = arrayAt(context, dict.get(N('Kids')))?.get(0)
  const below = dictAt(context, kid)
  return below && kid instanceof PDFRef ? { ref: kid, dict: below } : { ref, dict }
}

export type SignLook = {
  pages: number
  /** Signatures already in the file. */
  signed: number
  /** The first signer closed the file, so any change breaks that signature. */
  closed: boolean
  /** Names of empty signature fields. */
  fields: string[]
}

function isClosed(doc: PDFDocument): boolean {
  const { context } = doc
  return signatureFields(doc).some(({ value }) =>
    (arrayAt(context, value?.get(N('Reference')))?.asArray() ?? []).some((entry) => {
      const rule = dictAt(context, entry)
      if (nameAt(context, rule?.get(N('TransformMethod'))) !== 'DocMDP') return false
      return numberAt(context, dictAt(context, rule?.get(N('TransformParams')))?.get(N('P'))) === 1
    }),
  )
}

const open = (bytes: Uint8Array) => PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })

export async function lookBeforeSigning(bytes: Uint8Array): Promise<SignLook> {
  const doc = await open(bytes)
  const all = signatureFields(doc)
  return {
    pages: doc.getPageCount(),
    signed: all.filter(({ value }) => value).length,
    closed: isClosed(doc),
    fields: all.filter(({ value }) => !value).map(({ name }) => name),
  }
}

// ---------------------------------------------------------------- how the box looks

type Look = { name: string; lines: string[] }

/** The name on the left and the details on the right, or one under the other in a narrow box. */
async function drawLook(doc: PDFDocument, { name, lines }: Look, width: number, height: number, turn: number[]) {
  const { context } = doc
  const font = await embedTextFont(doc, [name, ...lines])
  const pad = Math.min(6, height * 0.1)
  const wide = width > height * 2.2
  const sides = wide
    ? [
        { text: [name], x: pad, w: width * 0.42 - pad * 1.5, y: 0, h: height, largest: 22 },
        { text: lines, x: width * 0.42 + pad * 0.5, w: width * 0.58 - pad * 1.5, y: 0, h: height, largest: 9 },
      ]
    : [
        { text: [name], x: pad, w: width - pad * 2, y: height * 0.6, h: height * 0.4, largest: 18 },
        { text: lines, x: pad, w: width - pad * 2, y: 0, h: height * 0.6, largest: 9 },
      ]
  const operators = drawRectangle({
    x: 0.5,
    y: 0.5,
    width: width - 1,
    height: height - 1,
    borderWidth: 0.75,
    borderColor: rgb(0.35, 0.42, 0.4),
    color: undefined,
    rotate: degrees(0),
    xSkew: degrees(0),
    ySkew: degrees(0),
  })
  for (const { text, x, w, y, h, largest } of sides) {
    let size = largest
    let rows: string[] = []
    // Smaller and smaller until it fits both ways. A word is cut only when nothing else helps.
    for (; size >= 2.5; size -= 0.5) {
      const at = size
      rows = text.flatMap((line) => wrapToWidth(font, line, at, w))
      const fits = rows.length * size * 1.25 <= h - pad * 2
      const whole = text.every((line) => line.split(/\s+/).every((word) => font.widthOfTextAtSize(word, at) <= w))
      if (fits && (whole || size < 5)) break
    }
    const top = y + (h + rows.length * size * 1.25) / 2
    rows.forEach((row, i) => {
      operators.push(
        ...textOperators(font.encodeText(row), {
          x,
          y: top - (i + 1) * size * 1.25 + size * 0.3,
          size,
          font: 'F1',
          color: rgb(0.06, 0.13, 0.12),
          rotate: degrees(0),
          xSkew: degrees(0),
          ySkew: degrees(0),
        }),
      )
    })
  }
  const stream = context.formXObject(operators, {
    BBox: context.obj([0, 0, width, height]),
    Matrix: context.obj([...turn.slice(0, 4), 0, 0]),
    Resources: context.obj({ Font: { F1: font.ref } }),
  })
  return context.register(stream)
}

// ---------------------------------------------------------------- adding to the end of the file

const ascii = (text: string) => Uint8Array.from(text, (sign) => sign.charCodeAt(0) & 255)

type Ending = { at: number; stream: boolean }

/** Where the index of the file is, and which of the two kinds. Null when it is damaged. */
function endingOf(bytes: Uint8Array): Ending | null {
  const tail = new TextDecoder('latin1').decode(bytes.subarray(-2048))
  const match = /startxref\s+(\d+)\s*%%EOF\s*$/.exec(tail)
  if (!match) return null
  const at = Number(match[1])
  const there = new TextDecoder('latin1').decode(bytes.subarray(at, at + 30))
  if (/^\s*xref/.test(there)) return { at, stream: false }
  return /^\s*\d+\s+\d+\s+obj/.test(there) ? { at, stream: true } : null
}

function objectBytes(ref: PDFRef, object: PDFObject): Uint8Array {
  const body = new Uint8Array(object.sizeInBytes())
  object.copyBytesInto(body, 0)
  return join([ascii(`${ref.objectNumber} ${ref.generationNumber} obj\n`), body, ascii('\nendobj\n')])
}

function join(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

/** The file with changed and new objects behind its end. The new index is of the same kind as the old one. */
function append(original: Uint8Array, { at: before, stream }: Ending, context: PDFContext, refs: PDFRef[]) {
  const parts: Uint8Array[] = [original, ascii('\n')]
  let at = original.length + 1
  const places = new Map<number, { at: number; generation: number }>()
  for (const ref of refs) {
    const bytes = objectBytes(ref, context.lookup(ref)!)
    places.set(ref.objectNumber, { at, generation: ref.generationNumber })
    parts.push(bytes)
    at += bytes.length
  }
  const index = at
  let largest = context.largestObjectNumber
  if (stream) {
    largest += 1
    places.set(largest, { at: index, generation: 0 })
  }
  const numbers = [...places.keys()].sort((a, b) => a - b)
  const runs: number[][] = []
  for (const number of numbers) {
    const run = runs[runs.length - 1]
    if (run && run[run.length - 1] === number - 1) run.push(number)
    else runs.push([number])
  }
  const { Root, Info, ID } = context.trailerInfo
  const first = arrayAt(context, ID)?.get(0) ?? PDFHexString.fromBytes(crypto.getRandomValues(new Uint8Array(16)))
  const trailer = {
    Size: largest + 1,
    Root: Root!,
    ...(Info ? { Info } : {}),
    ID: [first, PDFHexString.fromBytes(crypto.getRandomValues(new Uint8Array(16)))],
    Prev: before,
  }
  if (stream) {
    const rows = numbers.flatMap((number) => {
      const place = places.get(number)!
      const bytes = [24, 16, 8, 0].map((shift) => (place.at >>> shift) & 255)
      return [1, ...bytes, place.generation >> 8, place.generation & 255]
    })
    const xref = context.stream(Uint8Array.from(rows), {
      Type: 'XRef',
      W: [1, 4, 2],
      Index: runs.flatMap((run) => [run[0], run.length]),
      ...trailer,
    })
    parts.push(objectBytes(PDFRef.of(largest), xref))
  } else {
    const lines = runs.flatMap((run) => [
      `${run[0]} ${run.length}\n`,
      ...run.map((number) => {
        const place = places.get(number)!
        return `${String(place.at).padStart(10, '0')} ${String(place.generation).padStart(5, '0')} n \n`
      }),
    ])
    parts.push(ascii(`xref\n${lines.join('')}trailer\n${context.obj(trailer).toString()}\n`))
  }
  parts.push(ascii(`startxref\n${index}\n%%EOF\n`))
  return join(parts)
}

const BLANK = '/ByteRange [ 0 1111111111 2222222222 3333333333 ]'

function find(bytes: Uint8Array, text: string, from: number): number {
  const wanted = ascii(text)
  outer: for (let at = from; at <= bytes.length - wanted.length; at += 1) {
    for (let i = 0; i < wanted.length; i += 1) if (bytes[at + i] !== wanted[i]) continue outer
    return at
  }
  return -1
}

export async function signPdf(source: Uint8Array, options: SignRequestOptions): Promise<Uint8Array<ArrayBuffer>> {
  const { key, where, words, now = new Date() } = options
  const clean = (text: string | undefined) => text?.replace(/\s+/g, ' ').trim() ?? ''
  let original = source
  let ending = endingOf(source)
  if (!ending) {
    // A damaged index cannot be continued. The file is written anew, which only matters if somebody signed before.
    original = await saveClean(await open(source), { useObjectStreams: false })
    ending = endingOf(original)!
  }
  const doc = await open(original)
  const { context, catalog } = doc
  const known = context.largestObjectNumber
  const touched = new Set<PDFRef>()

  const { name: owner } = key.certificate.owner
  const [reason, place, contact] = [clean(options.reason), clean(options.place), clean(options.contact)]
  const text = (value: string) => PDFHexString.fromText(value)
  const size = key.chain.reduce((sum, { bytes }) => sum + bytes.length, 0) + 3072
  const value = context.obj({
    Type: 'Sig',
    Filter: 'Adobe.PPKLite',
    SubFilter: 'adbe.pkcs7.detached',
    ByteRange: [0, 1111111111, 2222222222, 3333333333],
    Contents: PDFHexString.of('0'.repeat(size * 2)),
    M: PDFString.fromDate(now),
    Name: text(owner),
    ...(reason ? { Reason: text(reason) } : {}),
    ...(place ? { Location: text(place) } : {}),
    ...(contact ? { ContactInfo: text(contact) } : {}),
  })
  const valueRef = context.register(value)

  const lines = [
    words.signedBy,
    owner,
    `${words.date}: ${showTime(deviceTime(now))}`,
    ...(reason ? [`${words.reason}: ${reason}`] : []),
    ...(place ? [`${words.place}: ${place}`] : []),
  ]
  const look = { name: owner, lines }
  const existing = signatureFields(doc)
  const chosen = where.kind === 'field' ? existing.find(({ name, value: v }) => name === where.name && !v) : undefined
  if (where.kind === 'field' && !chosen) throw new Error('The signature field is gone.')

  if (chosen) {
    const box = widgetOf(context, chosen)
    chosen.dict.set(N('V'), valueRef)
    touched.add(chosen.ref).add(box.ref)
    const rect = numbersAt(context, box.dict.get(N('Rect'))) ?? []
    const [w, h] = [Math.abs((rect[2] ?? 0) - (rect[0] ?? 0)), Math.abs((rect[3] ?? 0) - (rect[1] ?? 0))]
    if (w > 1 && h > 1) {
      const page = doc.getPages().find(({ node }) => node.Annots()?.asArray().includes(box.ref))
      const turn = page ? viewOf(page).matrix : [1, 0, 0, 1, 0, 0]
      const [across, up] = turn[0] ? [w, h] : [h, w]
      box.dict.set(N('AP'), context.obj({ N: await drawLook(doc, look, across, up, turn) }))
    }
    box.dict.set(N('F'), PDFNumber.of(132))
  } else {
    const page = doc.getPage(where.kind === 'box' ? where.page : 0)
    const names = new Set(existing.map(({ name }) => name))
    let number = existing.length + 1
    while (names.has(`Signature${number}`)) number += 1
    let rect = [0, 0, 0, 0]
    let normal: PDFRef | null = null
    if (where.kind === 'box') {
      const view = viewOf(page)
      const box = inView(where, view)
      const [a, b, c, d, e, f] = view.matrix
      const corner = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f]
      const [one, two] = [corner(box.x, box.y), corner(box.x + box.w, box.y + box.h)]
      rect = [Math.min(one[0], two[0]), Math.min(one[1], two[1]), Math.max(one[0], two[0]), Math.max(one[1], two[1])]
      normal = await drawLook(doc, look, box.w, box.h, view.matrix)
    }
    const field = context.obj({
      Type: 'Annot',
      Subtype: 'Widget',
      FT: 'Sig',
      T: PDFString.of(`Signature${number}`),
      V: valueRef,
      Rect: rect,
      P: page.ref,
      // Print, and locked in place.
      F: 132,
      ...(normal ? { AP: { N: normal } } : {}),
    })
    const fieldRef = context.register(field)
    const marks = page.node.Annots()?.asArray() ?? []
    page.node.set(N('Annots'), context.obj([...marks, fieldRef]))
    touched.add(page.ref)

    const formRef = catalog.get(N('AcroForm'))
    let form = dictAt(context, formRef)
    if (form && formRef instanceof PDFRef) touched.add(formRef)
    else touched.add(context.trailerInfo.Root as PDFRef)
    if (!form) {
      form = context.obj({ Fields: [] })
      catalog.set(N('AcroForm'), form)
    }
    const fields = arrayAt(context, form.get(N('Fields')))?.asArray() ?? []
    form.set(N('Fields'), context.obj([...fields, fieldRef]))
  }
  const formRef = catalog.get(N('AcroForm'))
  dictAt(context, formRef)!.set(N('SigFlags'), PDFNumber.of(3))
  touched.add(formRef instanceof PDFRef ? formRef : (context.trailerInfo.Root as PDFRef))
  await doc.flush()

  const fresh = context.enumerateIndirectObjects().flatMap(([ref]) => (ref.objectNumber > known ? [ref] : []))
  const out = append(original, ending, context, [...touched, ...fresh])

  const range = find(out, BLANK, original.length)
  const contents = find(out, `/Contents <${'0'.repeat(64)}`, original.length) + '/Contents '.length
  const after = contents + size * 2 + 2
  if (range < 0 || out[contents] !== 0x3c || out[after - 1] !== 0x3e)
    throw new Error('The signature could not be placed.')
  out.set(ascii(`/ByteRange [0 ${contents} ${after} ${out.length - after}]`.padEnd(BLANK.length, ' ')), range)
  const envelope = await makeEnvelope(join([out.subarray(0, contents), out.subarray(after)]), key, now)
  if (envelope.length > size) throw new Error('The signature is larger than the room left for it.')
  out.set(ascii(Array.from(envelope, (byte) => byte.toString(16).padStart(2, '0')).join('')), contents + 1)
  return out
}
