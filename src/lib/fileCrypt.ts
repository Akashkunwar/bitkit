/**
 * Password file encryption with AES-256-GCM and a PBKDF2-SHA256 key.
 *
 * Container, version 1 (all integers big-endian):
 *
 *   offset  size  field
 *   0       9     magic, ASCII "BITKITENC"
 *   9       1     version, 1
 *   10      4     PBKDF2 iterations (uint32)
 *   14      16    salt (random)
 *   30      12    AES-GCM IV (random)
 *   42      ...   AES-GCM ciphertext with its 16-byte tag at the end
 *
 * The 42 header bytes are the GCM additional data, so changing any of them
 * makes decryption fail. The plaintext is:
 *
 *   uint16 name length, UTF-8 original file name, then the file bytes
 *
 * so the original name is only readable with the password.
 */

export const MAGIC = 'BITKITENC'
export const VERSION = 1
export const ITERATIONS = 600_000
export const HEADER_SIZE = 42
const SALT_SIZE = 16
const IV_SIZE = 12
const TAG_SIZE = 16
const MAX_NAME = 1024
const MIN_ITERATIONS = 10_000
const MAX_ITERATIONS = 10_000_000

export type Progress = (stage: 'reading' | 'deriving' | 'working' | 'done', fraction: number) => void

export class FileCryptError extends Error {
  constructor(
    message: string,
    readonly kind: 'password' | 'format' | 'input',
  ) {
    super(message)
  }
}

function magicBytes(): Uint8Array {
  return new TextEncoder().encode(MAGIC)
}

export async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password) as BufferSource,
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

function readWithFileReader(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(new FileCryptError('The file could not be read.', 'input'))
    reader.readAsArrayBuffer(blob)
  })
}

/** Reads a Blob (or copies bytes) into `target` at `offset`, reporting progress per chunk. */
async function readInto(
  blob: Blob | Uint8Array,
  target: Uint8Array,
  offset: number,
  onProgress?: Progress,
): Promise<void> {
  if (blob instanceof Uint8Array) {
    target.set(blob, offset)
    return
  }
  if (typeof blob.stream !== 'function') {
    const buffer = typeof blob.arrayBuffer === 'function' ? await blob.arrayBuffer() : await readWithFileReader(blob)
    target.set(new Uint8Array(buffer), offset)
    return
  }
  const reader = blob.stream().getReader()
  let at = offset
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    target.set(value, at)
    at += value.length
    onProgress?.('reading', blob.size ? (at - offset) / blob.size : 1)
  }
}

export function buildHeader(iterations: number, salt: Uint8Array, iv: Uint8Array): Uint8Array {
  const header = new Uint8Array(HEADER_SIZE)
  header.set(magicBytes(), 0)
  header[9] = VERSION
  new DataView(header.buffer).setUint32(10, iterations)
  header.set(salt, 14)
  header.set(iv, 30)
  return header
}

export type EncryptOptions = {
  iterations?: number
  onProgress?: Progress
  /** Fixed salt and IV, for tests only. */
  salt?: Uint8Array
  iv?: Uint8Array
}

/** Encrypts a file's bytes and name into the container. */
export async function encryptBlob(
  data: Blob | Uint8Array,
  name: string,
  password: string,
  options: EncryptOptions = {},
): Promise<Uint8Array> {
  if (!password) throw new FileCryptError('Enter a password.', 'input')
  const iterations = options.iterations ?? ITERATIONS
  const nameBytes = new TextEncoder().encode(name).slice(0, MAX_NAME)
  const size = data instanceof Uint8Array ? data.length : data.size
  const plain = new Uint8Array(2 + nameBytes.length + size)
  new DataView(plain.buffer).setUint16(0, nameBytes.length)
  plain.set(nameBytes, 2)
  await readInto(data, plain, 2 + nameBytes.length, options.onProgress)

  const salt = options.salt ?? crypto.getRandomValues(new Uint8Array(SALT_SIZE))
  const iv = options.iv ?? crypto.getRandomValues(new Uint8Array(IV_SIZE))
  options.onProgress?.('deriving', 0)
  const key = await deriveKey(password, salt, iterations)
  const header = buildHeader(iterations, salt, iv)
  options.onProgress?.('working', 0)
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource, additionalData: header as BufferSource },
      key,
      plain as BufferSource,
    ),
  )
  const out = new Uint8Array(HEADER_SIZE + cipher.length)
  out.set(header, 0)
  out.set(cipher, HEADER_SIZE)
  options.onProgress?.('done', 1)
  return out
}

export type ParsedHeader = { version: number; iterations: number; salt: Uint8Array; iv: Uint8Array }

export function parseHeader(bytes: Uint8Array): ParsedHeader {
  const magic = magicBytes()
  if (bytes.length < magic.length || magic.some((b, i) => bytes[i] !== b)) {
    throw new FileCryptError('This is not a file locked by BitKit (it does not start with BITKITENC).', 'format')
  }
  if (bytes.length < HEADER_SIZE + TAG_SIZE) {
    throw new FileCryptError('This file is cut short. It may not have finished downloading.', 'format')
  }
  const version = bytes[9]
  if (version !== VERSION) {
    throw new FileCryptError(`This file uses format version ${version}, which this tool cannot read.`, 'format')
  }
  const iterations = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(10)
  if (iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
    throw new FileCryptError('The file header is damaged (the key-stretching count is out of range).', 'format')
  }
  return { version, iterations, salt: bytes.slice(14, 30), iv: bytes.slice(30, 42) }
}

/** Keeps a decrypted name safe to save: no folders, no control characters. */
export function safeName(name: string, fallback: string): string {
  const base = name.split(/[\\/]/).pop() ?? ''
  // eslint-disable-next-line no-control-regex
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, '').trim()
  return clean && clean !== '.' && clean !== '..' ? clean : fallback
}

export type Decrypted = { name: string; data: Uint8Array }

export async function decryptBytes(
  bytes: Uint8Array,
  password: string,
  onProgress?: Progress,
  fallbackName = 'decrypted',
): Promise<Decrypted> {
  if (!password) throw new FileCryptError('Enter the password.', 'input')
  const header = parseHeader(bytes)
  onProgress?.('deriving', 0)
  const key = await deriveKey(password, header.salt, header.iterations)
  onProgress?.('working', 0)
  let plain: Uint8Array
  try {
    plain = new Uint8Array(
      await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: header.iv as BufferSource,
          additionalData: bytes.subarray(0, HEADER_SIZE) as BufferSource,
        },
        key,
        bytes.subarray(HEADER_SIZE) as BufferSource,
      ),
    )
  } catch {
    throw new FileCryptError(
      'Wrong password, or the file was changed or damaged after it was locked. AES-GCM cannot tell those apart.',
      'password',
    )
  }
  if (plain.length < 2) throw new FileCryptError('The locked payload is empty.', 'format')
  const nameLength = new DataView(plain.buffer, plain.byteOffset, plain.byteLength).getUint16(0)
  if (2 + nameLength > plain.length) throw new FileCryptError('The locked payload is damaged.', 'format')
  const name = new TextDecoder().decode(plain.subarray(2, 2 + nameLength))
  onProgress?.('done', 1)
  return { name: safeName(name, fallbackName), data: plain.subarray(2 + nameLength) }
}

export async function decryptBlob(blob: Blob, password: string, onProgress?: Progress): Promise<Decrypted> {
  const bytes = new Uint8Array(blob.size)
  await readInto(blob, bytes, 0, onProgress)
  const fallback = (blob instanceof File ? blob.name : 'decrypted').replace(/\.enc$/i, '') || 'decrypted'
  return decryptBytes(bytes, password, onProgress, fallback)
}

/** A rough strength read for a typed password: character classes, length, and obvious patterns. */
export function passwordHint(password: string): { label: string; tone: 'bad' | 'warn' | 'ok'; bits: number } {
  if (!password) return { label: 'Enter a password.', tone: 'bad', bits: 0 }
  let pool = 0
  if (/[a-z]/.test(password)) pool += 26
  if (/[A-Z]/.test(password)) pool += 26
  if (/\d/.test(password)) pool += 10
  if (/[^a-zA-Z\d]/.test(password)) pool += 33
  const unique = new Set(password).size
  // Repeats and short alphabets count for less than their length suggests.
  const effective = Math.min(password.length, unique * 2)
  const bits = Math.round(effective * Math.log2(Math.max(pool, 2)))
  const common = /^(password|letmein|qwerty|123456|admin|welcome|iloveyou)/i.test(password)
  if (common || bits < 40)
    return { label: 'Weak. Use a longer password or a passphrase of four or more words.', tone: 'bad', bits }
  if (bits < 70) return { label: 'Fair. A few more characters or words would help.', tone: 'warn', bits }
  return { label: 'Strong.', tone: 'ok', bits }
}
