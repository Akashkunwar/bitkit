/// <reference lib="webworker" />
import { errorInfo, runCode } from '../lib/code/run'
import type { CodeErrorInfo, CodeJob, CodeResult } from '../lib/code/types'

export type CodeRequest = { id: number; job: CodeJob }
export type CodeReply = { id: number; result: CodeResult } | { id: number; error: CodeErrorInfo }

self.onmessage = async (event: MessageEvent<CodeRequest>) => {
  const { id, job } = event.data
  try {
    self.postMessage({ id, result: await runCode(job) } satisfies CodeReply)
  } catch (error) {
    self.postMessage({ id, error: errorInfo(error) } satisfies CodeReply)
  }
}
