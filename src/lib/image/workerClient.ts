import type { CompressOptions, CompressResult } from './compress'
import { compressImage, decodeImage } from './compress'

type Pending = {
  resolve: (value: CompressResult) => void
  reject: (reason: Error) => void
}

let worker: Worker | null = null
let supported: boolean | null = null
let seq = 1
const pending = new Map<number, Pending>()

function failAll(reason: Error): void {
  for (const waiter of pending.values()) waiter.reject(reason)
  pending.clear()
}

function getWorker(): Worker | null {
  if (supported === false) return null
  if (worker) return worker
  try {
    worker = new Worker(new URL('../../workers/imageWorker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent) => {
      const data = event.data as { id: number; ok: boolean; result?: CompressResult; error?: string }
      const waiter = pending.get(data.id)
      if (!waiter) return
      pending.delete(data.id)
      if (data.ok && data.result) waiter.resolve(data.result)
      else waiter.reject(new Error(data.error || 'Worker failed'))
    }
    worker.onerror = () => {
      supported = false
      worker?.terminate()
      worker = null
      failAll(new Error('Image worker crashed.'))
    }
    supported = true
    return worker
  } catch {
    supported = false
    return null
  }
}

const ask = (w: Worker, file: Blob, options: CompressOptions, bitmap?: ImageBitmap) =>
  new Promise<CompressResult>((resolve, reject) => {
    const id = seq++
    pending.set(id, { resolve, reject })
    w.postMessage({ id, file, options, bitmap }, bitmap ? [bitmap] : [])
  })

/**
 * Compresses away from the page, so that it stays usable. Some pictures only
 * open in the page (HEIC, SVG): those are opened here and the rest of the work
 * still goes to the worker.
 */
export async function compressInWorker(file: Blob, options: CompressOptions): Promise<CompressResult> {
  const w = typeof Worker !== 'undefined' ? getWorker() : null
  if (!w) return compressImage(file, options)
  try {
    return await ask(w, file, options)
  } catch {
    const picture = await decodeImage(file)
    const bitmap = 'close' in picture ? picture : await createImageBitmap(picture)
    const again = getWorker()
    return again ? ask(again, file, options, bitmap) : compressImage(file, options, bitmap)
  }
}
