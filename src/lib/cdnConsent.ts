import type { OcrLanguage } from './engineAssets'

/** Each of these is a download with its own size and its own source, so each has a yes of its own. */
export type EngineId =
  // OCR with English, and what it knows about each further language.
  | 'ocr'
  | `ocr-${Exclude<OcrLanguage, 'eng'>}`
  | 'cutout-object'
  | 'cutout-person'
  | 'natural-voice'
  | 'vocals'
  | `transcribe-${'quick' | 'better' | 'best'}`

const KEY = 'bitkit-cdn-engines'

/** Holds the answers when the browser refuses to store them, as some private windows do. */
const thisVisit = new Set<EngineId>()

export function hasEngineConsent(engine: EngineId): boolean {
  if (thisVisit.has(engine)) return true
  try {
    return localStorage.getItem(`${KEY}:${engine}`) === '1'
  } catch {
    return false
  }
}

export function grantEngineConsent(engine: EngineId): void {
  thisVisit.add(engine)
  try {
    localStorage.setItem(`${KEY}:${engine}`, '1')
    // An older BitKit kept one yes for several engines. Nothing reads it any more.
    localStorage.removeItem(KEY)
  } catch {
    // Remembered until the page closes.
  }
}

/** The next use asks again. engines.ts also deletes the files. */
export function revokeEngineConsent(engine: EngineId): void {
  thisVisit.delete(engine)
  try {
    localStorage.removeItem(`${KEY}:${engine}`)
  } catch {
    // Nothing was stored.
  }
}
