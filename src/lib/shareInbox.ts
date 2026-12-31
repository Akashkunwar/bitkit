/**
 * What reaches BitKit from outside the page: the phone's share menu, which goes
 * through the service worker (public/share-handler.js), and the browser
 * extension (extension/content.js).
 */

export type Shared = {
  files: File[]
  text: string
  /** The id of a tool, when the sender already chose one. */
  to?: string
}

const SHARE_CACHE = 'kit-share'

async function readShared(): Promise<Shared> {
  const shared: Shared = { files: [], text: '' }
  if (!('caches' in globalThis)) return shared
  const cache = await caches.open(SHARE_CACHE)
  const [files, text] = await Promise.all([cache.match('files'), cache.match('text')])
  if (text) shared.text = await text.text()
  if (files) {
    for (const value of (await files.formData()).values()) if (value instanceof File) shared.files.push(value)
  }
  await caches.delete(SHARE_CACHE)
  return shared
}

let reading: Promise<Shared> | null = null

/**
 * Takes what the share menu left and removes it. Two calls at the same moment
 * get the same answer: React starts every effect twice in development.
 */
export function takeShared(): Promise<Shared> {
  reading ??= readShared()
    .catch(() => ({ files: [], text: '' }))
    .finally(() => {
      reading = null
    })
  return reading
}

export type Parcel = { id: string } & ({ failed: true } | { failed: false; shared: Shared })

/** Reads a message from the extension, or null when it is anything else. */
export function readParcel(data: unknown): Parcel | null {
  if (typeof data !== 'object' || data === null) return null
  const { source, id, failed, file, name, text, to } = data as Record<string, unknown>
  if (source !== 'bitkit-extension' || typeof id !== 'string' || !id) return null
  if (failed === true) return { id, failed: true }
  const files =
    file instanceof Blob
      ? [new File([file], typeof name === 'string' && name ? name : 'file', { type: file.type })]
      : []
  const shared: Shared = { files, text: typeof text === 'string' ? text : '' }
  if (typeof to === 'string' && to) shared.to = to
  return shared.files.length || shared.text.trim() ? { id, failed: false, shared } : null
}

/** Tells the extension the parcel is here, so it stops offering it and deletes its copy. */
export function confirmParcel(id: string): void {
  window.postMessage({ source: 'bitkit-page', got: id }, window.location.origin)
}
