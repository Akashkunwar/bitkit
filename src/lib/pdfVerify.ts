/**
 * Checks the digital signatures of a PDF: whether the signed part is as it was,
 * whether the signature belongs to the certificate, and what was added later.
 * Whether the person can be trusted is not something a file can prove.
 */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFRawStream,
  PDFRef,
  PDFStream,
  decodePDFRawStream,
  type PDFObject,
  type PDFPage,
} from '@cantoo/pdf-lib'
import { chainOf, type Certificate, type HashName } from './certs/certificate'
import { readEnvelope } from './certs/cms'
import { N, annotationsOf, arrayAt, nameAt, numbersAt, textAt } from './pdfObjects'
import { signatureFields } from './pdfSign'
import { mendUnlockedText } from './pdfStrings'

export type LaterChange =
  /** Nothing was added after this signature. */
  | { kind: 'none' }
  /** Something was added, such as another signature, and the pages are the same. */
  | { kind: 'harmless' }
  /** Pages, comments or answers differ from what was signed. `pages` counts from 1. */
  | { kind: 'changed'; pages: number[] }

export type SignatureResult = {
  name: string
  /** `intact` and `broken` are certain. `unknown` means the kind of signature cannot be checked here. */
  state: 'intact' | 'broken' | 'unknown'
  /** A time stamp for the whole file, not the signature of a person. */
  isStamp: boolean
  signer: Certificate | null
  chain: Certificate[]
  time: Date | null
  stamped: { time: Date; by: string } | null
  hash: HashName | null
  /** The certificate was not valid yet, or not any more, when it was signed. */
  outOfDate: boolean
  reason: string
  place: string
  /** On which page the box is, counted from 1. Null for an invisible signature. */
  page: number | null
  later: LaterChange
}

const KNOWN = new Set(['adbe.pkcs7.detached', 'ETSI.CAdES.detached', 'adbe.pkcs7.sha1', 'ETSI.RFC3161'])

const sameRef = (a: PDFObject | undefined, b: PDFObject) => a === b

/** Everything that decides how a page looks, as text to compare. References are followed, numbers of objects are not compared. */
function pictureOf(doc: PDFDocument, value: PDFObject | undefined, skip: ReadonlySet<PDFObject>): string {
  const { context } = doc
  const seen = new Set<PDFObject>()
  const out: string[] = []
  const write = (item: PDFObject | undefined) => {
    const object = item instanceof PDFRef ? context.lookup(item) : item
    if (!object || (item && skip.has(item)) || skip.has(object)) return
    if (object instanceof PDFDict || object instanceof PDFArray || object instanceof PDFStream) {
      if (seen.has(object)) return
      seen.add(object)
    }
    if (object instanceof PDFArray) {
      out.push('[')
      object.asArray().forEach(write)
      out.push(']')
    } else if (object instanceof PDFDict) dict(object)
    else if (object instanceof PDFStream) {
      dict(object.dict)
      out.push(sumOf(object))
    } else out.push(object.toString())
  }
  const dict = (object: PDFDict) => {
    const entries = object.entries().map(([key, entry]) => [key.asString(), entry] as const)
    for (const [key, entry] of entries.sort(([a], [b]) => (a < b ? -1 : 1))) {
      if (
        ['/Parent', '/P', '/Popup', '/StructParent', '/StructParents', '/Length', '/Filter', '/DecodeParms'].includes(
          key,
        )
      )
        continue
      out.push(key)
      write(entry)
    }
  }
  write(value)
  return out.join(' ')
}

/** A short number for the bytes of a stream. Both sides come from one file, so nobody gains from a clash. */
function sumOf(stream: PDFStream): string {
  let bytes: Uint8Array
  try {
    bytes = stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : stream.getContents()
  } catch {
    bytes = stream instanceof PDFRawStream ? stream.contents : new Uint8Array()
  }
  let [a, b] = [0x811c9dc5, 0x1000193]
  for (const byte of bytes) {
    a = Math.imul(a ^ byte, 0x1000193)
    b = Math.imul(b ^ byte, 0x5bd1e995) + a
  }
  return `${bytes.length}:${a >>> 0}:${b >>> 0}`
}

/** Compares the file as it was signed with the file as it is. */
async function changedSince(signed: Uint8Array, now: PDFDocument, password?: string): Promise<LaterChange> {
  const then = await open(signed, password)
  /** Boxes of signatures may come later. What they look like is not part of the comparison. */
  const boxes = (doc: PDFDocument) => {
    const skip = new Set<PDFObject>()
    for (const { ref, dict } of signatureFields(doc)) {
      skip.add(ref).add(dict)
      for (const kid of arrayAt(doc.context, dict.get(N('Kids')))?.asArray() ?? []) skip.add(kid)
    }
    return skip
  }
  const [skipThen, skipNow] = [boxes(then), boxes(now)]
  const [before, after] = [then.getPages(), now.getPages()]
  const pages: number[] = []
  for (let i = 0; i < Math.max(before.length, after.length); i += 1) {
    const [one, two] = [before[i], after[i]]
    if (!one || !two || pictureOf(then, one.node, skipThen) !== pictureOf(now, two.node, skipNow)) pages.push(i + 1)
  }
  return pages.length ? { kind: 'changed', pages } : { kind: 'harmless' }
}

const open = (bytes: Uint8Array, password?: string) => {
  if (password === undefined) return PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
  mendUnlockedText()
  return PDFDocument.load(bytes, { password, updateMetadata: false })
}

/**
 * `bytes` must be the file as it came, also when it has a password: taking the
 * password off first would change what was signed.
 */
export async function checkSignatures(bytes: Uint8Array, password?: string): Promise<SignatureResult[]> {
  const doc = await open(bytes, password)
  const { context } = doc
  const results: SignatureResult[] = []
  // Changes made by hand can leave a file without readable pages. The signature still has something to say about it.
  let pages: PDFPage[] = []
  try {
    pages = doc.getPages()
  } catch {
    // Shown without the number of its page.
  }
  for (const field of signatureFields(doc)) {
    const { value, name } = field
    if (!value) continue
    const kind = nameAt(context, value.get(N('SubFilter'))) ?? ''
    const range = numbersAt(context, value.get(N('ByteRange'))) ?? []
    const page = pages.findIndex((one) => {
      const marks = one.node.Annots()?.asArray() ?? []
      const kids = arrayAt(context, field.dict.get(N('Kids')))?.asArray() ?? []
      return marks.some((mark) => sameRef(field.ref, mark) || kids.includes(mark))
    })
    const mark = page >= 0 ? annotationsOf(pages[page]).find((one) => one === field.dict) : undefined
    const box = numbersAt(context, mark?.get(N('Rect'))) ?? []
    const visible = !mark || (box.length === 4 && box[0] !== box[2] && box[1] !== box[3])
    const result: SignatureResult = {
      name,
      state: 'unknown',
      isStamp: kind === 'ETSI.RFC3161',
      signer: null,
      chain: [],
      time: dateOf(textAt(context, value.get(N('M')))),
      stamped: null,
      hash: null,
      outOfDate: false,
      reason: textAt(context, value.get(N('Reason'))) ?? '',
      place: textAt(context, value.get(N('Location'))) ?? '',
      page: page >= 0 && visible ? page + 1 : null,
      later: { kind: 'none' },
    }
    results.push(result)
    const [first, length, second, rest] = range
    const end = second + rest
    // The gap must hold the signature and nothing else, or text could hide in it.
    const gap = new TextDecoder('latin1').decode(bytes.subarray(first + length, second))
    const sound =
      range.length === 4 &&
      first === 0 &&
      length > 0 &&
      second > length &&
      rest >= 0 &&
      end <= bytes.length &&
      /^<[0-9a-fA-F\s]*>$/.test(gap)
    if (!sound) {
      result.state = 'broken'
      continue
    }
    if (!KNOWN.has(kind)) continue
    // Taken from the file itself. In a locked file it is the one text that is not scrambled.
    const digits = gap.replace(/[^0-9a-f]/gi, '')
    const stored = Uint8Array.from(digits.match(/../g) ?? [], (pair) => parseInt(pair, 16))
    const content = new Uint8Array(length + rest)
    content.set(bytes.subarray(0, length))
    content.set(bytes.subarray(second, end), length)
    try {
      const envelope = await readEnvelope(stored, content)
      result.signer = envelope.signer
      result.time = envelope.time ?? result.time
      result.stamped = envelope.stamped
      result.hash = envelope.hash
      if (envelope.signer) result.chain = await chainOf(envelope.signer, envelope.certificates)
      result.state =
        !envelope.contentFits && envelope.hash
          ? 'broken'
          : envelope.signatureFits === null
            ? 'unknown'
            : envelope.signatureFits
              ? 'intact'
              : 'broken'
    } catch {
      result.state = 'broken'
      continue
    }
    const moment = result.stamped?.time ?? result.time
    const { signer } = result
    if (signer && moment) result.outOfDate = moment < signer.begins || moment > signer.ends
    const more = new TextDecoder('latin1').decode(bytes.subarray(end)).trim()
    if (more)
      result.later = await changedSince(bytes.slice(0, end), doc, password).catch((): LaterChange => ({
        kind: 'changed',
        pages: [],
      }))
  }
  return results
}

function dateOf(text: string | null | undefined): Date | null {
  const match = /^D:(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?(?:([+-])(\d{2})'?(\d{2})?)?/.exec(text ?? '')
  if (!match) return null
  const [, year, month, day, hour = '00', minute = '00', second = '00', sign, ahead, more = '00'] = match
  const time = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}${sign ? `${sign}${ahead}:${more}` : 'Z'}`)
  return Number.isNaN(time.getTime()) ? null : time
}
