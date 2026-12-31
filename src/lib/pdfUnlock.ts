/**
 * Opens locked PDFs with a password somebody types, for tools that change a
 * file. The work itself is in pdfLock.ts; this asks first whether it is needed,
 * because most files have no lock and should not wait for that library.
 */

export type PdfLock =
  /** Nothing in the way. */
  | 'open'
  /** Needs its password to be opened at all. */
  | 'locked'
  /** Opens without one, but its owner limits what may be changed. Needs the owner password. */
  | 'limited'

const MARK = [...'/Encrypt'].map((ch) => ch.charCodeAt(0))

/** A lock is always named in a part of the file that is not packed, so a file without the word has none. */
function mayBeLocked(bytes: Uint8Array): boolean {
  for (let at = bytes.lastIndexOf(MARK[0]); at >= 0; at = at ? bytes.lastIndexOf(MARK[0], at - 1) : -1) {
    if (MARK.every((code, i) => bytes[at + i] === code)) return true
  }
  return false
}

export async function lockOf(bytes: Uint8Array): Promise<PdfLock> {
  if (!mayBeLocked(bytes)) return 'open'
  const { isEncrypted, isRestrictOnly } = await import('./pdfLock')
  if (!(await isEncrypted(bytes))) return 'open'
  return (await isRestrictOnly(bytes)) ? 'limited' : 'locked'
}

/** The file without its lock, or null when the password is not the right one. */
export async function unlockPdf(bytes: Uint8Array, password: string): Promise<Uint8Array | null> {
  const [{ LockError, removePdfPassword }, { destroyPdfJs, openPdf }] = await Promise.all([
    import('./pdfLock'),
    import('./pdfJs'),
  ])
  // The title and author can get lost on the way, so they are read separately.
  const doc = await openPdf(bytes, password).catch(() => null)
  const info = (await doc?.getMetadata().catch(() => null))?.info as Record<string, unknown> | undefined
  await destroyPdfJs(doc)
  const text = (key: string) => (typeof info?.[key] === 'string' ? (info[key] as string) : undefined)
  const about = {
    title: text('Title'),
    author: text('Author'),
    subject: text('Subject'),
    keywords: text('Keywords'),
    creator: text('Creator'),
    producer: text('Producer'),
  }
  try {
    return await removePdfPassword(bytes, password, about)
  } catch (err) {
    if (err instanceof LockError && (err.kind === 'incorrect' || err.kind === 'needed')) return null
    throw err
  }
}
