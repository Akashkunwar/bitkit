/**
 * What BitKit keeps in localStorage and sessionStorage. Every name starts with
 * "bitkit-" or "bitkit.", so clearing and backing up find a new one without a
 * list to keep up to date.
 */

const OURS = /^bitkit[-.]/

/** True of this browser, or of one visit, and wrong or useless anywhere else. */
const THIS_BROWSER = [
  // Permission to download is given on each device.
  'bitkit-cdn-',
  'bitkit-install-dismissed',
  // Keeping results for a day is a choice about who else uses this device.
  'bitkit-keep-results',
  // The browser was asked to keep the data.
  'bitkit-kept-asked',
  // Words from a note that had not been saved yet when a page closed.
  'bitkit-notes-unsaved',
  // What went wrong in this tab.
  'bitkit-problems',
  'bitkit-seen-tools',
]

/** Whether a backup may hold this localStorage value. Restoring asks too, so a doctored file cannot write anything else. */
export function goesInBackup(key: string): boolean {
  return OURS.test(key) && !THIS_BROWSER.some((name) => key.startsWith(name))
}

/** Saved settings (db.prefs) that mean something only here, such as the folder backups go to. */
export const DEVICE_PREF = 'device:'

const HEALTH = 'tool-settings:health'

/**
 * Saved settings that would do harm in the wrong hands: keys that make login
 * codes, bank details, signatures, answers in forms, and health details. They
 * go into a file that anyone can open only when the visitor says so.
 */
export const PRIVATE_KEYS = [
  ...['totp-accounts', 'bizdocs-profile', 'bizdocs-drafts', 'invoice-draft'],
  ...['pdf-signatures', 'form-progress', 'cycle-starts', HEALTH],
]

/** The health calculators also save plain choices, such as the units. Only a remembered body is private. */
export function isPrivate(key: string, value: unknown): boolean {
  if (key === HEALTH) return Boolean((value as { body?: unknown } | null)?.body)
  return PRIVATE_KEYS.includes(key)
}

function ourKeys(storage: Storage): string[] {
  return Object.keys(storage).filter((key) => OURS.test(key))
}

export function readForBackup(): Record<string, string> {
  const found: Record<string, string> = {}
  try {
    for (const key of ourKeys(localStorage)) if (goesInBackup(key)) found[key] = localStorage.getItem(key) ?? ''
  } catch {
    /* private mode */
  }
  return found
}

/** Removes every value BitKit wrote, whatever tool or version wrote it. */
export function clearWebStorage(): void {
  for (const pick of [() => localStorage, () => sessionStorage]) {
    try {
      const storage = pick()
      for (const key of ourKeys(storage)) storage.removeItem(key)
    } catch {
      /* private mode */
    }
  }
}

/** Where the models are, and where versions before December 2026 kept engines. */
const ENGINE_CACHES = [
  'bitkit-cutout',
  'bitkit-natural-voice',
  'bitkit-transcribe',
  'bitkit-vocals',
  'kit-cdn-engines',
  'kit-cdn-models',
]
/** Tesseract keeps its language file in a database with this name. */
const OCR_DATABASE = 'keyval-store'

/** Deletes every downloaded engine and model. The tools ask again before they fetch them. */
export async function clearEngineFiles(): Promise<void> {
  if ('caches' in globalThis) {
    await Promise.all(ENGINE_CACHES.map((name) => caches.delete(name)))
    // The parts that come from this site are kept among the tools. Loaded here because Home imports this file.
    const { ENGINES, forgetEngine } = await import('./engines')
    for (const engine of ENGINES) await forgetEngine(engine).catch(() => undefined)
  }
  if ('indexedDB' in globalThis) {
    await new Promise<void>((resolve) => {
      const request = indexedDB.deleteDatabase(OCR_DATABASE)
      // Blocked means another tab is reading text from a picture. The browser deletes it when that tab is done.
      request.onsuccess = request.onerror = request.onblocked = () => resolve()
    })
  }
}

/** Files left by the share menu that were never opened. */
export async function clearSharedFiles(): Promise<void> {
  if ('caches' in globalThis) await caches.delete('kit-share')
}
