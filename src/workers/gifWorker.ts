/// <reference lib="webworker" />
import { parseGif, type ParsedGif } from '../lib/gifDecode'
import { editGif, type GifEdit, type GifJob } from '../lib/gifEdit'

export type GifRequest = { bytes: ArrayBuffer; edit?: GifEdit }
export type GifReply =
  | { kind: 'progress'; done: number }
  | { kind: 'opened'; gif: ParsedGif }
  | { kind: 'made'; job: GifJob }
  | { kind: 'failed'; message: string }

const send = (reply: GifReply, move: Transferable[] = []) =>
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply, move)

self.onmessage = (event: MessageEvent<GifRequest>) => {
  try {
    const { bytes, edit } = event.data
    const gif = parseGif(new Uint8Array(bytes))
    if (!edit) {
      send(
        { kind: 'opened', gif },
        gif.frames.map((frame) => frame.indices.buffer as ArrayBuffer),
      )
      return
    }
    let told = 0
    const job = editGif(gif, edit, (done) => {
      if (done - told < 0.01) return
      told = done
      send({ kind: 'progress', done })
    })
    send({ kind: 'made', job }, [job.bytes.buffer as ArrayBuffer])
  } catch (error) {
    send({ kind: 'failed', message: error instanceof Error ? error.message : '' })
  }
}
