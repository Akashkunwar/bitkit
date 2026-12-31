/// <reference lib="webworker" />
import { encodeAnimation, type AnimJob, type AnimMade } from '../lib/animEncode'

/** The page draws the frames, one each time this worker asks. */
export type AnimRequest = { kind: 'start'; job: AnimJob } | { kind: 'frame'; rgba: ArrayBuffer }
export type AnimReply =
  | { kind: 'want'; index: number }
  | { kind: 'progress'; done: number }
  | { kind: 'made'; made: AnimMade }
  | { kind: 'failed'; message: string }

const send = (reply: AnimReply, move: Transferable[] = []) =>
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply, move)

let arrived: ((rgba: Uint8ClampedArray) => void) | null = null

const frameAt = (index: number) =>
  new Promise<Uint8ClampedArray>((resolve) => {
    arrived = resolve
    send({ kind: 'want', index })
  })

let canvas: OffscreenCanvas | null = null
async function stillWebp(rgba: Uint8ClampedArray, width: number, height: number, quality: number) {
  canvas ??= new OffscreenCanvas(width, height)
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('')
  ctx.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0)
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality })
  return new Uint8Array(await blob.arrayBuffer())
}

self.onmessage = async (event: MessageEvent<AnimRequest>) => {
  const request = event.data
  if (request.kind === 'frame') {
    arrived?.(new Uint8ClampedArray(request.rgba))
    return
  }
  let told = 0
  try {
    const made = await encodeAnimation(request.job, frameAt, stillWebp, (done) => {
      if (done - told < 0.01) return
      told = done
      send({ kind: 'progress', done })
    })
    send({ kind: 'made', made }, [made.bytes.buffer as ArrayBuffer])
  } catch (error) {
    send({ kind: 'failed', message: error instanceof Error ? error.message : '' })
  }
}
