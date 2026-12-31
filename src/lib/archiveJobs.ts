/** Packing and unpacking in a worker, so that the page stays quick whatever the size. */
import type { ArchiveReply, ArchiveRequest } from '../workers/archiveWorker'
import { ArchiveError } from './archiveError'
import type { ArchiveList } from './archiveOpen'
import type { PackItem, PackOptions } from './zipBuild'

type Watch = {
  signal?: AbortSignal
  /** Bytes gone through so far. */
  onBytes?: (bytes: number) => void
}

const newWorker = () => new Worker(new URL('../workers/archiveWorker.ts', import.meta.url), { type: 'module' })

function ask(
  worker: Worker,
  request: ArchiveRequest,
  { signal, onBytes }: Watch,
  onFile: (index: number, content: Blob) => void = () => undefined,
): Promise<ArchiveReply> {
  return new Promise((resolve, reject) => {
    const end = () => {
      signal?.removeEventListener('abort', stop)
      worker.onmessage = null
      worker.onerror = null
    }
    const stop = () => {
      end()
      reject(new DOMException('Stopped', 'AbortError'))
    }
    if (signal?.aborted) return stop()
    signal?.addEventListener('abort', stop)
    worker.onmessage = (event: MessageEvent<ArchiveReply>) => {
      const reply = event.data
      if (reply.kind === 'progress') return onBytes?.(reply.bytes)
      if (reply.kind === 'file') return onFile(reply.index, reply.content)
      end()
      if (reply.kind === 'failed') reject(new ArchiveError(reply.code))
      else resolve(reply)
    }
    // Running out of memory ends the worker without a message of its own; so does a script that did not arrive.
    worker.onerror = (event) => {
      event.preventDefault()
      end()
      reject(new ArchiveError(event.message ? 'large' : 'engine'))
    }
    worker.postMessage(request)
  })
}

/**
 * Packs files into a ZIP or .tar.gz. Any tool with more than a few small files
 * should use this: `zipStore` holds up the page while it works.
 *
 *   const zip = await packFiles(files.map((file) => ({ name: file.name, data: file })))
 */
export async function packFiles(
  items: PackItem[],
  options: Partial<PackOptions> = {},
  watch: Watch = {},
): Promise<Blob> {
  const all: PackOptions = { format: 'zip', compress: false, ...options }
  // Tests and very old browsers have no workers.
  if (typeof Worker === 'undefined') return (await import('./zipBuild')).buildArchive(items, all)
  const worker = newWorker()
  try {
    const reply = await ask(worker, { kind: 'pack', items, options: all }, watch)
    if (reply.kind !== 'packed') throw new ArchiveError('damaged')
    return reply.archive
  } finally {
    worker.terminate()
  }
}

/** One opened archive. It keeps its worker until `close`, so looking at a second file is quick. */
export class ArchiveSession {
  private worker: Worker | null = null

  constructor(readonly file: File) {}

  private async run(
    request: ArchiveRequest,
    watch: Watch,
    onFile?: (index: number, content: Blob) => void,
  ): Promise<ArchiveReply> {
    const worker = (this.worker ??= newWorker())
    try {
      return await ask(worker, request, watch, onFile)
    } catch (error) {
      // After a failure or a stop nothing inside can be trusted. The next question starts a new one.
      this.close()
      throw error
    }
  }

  async open(watch: Watch = {}): Promise<ArchiveList> {
    const reply = await this.run({ kind: 'open', file: this.file }, watch)
    if (reply.kind !== 'opened') throw new ArchiveError('damaged')
    return reply.list
  }

  async read(
    wanted: number[],
    password: string,
    onFile: (index: number, content: Blob) => void,
    watch: Watch = {},
  ): Promise<void> {
    await this.run({ kind: 'read', file: this.file, wanted, password }, watch, onFile)
  }

  async readOne(index: number, password: string, watch: Watch = {}): Promise<Blob> {
    let found: Blob | null = null
    await this.read([index], password, (_, content) => (found = content), watch)
    if (!found) throw new ArchiveError('damaged')
    return found
  }

  close(): void {
    this.worker?.terminate()
    this.worker = null
  }
}
