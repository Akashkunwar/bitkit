/// <reference lib="webworker" />
import { ArchiveError, type ArchiveProblem } from '../lib/archiveError'
import { openArchive, type ArchiveList, type OpenArchive } from '../lib/archiveOpen'
import { buildArchive, type PackItem, type PackOptions } from '../lib/zipBuild'

export type ArchiveRequest =
  | { kind: 'open'; file: File }
  | { kind: 'read'; file: File; wanted: number[]; password: string }
  | { kind: 'pack'; items: PackItem[]; options: PackOptions }

export type ArchiveReply =
  | { kind: 'progress'; bytes: number }
  | { kind: 'opened'; list: ArchiveList }
  | { kind: 'file'; index: number; content: Blob }
  | { kind: 'read' }
  | { kind: 'packed'; archive: Blob }
  | { kind: 'failed'; code: ArchiveProblem }

const send = (reply: ArchiveReply) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply)

/** Kept, so that looking at one file after another does not open the archive each time. */
let open: OpenArchive | null = null

function progress(): (bytes: number) => void {
  let told = 0
  let bytes = 0
  return (more) => {
    bytes += more
    if (performance.now() - told < 100) return
    told = performance.now()
    send({ kind: 'progress', bytes })
  }
}

async function answer(request: ArchiveRequest): Promise<void> {
  if (request.kind === 'pack') {
    send({ kind: 'packed', archive: await buildArchive(request.items, request.options, progress()) })
    return
  }
  if (request.kind === 'open' || !open) open = await openArchive(request.file)
  if (request.kind === 'open') {
    const { kind, entries, skipped, system, trouble } = open
    send({ kind: 'opened', list: { kind, entries, skipped, system, trouble } })
    return
  }
  const report = progress()
  const seen = new Map<number, number>()
  await open.read(
    request.wanted,
    request.password,
    (index, content) => {
      report(content.size - (seen.get(index) ?? 0))
      send({ kind: 'file', index, content })
    },
    (index, bytes) => {
      report(bytes - (seen.get(index) ?? 0))
      seen.set(index, bytes)
    },
  )
  send({ kind: 'read' })
}

self.onmessage = (event: MessageEvent<ArchiveRequest>) => {
  answer(event.data).catch((error: unknown) => {
    const short = error instanceof RangeError || (error instanceof Error && /memory|allocat/i.test(error.message))
    send({ kind: 'failed', code: error instanceof ArchiveError ? error.code : short ? 'large' : 'damaged' })
  })
}
