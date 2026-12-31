/** Opens and changes GIFs in a worker, so the page stays quick. Stopping ends the worker. */
import type { GifReply, GifRequest } from '../workers/gifWorker'
import type { ParsedGif } from './gifDecode'
import type { GifEdit, GifJob } from './gifEdit'

function ask(
  request: GifRequest,
  signal: AbortSignal | undefined,
  onProgress?: (done: number) => void,
): Promise<GifReply> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/gifWorker.ts', import.meta.url), { type: 'module' })
    const end = () => {
      worker.terminate()
      signal?.removeEventListener('abort', stop)
    }
    const stop = () => {
      end()
      reject(new DOMException('Stopped', 'AbortError'))
    }
    if (signal?.aborted) return stop()
    signal?.addEventListener('abort', stop)
    worker.onmessage = (event: MessageEvent<GifReply>) => {
      const reply = event.data
      if (reply.kind === 'progress') return onProgress?.(reply.done)
      end()
      if (reply.kind === 'failed') reject(new Error(reply.message))
      else resolve(reply)
    }
    // Running out of memory ends the worker without a message of its own.
    worker.onerror = (event) => {
      event.preventDefault()
      end()
      reject(new Error(''))
    }
    worker.postMessage(request)
  })
}

export async function openGif(bytes: ArrayBuffer, signal?: AbortSignal): Promise<ParsedGif> {
  const reply = await ask({ bytes }, signal)
  if (reply.kind !== 'opened') throw new Error('')
  return reply.gif
}

export async function makeGif(
  bytes: ArrayBuffer,
  edit: GifEdit,
  signal?: AbortSignal,
  onProgress?: (done: number) => void,
): Promise<GifJob> {
  const reply = await ask({ bytes, edit }, signal, onProgress)
  if (reply.kind !== 'made') throw new Error('')
  return reply.job
}
