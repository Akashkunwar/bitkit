import type { Copy } from './outsideConnections'
import type { FilterKind } from './photoFilters'
import type { NumberFormat, Placement } from './stamp'
import type { ShrinkPreset } from './pdfShrink'
import type { SheetSize } from './pdfPageTools'
import type { Margin, PageSize, Rotation } from './pageLayout'
import type { RasterFormat } from './pdfRaster'
import type { FitMode } from './image/size'
import type { OutputFormat } from './image/transform'
import { uniqueName } from './folder'
import { formatBytes, mimeToExt } from './format'
import { cleanSettings, jobFor, type StepSettings } from './pipelineJobs'
import type { PipelineStep } from './pipelines'

/**
 * Does the steps of a pipeline one after another, with the same code the tools
 * use. Each engine is loaded by the step that needs it.
 */

/** Something the visitor should know, about one file or about the whole step. */
export type StepNote = { step: number; copy: Copy; file?: string }

type Context = {
  settings: StepSettings
  secret: string
  signal: AbortSignal
  /** From 0 to 1 within this step. */
  progress: (part: number) => void
  note: (copy: Copy, file?: string) => void
}

type Work = (files: File[], context: Context) => Promise<File[]>

/** A problem in words, or a technical one to be put in words by the page. */
export class StepFailure extends Error {
  readonly step: number
  readonly file?: string
  readonly copy?: Copy

  constructor(step: number, cause: unknown, file?: string) {
    super(cause instanceof Error ? cause.message : String(cause))
    this.name = 'StepFailure'
    this.step = step
    this.file = file
    this.copy = cause instanceof Problem ? cause.copy : undefined
  }
}

class Problem extends Error {
  readonly copy: Copy
  constructor(en: string, hi: string) {
    super(en)
    this.copy = { en, hi }
  }
}

/** Remembers which file a problem was in. */
class FileProblem extends Error {
  readonly file: string
  override readonly cause: unknown
  constructor(file: string, cause: unknown) {
    super('file')
    this.file = file
    this.cause = cause
  }
}

const base = (name: string) => name.replace(/\.[^.]+$/, '') || name
const bytesOf = async (file: Blob) => new Uint8Array(await file.arrayBuffer())
const rename = (blob: Blob, name: string) => new File([blob], name, { type: blob.type })
const pdfFile = (bytes: Uint8Array, name: string) =>
  new File([bytes.slice().buffer as ArrayBuffer], name, { type: 'application/pdf' })
/** Lets the page show how far it is, and lets Stop be pressed. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** One or more files out for each file in. */
const each =
  (work: (file: File, context: Context, part: (share: number) => void) => Promise<File | File[]>): Work =>
  async (files, context) => {
    const out: File[] = []
    for (const [index, file] of files.entries()) {
      await breathe()
      context.signal.throwIfAborted()
      const part = (share: number) => {
        context.signal.throwIfAborted()
        context.progress((index + share) / files.length)
      }
      part(0)
      try {
        out.push(...[await work(file, context, part)].flat())
      } catch (cause) {
        if (context.signal.aborted) throw cause
        throw new FileProblem(file.name, cause)
      }
    }
    return out
  }

/** Our PDF tools would write a locked file back with empty or garbled pages. */
async function openable(file: File): Promise<Uint8Array> {
  const bytes = await bytesOf(file)
  const { loadPdf } = await import('./pdfLoad')
  if ((await loadPdf(bytes)).encrypted) {
    throw new Problem(
      'This PDF has a password. Take it off with the PDF password tool first, then run this again.',
      'इस PDF पर पासवर्ड है। पहले PDF पासवर्ड वाले उपकरण से उसे हटाएँ, फिर इसे दोबारा चलाएँ।',
    )
  }
  return bytes
}

const eachPdf = (work: (bytes: Uint8Array, file: File, context: Context) => Promise<File | File[]>) =>
  each(async (file, context) => work(await openable(file), file, context))

/** A page range as typed, in any script. */
async function pagesIn(bytes: Uint8Array, typed: unknown): Promise<{ picked: number[]; count: number }> {
  const [{ pdfPageCount, parsePageRange }, { plainDigits }] = await Promise.all([
    import('./pdfPages'),
    import('./digits'),
  ])
  const count = await pdfPageCount(bytes)
  const range = plainDigits(String(typed)).trim()
  try {
    const picked = parsePageRange(range, count)
    if (picked.length) return { picked, count }
  } catch {
    /* said below, in both languages */
  }
  throw new Problem(
    `This PDF has ${count} ${count === 1 ? 'page' : 'pages'}, and “${range}” does not fit it. Write pages such as 1-3,5.`,
    `इस PDF में ${count} पेज हैं, और “${range}” इसमें नहीं बैठता। पेज ऐसे लिखें: 1-3,5।`,
  )
}

const tooBig = (size: number, limit: number): Copy => ({
  en: `Still ${formatBytes(size)}, over your limit of ${formatBytes(limit)}. It cannot be made smaller with these settings.`,
  hi: `अब भी ${formatBytes(size)} है, जो ${formatBytes(limit)} की सीमा से ज़्यादा है। इन सेटिंग से यह और छोटी नहीं हो सकती।`,
})

const WORK: Record<string, Work> = {
  compress: each(async (file, { settings, note }) => {
    const { compressInWorker } = await import('./image/workerClient')
    const { size, format, limit } = settings
    const maxBytes = limit === '' ? undefined : Number(limit) * 1024
    const exact = size === 'exact'
    const { blob, withinLimit, width, height } = await compressInWorker(file, {
      mime: `image/${format as 'jpeg' | 'webp' | 'png'}`,
      maxBytes,
      // A picture that fits already keeps its own pixels, unless a certain format was asked for.
      neverGrow: file.type === `image/${format}`,
      ...(size === 'longest' ? { maxWidth: Number(settings.longest), maxHeight: Number(settings.longest) } : {}),
      ...(exact
        ? { width: Number(settings.width), height: Number(settings.height), fit: settings.fit as FitMode }
        : {}),
    })
    if (maxBytes && !withinLimit) note(tooBig(blob.size, maxBytes), file.name)
    if (exact && (width !== settings.width || height !== settings.height)) {
      note(
        {
          en: `Made ${width} × ${height} pixels, not ${settings.width} × ${settings.height}, to fit under ${settings.limit} KB. Allow a larger file to get the exact size.`,
          hi: `${settings.limit} KB में लाने के लिए ${settings.width} × ${settings.height} की जगह ${width} × ${height} पिक्सेल बनी। तय आकार चाहिए तो फ़ाइल की सीमा बढ़ाएँ।`,
        },
        file.name,
      )
    }
    if (blob.type !== `image/${format}`) {
      note(
        {
          en: `Saved as ${mimeToExt(blob.type).toUpperCase()}, because this browser cannot make ${String(format).toUpperCase()} pictures.`,
          hi: `${mimeToExt(blob.type).toUpperCase()} में सेव हुई, क्योंकि यह ब्राउज़र ${String(format).toUpperCase()} तस्वीर नहीं बना सकता।`,
        },
        file.name,
      )
    }
    return rename(blob, `${base(file.name)}.${mimeToExt(blob.type)}`)
  }),

  'image-convert': each(async (file, { settings }) => {
    const { canEncode, FORMATS, renameFor, transformImage } = await import('./image/transform')
    const format = settings.format as OutputFormat
    if (!(await canEncode(format))) {
      throw new Problem(
        `This browser cannot save ${FORMATS[format].label} pictures. Choose JPG or PNG in this step.`,
        `यह ब्राउज़र ${FORMATS[format].label} तस्वीर सेव नहीं कर सकता। इस चरण में JPG या PNG चुनें।`,
      )
    }
    const blob = await transformImage(file, { format, quality: Number(settings.quality) / 100 })
    return rename(blob, renameFor(file.name, format))
  }),

  'rotate-flip': each(async (file, { settings }) => {
    const { canEncode, formatForMime, renameFor, transformImage } = await import('./image/transform')
    const own = formatForMime(file.type)
    const format = own && (await canEncode(own)) ? own : 'png'
    const blob = await transformImage(file, {
      format,
      quality: 0.95,
      rotation: Number(settings.turn) as Rotation,
      flipX: settings.mirror === 'x',
      flipY: settings.mirror === 'y',
    })
    return rename(blob, renameFor(file.name, format))
  }),

  strip: each(async (file) => {
    const { stripMetadata, StripError } = await import('./exif')
    try {
      const { blob } = await stripMetadata(file)
      return rename(blob, `${base(file.name)}.${mimeToExt(blob.type)}`)
    } catch (err) {
      if (!(err instanceof StripError) || err.reason !== 'leftover') throw err
      throw new Problem(
        'Some hidden details could not be taken out, so nothing was made.',
        'कुछ छिपी जानकारी हटाई नहीं जा सकी, इसलिए कुछ नहीं बनाया गया।',
      )
    }
  }),

  filters: each(async (file, { settings }) => {
    const [{ canvasPixels, decodeToCanvas, pixelsToBlob }, { applyFilter, defaultParams }] = await Promise.all([
      import('./imagePixels'),
      import('./photoFilters'),
    ])
    const { canvas } = await decodeToCanvas(file)
    const look = settings.look as FilterKind
    const jpeg = file.type === 'image/jpeg'
    const blob = await pixelsToBlob(
      applyFilter(canvasPixels(canvas), look, defaultParams(look)),
      jpeg ? 'image/jpeg' : 'image/png',
    )
    return rename(blob, `${base(file.name)}.${jpeg ? 'jpg' : 'png'}`)
  }),

  devicemock: each(async (file, { settings }) => {
    const [{ decodeToCanvas, encodeCanvas }, { frameScreenshot }, { BACKDROPS }] = await Promise.all([
      import('./imagePixels'),
      import('./mockPaint'),
      import('./frame'),
    ])
    const { canvas: picture } = await decodeToCanvas(file)
    const chrome = String(settings.chrome)
    const canvas = frameScreenshot(picture, {
      device: chrome === 'none' ? 'none' : chrome === 'browser' ? 'browser' : 'window-mac',
      dark: chrome === 'mac-dark',
      stops: (BACKDROPS.find((one) => one.id === settings.backdrop) ?? BACKDROPS[0]).stops,
      padding: Number(settings.padding) / 100,
      size: String(settings.aspect),
    })
    return rename(await encodeCanvas(canvas, 'image/png'), `${base(file.name)}.png`)
  }),

  'image-pdf': async (files, { settings, progress, signal }) => {
    const { imagesToPdf } = await import('./imagePdf')
    let at = 0
    try {
      const bytes = await imagesToPdf(files, {
        pageSize: settings.page as PageSize,
        margin: settings.margin as Margin,
        onProgress: (done, total) => {
          signal.throwIfAborted()
          at = done
          progress(done / total)
        },
      })
      return [pdfFile(bytes, files.length === 1 ? `${base(files[0].name)}.pdf` : 'pictures.pdf')]
    } catch (cause) {
      if (signal.aborted || !files[at]) throw cause
      throw new FileProblem(files[at].name, cause)
    }
  },

  pages: async (files, context) => {
    const { mergePdfs, splitPdf, extractPages } = await import('./pdfPages')
    const { settings } = context
    if (settings.what === 'merge') {
      const parts: Uint8Array[] = []
      await each(async (file) => {
        parts.push(await openable(file))
        return []
      })(files, context)
      return files.length === 1 ? files : [pdfFile(await mergePdfs(parts), 'merged.pdf')]
    }
    return eachPdf(async (bytes, file) => {
      if (settings.what === 'split') {
        const { pageFileName } = await import('./pdfRaster')
        const pages = await splitPdf(bytes)
        return pages.map((page) =>
          pdfFile(page.bytes, `${base(pageFileName(base(file.name), page.index + 1, pages.length, 'png'))}.pdf`),
        )
      }
      const { picked, count } = await pagesIn(bytes, settings.range)
      const all = Array.from({ length: count }, (_, index) => index)
      const kept = settings.what === 'keep' ? picked : all.filter((index) => !picked.includes(index))
      if (!kept.length) {
        throw new Problem(
          'That would take out every page, so nothing would be left.',
          'इससे सारे पेज हट जाएँगे और कुछ नहीं बचेगा।',
        )
      }
      return pdfFile(await extractPages(bytes, kept), file.name)
    })(files, context)
  },

  pdfpages: eachPdf(async (bytes, file, { settings }) => {
    const { nUpPdf, pickPages, resizePdf, reverseOrder, selectPages, sheetSize } = await import('./pdfPageTools')
    const paper = settings.paper as SheetSize
    if (settings.what === 'nup') {
      const count = Number(settings.count) as 2 | 4 | 6 | 8 | 9 | 16
      const sheet = {
        count,
        sheet: paper,
        orientation: 'auto',
        order: 'across',
        marginMm: 8,
        gutterMm: 4,
        borders: false,
      } as const
      return pdfFile(await nUpPdf(bytes, sheet), file.name)
    }
    if (settings.what === 'resize') {
      return pdfFile(await resizePdf(bytes, { size: sheetSize(paper), orientation: 'match', mode: 'fit' }), file.name)
    }
    const { pdfPageCount } = await import('./pdfPages')
    const count = await pdfPageCount(bytes)
    const order = settings.what === 'reverse' ? reverseOrder(count) : pickPages(count, settings.what as 'odd' | 'even')
    if (!order.length) {
      throw new Problem(
        'This PDF has only one page, so there are no even pages to keep.',
        'इस PDF में एक ही पेज है, इसलिए रखने के लिए कोई सम पेज नहीं है।',
      )
    }
    return pdfFile(await selectPages(bytes, order), file.name)
  }),

  stamp: eachPdf(async (bytes, file, { settings }) => {
    const { DEFAULT_NUMBERS, DEFAULT_WATERMARK, stampPdf } = await import('./stamp')
    const text = String(settings.mark).trim()
    if (settings.numbers === 'none' && !text) return file
    try {
      const out = await stampPdf(bytes, {
        margin: 24,
        filename: base(file.name),
        watermark: text ? { ...DEFAULT_WATERMARK, text, size: markSize(text) } : null,
        numbers:
          settings.numbers === 'none'
            ? null
            : {
                ...DEFAULT_NUMBERS,
                format: settings.numbers as NumberFormat,
                placement: settings.place as Placement,
                skipFirst: settings.skipFirst === true,
              },
      })
      return pdfFile(out, file.name)
    } catch (cause) {
      if (!(cause instanceof Error) || !/cannot draw|cannot encode/i.test(cause.message)) throw cause
      throw new Problem(
        `The watermark “${text}” has letters that cannot be written here. Use English letters and digits.`,
        `वॉटरमार्क “${text}” में ऐसे अक्षर हैं जो यहाँ नहीं लिखे जा सकते। अंग्रेज़ी अक्षर और अंक लिखें।`,
      )
    }
  }),

  shrink: each(async (file, { settings, note }, part) => {
    const bytes = await openable(file)
    const { repackPdf, shrinkPdf } = await import('./pdfShrink')
    const limit = settings.limit === '' ? undefined : Math.round(Number(settings.limit) * 1024 * 1024)
    const packed = await repackPdf(bytes)
    const light = packed.length < bytes.length ? packed : bytes
    if (settings.how === 'text' || (limit && light.length <= limit)) return pdfFile(light, file.name)

    const { destroyPdfJs, openPdf } = await import('./pdfJs')
    const doc = await openPdf(bytes)
    try {
      const small = await shrinkPdf(
        doc,
        { preset: settings.detail as ShrinkPreset, maxBytes: limit, grayscale: settings.grey === true },
        ({ page, pages, pass }) => part(limit ? 1 - 0.5 ** (pass - 1) * (1 - page / pages / 2) : page / pages),
      )
      if (small.keptPages.length) {
        note(
          {
            en: `Kept as it was, because a picture on it could not be read: page ${small.keptPages.join(', ')}.`,
            hi: `यह पेज वैसा ही रखा गया, क्योंकि उसकी तस्वीर पढ़ी नहीं जा सकी: पेज ${small.keptPages.join(', ')}।`,
          },
          file.name,
        )
      }
      const best = small.bytes.length < light.length ? small.bytes : light
      if (limit && best.length > limit) note(tooBig(best.length, limit), file.name)
      else if (best === light) {
        note(
          {
            en: 'Already small. Turning its pages into pictures would make it bigger, so the text was kept.',
            hi: 'यह पहले से छोटी है। पेजों को तस्वीर बनाने से यह बड़ी हो जाती, इसलिए टेक्स्ट वैसा ही रखा गया।',
          },
          file.name,
        )
      }
      return pdfFile(best, file.name)
    } finally {
      await destroyPdfJs(doc)
    }
  }),

  pdflock: eachPdf(async (bytes, file, { secret }) => {
    if (!secret) throw new Problem('Type the password for the PDF first.', 'पहले PDF का पासवर्ड लिखें।')
    const { ALL_ALLOWED, protectPdf } = await import('./pdfLock')
    const locked = await protectPdf(bytes, { userPassword: secret, ownerPassword: secret, permissions: ALL_ALLOWED })
    return pdfFile(locked, file.name)
  }),

  'pdf-images': each(async (file, { settings }, part) => {
    const bytes = await openable(file)
    const [{ destroyPdfJs, openPdf }, { pageFileName, renderPageImage }] = await Promise.all([
      import('./pdfJs'),
      import('./pdfRaster'),
    ])
    const format = settings.format as RasterFormat
    const doc = await openPdf(bytes)
    try {
      const out: File[] = []
      for (let page = 1; page <= doc.numPages; page += 1) {
        part((page - 1) / doc.numPages)
        const blob = await renderPageImage(doc, page, { format, dpi: Number(settings.dpi), quality: 0.9 })
        out.push(rename(blob, pageFileName(base(file.name), page, doc.numPages, format)))
      }
      return out
    } finally {
      await destroyPdfJs(doc)
    }
  }),

  archive: async (files, { settings }) => {
    const { zipBlob } = await import('./imagePixels')
    return [rename(await zipOf(files, zipBlob), `${fileName(String(settings.name)) || 'files'}.zip`)]
  },
}

/** A long watermark in the standard size runs off the page. */
export function markSize(text: string): number {
  return Math.max(18, Math.min(64, Math.round(900 / Math.max(text.length, 1))))
}

const fileName = (text: string) => text.replace(/[\\/:*?"<>|]/g, ' ').trim()

export async function zipOf(
  files: File[],
  zip: (entries: { name: string; data: Uint8Array }[]) => Blob,
): Promise<Blob> {
  const used = new Set<string>()
  const entries = []
  for (const file of files) entries.push({ name: uniqueName(file.name, used), data: await bytesOf(file) })
  return zip(entries)
}

/** The ids pipelineJobs.ts must describe. */
export const WORKING_STEPS = Object.keys(WORK)

export type RunOptions = {
  signal?: AbortSignal
  /** The secret of each step that has one, by its position. */
  secrets?: Readonly<Record<number, string>>
  onProgress?: (step: number, part: number) => void
}

export type RunResult = { files: File[]; notes: StepNote[] }

/** Runs every step. Throws a StepFailure that names the step and the file, and then nothing is handed out half done. */
export async function runSteps(
  steps: readonly PipelineStep[],
  input: readonly File[],
  { signal = new AbortController().signal, secrets = {}, onProgress }: RunOptions = {},
): Promise<RunResult> {
  const notes: StepNote[] = []
  let files = [...input]
  for (const [step, { toolId, settings }] of steps.entries()) {
    const job = jobFor(toolId)
    const work = Object.hasOwn(WORK, toolId) ? WORK[toolId] : undefined
    try {
      if (!job || !work) throw new Problem('This step has to be done by hand.', 'यह चरण हाथ से करना होगा।')
      signal.throwIfAborted()
      onProgress?.(step, 0)
      const made = await work(files, {
        settings: cleanSettings(job, settings),
        secret: secrets[step] ?? '',
        signal,
        progress: (part) => onProgress?.(step, part),
        note: (copy, file) => notes.push({ step, copy, file }),
      })
      signal.throwIfAborted()
      if (!made.length) throw new Problem('This step made nothing.', 'इस चरण से कुछ नहीं बना।')
      const used = new Set<string>()
      files = made.map((file) => {
        const name = uniqueName(file.name, used)
        return name === file.name ? file : rename(file, name)
      })
    } catch (cause) {
      if (signal.aborted) throw signal.reason
      if (cause instanceof FileProblem) throw new StepFailure(step, cause.cause, cause.file)
      throw new StepFailure(step, cause)
    }
  }
  const before = new Set(input.map((file) => file.name))
  return {
    // The result must not take the place of the original in the Downloads folder.
    files: files.map((file) =>
      before.has(file.name)
        ? rename(
            file,
            file.name.replace(/(\.[^.]+)?$/, (ending) => `-ready${ending}`),
          )
        : file,
    ),
    notes,
  }
}
