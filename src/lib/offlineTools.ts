/**
 * Which tools work without a connection on this device, and storing more of them.
 *
 * The build lists the files each tool needs (scripts/offline-files.ts). What is
 * stored is read from the browser's own cache every time, so the answer is true
 * even after the browser has cleared something.
 */

/** The list as scripts/offline-files.ts writes it, which says what each part is for. */
export type OfflineFiles = {
  /** Address under the site, and size in bytes. The other lists are positions in this one. */
  files: [string, number][]
  shell: number[]
  tools: Record<string, number[]>
  engines: Record<string, number[]>
  extras: number[]
}

/** Also named in scripts/pwa-options.ts and public/offline-handler.js. */
const TOOL_CACHE = 'kit-tools'
const LIST = '/offline-files.json'

/**
 * Tools that cannot do their work without an engine that asks before it
 * downloads, so the build does not list it. One of the sets has to be stored in
 * full. See src/lib/engineAssets.ts and src/lib/engineFiles.ts for the names.
 */
const ENGINES: Record<string, RegExp[][]> = {
  ocr: [[/tesseract-[^/]+\/worker/, /tesseract-[^/]+\/core-/, /\.traineddata/]],
  cutout: [
    [/mediapipe-[^/]+\/vision[^/]*\.js$/, /mediapipe-[^/]+\/vision[^/]*\.wasm$/, /selfie_segmenter/],
    [/\/ort-wasm/, /u2netp/],
  ],
  transcribe: [[/\/ort-wasm/, /whisper-[^/]+\/.*\/encoder_model/, /whisper-[^/]+\/.*\/decoder_model/]],
}

let list: Promise<OfflineFiles | null> | null = null

/** Parts that only ever arrive after a yes, which the tool itself asks for. */
const asksFirst = (path: string) => /\/ort[-.]/.test(path)

/** Null in development, and in a browser that has not stored the app yet. */
export function loadOfflineList(): Promise<OfflineFiles | null> {
  list ??= fetch(LIST)
    .then((response) => (response.ok ? (response.json() as Promise<OfflineFiles>) : null))
    .catch(() => null)
    .then((found) => {
      if (!found) list = null
      return found
    })
  return list
}

/** The addresses of everything stored: our own files as paths, others in full. */
async function stored(): Promise<Set<string>> {
  const found = new Set<string>()
  if (!('caches' in globalThis)) return found
  for (const name of await caches.keys()) {
    if (name === 'kit-share') continue
    for (const { url } of await (await caches.open(name)).keys()) {
      const { origin, pathname } = new URL(url)
      found.add(origin === location.origin ? pathname.slice(1) : url)
    }
  }
  return found
}

export type OfflineState = {
  /** Ids of the tools that work now without a connection. */
  ready: Set<string>
  /** Ids of every tool in the list. */
  all: string[]
  /** Ids of tools that wait for an engine nobody has said yes to yet. The tool itself asks. */
  askFirst: Set<string>
  /** Bytes still to fetch to store every tool, without the engines. */
  missing: number
}

export function offlineStateOf(list: OfflineFiles, have: Set<string>): OfflineState {
  const has = (at: number) => have.has(list.files[at][0])
  const names = [...have]
  const stored = (engine: RegExp[]) => engine.every((part) => names.some((name) => part.test(name)))
  const all = Object.keys(list.tools)
  const askFirst = new Set(all.filter((id) => ENGINES[id] && !ENGINES[id].some(stored)))
  const hasEngines = (id: string) => (list.engines[id] ?? []).every((at) => asksFirst(list.files[at][0]) || has(at))
  const lacking = new Set(
    Object.values(list.tools)
      .flat()
      .filter((at) => !has(at)),
  )
  return {
    ready: new Set(all.filter((id) => !askFirst.has(id) && list.tools[id].every(has) && hasEngines(id))),
    all,
    askFirst,
    missing: [...lacking].reduce((sum, at) => sum + list.files[at][1], 0),
  }
}

export async function offlineState(): Promise<OfflineState | null> {
  const files = await loadOfflineList()
  return files ? offlineStateOf(files, await stored()) : null
}

type StoreOptions = {
  signal?: AbortSignal
  /** Called with bytes stored so far, and bytes in all. */
  onProgress?: (done: number, total: number) => void
  /** Leaves out tools that would take the total over this many bytes. */
  limit?: number
  /** Also the engines these tools need, except those that ask first. */
  engines?: boolean
}

/**
 * Stores what these tools need, in the order given. Resolves to false when it
 * could not finish: the connection went, or the browser has no room.
 */
export async function storeTools(
  ids: string[],
  { signal, onProgress, limit, engines }: StoreOptions = {},
): Promise<boolean> {
  const files = await loadOfflineList()
  if (!files || !('caches' in globalThis)) return false
  const have = await stored()
  const queue: [string, number][] = []
  let total = 0
  for (const id of ids) {
    const parts = [...(files.tools[id] ?? []), ...(engines ? (files.engines[id] ?? []) : [])]
    const lacking = parts.map((at) => files.files[at]).filter(([path]) => !have.has(path) && !asksFirst(path))
    const size = lacking.reduce((sum, [, bytes]) => sum + bytes, 0)
    if (limit !== undefined && total + size > limit) continue
    for (const file of lacking) {
      queue.push(file)
      have.add(file[0])
    }
    total += size
  }
  const cache = await caches.open(TOOL_CACHE)
  let done = 0
  let failed = false
  const next = async () => {
    for (let file = queue.shift(); file && !failed && !signal?.aborted; file = queue.shift()) {
      try {
        const response = await fetch(`/${file[0]}`, { signal })
        // A page in place of a script would break the tool for good.
        const real = response.status === 200 && !response.headers.get('content-type')?.includes('text/html')
        if (!real) throw new Error(`${file[0]} is not there.`)
        await cache.put(`/${file[0]}`, response)
        done += file[1]
        onProgress?.(done, total)
      } catch {
        failed = true
      }
    }
  }
  await Promise.all([next(), next(), next()])
  changed()
  return !failed && !signal?.aborted
}

/** Takes the stored tools off the device. The app itself stays. */
export async function forgetTools(): Promise<void> {
  await caches.delete(TOOL_CACHE)
  changed()
}

/** Bytes that are ours to give back: everything in the tools' own store. */
export async function storedToolBytes(): Promise<number> {
  const files = await loadOfflineList()
  if (!files || !('caches' in globalThis)) return 0
  const have = new Set((await (await caches.open(TOOL_CACHE)).keys()).map(({ url }) => new URL(url).pathname.slice(1)))
  return files.files.reduce((sum, [path, bytes]) => sum + (have.has(path) ? bytes : 0), 0)
}

// ---- Following changes ----

const watchers = new Set<() => void>()

function changed(): void {
  for (const watcher of watchers) watcher()
}

/** Calls back when tools were stored or removed in this tab. */
export function watchOfflineTools(watcher: () => void): () => void {
  watchers.add(watcher)
  return () => watchers.delete(watcher)
}
