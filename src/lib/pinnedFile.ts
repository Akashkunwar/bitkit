/**
 * Large files from outside, such as speech models: fetched once, checked against their known size and SHA-256, and
 * kept in the browser. Ask first with `hasEngineConsent` from cdnConsent.ts.
 */

export type PinnedFile = { url: string; bytes: number; sha256: string }

export class DownloadError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DownloadError'
  }
}

async function isRight(file: PinnedFile, data: ArrayBuffer): Promise<boolean> {
  if (data.byteLength !== file.bytes) return false
  // Browsers only offer hashing on secure pages; the size check still applies elsewhere.
  if (!globalThis.crypto?.subtle) return true
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('') === file.sha256
}

async function download(file: PinnedFile, onBytes: (count: number) => void, signal?: AbortSignal, keep = false) {
  // What is about to be kept here must not take the same room again in the browser's own store of web files.
  const response = await fetch(file.url, { signal, cache: keep ? 'no-store' : 'default' })
  if (!response.ok || !response.body) throw new DownloadError(`The server answered ${response.status}.`)
  const bytes = new Uint8Array(file.bytes)
  const reader = response.body.getReader()
  let at = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (at + value.length > bytes.length) throw new DownloadError('The file is longer than it should be.')
    bytes.set(value, at)
    at += value.length
    onBytes(at)
  }
  if (at !== file.bytes || !(await isRight(file, bytes.buffer))) {
    throw new DownloadError('The file that arrived is not the expected one.')
  }
  return bytes.buffer
}

async function openCache(name: string): Promise<Cache | null> {
  try {
    return await caches.open(name)
  } catch {
    // Private windows can refuse storage. The file is then fetched again next time.
    return null
  }
}

/** One file, from this browser when it is there, otherwise from the internet. */
export async function getPinned(
  file: PinnedFile,
  cacheName: string,
  onBytes: (count: number) => void = () => undefined,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const cache = await openCache(cacheName)
  try {
    const kept = await (await cache?.match(file.url))?.arrayBuffer()
    if (kept && (await isRight(file, kept))) {
      onBytes(file.bytes)
      return kept
    }
  } catch {
    // A damaged copy is fetched again.
  }
  let data: ArrayBuffer
  try {
    data = await download(file, onBytes, signal, cache !== null)
  } catch (error) {
    if (signal?.aborted || error instanceof DownloadError) throw error
    throw new DownloadError(error instanceof Error ? error.message : 'No connection.')
  }
  try {
    await cache?.put(file.url, new Response(new Blob([data])))
  } catch {
    // Storage is full; the bytes are still in hand.
  }
  return data
}

/** Which of these are kept in this browser. */
export async function keptFiles(files: PinnedFile[], cacheName: string): Promise<boolean[]> {
  const cache = await openCache(cacheName)
  return Promise.all(files.map(async (file) => Boolean(await cache?.match(file.url).catch(() => undefined))))
}

export async function forgetFiles(files: PinnedFile[], cacheName: string): Promise<void> {
  const cache = await openCache(cacheName)
  await Promise.all(files.map((file) => cache?.delete(file.url)))
}
