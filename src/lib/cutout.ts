import { decodeImage } from './image/compress'
import { sourcePixelSize, stageDownscale } from './image/limits'
import { applyMask, objectInput, objectMask, OBJECT_SIZE, type Mask } from './cutoutMask'
import { dropOlder, engineUrl, MEDIAPIPE, PERSON_ASSETS } from './engineAssets'
import { CUTOUT_CACHE, OBJECT_MODEL, PERSON_MODEL } from './engineFiles'
import { getPinned, type PinnedFile } from './pinnedFile'
import type { CutoutRequest, CutoutResponse } from '../workers/cutoutWorker'
import type { ImageSegmenter } from '@mediapipe/tasks-vision'

/** `object` finds whatever stands out: a product, a plate, a pet or a person. `person` only knows people. */
export type Subject = 'object' | 'person'

export type CutoutStep = { step: 'model'; percent: number } | { step: 'engine' } | { step: 'finding' }

/** The photo and the raw mask, kept so the edge can be changed without running the model again. */
export type Segmented = { picture: HTMLCanvasElement; mask: Mask }

/** `code` lets the page word the message in the visitor's language. */
export class CutoutError extends Error {
  constructor(
    readonly code: 'download' | 'engine' | 'nothing' | 'canvas',
    message: string,
  ) {
    super(message)
    this.name = 'CutoutError'
  }
}

/** The model from this browser when it is there, otherwise from the internet, and checked either way. */
async function fetchModel(file: PinnedFile, onStep: (step: CutoutStep) => void): Promise<ArrayBuffer> {
  try {
    return await getPinned(file, CUTOUT_CACHE, (count) => {
      onStep({ step: 'model', percent: Math.floor((count / file.bytes) * 100) })
    })
  } catch {
    throw new CutoutError('download', 'Could not download the model. Check your connection and try again.')
  }
}

type Waiting = { resolve: (scores?: Float32Array) => void; reject: (reason: Error) => void }

const waiting = new Map<number, Waiting>()
let worker: Worker | null = null
let sequence = 0

function dropWorker(): void {
  worker?.terminate()
  worker = null
  // Whatever is still queued would otherwise wait for an answer that never comes.
  for (const { reject } of waiting.values()) reject(new Error('worker'))
  waiting.clear()
}

/** Sends the worker the model or a photo, and settles when it answers. */
function ask(request: Omit<CutoutRequest, 'id'>, handOver: Transferable[] = []): Promise<Float32Array | undefined> {
  if (!worker) {
    worker = new Worker(new URL('../workers/cutoutWorker.ts', import.meta.url), { type: 'module' })
    worker.onerror = dropWorker
    worker.onmessage = ({ data }: MessageEvent<CutoutResponse>) => {
      const job = waiting.get(data.id)
      waiting.delete(data.id)
      if (data.error) job?.reject(new Error(data.error))
      else job?.resolve(data.scores)
    }
  }
  const running = worker
  const id = (sequence += 1)
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    running.postMessage({ id, ...request } satisfies CutoutRequest, handOver)
  })
}

let engine: Promise<unknown> | null = null
let report: (step: CutoutStep) => void = () => undefined

/** Runs the object model away from the page, which would otherwise freeze for a second or more on a phone. */
async function objectScores(input: Float32Array, onStep: (step: CutoutStep) => void): Promise<Float32Array> {
  // A second photo picked during the first download joins it and takes over its progress.
  report = onStep
  try {
    engine ??= fetchModel(OBJECT_MODEL, (step) => report(step)).then((model) => {
      report({ step: 'engine' })
      return ask({ model }, [model])
    })
    await engine
    onStep({ step: 'finding' })
    const scores = await ask({ input })
    if (!scores) throw new Error('no scores')
    return scores
  } catch (error) {
    // Start afresh next time, or one lost connection would fail every later photo.
    engine = null
    dropWorker()
    if (error instanceof CutoutError) throw error
    throw new CutoutError('engine', 'The cutout engine could not start. Reload the page and try again.')
  }
}

function smallCopy(picture: HTMLCanvasElement): Uint8ClampedArray {
  const canvas = document.createElement('canvas')
  canvas.width = OBJECT_SIZE
  canvas.height = OBJECT_SIZE
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new CutoutError('canvas', 'Canvas is unavailable in this browser.')
  // Clear areas are shown to the model as white; it was never trained on transparency.
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, OBJECT_SIZE, OBJECT_SIZE)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(picture, 0, 0, OBJECT_SIZE, OBJECT_SIZE)
  return ctx.getImageData(0, 0, OBJECT_SIZE, OBJECT_SIZE).data
}

let person: Promise<ImageSegmenter> | null = null

async function createPersonModel(model: ArrayBuffer): Promise<ImageSegmenter> {
  const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision')
  const simd = await FilesetResolver.isSimdSupported()
  const files = {
    wasmLoaderPath: engineUrl(simd ? PERSON_ASSETS.loader : PERSON_ASSETS.plainLoader),
    wasmBinaryPath: engineUrl(simd ? PERSON_ASSETS.binary : PERSON_ASSETS.plainBinary),
  }
  const open = (delegate: 'GPU' | 'CPU') =>
    ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: new Uint8Array(model.slice(0)), delegate },
      runningMode: 'IMAGE',
      outputConfidenceMasks: true,
    })
  const ready = await open('GPU').catch(() => open('CPU'))
  void dropOlder(MEDIAPIPE).catch(() => undefined)
  return ready
}

async function personMask(picture: HTMLCanvasElement, onStep: (step: CutoutStep) => void): Promise<Mask> {
  if (!person) {
    person = fetchModel(PERSON_MODEL, onStep).then((model) => {
      onStep({ step: 'engine' })
      return createPersonModel(model)
    })
    // A failed download must not be remembered, or every later try would fail too.
    person.catch(() => (person = null))
  }
  let segmenter: ImageSegmenter
  try {
    segmenter = await person
  } catch (error) {
    if (error instanceof CutoutError) throw error
    throw new CutoutError('engine', 'The cutout engine could not start. Reload the page and try again.')
  }
  onStep({ step: 'finding' })
  const result = segmenter.segment(picture)
  const mask = result.confidenceMasks?.[0]
  if (!mask) throw new CutoutError('engine', 'The model did not return a mask.')
  const kept = { data: mask.getAsFloat32Array().slice(), width: mask.width, height: mask.height }
  mask.close()
  result.close()
  return kept
}

async function loadPicture(file: Blob): Promise<HTMLCanvasElement> {
  const source = await decodeImage(file)
  const full = sourcePixelSize(source)
  const { width, height } = stageDownscale(full.width, full.height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new CutoutError('canvas', 'Canvas is unavailable in this browser.')
  ctx.drawImage(source, 0, 0, width, height)
  if ('close' in source) source.close()
  return canvas
}

/** Finds the subject. Throws `nothing` when no part of the photo stands out. */
export async function segmentPhoto(
  file: Blob,
  subject: Subject,
  onStep: (step: CutoutStep) => void = () => undefined,
): Promise<Segmented> {
  const picture = await loadPicture(file)
  const mask =
    subject === 'person'
      ? await personMask(picture, onStep)
      : objectMask(await objectScores(objectInput(smallCopy(picture)), onStep))
  if (!mask) throw new CutoutError('nothing', 'Nothing in this photo stands out from the background.')
  return { picture, mask }
}

/** The photo as a PNG with the background see-through. `edge` is how sure the model has to be, 0 to 1. */
export async function renderCutout({ picture, mask }: Segmented, edge: number, invert: boolean): Promise<Blob> {
  const { width, height } = picture
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new CutoutError('canvas', 'Canvas is unavailable in this browser.')
  ctx.drawImage(picture, 0, 0)
  const image = ctx.getImageData(0, 0, width, height)
  applyMask(image.data, width, height, mask, edge, invert)
  ctx.putImageData(image, 0, 0)
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new CutoutError('canvas', 'Could not save the picture as PNG.'))),
      'image/png',
    )
  })
}
