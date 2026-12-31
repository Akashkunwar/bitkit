/** Reads the words in a picture with Tesseract, in a background worker. */
import type { Block, Worker as Tesseract } from 'tesseract.js'
import {
  dropOlder,
  engineUrl,
  OCR_ASSETS,
  OCR_DATA,
  TESSERACT,
  type EngineAsset,
  type OcrLanguage,
} from './engineAssets'
import { isLoadFailure } from './loadFailure'
import { ocrFiles } from './ocrLanguages'
import { gunzip, isGzip } from './tar'

export type OcrStep = { step: 'download'; percent: number } | { step: 'engine' } | { step: 'reading'; percent: number }

/** `code` lets the page word the message in the visitor's language. */
export class OcrError extends Error {
  constructor(readonly code: 'download' | 'reload' | 'engine' | 'picture') {
    super(code)
    this.name = 'OcrError'
  }
}

/** One word, in pixels from the top left of the picture. Words of one line share their top and height. */
export type OcrWord = {
  text: string
  x: number
  y: number
  width: number
  height: number
  /** How sure the engine is, 0 to 100. */
  confidence: number
}

export type OcrReading = {
  text: string
  confidence: number
  words: OcrWord[]
  /** Most lines run up or down the picture. The engine can read those, but the page still lies on its side. */
  sideways?: boolean
}

/** `columns` finds columns and reads them one after another; `rows` reads straight across, for receipts and tables. */
export type OcrLayout = 'columns' | 'rows'

let engine: Promise<Tesseract> | null = null
let speaks = ''
let report: (step: OcrStep) => void = () => undefined

/** A module with one function made of these instructions. A browser that does not know them calls it invalid. */
function knows(...body: number[]): boolean {
  const code = [0, ...body, 11]
  const start = [0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0]
  return WebAssembly.validate(new Uint8Array([...start, 10, code.length + 2, 1, code.length, ...code]))
}

/** The fastest build this browser can run. */
export async function pickCore(): Promise<EngineAsset> {
  // i8x16.relaxed_swizzle of two splats, then i8x16.popcnt of one.
  if (knows(65, 1, 253, 15, 65, 2, 253, 15, 253, 128, 2)) return OCR_ASSETS.relaxed
  return knows(65, 0, 253, 15, 253, 98) ? OCR_ASSETS.simd : OCR_ASSETS.plain
}

/** What a first use downloads, in bytes. The three cores are within 10 KB of each other. */
export const OCR_BYTES = OCR_ASSETS.worker.bytes + OCR_ASSETS.simd.bytes + OCR_ASSETS.english.bytes

/**
 * Tesseract fetches its own files and says nothing until they are all in. Fetching them first shows how far along the
 * download is, tells a lost connection from a broken engine, and leaves them in the browser's cache for Tesseract.
 */
async function fetchAhead(assets: EngineAsset[]): Promise<Uint8Array[]> {
  const total = assets.reduce((sum, asset) => sum + asset.bytes, 0)
  const control = new AbortController()
  let done = 0
  report({ step: 'download', percent: 0 })
  const one = async (asset: EngineAsset): Promise<Uint8Array> => {
    const response = await fetch(engineUrl(asset), { signal: control.signal })
    if (!response.ok || !response.body) throw new Error(`status ${response.status}`)
    const reader = response.body.getReader()
    const parts: Uint8Array<ArrayBuffer>[] = []
    for (;;) {
      const part = await reader.read()
      if (part.done || control.signal.aborted) return new Uint8Array(await new Blob(parts).arrayBuffer())
      parts.push(part.value)
      done += part.value.length
      report({ step: 'download', percent: Math.min(100, Math.floor((done / total) * 100)) })
    }
  }
  try {
    return await Promise.all(assets.map(one))
  } catch (error) {
    // The others would go on reporting progress for a download that has already failed.
    control.abort()
    throw error
  }
}

async function loadTesseract() {
  try {
    const { createWorker, OEM } = await import('tesseract.js')
    return { createWorker, OEM }
  } catch (error) {
    // A browser remembers a script that did not arrive, so only loading the page again helps.
    throw new OcrError(isLoadFailure(error) ? 'reload' : 'engine')
  }
}

/** The language files are packed. A server that says so in its headers has the browser unpack them on the way. */
const unpacked = (data: Uint8Array) => (isGzip(data) ? gunzip(data) : Promise.resolve(data))

async function start(languages: readonly OcrLanguage[]): Promise<Tesseract> {
  const { createWorker, OEM } = await loadTesseract()
  const core = await pickCore()
  const [first, ...others] = languages
  let data: Uint8Array[]
  try {
    const files = await fetchAhead([OCR_ASSETS.worker, core, ...languages.map((code) => OCR_DATA[code])])
    data = files.slice(3)
  } catch {
    throw new OcrError('download')
  }
  void dropOlder(TESSERACT).catch(() => undefined)
  report({ step: 'engine' })
  try {
    // Tesseract looks for every language in one folder, which is not where development has them. The others are handed
    // over as files. It then asks for those this list does not name, so they are added to it.
    const known: string[] = [first]
    const worker = await createWorker(known, OEM.LSTM_ONLY, {
      workerPath: engineUrl(OCR_ASSETS.worker),
      corePath: engineUrl(core),
      langPath: engineUrl(OCR_DATA[first]).replace(/\/[^/]+$/, ''),
      // Run the file itself. The default wraps it in a blob: address, which a strict policy would have to allow.
      workerBlobURL: false,
      // The compressed file is already kept. Tesseract would keep a second, unpacked copy.
      cacheMethod: 'none',
      logger: ({ status, progress }) => {
        if (status === 'recognizing text') report({ step: 'reading', percent: Math.floor(progress * 100) })
      },
      // Without this it also throws the error where nothing can catch it.
      errorHandler: () => undefined,
    })
    for (const [i, code] of others.entries()) {
      await worker.FS('writeFile', [`./${code}.traineddata`, await unpacked(data[i])])
      known.push(code)
    }
    if (others.length) await worker.reinitialize(languages.join('+'))
    return worker
  } catch {
    throw new OcrError('engine')
  }
}

/** Makes a promise give up when the visitor stops the job. Work in a worker that was ended never answers. */
function orStopped<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work
  return new Promise((resolve, reject) => {
    const stop = () => reject(new DOMException('Stopped', 'AbortError'))
    if (signal.aborted) return stop()
    signal.addEventListener('abort', stop, { once: true })
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
  })
}

export type OcrOptions = {
  /** The languages on the page. The first one leads. */
  languages?: readonly OcrLanguage[]
  layout?: OcrLayout
  onStep?: (step: OcrStep) => void
  /** Stopping ends the engine as well, because it cannot be interrupted. */
  signal?: AbortSignal
}

/** Reads one picture and says where each word stands. */
export async function readPicture(
  picture: Blob,
  { languages = ['eng'], layout = 'columns', onStep = () => undefined, signal }: OcrOptions = {},
): Promise<OcrReading> {
  signal?.throwIfAborted()
  if (engine && speaks !== languages.join()) closeOcr()
  report = onStep
  speaks = languages.join()
  const mine = (engine ??= start(ocrFiles(languages)))
  const stop = () => {
    if (engine === mine) closeOcr()
  }
  signal?.addEventListener('abort', stop, { once: true })
  try {
    let ready: Tesseract
    try {
      ready = await orStopped(mine, signal)
    } catch (error) {
      // Forgotten, so the next try starts afresh.
      if (engine === mine) engine = null
      throw error
    }
    report({ step: 'reading', percent: 0 })
    try {
      const { data } = await orStopped(
        // Black and white are told apart place by place (Sauvola), so that text in the shadow of a photo is read too.
        ready.recognize(
          picture,
          { tessedit_pageseg_mode: layout === 'rows' ? '6' : '3', thresholding_method: '2' } as object,
          {
            text: true,
            blocks: true,
          },
        ),
        signal,
      )
      return { text: tidy(data.text), confidence: data.confidence, ...wordsIn(data.blocks ?? []) }
    } catch (error) {
      if (signal?.aborted) throw error
      throw new OcrError('picture')
    }
  } finally {
    signal?.removeEventListener('abort', stop)
  }
}

const tidy = (text: string) =>
  text
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

type Box = { x0: number; y0: number; x1: number; y1: number }

/** Taller than wide although several letters should stand side by side. */
const runsDown = ({ x0, y0, x1, y1 }: Box, letters: number) => letters > 3 && y1 - y0 > (x1 - x0) * 1.5

export function wordsIn(blocks: Block[]): { words: OcrWord[]; sideways: boolean } {
  const lines = blocks.flatMap((block) => block.paragraphs).flatMap((paragraph) => paragraph.lines)
  let down = 0
  const words = lines.flatMap((line) => {
    const upright = !runsDown(
      line.bbox,
      line.words.reduce((sum, { text }) => sum + text.length, 0),
    )
    if (!upright) down += line.words.length
    return line.words.flatMap(({ text, confidence, bbox }) => {
      // In a line that runs down the page every word has a height of its own.
      const { y0, y1 } = upright ? line.bbox : bbox
      return text.trim() && bbox.x1 > bbox.x0 && y1 > y0
        ? [{ text: text.trim(), x: bbox.x0, y: y0, width: bbox.x1 - bbox.x0, height: y1 - y0, confidence }]
        : []
    })
  })
  return { words, sideways: down > words.length / 2 }
}

/** Reads a picture of English text. */
export async function recognizeImage(
  file: Blob,
  onStep?: (step: OcrStep) => void,
): Promise<{ text: string; confidence: number }> {
  const { text, confidence } = await readPicture(file, { onStep, layout: 'rows' })
  return { text, confidence }
}

/** Gives back the memory, about 100 MB. Any reading still going on stops. */
export function closeOcr(): void {
  const running = engine
  engine = null
  report = () => undefined
  void running?.then(
    (worker) => worker.terminate(),
    () => undefined,
  )
}
