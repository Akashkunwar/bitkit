import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { CarryNotes } from './pdfCarry'
import { loadPdfLib } from './pdfLib'
import { loadPdf } from './pdfLoad'
import { PageDrawError } from './pdfPageCheck'

export type ShrinkPreset = 'screen' | 'ebook' | 'print'

/** Dots for each inch of paper. */
export const PRESET_DPI: Record<ShrinkPreset, number> = { screen: 100, ebook: 150, print: 220 }

export type ShrinkOptions = {
  preset: ShrinkPreset
  /** Hard byte ceiling. When set, quality and scale step down until it fits. */
  maxBytes?: number
  grayscale?: boolean
  quality?: number
}

export type ShrinkResult = {
  bytes: Uint8Array
  pages: number
  quality: number
  scale: number
  withinLimit: boolean
  /** Pages copied across untouched because a picture on them could not be read. */
  keptPages: number[]
}

export type ShrinkProgress = { page: number; pages: number; pass: number }

type Look = { quality: number; size: number }

/** Quality goes down first, which is cheap and hard to see, then sharpness, then both. */
const STEPS: Look[] = [
  { quality: 0.72, size: 1 },
  { quality: 0.6, size: 1 },
  { quality: 0.5, size: 0.8 },
  { quality: 0.42, size: 0.65 },
  { quality: 0.35, size: 0.5 },
  { quality: 0.3, size: 0.4 },
]
const LAST = STEPS.length - 1

/** A place on the way from the best step, 0, to the smallest, also between two of them. */
function lookAt(place: number): Look {
  const from = STEPS[Math.floor(place)]
  const to = STEPS[Math.min(LAST, Math.floor(place) + 1)]
  const share = place % 1
  return {
    quality: from.quality + (to.quality - from.quality) * share,
    size: from.size + (to.size - from.size) * share,
  }
}

/** About how large a file comes out, compared with other places. Only used to choose what to try next. */
const guessAt = (place: number) => {
  const { quality, size } = lookAt(place)
  return size ** 1.6 * (0.25 + quality)
}

/** Under the limit by no more than this, and looking for something better is not worth the wait. */
const FULL = 0.85
const TRIES = 6

/** The best looking file under the limit, or the smallest there is when none fits. `fixed` bytes never change. */
export async function fitUnder(
  limit: number,
  fixed: number,
  make: (look: Look, attempt: number) => Promise<Uint8Array>,
): Promise<{ bytes: Uint8Array; look: Look; fits: boolean }> {
  let place = 0
  let [tooLarge, small] = [-1, LAST + 1]
  let best: { bytes: Uint8Array; look: Look; fits: boolean } | null = null
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    const look = lookAt(place)
    const bytes = await make(look, attempt)
    const fits = bytes.length <= limit
    const better =
      !best ||
      (fits && !best.fits) ||
      (fits === best.fits && (fits ? bytes.length > best.bytes.length : bytes.length < best.bytes.length))
    if (better) best = { bytes, look, fits }
    if (fits) small = place
    else tooLarge = place
    if ((fits && (place === 0 || bytes.length >= limit * FULL)) || (!fits && place === LAST)) break
    if (small - tooLarge < 0.2) break
    const wanted = (Math.max(1, limit - fixed) * 0.93 * guessAt(place)) / Math.max(1, bytes.length - fixed)
    let next = 0
    while (next < LAST && guessAt(next) > wanted) next = Math.min(LAST, next + 0.05)
    // The last two tries go for certain.
    if (small > LAST && attempt >= TRIES - 3) next = LAST
    if (next <= tooLarge || next >= small) next = (Math.max(0, tooLarge) + Math.min(LAST, small)) / 2
    if (next === place) break
    place = next
  }
  return best!
}

/**
 * Draws every page as a picture and puts it in the page's place. Its words are
 * laid over it unseen, so they can still be searched and copied, and links,
 * bookmarks and page numbers stay. It is what turns a scan of many megabytes
 * into something an upload form accepts.
 */
export async function shrinkPdf(
  doc: PDFDocumentProxy,
  options: ShrinkOptions,
  onProgress?: (progress: ShrinkProgress) => void,
  signal?: AbortSignal,
): Promise<ShrinkResult> {
  const [
    { doc: out, encrypted },
    { flattenDocument },
    { saveClean },
    { createTextLayer },
    { pageAsPicture, replaceWithPicture },
    { greyOut, safeScale },
  ] = await Promise.all([
    doc.getData().then((data) => loadPdf(new Uint8Array(data), false)),
    import('./pdfFlatten'),
    import('./pdfObjects'),
    import('./pdfTextLayer'),
    import('./pdfPagePicture'),
    import('./pdfPictureShrink'),
  ])
  // pdf-lib changes a locked page without unlocking it, which leaves a page nobody can read.
  if (encrypted) throw new Error('This PDF is locked.')
  // Fields and comments would be drawn twice: in the picture, and again on top of it.
  const flat = await flattenDocument(out, { fields: true, marks: true })
  let source = doc
  if (flat.fields + flat.marks) {
    const { openPdf } = await import('./pdfJs')
    source = await openPdf(await out.save({ updateFieldAppearances: false }))
  }

  const total = doc.numPages
  const pages = out.getPages()
  const kept = new Set<number>()
  const base = PRESET_DPI[options.preset] / 72

  const pass = async (number: number, look: Look, words: boolean): Promise<Uint8Array> => {
    const layer = createTextLayer(out)
    let drawn = false
    for (let n = 1; n <= total; n += 1) {
      signal?.throwIfAborted()
      if (kept.has(n)) continue
      const { width, height } = (await source.getPage(n)).getViewport({ scale: 1 })
      try {
        const picture = await pageAsPicture(source, n, {
          // The limit of a canvas comes first, or a smaller size would change nothing on a very large page.
          dpi: safeScale(width, height, base) * look.size * 72,
          quality: look.quality,
          paint: options.grayscale ? greyOut : undefined,
        })
        await replaceWithPicture(pages[n - 1], layer, words ? picture : { ...picture, words: [] })
        drawn = true
      } catch (err) {
        if (!(err instanceof PageDrawError) || err.problem === 'offline') throw err
        kept.add(n)
        if (kept.size === total) throw new PageDrawError(err.problem, [...kept])
      }
      onProgress?.({ page: n, pages: total, pass: number })
    }
    if (drawn && words) layer.finish()
    return saveClean(out, { useObjectStreams: true })
  }

  try {
    const result = (bytes: Uint8Array, look: Look, withinLimit: boolean): ShrinkResult => ({
      bytes,
      pages: total,
      quality: look.quality,
      scale: base * look.size,
      withinLimit,
      keptPages: [...kept].sort((a, b) => a - b),
    })
    const limit = options.maxBytes
    const first = { quality: options.quality ?? STEPS[0].quality, size: 1 }
    if (!limit) return result(await pass(1, first, true), first, true)
    let tries = 0
    const found = await fitUnder(limit, 0, (look) => pass((tries += 1), look, true))
    if (found.fits) return result(found.bytes, found.look, true)
    // On a page full of text the unseen words can weigh as much as the picture.
    const bare = await pass(tries + 1, STEPS[LAST], false)
    return result(bare.length < found.bytes.length ? bare : found.bytes, STEPS[LAST], bare.length <= limit)
  } finally {
    if (source !== doc) {
      const { destroyPdfJs } = await import('./pdfJs')
      await destroyPdfJs(source)
    }
  }
}

/** Takes out who made the file, with what and when: the plain list, the XMP block, and the details inside photos. */
export async function stripPdfMetadata(bytes: Uint8Array): Promise<Uint8Array> {
  const [{ sweep }, { saveClean }] = await Promise.all([import('./pdfClean'), import('./pdfObjects')])
  const { doc } = await loadPdf(bytes, false)
  sweep(doc, bytes, new Set(['details']))
  return saveClean(doc, { useObjectStreams: true })
}

/** Writes the file again without unused parts, everything packed. Nothing on the pages changes. */
export async function repackPdf(bytes: Uint8Array): Promise<Uint8Array> {
  const [{ repackStreams }, { saveClean }] = await Promise.all([import('./pdfPictureShrink'), import('./pdfObjects')])
  const { doc } = await loadPdf(bytes, false)
  repackStreams(doc)
  return saveClean(doc, { useObjectStreams: true })
}

export type CompactWay =
  /** Pictures inside the file get smaller, the rest stays as it is. */
  | 'keep'
  /** Whole pages become pictures. The last resort. */
  | 'pages'
  /** Nothing loses quality. */
  | 'lossless'

export type CompactOptions = ShrinkOptions & {
  way: CompactWay
  /** Take the title, author and other details out. */
  strip: boolean
  open: (bytes: Uint8Array) => Promise<PDFDocumentProxy>
  close: (doc: PDFDocumentProxy | null) => Promise<void>
  signal?: AbortSignal
  /** How far the job is, from 0 to 1. Not exact: nobody knows how many tries it takes. */
  progress?: (done: number) => void
}

export type CompactResult = {
  bytes: Uint8Array
  /** What was done in the end, which can be gentler than what was asked for. `original` is the file as it came. */
  did: 'original' | 'rewritten' | 'pictures' | 'pages'
  withinLimit: boolean
  /** Pictures written smaller. */
  pictures: number
  /** Pictures that could not be read and stay as they were. */
  unreadable: number
  /** Pages, counted from 1, that stay as they were because a picture on them could not be read. */
  keptPages: number[]
  notes: CarryNotes
}

/**
 * The smallest file that `way` allows, or the best looking one under a limit.
 * Never gives back a file that is larger than the one that came in, except
 * where hidden details had to go and that alone added a few bytes.
 */
export async function compactPdf(bytes: Uint8Array, options: CompactOptions): Promise<CompactResult> {
  const { way, preset, maxBytes, grayscale = false, strip, open, close, signal, progress } = options
  await loadPdfLib()
  const [{ openForChange }, { pictureShrinker, repackStreams }, { saveClean }, { sweep }] = await Promise.all([
    import('./pdfPages'),
    import('./pdfPictureShrink'),
    import('./pdfObjects'),
    import('./pdfClean'),
  ])
  const notes: CarryNotes = { signatures: 0, xfa: false }
  const doc = await openForChange(bytes, notes, false)
  signal?.throwIfAborted()
  const hidden = strip ? sweep(doc, bytes, new Set(['details'])).details.count : 0
  repackStreams(doc)
  const save = () => saveClean(doc, { useObjectStreams: true })
  const light = await save()
  const fits = (file: Uint8Array) => !maxBytes || file.length <= maxBytes
  const base = { pictures: 0, unreadable: 0, keptPages: [] as number[], notes }

  /** Of the file as it came and the one written anew without loss, the one to give when nothing better comes out. */
  const plain = (extra: Partial<CompactResult> = {}): CompactResult => {
    const same = light.length >= bytes.length && !hidden
    const file = same ? bytes : light
    return {
      ...base,
      ...extra,
      bytes: file,
      did: same ? 'original' : 'rewritten',
      withinLimit: fits(file),
      notes: same ? { signatures: 0, xfa: false } : notes,
    }
  }
  if (way === 'lossless' || (maxBytes && fits(light) && !grayscale)) return plain()

  if (way === 'pages') {
    const source = await open(light)
    try {
      const small = await shrinkPdf(
        source,
        { preset, maxBytes, grayscale },
        ({ page, pages, pass }) => progress?.(maxBytes ? 1 - 0.5 ** (pass - 1) * (1 - page / pages / 2) : page / pages),
        signal,
      )
      if (small.bytes.length >= light.length) return plain()
      return {
        ...base,
        bytes: small.bytes,
        did: 'pages',
        withinLimit: small.withinLimit,
        keptPages: small.keptPages,
      }
    } finally {
      await close(source)
    }
  }

  const pictures = await pictureShrinker(doc, { open, close })
  try {
    if (!pictures.count) return plain()
    const fixed = Math.max(0, light.length - pictures.bytes)
    const dpi = PRESET_DPI[preset]
    const counts = new Map<Uint8Array, number>()
    const make = async ({ quality, size }: Look, attempt: number) => {
      await pictures.apply(
        { dpi, size, quality, grayscale },
        (done, total) => progress?.(maxBytes ? 1 - 0.5 ** attempt * (1 - done / total / 2) : done / total),
        signal,
      )
      const file = await save()
      counts.set(file, pictures.smaller())
      return file
    }
    const best = maxBytes ? (await fitUnder(maxBytes, fixed, make)).bytes : await make(STEPS[0], 0)
    const unreadable = pictures.unreadable()
    if (best.length >= light.length) return plain({ unreadable })
    return {
      ...base,
      bytes: best,
      did: 'pictures',
      withinLimit: fits(best),
      pictures: counts.get(best) ?? 0,
      unreadable,
    }
  } finally {
    await pictures.close()
  }
}
