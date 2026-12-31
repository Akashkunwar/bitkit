/**
 * PDF passwords: protect, change, remove, and restrict.
 *
 * Uses @cantoo/pdf-lib, which implements the PDF Standard Security Handler.
 * Tools import this module lazily, so its library does not hold up a page.
 *
 * Encryption is AES-256 (security handler revision 6, ISO 32000-2), the
 * strongest a PDF can carry. Removing a password genuinely decrypts every
 * string and stream; nothing is rasterised.
 */
import { PDFDict, PDFDocument, PDFInvalidObject, PDFName, PDFStream, type PDFRef } from '@cantoo/pdf-lib'
import { requirePages } from './pdfLoad'
import { mendUnlockedText, packTexts } from './pdfStrings'

export type Permission =
  'print' | 'printHigh' | 'copy' | 'modify' | 'annotate' | 'fillForms' | 'assemble' | 'accessibility'

export type PermissionSet = Record<Permission, boolean>

export const PERMISSION_LABELS: Record<Permission, string> = {
  print: 'Print',
  printHigh: 'Print at high resolution',
  copy: 'Copy text and images',
  modify: 'Change the content',
  annotate: 'Add comments and annotations',
  fillForms: 'Fill in form fields',
  assemble: 'Insert, rotate, or delete pages',
  accessibility: 'Read aloud for accessibility',
}

export const ALL_ALLOWED: PermissionSet = {
  print: true,
  printHigh: true,
  copy: true,
  modify: true,
  annotate: true,
  fillForms: true,
  assemble: true,
  accessibility: true,
}

export const ENCRYPTION_NAME = 'AES-256 (PDF 2.0 security, revision 6)'

type ForkPermissions = {
  printing?: boolean | 'lowResolution' | 'highResolution'
  modifying?: boolean
  copying?: boolean
  annotating?: boolean
  fillingForms?: boolean
  contentAccessibility?: boolean
  documentAssembly?: boolean
}

/** Our permission set in the fork's terms. High-res print implies print. */
export function toForkPermissions(set: PermissionSet): ForkPermissions {
  return {
    printing: set.print ? (set.printHigh ? 'highResolution' : 'lowResolution') : false,
    modifying: set.modify,
    copying: set.copy,
    annotating: set.annotate,
    fillingForms: set.fillForms,
    contentAccessibility: set.accessibility,
    documentAssembly: set.assemble,
  }
}

/** pdf.js permission flags (ISO 32000 bit values) back into our set. */
export function fromPermissionFlags(flags: number[] | null): PermissionSet {
  if (!flags) return { ...ALL_ALLOWED }
  const has = (bit: number) => flags.includes(bit)
  return {
    print: has(4),
    printHigh: has(2048),
    copy: has(16),
    modify: has(8),
    annotate: has(32),
    fillForms: has(256),
    accessibility: has(512),
    assemble: has(1024),
  }
}

export class LockError extends Error {
  readonly kind: 'needed' | 'incorrect' | 'not-encrypted' | 'other'
  constructor(kind: LockError['kind'], message: string) {
    super(message)
    this.name = 'LockError'
    this.kind = kind
  }
}

async function openFork(bytes: Uint8Array, password?: string): Promise<PDFDocument> {
  if (password !== undefined) mendUnlockedText()
  try {
    return await PDFDocument.load(
      bytes,
      password === undefined ? { updateMetadata: false } : { password, updateMetadata: false },
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    if (/password incorrect|incorrect password/i.test(message)) {
      throw new LockError('incorrect', 'That password is wrong.')
    }
    if (/is encrypted|needs password/i.test(message)) throw new LockError('needed', 'This PDF needs its password.')
    throw new LockError('other', `Could not read this PDF: ${message}`)
  }
}

export async function isEncrypted(bytes: Uint8Array): Promise<boolean> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
  if (!doc.isEncrypted) requirePages(doc)
  return doc.isEncrypted
}

/**
 * After decrypting, a loaded file still holds objects that only made sense
 * encrypted: its old security dictionary and any cross-reference streams,
 * whose /Encrypt entry a later reader would pick up again. Drop them.
 */
function scrubEncryptionLeftovers(doc: PDFDocument): void {
  const ctx = doc.context
  const drop: PDFRef[] = []
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    // An encrypted cross-reference stream can come back unparsed; it is written
    // out verbatim unless dropped, /Encrypt and all.
    if (obj instanceof PDFInvalidObject) {
      const raw = new Uint8Array(obj.sizeInBytes())
      obj.copyBytesInto(raw, 0)
      if (/\/Type\s*\/XRef|\/Encrypt\b/.test(new TextDecoder('latin1').decode(raw))) drop.push(ref)
      continue
    }
    const dict = obj instanceof PDFStream ? obj.dict : obj instanceof PDFDict ? obj : null
    if (!dict) continue
    const type = dict.get(PDFName.of('Type'))
    const trailerCopy = dict.has(PDFName.of('Root')) && dict.has(PDFName.of('Size'))
    const security =
      dict.get(PDFName.of('Filter')) === PDFName.of('Standard') &&
      dict.has(PDFName.of('O')) &&
      dict.has(PDFName.of('U'))
    if (type === PDFName.of('XRef') || trailerCopy || security) drop.push(ref)
  }
  for (const ref of drop) ctx.delete(ref)
}

export type DocInfo = Partial<Record<'title' | 'author' | 'subject' | 'keywords' | 'creator' | 'producer', string>>

/**
 * Re-applies document info read by pdf.js. The fork does not always carry
 * the Info dictionary through a decrypt, so the tool reads it first with
 * pdf.js (which always can) and puts it back.
 */
function restoreInfo(doc: PDFDocument, info: DocInfo | undefined): void {
  if (!info) return
  if (info.title && !doc.getTitle()) doc.setTitle(info.title)
  if (info.author && !doc.getAuthor()) doc.setAuthor(info.author)
  if (info.subject && !doc.getSubject()) doc.setSubject(info.subject)
  if (info.keywords && !doc.getKeywords()) doc.setKeywords([info.keywords])
  if (info.creator && !doc.getCreator()) doc.setCreator(info.creator)
  if (info.producer && !doc.getProducer()) doc.setProducer(info.producer)
}

export type ProtectOptions = {
  /** Needed to open the file. Empty for "restrict only". */
  userPassword: string
  /** Needed to change permissions. Falls back to the user password when empty. */
  ownerPassword: string
  permissions: PermissionSet
}

function encryptAndSave(doc: PDFDocument, opts: ProtectOptions): Promise<Uint8Array> {
  const owner = opts.ownerPassword || opts.userPassword
  if (!owner) throw new LockError('other', 'Enter at least one password.')
  packTexts(doc)
  doc.encrypt({
    userPassword: opts.userPassword,
    ownerPassword: owner,
    permissions: toForkPermissions(opts.permissions),
    algorithm: 'AES-256',
  })
  // Object streams keep every string inside an encrypted stream; the fork's
  // per-string path is less reliable, so this is not left to the default.
  return doc.save({ useObjectStreams: true })
}

/** Encrypt an unencrypted file. */
export async function protectPdf(bytes: Uint8Array, opts: ProtectOptions): Promise<Uint8Array> {
  if (await isEncrypted(bytes)) {
    throw new LockError('other', 'This PDF already has a password. Use Change password instead.')
  }
  const doc = await openFork(bytes)
  return encryptAndSave(doc, opts)
}

/**
 * A file that opens with an empty password has only an owner password. Its
 * restrictions are lifted only with that owner password: given any non-empty
 * password, the fork tries it as the (empty) open password first, fails, and
 * then accepts it only if it is the owner password.
 */
async function openToUnlock(bytes: Uint8Array, password: string): Promise<PDFDocument> {
  if (!(await isEncrypted(bytes))) {
    throw new LockError('not-encrypted', 'This PDF is not encrypted, so there is no password to change or remove.')
  }
  if (!password && (await canOpen(bytes, ''))) {
    throw new LockError(
      'needed',
      'This PDF opens without a password but limits what readers may do. Enter its owner password to change that.',
    )
  }
  return openFork(bytes, password)
}

/** True when the file opens with no password, i.e. it carries only owner restrictions. */
export async function isRestrictOnly(bytes: Uint8Array): Promise<boolean> {
  return (await isEncrypted(bytes)) && (await canOpen(bytes, ''))
}

/** Decrypt with the current password, then encrypt again with new settings. */
export async function changePdfPassword(
  bytes: Uint8Array,
  currentPassword: string,
  opts: ProtectOptions,
  info?: DocInfo,
): Promise<Uint8Array> {
  const doc = await openToUnlock(bytes, currentPassword)
  scrubEncryptionLeftovers(doc)
  restoreInfo(doc, info)
  return encryptAndSave(doc, opts)
}

/** Decrypt with the password and save a copy with no encryption at all. */
export async function removePdfPassword(bytes: Uint8Array, password: string, info?: DocInfo): Promise<Uint8Array> {
  const doc = await openToUnlock(bytes, password)
  scrubEncryptionLeftovers(doc)
  restoreInfo(doc, info)
  return doc.save()
}

/** Owner password and permissions only: anyone can open it, readers that honour the flags limit what they do. */
export async function restrictPdf(
  bytes: Uint8Array,
  ownerPassword: string,
  permissions: PermissionSet,
): Promise<Uint8Array> {
  if (!ownerPassword) throw new LockError('other', 'Enter an owner password.')
  return protectPdf(bytes, { userPassword: '', ownerPassword, permissions })
}

/** Opens a file with the fork, as a check that a password works. */
export async function canOpen(bytes: Uint8Array, password?: string): Promise<boolean> {
  try {
    await openFork(bytes, password)
    return true
  } catch (err) {
    if (err instanceof LockError && (err.kind === 'needed' || err.kind === 'incorrect')) return false
    throw err
  }
}
