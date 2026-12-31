/** Reads X.509 certificates and checks signatures made with them. */
import {
  DerError,
  child,
  integer,
  nothing,
  octets,
  oid,
  oidOf,
  parseDer,
  sequence,
  textOf,
  timeOf,
  type Der,
} from './der'

export type HashName = 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512'

export type Person = { name: string; organisation: string; country: string; email: string }

export type Certificate = {
  bytes: Uint8Array
  /** What the issuer signed. */
  signedPart: Uint8Array
  signature: Uint8Array
  algorithm: Der
  serial: Uint8Array
  issuer: Uint8Array
  subject: Uint8Array
  owner: Person
  from: Person
  begins: Date
  ends: Date
  /** The public key with the name of its kind. */
  keyInfo: Der
  /** May vouch for other certificates. */
  isAuthority: boolean
  selfSigned: boolean
}

export const OID = {
  data: '1.2.840.113549.1.7.1',
  signedData: '1.2.840.113549.1.7.2',
  encryptedData: '1.2.840.113549.1.7.6',
  contentType: '1.2.840.113549.1.9.3',
  messageDigest: '1.2.840.113549.1.9.4',
  signingTime: '1.2.840.113549.1.9.5',
  signingCertificateV2: '1.2.840.113549.1.9.16.2.47',
  timeStamp: '1.2.840.113549.1.9.16.2.14',
  timeStampInfo: '1.2.840.113549.1.9.16.1.4',
  rsa: '1.2.840.113549.1.1.1',
  rsaPss: '1.2.840.113549.1.1.10',
  rsaSha256: '1.2.840.113549.1.1.11',
  ec: '1.2.840.10045.2.1',
  ecdsaSha256: '1.2.840.10045.4.3.2',
  sha256: '2.16.840.1.101.3.4.2.1',
} as const

const HASHES: Record<string, HashName> = {
  '1.3.14.3.2.26': 'SHA-1',
  '2.16.840.1.101.3.4.2.1': 'SHA-256',
  '2.16.840.1.101.3.4.2.2': 'SHA-384',
  '2.16.840.1.101.3.4.2.3': 'SHA-512',
}

const RSA_WITH: Record<string, HashName> = {
  '1.2.840.113549.1.1.5': 'SHA-1',
  '1.3.14.3.2.29': 'SHA-1',
  '1.2.840.113549.1.1.11': 'SHA-256',
  '1.2.840.113549.1.1.12': 'SHA-384',
  '1.2.840.113549.1.1.13': 'SHA-512',
}

const ECDSA_WITH: Record<string, HashName> = {
  '1.2.840.10045.4.1': 'SHA-1',
  '1.2.840.10045.4.3.2': 'SHA-256',
  '1.2.840.10045.4.3.3': 'SHA-384',
  '1.2.840.10045.4.3.4': 'SHA-512',
}

export const CURVES: Record<string, { name: string; bytes: number }> = {
  '1.2.840.10045.3.1.7': { name: 'P-256', bytes: 32 },
  '1.3.132.0.34': { name: 'P-384', bytes: 48 },
  '1.3.132.0.35': { name: 'P-521', bytes: 66 },
}

export const hashOf = (algorithm: Der): HashName | null => HASHES[oidOf(child(algorithm, 0))] ?? null

export const digest = async (hash: HashName, bytes: Uint8Array) =>
  new Uint8Array(await crypto.subtle.digest(hash, bytes as Uint8Array<ArrayBuffer>))

function personOf(name: Der): Person {
  const parts = new Map<string, string>()
  for (const set of name.children)
    for (const entry of set.children) parts.set(oidOf(child(entry, 0)), textOf(child(entry, 1)).trim())
  const organisation = parts.get('2.5.4.10') ?? parts.get('2.5.4.11') ?? ''
  return {
    name:
      parts.get('2.5.4.3') || [parts.get('2.5.4.42'), parts.get('2.5.4.4')].filter(Boolean).join(' ') || organisation,
    organisation,
    country: parts.get('2.5.4.6') ?? '',
    email: parts.get('1.2.840.113549.1.9.1') ?? '',
  }
}

export function readCertificate(bytes: Uint8Array): Certificate {
  const root = parseDer(bytes)
  const [signedPart, algorithm, signature] = [child(root, 0), child(root, 1), child(root, 2)]
  const hasVersion = child(signedPart, 0).tag === 0xa0
  const at = (index: number) => child(signedPart, index + (hasVersion ? 1 : 0))
  const [serial, issuer, dates, subject, keyInfo] = [at(0), at(2), at(3), at(4), at(5)]
  let isAuthority = false
  const extensions = signedPart.children.find(({ tag }) => tag === 0xa3)
  for (const entry of extensions?.children[0]?.children ?? []) {
    if (oidOf(child(entry, 0)) !== '2.5.29.19') continue
    const limits = parseDer(octets(entry.children[entry.children.length - 1]))
    isAuthority = limits.children[0]?.tag === 0x01 && limits.children[0].content[0] !== 0
  }
  const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i])
  return {
    bytes: root.whole,
    signedPart: signedPart.whole,
    signature: signature.content.subarray(1),
    algorithm,
    serial: serial.whole,
    issuer: issuer.whole,
    subject: subject.whole,
    owner: personOf(subject),
    from: personOf(issuer),
    begins: timeOf(child(dates, 0)),
    ends: timeOf(child(dates, 1)),
    keyInfo,
    isAuthority,
    selfSigned: same(issuer.whole, subject.whole),
  }
}

/** ECDSA signatures are written as two whole numbers; the browser wants both at full length, one after the other. */
function pairToRaw(signature: Uint8Array, size: number): Uint8Array<ArrayBuffer> {
  const pair = parseDer(signature)
  const out = new Uint8Array(size * 2)
  for (const i of [0, 1]) {
    let { content } = child(pair, i)
    while (content.length > size && !content[0]) content = content.subarray(1)
    if (content.length > size) throw new DerError()
    out.set(content, size * (i + 1) - content.length)
  }
  return out
}

export function rawToPair(raw: Uint8Array): Uint8Array<ArrayBuffer> {
  const half = raw.length / 2
  return sequence(integer(raw.subarray(0, half)), integer(raw.subarray(half)))
}

/**
 * Whether `signature` was made over `data` with the key that belongs to
 * `keyInfo`. `hash` is used when the algorithm does not name one. Null when
 * this kind of signature cannot be checked here.
 */
export async function checkSignature(
  keyInfo: Der,
  algorithm: Der,
  signature: Uint8Array,
  data: Uint8Array,
  hash: HashName | null,
): Promise<boolean | null> {
  const kind = oidOf(child(algorithm, 0))
  const keyKind = child(keyInfo, 0)
  const { subtle } = crypto
  const bytes = data as Uint8Array<ArrayBuffer>
  try {
    if (oidOf(child(keyKind, 0)) === OID.ec) {
      const curve = CURVES[oidOf(child(keyKind, 1))]
      const used = ECDSA_WITH[kind] ?? (kind === OID.ec ? hash : null)
      if (!curve || !used) return null
      const key = await subtle.importKey(
        'spki',
        keyInfo.whole as Uint8Array<ArrayBuffer>,
        { name: 'ECDSA', namedCurve: curve.name },
        false,
        ['verify'],
      )
      return await subtle.verify({ name: 'ECDSA', hash: used }, key, pairToRaw(signature, curve.bytes), bytes)
    }
    // Keys may be marked for one use only, which the browser does not read. The key itself is the same.
    const plain = sequence(sequence(oid(OID.rsa), nothing()), child(keyInfo, 1).whole)
    if (kind === OID.rsaPss) {
      const settings = algorithm.children[1]
      const setting = (tag: number) => settings?.children.find((entry) => entry.tag === tag)?.children[0]
      const used = setting(0xa0) ? hashOf(setting(0xa0)!) : 'SHA-1'
      const salt = setting(0xa2)?.content.reduce((sum, byte) => sum * 256 + byte, 0) ?? 20
      if (!used) return null
      const key = await subtle.importKey('spki', plain, { name: 'RSA-PSS', hash: used }, false, ['verify'])
      return await subtle.verify(
        { name: 'RSA-PSS', saltLength: salt },
        key,
        signature as Uint8Array<ArrayBuffer>,
        bytes,
      )
    }
    const used = RSA_WITH[kind] ?? (kind === OID.rsa ? hash : null)
    if (!used) return null
    const key = await subtle.importKey('spki', plain, { name: 'RSASSA-PKCS1-v1_5', hash: used }, false, ['verify'])
    return await subtle.verify('RSASSA-PKCS1-v1_5', key, signature as Uint8Array<ArrayBuffer>, bytes)
  } catch (err) {
    if (err instanceof DerError) return false
    return null
  }
}

export const isIssuedBy = (certificate: Certificate, issuer: Certificate) =>
  checkSignature(issuer.keyInfo, certificate.algorithm, certificate.signature, certificate.signedPart, null)

/** The certificate, then the one that vouches for it, and so on as far as `others` goes. */
export async function chainOf(certificate: Certificate, others: Certificate[]): Promise<Certificate[]> {
  const chain = [certificate]
  while (!chain[chain.length - 1].selfSigned && chain.length < 12) {
    const last = chain[chain.length - 1]
    let next: Certificate | null = null
    for (const other of others) {
      if (chain.includes(other) || !other.isAuthority) continue
      if (other.subject.length === last.issuer.length && other.subject.every((byte, i) => byte === last.issuer[i])) {
        if (await isIssuedBy(last, other)) next = other
      }
    }
    if (!next) break
    chain.push(next)
  }
  return chain
}
