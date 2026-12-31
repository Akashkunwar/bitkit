import { heifKind, readHeifMetadata, readJxlMetadata, type BoxedMetadata } from './exifBoxes'
import {
  isExifSegment,
  sniffPicture,
  stripLossless,
  stripPng,
  walkJpeg,
  walkPng,
  walkWebp,
  XMP_HEADER,
} from './exifStrip'
import {
  ascii,
  dmsToDecimal,
  findTiff,
  gpsFromClip,
  gpsFromXmp,
  join,
  latin1,
  parseTiff,
  textOf,
  viewOf,
  type ExifTag,
  type GpsFix,
  type GpsState,
} from './exifTiff'
import { stripHeif, stripJxl } from './heifStrip'
import { readCredentials, type Credentials } from './photoCredentials'
import {
  addNotes,
  aiPart,
  keptNotes,
  notesFromIptc,
  notesFromXmp,
  photoshopBlock,
  IPTC_BLOCK,
  type AiPart,
  type Keep,
  type PhotoNotes,
} from './photoNotes'

export { stripJpeg, stripPng, stripWebp } from './exifStrip'
export type { ExifTag, GpsFix, GpsState } from './exifTiff'
export type { Keep, PhotoNotes } from './photoNotes'

export type MetadataResult = {
  format: string
  /** False when BitKit has no reader for this format, so nothing can be said about its tags. */
  readable: boolean
  tags: ExifTag[]
  /** Metadata entries found, not counting facts about the file such as its size. */
  tagCount: number
  gps: GpsFix | null
  gpsState: GpsState
  /** Bytes stored after the picture ends, such as a motion clip or a second photo. */
  extraBytes: number
  stripKind: 'lossless' | 'reencode'
  /** Names, captions and rights, from IPTC, XMP and EXIF together. */
  notes: PhotoNotes
  /** What the signed history says, when there is one that can be read. */
  credentials: Credentials | null
  /** Set when the file itself says that AI made the picture, or part of it. */
  ai: AiPart
}

const placeText = (gps: GpsFix) => `${gps.lat.toFixed(5)}, ${gps.lon.toFixed(5)}`

/** Zeros, line ends, spaces and fill bytes that programs leave at the end of a file. */
const PADDING = new Set([0x00, 0x0a, 0x0d, 0x20, 0xff])

/** The line of settings that image generators add after the prompt. */
const GENERATOR_SETTINGS = /\bSteps: \d+, Sampler: /

/** Gathers tags from the several places one file can keep them. */
class Findings {
  tags: ExifTag[] = []
  count = 0
  gps: GpsFix | null = null
  gpsState: GpsState = 'none'
  extraBytes = 0
  notes: PhotoNotes = {}
  private signed: Uint8Array[] = []

  add(label: string, value: string, group: string) {
    this.tags.push({ label, value, group })
    this.count += 1
  }

  /** A location found anywhere wins, and doubt anywhere rules out "none". */
  place(gps: GpsFix | null, state: GpsState) {
    if (gps && !this.gps) this.gps = gps
    if (this.gps) this.gpsState = 'found'
    else if (state !== 'none') this.gpsState = 'unknown'
  }

  exif(block: Uint8Array) {
    const parsed = parseTiff(block, findTiff(block))
    if (!parsed) {
      this.add('EXIF', 'Present, but damaged', 'Document')
      this.place(null, 'unknown')
      return
    }
    this.tags.push(...parsed.tags)
    this.count += parsed.count
    this.place(parsed.gps, parsed.gpsState)
    addNotes(this.notes, { creator: parsed.artist, rights: parsed.copyright, caption: parsed.description })
    if (GENERATOR_SETTINGS.test(parsed.comment)) addNotes(this.notes, { prompt: parsed.comment })
    if (parsed.photoshop) this.iptc(parsed.photoshop)
    if (parsed.iptc) addNotes(this.notes, notesFromIptc(parsed.iptc))
    if (parsed.xmp) {
      addNotes(this.notes, notesFromXmp(parsed.xmp))
      this.xmpPlace(parsed.xmp)
    }
  }

  xmp(text: string) {
    this.add('XMP', 'Present', 'Document')
    addNotes(this.notes, notesFromXmp(text))
    this.xmpPlace(text)
  }

  /** Photoshop's own blocks, one of which holds the IPTC fields. */
  iptc(blocks: Uint8Array) {
    const fields = photoshopBlock(blocks, IPTC_BLOCK)
    if (fields) addNotes(this.notes, notesFromIptc(fields))
  }

  /** A signed history of the picture, which may list the camera's own tags again. */
  credentials(bytes: Uint8Array) {
    this.add('Content Credentials', 'Present', 'Document')
    this.signed.push(bytes)
    this.xmpPlace(latin1(bytes), 'Content Credentials location')
  }

  private xmpPlace(text: string, label = 'XMP location') {
    const { gps, gpsState } = gpsFromXmp(text)
    if (gps) this.tags.push({ label, value: placeText(gps), group: 'GPS' })
    this.place(gps, gpsState)
  }

  /** Data after the picture is opaque: a location can be found in it, but never ruled out. */
  extra(bytes: Uint8Array) {
    if (bytes.every((b) => PADDING.has(b))) return
    this.extraBytes += bytes.length
    this.tags.push({ label: 'Extra data after the picture', value: `${bytes.length} bytes`, group: 'Hidden' })
    const gps = gpsInExtra(bytes)
    if (gps) this.tags.push({ label: 'Location in the extra data', value: placeText(gps), group: 'Hidden' })
    this.place(gps, 'unknown')
  }

  async done(
    format: string,
    size: number,
    stripKind: MetadataResult['stripKind'],
    facts: ExifTag[] = [],
  ): Promise<MetadataResult> {
    const credentials = this.signed.length ? await readCredentials(this.signed.at(-1)!) : null
    const made = credentials?.origins.find((origin) => aiPart({ origin }))
    if (made && !aiPart(this.notes)) this.notes.origin = made
    return {
      format,
      readable: true,
      tags: [{ label: 'File size', value: `${size} bytes`, group: 'File' }, ...facts, ...this.tags],
      tagCount: this.count,
      gps: this.gps,
      gpsState: this.gpsState,
      extraBytes: this.extraBytes,
      stripKind,
      notes: this.notes,
      credentials,
      ai: aiPart(this.notes),
    }
  }
}

const XMP_EXTENSION = 'http://ns.adobe.com/xmp/extension/\0'

function readJpegSegments(bytes: Uint8Array, found: Findings): number {
  const { segments, end } = walkJpeg(bytes)
  const extension: Uint8Array[] = []
  const credentials: Uint8Array[] = []
  for (const seg of segments) {
    const payload = bytes.subarray(seg.payload, seg.end)
    const starts = (text: string) => latin1(payload, 0, text.length) === text
    if (isExifSegment(bytes, seg)) found.exif(payload.subarray(4))
    else if (seg.marker === 0xe1 && starts(XMP_HEADER)) found.xmp(textOf(payload.subarray(XMP_HEADER.length)))
    // Each piece carries a 32-byte id, a length and an offset before its text.
    else if (seg.marker === 0xe1 && starts(XMP_EXTENSION)) extension.push(payload.subarray(XMP_EXTENSION.length + 40))
    else if (seg.marker === 0xed) {
      found.add('IPTC', 'Present', 'Document')
      found.iptc(payload)
    }
    // Each piece repeats an 8-byte header, and all but the first repeat the box header too.
    else if (seg.marker === 0xeb && starts('JP')) credentials.push(payload.subarray(credentials.length ? 16 : 8))
    else if (seg.marker === 0xfe) found.add('Comment', textOf(payload).replaceAll('\0', '').trim(), 'Document')
  }
  if (extension.length) found.xmp(textOf(join(extension)))
  if (credentials.length) found.credentials(join(credentials))
  return end
}

function gpsInExtra(bytes: Uint8Array): GpsFix | null {
  let i = bytes.indexOf(0xff)
  while (i !== -1) {
    if (bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff) {
      const inner = new Findings()
      const end = readJpegSegments(bytes.subarray(i), inner)
      if (inner.gps) return inner.gps
      i = bytes.indexOf(0xff, i + Math.max(end, 2))
    } else i = bytes.indexOf(0xff, i + 1)
  }
  return gpsFromClip(bytes)
}

/** Where image generators write what they were told to draw. */
const PROMPT_KEYWORDS = /^(parameters|prompt|dream|sd-metadata|invokeai_metadata)$/i
/** The keywords the PNG standard sets aside for the usual facts. */
const PNG_NOTES: Record<string, keyof PhotoNotes> = {
  Title: 'title',
  Author: 'creator',
  Description: 'caption',
  Copyright: 'rights',
}

const MAX_PNG_TEXT = 16 * 1024 * 1024

async function inflate(data: Uint8Array): Promise<Uint8Array | null> {
  try {
    const stream = new Blob([data.slice().buffer as ArrayBuffer])
      .stream()
      .pipeThrough(new DecompressionStream('deflate'))
    const reader = stream.getReader()
    const parts: Uint8Array[] = []
    let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return join(parts)
      size += value.length
      if (size > MAX_PNG_TEXT) {
        await reader.cancel()
        return null
      }
      parts.push(value)
    }
  } catch {
    return null
  }
}

/** Splits a PNG text chunk into its keyword and its text, unpacking it when needed. */
async function readPngText(type: string, data: Uint8Array): Promise<{ keyword: string; text: Uint8Array | null }> {
  const cut = data.indexOf(0)
  const keyword = latin1(data, 0, cut < 0 ? data.length : cut)
  if (cut < 0) return { keyword, text: new Uint8Array() }
  if (type === 'tEXt') return { keyword, text: data.subarray(cut + 1) }
  if (type === 'zTXt') return { keyword, text: await inflate(data.subarray(cut + 2)) }
  const packed = data[cut + 1] === 1
  const language = data.indexOf(0, cut + 3)
  const translated = language < 0 ? -1 : data.indexOf(0, language + 1)
  if (translated < 0) return { keyword, text: null }
  const body = data.subarray(translated + 1)
  return { keyword, text: packed ? await inflate(body) : body }
}

/** ImageMagick stores a photo's EXIF in PNG text as "Raw profile type exif", in hex. */
function rawProfile(text: string): Uint8Array | null {
  const match = /^\s*\S+\s+\d+\s+([0-9a-f\s]+)$/i.exec(text)
  const hex = match?.[1].replace(/\s+/g, '')
  if (!hex || hex.length % 2) return null
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

async function readPng(bytes: Uint8Array): Promise<MetadataResult> {
  const found = new Findings()
  const facts: ExifTag[] = []
  const { chunks, end } = walkPng(bytes)
  for (const { type, data } of chunks) {
    if (type === 'IHDR' && data.length >= 8) {
      const dv = viewOf(data)
      facts.push({ label: 'Width', value: String(dv.getUint32(0)), group: 'Image' })
      facts.push({ label: 'Height', value: String(dv.getUint32(4)), group: 'Image' })
    } else if (type === 'pHYs' && data.length >= 8) {
      const dv = viewOf(data)
      facts.push({ label: 'Pixels per unit', value: `${dv.getUint32(0)} × ${dv.getUint32(4)}`, group: 'Image' })
    } else if (type === 'eXIf') found.exif(data)
    else if (type === 'tIME') found.add('Last modified', 'Present', 'Document')
    else if (type === 'caBX') found.credentials(data)
    else if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
      const { keyword, text } = await readPngText(type, data)
      const profile = /^Raw profile type (exif|app1|xmp)$/i.exec(keyword)
      if (!text) {
        found.add(keyword || type, 'Present, but damaged', 'Text')
        if (profile || /xmp/i.test(keyword)) found.place(null, 'unknown')
      } else if (keyword === 'XML:com.adobe.xmp') found.xmp(textOf(text))
      else if (profile) {
        const raw = rawProfile(latin1(text))
        if (raw && findTiff(raw) >= 0) found.exif(raw)
        else if (raw) found.xmp(textOf(raw))
        else {
          found.add(keyword, 'Present, but damaged', 'Document')
          found.place(null, 'unknown')
        }
      } else {
        const words = textOf(text).replaceAll('\0', '').trim()
        found.add(keyword || type, words.slice(0, 200), 'Text')
        if (PROMPT_KEYWORDS.test(keyword)) addNotes(found.notes, { prompt: words })
        else if (Object.hasOwn(PNG_NOTES, keyword)) addNotes(found.notes, { [PNG_NOTES[keyword]]: words })
      }
    }
  }
  if (end < bytes.length) found.extra(bytes.subarray(end))
  return found.done('PNG', bytes.length, 'lossless', facts)
}

function readWebp(bytes: Uint8Array): Promise<MetadataResult> {
  const found = new Findings()
  const { chunks, end } = walkWebp(bytes)
  for (const { type, data } of chunks) {
    if (type === 'EXIF') found.exif(data)
    else if (type === 'XMP ') found.xmp(textOf(data))
    else if (type === 'C2PA') found.credentials(data)
  }
  if (end < bytes.length) found.extra(bytes.subarray(end))
  return found.done('WebP', bytes.length, 'lossless')
}

function readBoxed(format: string, bytes: Uint8Array, boxed: BoxedMetadata): Promise<MetadataResult> {
  const found = new Findings()
  for (const block of boxed.exif) found.exif(block)
  for (const xmp of boxed.xmp) found.xmp(textOf(xmp))
  if (boxed.unreadable) found.place(null, 'unknown')
  for (const block of boxed.credentials) found.credentials(block)
  if (boxed.extra) found.extra(boxed.extra)
  const lossless = (format === 'JPEG XL' ? stripJxl : stripHeif)(bytes)
  return found.done(format, bytes.length, lossless ? 'lossless' : 'reencode')
}

function isTiff(bytes: Uint8Array): boolean {
  const head = ascii(bytes, 0, 2)
  if (head !== 'II' && head !== 'MM') return false
  return viewOf(bytes).getUint16(2, head === 'II') === 42
}

/** A short name for a format there is no reader for. */
function formatName(file: Blob): string {
  const fromType = file.type.replace(/^image\/(x-|vnd\.)?/, '').replace('svg+xml', 'svg')
  const fromName = file instanceof File ? (/\.([a-z0-9]{1,5})$/i.exec(file.name)?.[1] ?? '') : ''
  return (fromType || fromName).toUpperCase() || 'Unknown'
}

export async function readMetadata(file: Blob): Promise<MetadataResult> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const kind = sniffPicture(bytes)
  if (kind === 'image/png') return readPng(bytes)
  if (kind === 'image/webp') return readWebp(bytes)
  if (kind === 'image/jpeg') {
    const found = new Findings()
    const end = readJpegSegments(bytes, found)
    if (end < bytes.length) found.extra(bytes.subarray(end))
    return found.done('JPEG', bytes.length, 'lossless')
  }
  const heif = heifKind(bytes)
  if (heif) return readBoxed(heif, bytes, readHeifMetadata(bytes))
  const jxl = readJxlMetadata(bytes)
  if (jxl) return readBoxed('JPEG XL', bytes, jxl)
  if (bytes.length > 8 && isTiff(bytes)) {
    const found = new Findings()
    found.exif(bytes)
    return found.done('TIFF', bytes.length, 'reencode')
  }
  return {
    format: formatName(file),
    readable: false,
    tags: [{ label: 'File size', value: `${bytes.length} bytes`, group: 'File' }],
    tagCount: 0,
    gps: null,
    gpsState: 'unknown',
    extraBytes: 0,
    stripKind: 'reencode',
    notes: {},
    credentials: null,
    ai: null,
  }
}

/** 'signedPlace' is a location inside a signed history that was asked to stay. */
export type StripFailure = 'undecodable' | 'leftover' | 'signedPlace'

/** Carries a reason the page can put into the visitor's language. */
export class StripError extends Error {
  readonly reason: StripFailure

  constructor(reason: StripFailure) {
    super(
      reason === 'undecodable'
        ? 'BitKit could not open this picture, so it could not make a clean copy.'
        : reason === 'signedPlace'
          ? 'The Content Credentials hold a location, so they cannot stay in a clean copy.'
          : 'Some hidden data could not be removed, so no copy was made.',
    )
    this.name = 'StripError'
    this.reason = reason
  }
}

export type StripResult = {
  blob: Blob
  method: 'lossless' | 'reencode'
  /** The photo needs its rotation tag to open upright, so that one tag is still there. */
  keptRotation: boolean
  /** The notes that are still in the copy, because they were asked for. */
  kept: PhotoNotes
  /** The signed history is still there. */
  keptCredentials: boolean
}

const TYPES: Record<string, string> = { HEIC: 'image/heic', AVIF: 'image/avif', 'JPEG XL': 'image/jxl' }

/** A copy without metadata, apart from what `keep` names. The location always goes. */
export async function stripMetadata(file: Blob, keep: Keep = {}): Promise<StripResult> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const wanted = Object.values(keep).some(Boolean)
  const kept = wanted ? keptNotes((await readMetadata(file)).notes, keep) : undefined
  let clean: { bytes: Uint8Array; mime: string } | null = stripLossless(bytes, kept)
  if (!clean) {
    const boxed = heifKind(bytes)
    const same = boxed ? stripHeif(bytes, kept) : stripJxl(bytes, kept)
    if (same) clean = { bytes: same, mime: TYPES[boxed ?? 'JPEG XL'] }
  }
  const asBlob = (data: Uint8Array, type: string) => new Blob([data.slice().buffer as ArrayBuffer], { type })
  let blob: Blob
  if (clean) blob = asBlob(clean.bytes, clean.mime)
  else {
    const { compressImage } = await import('./image/compress')
    try {
      blob = (await compressImage(file, { mime: 'image/png' })).blob
    } catch {
      throw new StripError('undecodable')
    }
    if (kept) blob = asBlob(stripPng(new Uint8Array(await blob.arrayBuffer()), kept), 'image/png')
  }
  // Read the copy back: a copy that still holds a location must never be called clean.
  const after = await readMetadata(blob)
  if (after.gpsState !== 'none' || after.extraBytes) {
    throw new StripError(kept?.credentials && after.credentials ? 'signedPlace' : 'leftover')
  }
  return {
    blob,
    method: clean ? 'lossless' : 'reencode',
    keptRotation: after.tags.some((tag) => tag.label === 'Orientation'),
    kept: after.notes,
    keptCredentials: !!after.credentials,
  }
}

/** Convert GPS DMS arrays to decimal degrees. Exported for tests. */
export function gpsDecimal(lat: number[], latRef: string, lon: number[], lonRef: string): GpsFix | null {
  const la = dmsToDecimal(lat, latRef)
  const lo = dmsToDecimal(lon, lonRef)
  if (la == null || lo == null) return null
  return { lat: la, lon: lo }
}
