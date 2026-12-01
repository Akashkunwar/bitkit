/**
 * Key pairs through WebCrypto, exported as PEM, JWK, and OpenSSH. The OpenSSH
 * wire format (RFC 4253 §6.6, RFC 5656 §3.1, RFC 8709 §4) and the
 * `openssh-key-v1` private key container are encoded here by hand.
 */
import { bytesToBase64, base64ToBytes } from './encode'

export type KeyAlgo = 'rsa' | 'ecdsa' | 'ed25519'
export type RsaScheme = 'RSASSA-PKCS1-v1_5' | 'RSA-PSS' | 'RSA-OAEP'
export type RsaBits = 2048 | 3072 | 4096
export type Curve = 'P-256' | 'P-384' | 'P-521'

export type KeySpec =
  { algo: 'rsa'; bits: RsaBits; scheme: RsaScheme } | { algo: 'ecdsa'; curve: Curve } | { algo: 'ed25519' }

export type KeyBundle = {
  spec: KeySpec
  privatePem: string
  publicPem: string
  privateJwk: JsonWebKey
  publicJwk: JsonWebKey
  /** Raw public key blob in SSH wire format. */
  sshBlob: Uint8Array
  sshType: string
}

const SSH_CURVE: Record<Curve, { name: string; type: string }> = {
  'P-256': { name: 'nistp256', type: 'ecdsa-sha2-nistp256' },
  'P-384': { name: 'nistp384', type: 'ecdsa-sha2-nistp384' },
  'P-521': { name: 'nistp521', type: 'ecdsa-sha2-nistp521' },
}

/* ---------- Byte helpers ---------- */

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function uint32(n: number): Uint8Array {
  const out = new Uint8Array(4)
  new DataView(out.buffer).setUint32(0, n >>> 0)
  return out
}

/** SSH `string`: a uint32 length, then the bytes. */
export function sshString(data: Uint8Array | string): Uint8Array {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
  return concat([uint32(bytes.length), bytes])
}

/** SSH `mpint`: two's complement, big-endian, no needless leading zeros, a 0x00 pad when the top bit is set. */
export function sshMpint(unsigned: Uint8Array): Uint8Array {
  let start = 0
  while (start < unsigned.length && unsigned[start] === 0) start += 1
  const trimmed = unsigned.slice(start)
  if (trimmed.length === 0) return uint32(0)
  const body = trimmed[0] & 0x80 ? concat([new Uint8Array([0]), trimmed]) : trimmed
  return sshString(body)
}

function b64url(text: string | undefined): Uint8Array {
  if (!text) throw new Error('The key is missing a component.')
  return base64ToBytes(text)
}

function wrap(text: string, width: number): string {
  const lines: string[] = []
  for (let i = 0; i < text.length; i += width) lines.push(text.slice(i, i + width))
  return lines.join('\n')
}

export function toPem(der: Uint8Array, label: string): string {
  return `-----BEGIN ${label}-----\n${wrap(bytesToBase64(der), 64)}\n-----END ${label}-----\n`
}

/* ---------- SSH public key ---------- */

export function sshTypeFor(spec: KeySpec): string {
  if (spec.algo === 'rsa') return 'ssh-rsa'
  if (spec.algo === 'ecdsa') return SSH_CURVE[spec.curve].type
  return 'ssh-ed25519'
}

/** The public key blob from a public JWK. */
export function sshPublicBlob(jwk: JsonWebKey): Uint8Array {
  if (jwk.kty === 'RSA') {
    return concat([sshString('ssh-rsa'), sshMpint(b64url(jwk.e)), sshMpint(b64url(jwk.n))])
  }
  if (jwk.kty === 'EC') {
    const curve = jwk.crv as Curve
    const info = SSH_CURVE[curve]
    if (!info) throw new Error('That curve has no OpenSSH name.')
    const point = concat([new Uint8Array([4]), b64url(jwk.x), b64url(jwk.y)])
    return concat([sshString(info.type), sshString(info.name), sshString(point)])
  }
  if (jwk.kty === 'OKP' && jwk.crv === 'Ed25519') {
    return concat([sshString('ssh-ed25519'), sshString(b64url(jwk.x))])
  }
  throw new Error('That key type has no OpenSSH form here.')
}

export function sshPublicLine(type: string, blob: Uint8Array, comment: string): string {
  const clean = comment.replace(/[\r\n]+/g, ' ').trim()
  return `${type} ${bytesToBase64(blob)}${clean ? ` ${clean}` : ''}`
}

/** `SHA256:` plus unpadded Base64 of the blob's SHA-256, as `ssh-keygen -l` prints. */
export async function sshFingerprint(blob: Uint8Array): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', blob as BufferSource))
  return `SHA256:${bytesToBase64(hash).replace(/=+$/, '')}`
}

/* ---------- OpenSSH private key (openssh-key-v1, unencrypted) ---------- */

function privateSection(jwk: JsonWebKey, comment: string): Uint8Array {
  if (jwk.kty === 'OKP' && jwk.crv === 'Ed25519') {
    const pub = b64url(jwk.x)
    const seed = b64url(jwk.d)
    return concat([sshString('ssh-ed25519'), sshString(pub), sshString(concat([seed, pub])), sshString(comment)])
  }
  if (jwk.kty === 'EC') {
    const info = SSH_CURVE[jwk.crv as Curve]
    if (!info) throw new Error('That curve has no OpenSSH name.')
    const point = concat([new Uint8Array([4]), b64url(jwk.x), b64url(jwk.y)])
    return concat([
      sshString(info.type),
      sshString(info.name),
      sshString(point),
      sshMpint(b64url(jwk.d)),
      sshString(comment),
    ])
  }
  if (jwk.kty === 'RSA') {
    return concat([
      sshString('ssh-rsa'),
      sshMpint(b64url(jwk.n)),
      sshMpint(b64url(jwk.e)),
      sshMpint(b64url(jwk.d)),
      sshMpint(b64url(jwk.qi)),
      sshMpint(b64url(jwk.p)),
      sshMpint(b64url(jwk.q)),
      sshString(comment),
    ])
  }
  throw new Error('That key type has no OpenSSH private form here.')
}

/**
 * An unencrypted OpenSSH private key file. `checkint` is normally random; tests
 * pass a fixed one to get a stable result.
 */
export function opensshPrivateKey(privateJwk: JsonWebKey, comment: string, checkint?: number): string {
  const publicJwk: JsonWebKey = { ...privateJwk }
  const blob = sshPublicBlob(publicJwk)
  const check = checkint ?? crypto.getRandomValues(new Uint32Array(1))[0]
  let inner = concat([uint32(check), uint32(check), privateSection(privateJwk, comment.trim())])
  const pad: number[] = []
  for (let i = 1; (inner.length + pad.length) % 8 !== 0; i += 1) pad.push(i)
  inner = concat([inner, new Uint8Array(pad)])
  const body = concat([
    new TextEncoder().encode('openssh-key-v1\0'),
    sshString('none'),
    sshString('none'),
    sshString(new Uint8Array(0)),
    uint32(1),
    sshString(blob),
    sshString(inner),
  ])
  return `-----BEGIN OPENSSH PRIVATE KEY-----\n${wrap(bytesToBase64(body), 70)}\n-----END OPENSSH PRIVATE KEY-----\n`
}

/* ---------- Generation ---------- */

function algorithmFor(spec: KeySpec): {
  params: RsaHashedKeyGenParams | EcKeyGenParams | Algorithm
  usages: KeyUsage[]
} {
  if (spec.algo === 'rsa') {
    return {
      params: {
        name: spec.scheme,
        modulusLength: spec.bits,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      usages: spec.scheme === 'RSA-OAEP' ? ['encrypt', 'decrypt'] : ['sign', 'verify'],
    }
  }
  if (spec.algo === 'ecdsa') return { params: { name: 'ECDSA', namedCurve: spec.curve }, usages: ['sign', 'verify'] }
  return { params: { name: 'Ed25519' }, usages: ['sign', 'verify'] }
}

/** True when this browser's WebCrypto can make Ed25519 keys. */
export async function supportsEd25519(): Promise<boolean> {
  try {
    await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify'])
    return true
  } catch {
    return false
  }
}

export async function generateKeyPair(spec: KeySpec): Promise<KeyBundle> {
  if (!globalThis.crypto?.subtle) throw new Error('This browser has no WebCrypto here. It needs a secure (HTTPS) page.')
  const { params, usages } = algorithmFor(spec)
  let pair: CryptoKeyPair
  try {
    pair = (await crypto.subtle.generateKey(params, true, usages)) as CryptoKeyPair
  } catch {
    if (spec.algo === 'ed25519') throw new Error('This browser cannot make Ed25519 keys yet. Pick ECDSA or RSA.')
    throw new Error('The browser could not make that key.')
  }
  const [pkcs8, spki, privateJwk, publicJwk] = await Promise.all([
    crypto.subtle.exportKey('pkcs8', pair.privateKey),
    crypto.subtle.exportKey('spki', pair.publicKey),
    crypto.subtle.exportKey('jwk', pair.privateKey),
    crypto.subtle.exportKey('jwk', pair.publicKey),
  ])
  return {
    spec,
    privatePem: toPem(new Uint8Array(pkcs8), 'PRIVATE KEY'),
    publicPem: toPem(new Uint8Array(spki), 'PUBLIC KEY'),
    privateJwk,
    publicJwk,
    sshBlob: sshPublicBlob(publicJwk),
    sshType: sshTypeFor(spec),
  }
}

/** Base file name OpenSSH uses for each key type. */
export function sshFileBase(spec: KeySpec): string {
  if (spec.algo === 'rsa') return 'id_rsa'
  if (spec.algo === 'ecdsa') return 'id_ecdsa'
  return 'id_ed25519'
}
