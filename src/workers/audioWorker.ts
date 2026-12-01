/// <reference lib="webworker" />
import { handleAudioJob, transferablesOf, type WorkerReply, type WorkerRequest } from '../lib/audioJobs'

const scope = self as unknown as DedicatedWorkerGlobalScope

scope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, job } = event.data
  const send = (reply: WorkerReply, transfer: Transferable[] = []) => scope.postMessage(reply, transfer)
  handleAudioJob(job, (progress) => send({ id, kind: 'progress', progress })).then(
    (result) => send({ id, kind: 'done', result }, transferablesOf(result)),
    (err: unknown) =>
      send({ id, kind: 'error', message: err instanceof Error ? err.message : 'The audio job failed.' }),
  )
}
