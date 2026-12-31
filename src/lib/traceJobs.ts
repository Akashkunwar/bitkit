/** Traces a picture in a worker, so the page stays quick. Stopping ends the worker. */
import type { TraceReply, TraceRequest } from '../workers/traceWorker'
import { decodeImage } from './image/compress'
import { sourcePixelSize } from './image/limits'
import type { TraceOptions, TracePicture, TraceResult } from './vectorTrace'

/** The longer side while tracing. Larger adds time and points, but no detail anybody sees. */
const WORK_SIDE = 1400

export type TraceSource = { picture: TracePicture; scale: number; width: number; height: number }

export async function readForTrace(file: Blob): Promise<TraceSource> {
  const source = await decodeImage(file)
  try {
    const { width, height } = sourcePixelSize(source)
    if (!width || !height) throw new Error('Could not decode this image.')
    const scale = Math.min(3, WORK_SIDE / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Canvas is unavailable.')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    return { picture: { data, width: canvas.width, height: canvas.height }, scale, width, height }
  } finally {
    if ('close' in source) source.close()
  }
}

export function tracePicture(
  source: TraceSource,
  options: TraceOptions,
  signal: AbortSignal,
  onProgress: (done: number) => void,
): Promise<TraceResult> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Stopped', 'AbortError'))
    const worker = new Worker(new URL('../workers/traceWorker.ts', import.meta.url), { type: 'module' })
    const end = () => {
      worker.terminate()
      signal.removeEventListener('abort', stop)
    }
    const stop = () => {
      end()
      reject(new DOMException('Stopped', 'AbortError'))
    }
    signal.addEventListener('abort', stop)
    worker.onmessage = (event: MessageEvent<TraceReply>) => {
      const reply = event.data
      if (reply.kind === 'progress') return onProgress(reply.done)
      end()
      if (reply.kind === 'failed') reject(new Error(reply.message))
      else resolve(reply.result)
    }
    // Running out of memory ends the worker without a message of its own.
    worker.onerror = (event) => {
      event.preventDefault()
      end()
      reject(new Error(''))
    }
    const request: TraceRequest = { picture: source.picture, options, scale: source.scale }
    worker.postMessage(request)
  })
}
