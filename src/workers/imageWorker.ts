import { compressImage, type CompressOptions, type CompressResult } from '../lib/image/compress'

export type WorkerRequest = {
  id: number
  file: Blob
  options: CompressOptions
  /** The picture itself, when only the page was able to open it. */
  bitmap?: ImageBitmap
}

export type WorkerResponse = {
  id: number
  ok: boolean
  result?: CompressResult
  error?: string
}

const answer = (response: WorkerResponse) => (self as unknown as Worker).postMessage(response)

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, file, options, bitmap } = event.data
  try {
    answer({ id, ok: true, result: await compressImage(file, options, bitmap) })
  } catch (err) {
    answer({ id, ok: false, error: err instanceof Error ? err.message : 'Image worker failed.' })
  }
}
