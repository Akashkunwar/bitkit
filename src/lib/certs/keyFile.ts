/**
 * Opens .p12 and .pfx files: a private key with its certificates, locked with
 * a password. The key stays on the device and is never stored.
 */
import { DerError, child, concat, octets, oidOf, parseDer, sameBytes, smallInt, type Der } from './der'
import { CURVES, OID, chainOf, digest, hashOf, readCertificate, type Certificate, type HashName } from './certificate'
import { rc2Decrypt, tripleDesDecrypt } from './oldCiphers'

export type SigningKey = {
  key: CryptoKey
  kind: 'RSA' | 'EC'
  certificate: Certificate
  /** Starts with the certificate of the key. */
  chain: Certificate[]
}

export type KeyFileProblem = 'password' | 'not-a-key-file' | 'no-key' | 'unsupported'

export class KeyFileError extends Error {
  kind: KeyFileProblem
  constructor(kind: KeyFileProblem) {
    super(`Certificate file: ${kind}`)
    this.name = 'KeyFileError'
    this.kind = kind
  }
}

const BAG = {
  key: '1.2.840.113549.1.12.10.1.1',
  lockedKey: '1.2.840.113549.1.12.10.1.2',
  certificate: '1.2.840.113549.1.12.10.1.3',
}

const PBES2 = '1.2.840.113549.1.5.13'
const PRF: Record<string, HashName> = {
  '1.2.840.113549.2.7': 'SHA-1',
  '1.2.840.113549.2.9': 'SHA-256',
  '1.2.840.113549.2.10': 'SHA-384',
  '1.2.840.113549.2.11': 'SHA-512',
}
const AES: Record<string, number> = {
  '2.16.840.1.101.3.4.1.2': 16,
  '2.16.840.1.101.3.4.1.22': 24,
  '2.16.840.1.101.3.4.1.42': 32,
}
const TRIPLE_DES = '1.2.840.113549.3.7'
/** The older way: the kind of lock and the length of its key. */
const OLD: Record<string, { size: number; cipher: typeof tripleDesDecrypt }> = {
  '1.2.840.113549.1.12.1.3': { size: 24, cipher: tripleDesDecrypt },
  '1.2.840.113549.1.12.1.4': { size: 16, cipher: tripleDesDecrypt },
  '1.2.840.113549.1.12.1.5': { size: 16, cipher: rc2Decrypt },
  '1.2.840.113549.1.12.1.6': { size: 5, cipher: rc2Decrypt },
}

const buffer = (bytes: Uint8Array) => bytes as Uint8Array<ArrayBuffer>

/** The password the way this format wants it: two bytes for each sign and two zeros at the end. */
function wide(password: string): Uint8Array {
  const out = new Uint8Array(password.length * 2 + 2)
  for (let i = 0; i < password.length; i += 1) {
    out[i * 2] = password.charCodeAt(i) >> 8
    out[i * 2 + 1] = password.charCodeAt(i) & 255
  }
  return out
}

/** Key material from a password (RFC 7292, appendix B). `use` is 1 for a key, 2 for a start value, 3 for the check sum. */
async function stretch(
  hash: HashName,
  password: Uint8Array,
  salt: Uint8Array,
  rounds: number,
  use: number,
  size: number,
) {
  const block = hash === 'SHA-1' || hash === 'SHA-256' ? 64 : 128
  const fill = (source: Uint8Array) =>
    Uint8Array.from({ length: Math.ceil(source.length / block) * block }, (_, i) => source[i % source.length])
  const lead = new Uint8Array(block).fill(use)
  const input = concat(fill(salt), fill(password))
  let out = new Uint8Array()
  while (out.length < size) {
    let sum = concat(lead, input)
    for (let round = 0; round < rounds; round += 1) sum = await digest(hash, sum)
    out = concat(out, sum)
    for (let at = 0; at < input.length; at += block) {
      let carry = 1
      for (let i = block - 1; i >= 0; i -= 1) {
        carry += input[at + i] + sum[i % sum.length]
        input[at + i] = carry & 255
        carry >>= 8
      }
    }
  }
  return out.slice(0, size)
}

async function unlock(algorithm: Der, data: Uint8Array, password: string): Promise<Uint8Array> {
  const kind = oidOf(child(algorithm, 0))
  const settings = child(algorithm, 1)
  let plain: Uint8Array | null = null
  if (OLD[kind]) {
    const { size, cipher } = OLD[kind]
    const salt = octets(child(settings, 0))
    const rounds = smallInt(child(settings, 1))
    // "No password" and "an empty password" are two things here, and programs disagree which one they mean.
    for (const secret of password ? [wide(password)] : [wide(''), new Uint8Array()]) {
      const key = await stretch('SHA-1', secret, salt, rounds, 1, size)
      plain ??= cipher(key, await stretch('SHA-1', secret, salt, rounds, 2, 8), data)
    }
  } else if (kind === PBES2) {
    const [way, lock] = [child(settings, 0), child(settings, 1)]
    if (oidOf(child(way, 0)) !== '1.2.840.113549.1.5.12') throw new KeyFileError('unsupported')
    const details = child(way, 1).children
    const named = details.find(({ tag }) => tag === 0x30)
    const prf = named ? PRF[oidOf(child(named, 0))] : 'SHA-1'
    const cipher = oidOf(child(lock, 0))
    const size = AES[cipher] ?? (cipher === TRIPLE_DES ? 24 : 0)
    if (!prf || !size) throw new KeyFileError('unsupported')
    const secret = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
      'deriveBits',
    ])
    const key = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'PBKDF2', hash: prf, salt: buffer(octets(details[0])), iterations: smallInt(details[1]) },
        secret,
        size * 8,
      ),
    )
    const iv = buffer(octets(child(lock, 1)))
    if (cipher === TRIPLE_DES) plain = tripleDesDecrypt(key, iv, data)
    else {
      let aes: CryptoKey
      try {
        aes = await crypto.subtle.importKey('raw', key, 'AES-CBC', false, ['decrypt'])
      } catch {
        throw new KeyFileError('unsupported')
      }
      plain = await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, aes, buffer(data)).then(
        (result) => new Uint8Array(result),
        () => null,
      )
    }
  } else throw new KeyFileError('unsupported')
  if (!plain) throw new KeyFileError('password')
  return plain
}

/** Compares the check sum of the file. Null when it has none of the usual kind. */
async function passwordFits(check: Der | undefined, content: Uint8Array, password: string): Promise<boolean | null> {
  if (!check) return null
  const hash = hashOf(child(child(check, 0), 0))
  if (!hash) return null
  const expected = octets(child(child(check, 0), 1))
  const salt = octets(child(check, 1))
  const rounds = check.children[2] ? smallInt(check.children[2]) : 1
  for (const secret of password ? [wide(password)] : [wide(''), new Uint8Array()]) {
    const key = await stretch(hash, secret, salt, rounds, 3, expected.length)
    const mac = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash }, false, ['sign'])
    if (sameBytes(new Uint8Array(await crypto.subtle.sign('HMAC', mac, buffer(content))), expected)) return true
  }
  return false
}

async function importKey(bytes: Uint8Array): Promise<Pick<SigningKey, 'key' | 'kind'>> {
  const kind = child(parseDer(bytes), 1)
  const name = oidOf(child(kind, 0))
  try {
    if (name === OID.rsa) {
      const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }
      return { kind: 'RSA', key: await crypto.subtle.importKey('pkcs8', buffer(bytes), algorithm, false, ['sign']) }
    }
    const curve = name === OID.ec ? CURVES[oidOf(child(kind, 1))] : undefined
    if (curve) {
      const algorithm = { name: 'ECDSA', namedCurve: curve.name }
      return { kind: 'EC', key: await crypto.subtle.importKey('pkcs8', buffer(bytes), algorithm, false, ['sign']) }
    }
  } catch (err) {
    if (err instanceof DerError) throw err
  }
  throw new KeyFileError('unsupported')
}

/** Whether the key and the certificate belong together: what one signs, the other must accept. */
async function belongs({ key, kind }: Pick<SigningKey, 'key' | 'kind'>, certificate: Certificate): Promise<boolean> {
  const sample = new Uint8Array(32)
  try {
    const { verify } = await usesOf(certificate)
    const algorithm = kind === 'RSA' ? 'RSASSA-PKCS1-v1_5' : { name: 'ECDSA', hash: 'SHA-256' }
    return await crypto.subtle.verify(algorithm, verify, await crypto.subtle.sign(algorithm, key, sample), sample)
  } catch {
    return false
  }
}

async function usesOf({ keyInfo }: Certificate): Promise<{ verify: CryptoKey }> {
  const kind = child(keyInfo, 0)
  const curve = oidOf(child(kind, 0)) === OID.ec ? CURVES[oidOf(child(kind, 1))] : undefined
  const algorithm = curve ? { name: 'ECDSA', namedCurve: curve.name } : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }
  return { verify: await crypto.subtle.importKey('spki', buffer(keyInfo.whole), algorithm, false, ['verify']) }
}

export async function openKeyFile(bytes: Uint8Array, password: string): Promise<SigningKey> {
  try {
    return await read(bytes, password)
  } catch (err) {
    if (err instanceof DerError) throw new KeyFileError('not-a-key-file')
    throw err
  }
}

async function read(bytes: Uint8Array, password: string): Promise<SigningKey> {
  const root = parseDer(bytes)
  const safe = child(root, 1)
  if (child(root, 0).tag !== 0x02 || oidOf(child(safe, 0)) !== OID.data) throw new KeyFileError('not-a-key-file')
  const content = octets(child(child(safe, 1), 0))
  if ((await passwordFits(root.children[2], content, password)) === false) throw new KeyFileError('password')

  const keys: Uint8Array[] = []
  const certificates: Certificate[] = []
  for (const part of parseDer(content).children) {
    const kind = oidOf(child(part, 0))
    const inner = child(child(part, 1), 0)
    let bags: Uint8Array
    if (kind === OID.data) bags = octets(inner)
    else if (kind === OID.encryptedData) {
      const locked = child(inner, 1)
      bags = await unlock(child(locked, 1), octets(child(locked, 2)), password)
    } else continue
    for (const bag of parseDer(bags).children) {
      const type = oidOf(child(bag, 0))
      const value = child(child(bag, 1), 0)
      if (type === BAG.key) keys.push(value.whole)
      else if (type === BAG.lockedKey) keys.push(await unlock(child(value, 0), octets(child(value, 1)), password))
      else if (type === BAG.certificate) certificates.push(readCertificate(octets(child(child(value, 1), 0))))
    }
  }
  if (!keys.length || !certificates.length) throw new KeyFileError('no-key')
  let trouble: unknown = new KeyFileError('no-key')
  for (const plain of keys) {
    try {
      const signer = await importKey(plain)
      for (const certificate of certificates) {
        if (await belongs(signer, certificate))
          return { ...signer, certificate, chain: await chainOf(certificate, certificates) }
      }
    } catch (err) {
      trouble = err
    }
  }
  throw trouble
}
