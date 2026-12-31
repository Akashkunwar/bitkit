/** Sends formatting jobs to a worker, so a long file never freezes the page and can be stopped. */
import type { CodeReply, CodeRequest } from '../../workers/codeWorker'
import { CodeError, type CodeJob, type CodeResult } from './types'

let worker: Worker | null = null
let sequence = 0
let stopCurrent: (() => void) | null = null

/** Stops the running job, if there is one. The engines stay loaded for the next job otherwise. */
export function cancelCode(): void {
  if (stopCurrent) stopCode()
}

/** Stops everything and frees the engines. */
export function stopCode(): void {
  worker?.terminate()
  worker = null
  stopCurrent?.()
  stopCurrent = null
}

/** Resolves to null when the job was stopped, or replaced by a newer one. */
export function runCodeJob(job: CodeJob): Promise<CodeResult | null> {
  cancelCode()
  sequence += 1
  const id = sequence
  return new Promise((resolve, reject) => {
    const fail = (detail?: string) => {
      stopCurrent = null
      stopCode()
      reject(new CodeError({ reason: 'engine', detail }))
    }
    try {
      worker ??= new Worker(new URL('../../workers/codeWorker.ts', import.meta.url), { type: 'module' })
    } catch (error) {
      fail(error instanceof Error ? error.message : undefined)
      return
    }
    stopCurrent = () => resolve(null)
    worker.onerror = (event) => {
      event.preventDefault()
      fail(event.message)
    }
    worker.onmessage = (event: MessageEvent<CodeReply>) => {
      const reply = event.data
      if (reply.id !== id) return
      stopCurrent = null
      if ('result' in reply) resolve(reply.result)
      else {
        // Some browsers remember a failed download for as long as the worker lives, so the next try gets a new one.
        if (reply.error.reason === 'engine') stopCode()
        reject(new CodeError(reply.error))
      }
    }
    worker.postMessage({ id, job } satisfies CodeRequest)
  })
}
