/// <reference lib="webworker" />
import { traceToSvg, type TraceOptions, type TracePicture, type TraceResult } from '../lib/vectorTrace'

export type TraceRequest = { picture: TracePicture; options: TraceOptions; scale: number }
export type TraceReply =
  { kind: 'progress'; done: number } | { kind: 'made'; result: TraceResult } | { kind: 'failed'; message: string }

const send = (reply: TraceReply) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply)

self.onmessage = (event: MessageEvent<TraceRequest>) => {
  try {
    const { picture, options, scale } = event.data
    send({ kind: 'made', result: traceToSvg(picture, options, scale, (done) => send({ kind: 'progress', done })) })
  } catch (error) {
    send({ kind: 'failed', message: error instanceof Error ? error.message : '' })
  }
}
