import type { Preset } from './actions'
import { plainDigits } from './digits'
import { isHelper, root, words } from './toolSearch'
import { meanings } from './searchWords'

/**
 * The size somebody typed in a search, so "compress pdf to 200kb" opens the
 * tool with 200 KB already filled in.
 */

/** "200 KB", as the tools read it ("200kb") and as it is shown. */
export type AskedBytes = { limit: string; shown: string }
export type AskedPixels = { width: number; height: number }

const BYTES =
  /(\d+(?:\.\d+)?)\s*(kilobytes?|megabytes?|gigabytes?|kbs?|mbs?|gbs?|kib|mib|केबी|एमबी|जीबी)(?![\p{L}\p{N}]|\/s)/giu
const UNITS: [RegExp, string][] = [
  [/^k|^के/i, 'kb'],
  [/^m|^एम/i, 'mb'],
  [/^g|^जी/i, 'gb'],
]

/** Digits of any keyboard as 0 to 9, and "1,000" as one number. */
const tidy = (query: string) => plainDigits(query).replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1')

/** The last size in the search: in "10mb to 200kb" and "20kb to 50kb" that is the limit. */
export function askedBytes(query: string): AskedBytes | null {
  const found = [...tidy(query).matchAll(BYTES)].at(-1)
  if (!found || !Number(found[1])) return null
  const amount = String(Number(found[1]))
  const unit = UNITS.find(([start]) => start.test(found[2]))![1]
  return { limit: amount + unit, shown: `${amount} ${unit.toUpperCase()}` }
}

const LARGEST_SIDE = 16_384

/** "600x600", "800 × 600 px" and "1200 by 630". Not "35x45 mm", which is a size on paper. */
export function askedPixels(query: string): AskedPixels | null {
  const found = /(?<![\d.])(\d{2,5})\s*(?:px|pixels?)?\s*(?:x|×|\*|by)\s*(\d{2,5})(?![\d.])\s*(\p{L}*)/iu.exec(
    tidy(query),
  )
  if (!found || /^(?:mm|cm|in|inch|inches|ft|feet|m)$/i.test(found[3])) return null
  const [width, height] = [Number(found[1]), Number(found[2])]
  // "35x45" is a passport photo in millimetres.
  if (Math.min(width, height) < 16 || Math.max(width, height) < 100 || Math.max(width, height) > LARGEST_SIDE)
    return null
  return { width, height }
}

const PICTURE = new Set(
  'image photo picture pic img photograph jpg jpeg png webp heic signature sign selfie dp logo screenshot'
    .split(' ')
    .map(root),
)
/** What somebody writes around a size without saying what is to be made smaller. */
const SHRINKING = new Set(
  'compress shrink reduce resize size small smaller less lower below under than max maximum limit upto exact exactly document doc scan form pixel px kb mb'
    .split(' ')
    .map(root),
)

/** What a size in the search is meant for. Both, when it names neither: "compress to 200kb". */
function subjects(query: string): { image: boolean; pdf: boolean } {
  const typed = words(query)
    .flatMap((word) => [word, ...meanings(word)])
    .map(root)
  const pdf = typed.includes('pdf')
  const image = typed.some((word) => PICTURE.has(word))
  if (pdf || image) return { pdf, image: image && !pdf }
  const other = words(tidy(query).replace(BYTES, ' ')).filter(
    (word) =>
      !/^[\d.x]+(?:px)?$/.test(word) &&
      !isHelper(word) &&
      ![word, ...meanings(word)].some((one) => SHRINKING.has(root(one))) &&
      !['to', 'by', 'of', 'in', 'a', 'my', 'the', 'and'].includes(word),
  )
  const neither = other.length === 0
  return { pdf: neither, image: neither }
}

export type SizedJob = { toolId: 'compress' | 'shrink'; preset: Preset; bytes?: AskedBytes; pixels?: AskedPixels }

/** The jobs a search with a size in it asks for, ready to hand to the tool. */
export function sizedJobs(query: string): SizedJob[] {
  const bytes = askedBytes(query) ?? undefined
  const pixels = askedPixels(query) ?? undefined
  if (!bytes && !pixels) return []
  const { image, pdf } = subjects(query)
  const jobs: SizedJob[] = []
  if (image) {
    const size = pixels && { width: String(pixels.width), height: String(pixels.height), fit: 'cover' }
    jobs.push({ toolId: 'compress', preset: { maxBytes: bytes?.limit ?? '', ...size }, bytes, pixels })
  }
  if (pdf && bytes) jobs.push({ toolId: 'shrink', preset: { limit: bytes.limit }, bytes })
  return jobs
}

/** What to fill in when this tool is opened from a search: a size, or the length of a password. */
export function askedPreset(toolId: string, query: string): Preset | null {
  if (toolId === 'password') {
    const asked = /(?<!\d)(\d{1,3})\s*-?\s*(char|letter|digit|अक्षर|अंक|akshar|ank\b)/iu.exec(tidy(query))
    // "6 digit code" may as well be a login code, and a "PIN code" is an address in India.
    if (!asked || !/password|passcode|पासवर्ड|\bpin\b(?! ?code)|पिन(?! ?कोड)/iu.test(query)) return null
    const length = Number(asked[1])
    const digits = /^(?:digit|अंक|ank)/i.test(asked[2]) || !/password|passcode|पासवर्ड/iu.test(query)
    // The shortest and longest of each that the tool makes.
    if (digits && length >= 4 && length <= 12) return { mode: 'pin', pinLength: length }
    return length >= 8 && length <= 128 ? { mode: 'password', length } : null
  }
  return sizedJobs(query).find((job) => job.toolId === toolId)?.preset ?? null
}
