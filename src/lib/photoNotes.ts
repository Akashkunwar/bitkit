import { latin1, textOf, viewOf } from './exifTiff'

/**
 * The words people and programs write into a photo: who made it, who owns it,
 * what it shows, where, and whether a computer drew it. They live in IPTC
 * fields, in XMP and in EXIF; the same few facts are read from all three.
 */
export type PhotoNotes = {
  creator?: string
  rights?: string
  credit?: string
  web?: string
  title?: string
  caption?: string
  keywords?: string
  people?: string
  /** A place in words, such as "Hawa Mahal, Jaipur, India". */
  place?: string
  /** The last part of the IPTC address that says how the picture was made, such as "trainedAlgorithmicMedia". */
  origin?: string
  /** What an image generator was told to draw. */
  prompt?: string
}

export type NoteKey = keyof PhotoNotes

/** Long enough for any real caption, short enough for one JPEG segment with all of them in it. */
const LONGEST = 6000

/** Adds what is new. The first source that names something is believed. */
export function addNotes(notes: PhotoNotes, more: PhotoNotes): void {
  for (const [key, value] of Object.entries(more) as [NoteKey, string | undefined][]) {
    const text = value?.replaceAll('\0', '').trim()
    if (text && !notes[key]) notes[key] = text.slice(0, LONGEST)
  }
}

const listed = (parts: (string | undefined)[], between = ', ') =>
  [...new Set(parts.map((part) => part?.trim()).filter(Boolean))].join(between)

/** The Photoshop blocks a JPEG keeps in its APP13 segment, by number. */
export function photoshopBlock(bytes: Uint8Array, wanted: number): Uint8Array | null {
  const view = viewOf(bytes)
  let i = latin1(bytes, 0, 13) === 'Photoshop 3.0' ? 14 : 0
  while (i + 12 <= bytes.length && latin1(bytes, i, 4) === '8BIM') {
    const id = view.getUint16(i + 4)
    // A name with its length in front, and then padding to an even place.
    const name = bytes[i + 6] + 1
    const at = i + 6 + name + (name % 2)
    if (at + 4 > bytes.length) return null
    const size = view.getUint32(at)
    const data = bytes.subarray(at + 4, at + 4 + size)
    if (id === wanted) return data
    i = at + 4 + size + (size % 2)
  }
  return null
}

export const IPTC_BLOCK = 0x0404

/** The IPTC fields as numbers and texts. */
function iptcFields(bytes: Uint8Array): Map<number, string[]> {
  const view = viewOf(bytes)
  const raw: { field: number; data: Uint8Array }[] = []
  let utf8 = false
  let i = 0
  while (i + 5 <= bytes.length && bytes[i] === 0x1c) {
    const [record, field] = [bytes[i + 1], bytes[i + 2]]
    let size = view.getUint16(i + 3)
    let at = i + 5
    if (size & 0x8000) {
      const wide = size & 0x7fff
      if (wide > 4 || at + wide > bytes.length) break
      size = 0
      for (let k = 0; k < wide; k += 1) size = size * 256 + bytes[at + k]
      at += wide
    }
    const data = bytes.subarray(at, at + size)
    if (record === 1 && field === 90) utf8 = latin1(data) === '\x1b%G'
    if (record === 2) raw.push({ field, data })
    i = at + size
  }
  const out = new Map<number, string[]>()
  for (const { field, data } of raw) {
    const text = utf8 ? new TextDecoder().decode(data) : textOf(data)
    out.set(field, [...(out.get(field) ?? []), text])
  }
  return out
}

export function notesFromIptc(bytes: Uint8Array): PhotoNotes {
  const fields = iptcFields(bytes)
  const one = (field: number) => fields.get(field)?.[0]
  return {
    creator: listed(fields.get(80) ?? []),
    rights: one(116),
    credit: listed([one(110), one(115)]),
    title: one(105) ?? one(5),
    caption: one(120),
    keywords: listed(fields.get(25) ?? []),
    place: listed([one(92), one(90), one(95), one(101)]),
  }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const plain = (xml: string) =>
  xml
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (whole, name: string) => {
      if (name[0] !== '#') return ENTITIES[name] ?? whole
      const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1))
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    })
    .trim()

/** Every value of one XMP property, written as an attribute, as an element or as a list. */
export function xmpValues(xmp: string, name: string): string[] {
  const out: string[] = []
  for (let from = 0; ;) {
    const at = xmp.indexOf(name, from)
    if (at < 0) return out
    from = at + name.length
    const before = xmp[at - 1]
    if (before === '<') {
      const open = xmp.indexOf('>', from)
      if (!/[\s>/]/.test(xmp[from]) || open < 0 || xmp[open - 1] === '/') continue
      const end = xmp.indexOf(`</${name}`, open)
      if (end < 0) continue
      const inside = xmp.slice(open + 1, end)
      from = end + name.length + 2
      // A text in several languages names one of them as the standard.
      const standard = /<rdf:li[^>]*xml:lang\s*=\s*["']x-default["'][^>]*>([^<]*)/.exec(inside)
      const items = [...inside.matchAll(/<rdf:li[^>]*>([^<]*)<\/rdf:li>/g)].map((m) => plain(m[1]))
      out.push(...(standard ? [plain(standard[1])] : items.length ? items : [plain(inside)]).filter(Boolean))
    } else if (/\s/.test(before ?? '')) {
      const value = /^\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(xmp.slice(from, from + LONGEST))
      if (value) out.push(plain(value[1] ?? value[2] ?? ''))
    }
  }
}

const endOf = (address: string | undefined) => address?.split('/').at(-1)

export function notesFromXmp(xmp: string): PhotoNotes {
  const one = (...names: string[]) => names.map((name) => xmpValues(xmp, name)[0]).find(Boolean)
  const all = (...names: string[]) => listed(names.flatMap((name) => xmpValues(xmp, name)))
  return {
    creator: all('dc:creator'),
    rights: one('dc:rights', 'xmpRights:UsageTerms'),
    credit: listed([one('photoshop:Credit'), one('photoshop:Source')]),
    web: one('xmpRights:WebStatement'),
    title: one('photoshop:Headline', 'dc:title'),
    caption: one('dc:description', 'exif:UserComment'),
    keywords: all('dc:subject'),
    people: all('Iptc4xmpExt:PersonInImage', 'MPReg:PersonDisplayName', 'mwg-rs:Name'),
    place: listed([
      one('Iptc4xmpCore:Location', 'Iptc4xmpExt:Sublocation'),
      one('photoshop:City', 'Iptc4xmpExt:City'),
      one('photoshop:State', 'Iptc4xmpExt:ProvinceState'),
      one('photoshop:Country', 'Iptc4xmpExt:CountryName'),
    ]),
    origin: endOf(one('Iptc4xmpExt:DigitalSourceType', 'Iptc4xmpExt:DigitalSourcetype')),
  }
}

export type AiPart = 'all' | 'some' | null

/** Whether the picture says about itself that a computer made it, or part of it. */
export function aiPart({ origin = '', prompt }: PhotoNotes): AiPart {
  if (/^trainedAlgorithmicMedia$/i.test(origin)) return 'all'
  if (/^(compositeWithTrainedAlgorithmicMedia|compositeSynthetic)$/i.test(origin)) return 'some'
  return prompt ? 'all' : null
}

/** What may stay in a cleaned copy. Everything not named here goes. */
export type Keep = {
  /** Who made it and who owns it. */
  credit?: boolean
  /** Title, caption and keywords. */
  words?: boolean
  /** The note that says it was made with AI. */
  ai?: boolean
  /** The signed history, byte for byte. */
  credentials?: boolean
}

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

const CREDIT_KEYS = ['creator', 'rights', 'credit', 'web'] as const
const WORD_KEYS = ['title', 'caption', 'keywords'] as const

/** Only the notes that were asked for. The place and the names of people are never among them. */
export function chosenNotes(notes: PhotoNotes, keep: Keep): PhotoNotes {
  const out: PhotoNotes = {}
  const take = (keys: readonly NoteKey[]) => keys.forEach((key) => notes[key] && (out[key] = notes[key]))
  if (keep.credit) take(CREDIT_KEYS)
  if (keep.words) take(WORD_KEYS)
  if (keep.ai) {
    const part = aiPart(notes)
    if (part) out.origin = notes.origin && !notes.prompt ? notes.origin : 'trainedAlgorithmicMedia'
  }
  return out
}

/** A new XMP packet with these notes and nothing else, or null when there are none. */
export function writeXmp(notes: PhotoNotes): string | null {
  const language = (text: string) => `<rdf:Alt><rdf:li xml:lang="x-default">${escape(text)}</rdf:li></rdf:Alt>`
  const list = (kind: string, text: string) =>
    `<rdf:${kind}>${text
      .split(', ')
      .map((part) => `<rdf:li>${escape(part)}</rdf:li>`)
      .join('')}</rdf:${kind}>`
  const parts: [string, string | undefined | false][] = [
    ['dc:creator', notes.creator && list('Seq', notes.creator)],
    ['dc:rights', notes.rights && language(notes.rights)],
    ['photoshop:Credit', notes.credit && escape(notes.credit)],
    ['xmpRights:WebStatement', notes.web && escape(notes.web)],
    ['dc:title', notes.title && language(notes.title)],
    ['dc:description', notes.caption && language(notes.caption)],
    ['dc:subject', notes.keywords && list('Bag', notes.keywords)],
    [
      'Iptc4xmpExt:DigitalSourceType',
      notes.origin && `http://cv.iptc.org/newscodes/digitalsourcetype/${escape(notes.origin)}`,
    ],
  ]
  const body = parts.filter(([, value]) => value).map(([name, value]) => `<${name}>${value}</${name}>`)
  if (!body.length) return null
  return [
    '<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>',
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
    '<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"',
    ' xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/"',
    ' xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/">',
    ...body,
    '</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="r"?>',
  ].join('')
}

/** What the strippers write into the clean copy. */
export type Kept = { xmp: Uint8Array | null; creator?: string; rights?: string; credentials: boolean }

export function keptNotes(notes: PhotoNotes, keep: Keep): Kept {
  const chosen = chosenNotes(notes, keep)
  const xmp = writeXmp(chosen)
  return {
    xmp: xmp ? new TextEncoder().encode(xmp) : null,
    creator: chosen.creator,
    rights: chosen.rights,
    credentials: !!keep.credentials,
  }
}
