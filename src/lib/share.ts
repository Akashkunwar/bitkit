import { noteWorkSaved } from './unsaved'

/**
 * The phone's share sheet: send a result straight to WhatsApp, Mail or Photos
 * instead of downloading it, finding it and sharing it from there.
 */

export type Shared = 'shared' | 'cancelled' | 'blocked' | 'failed'

/** Chrome refuses these endings, though the same words are welcome as plain text. */
const AS_TEXT = /\.(md|markdown|json|srt|vtt|ya?ml|toml|sql|ics|log)$/i

function shareable(file: File): File {
  return AS_TEXT.test(file.name) && file.type !== 'text/plain'
    ? new File([file], `${file.name}.txt`, { type: 'text/plain' })
    : file
}

export type SharePayload = { files?: File[]; text?: string }

function sheetData({ files, text }: SharePayload): ShareData | null {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return null
  if (files?.length) {
    const data = { files: files.map(shareable) }
    return navigator.canShare?.(data) ? data : null
  }
  return text?.trim() ? { text } : null
}

/** Whether this device has a share sheet that would take it. */
export function canShare(payload: SharePayload): boolean {
  return sheetData(payload) !== null
}

/**
 * Opens the share sheet. Call it straight from a press: the browser answers
 * `blocked` when too much time has gone by since the last one.
 */
export async function shareOut(payload: SharePayload): Promise<Shared> {
  const data = sheetData(payload)
  if (!data) return 'failed'
  try {
    await navigator.share(data)
    noteWorkSaved()
    return 'shared'
  } catch (err) {
    const name = err instanceof Error || err instanceof DOMException ? err.name : ''
    if (name === 'AbortError') return 'cancelled'
    return name === 'NotAllowedError' ? 'blocked' : 'failed'
  }
}
