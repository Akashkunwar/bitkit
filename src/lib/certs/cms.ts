/** The envelope of a digital signature (CMS, also called PKCS #7): making one and taking one apart. */
import {
  DerError,
  child,
  concat,
  der,
  nothing,
  octetString,
  octets,
  oid,
  oidOf,
  parseDer,
  sameBytes,
  sequence,
  setOf,
  timeOf,
  utcTime,
  type Der,
} from './der'
import {
  OID,
  checkSignature,
  digest,
  hashOf,
  rawToPair,
  readCertificate,
  type Certificate,
  type HashName,
} from './certificate'
import type { SigningKey } from './keyFile'

const attribute = (kind: string, value: Uint8Array) => sequence(oid(kind), setOf(value))

/** Signs `content`, which stays outside the envelope. */
export async function makeEnvelope(content: Uint8Array, { key, kind, certificate, chain }: SigningKey, now: Date) {
  const hash = sequence(oid(OID.sha256), nothing())
  const attributes = [
    attribute(OID.contentType, oid(OID.data)),
    attribute(OID.signingTime, utcTime(now)),
    attribute(OID.messageDigest, octetString(await digest('SHA-256', content))),
    // Ties the signature to this one certificate, so that no other with the same key can take its place.
    attribute(
      OID.signingCertificateV2,
      sequence(sequence(sequence(octetString(await digest('SHA-256', certificate.bytes))))),
    ),
  ]
  const algorithm = kind === 'RSA' ? 'RSASSA-PKCS1-v1_5' : { name: 'ECDSA', hash: 'SHA-256' }
  const made = new Uint8Array(await crypto.subtle.sign(algorithm, key, setOf(...attributes)))
  const signer = sequence(
    Uint8Array.of(2, 1, 1),
    sequence(certificate.issuer, certificate.serial),
    hash,
    der(0xa0, setOf(...attributes).subarray(headLength(setOf(...attributes)))),
    kind === 'RSA' ? sequence(oid(OID.rsa), nothing()) : sequence(oid(OID.ecdsaSha256)),
    octetString(kind === 'RSA' ? made : rawToPair(made)),
  )
  const signed = sequence(
    Uint8Array.of(2, 1, 1),
    setOf(hash),
    sequence(oid(OID.data)),
    der(0xa0, ...chain.map(({ bytes }) => bytes)),
    setOf(signer),
  )
  return sequence(oid(OID.signedData), der(0xa0, signed))
}

const headLength = (bytes: Uint8Array) => (bytes[1] < 128 ? 2 : 2 + bytes[1] - 128)

export type Envelope = {
  certificates: Certificate[]
  signer: Certificate | null
  /** By the clock of the signer. Nobody else confirmed it. */
  time: Date | null
  /** By a time stamp service. Null when there is none, or when it does not fit this signature. */
  stamped: { time: Date; by: string } | null
  hash: HashName | null
  /** Whether the content is what was signed. */
  contentFits: boolean
  /** Whether the signature was made with the key of the certificate. Null when that cannot be checked here. */
  signatureFits: boolean | null
}

const taggedChild = (value: Der, tag: number) => value.children.find((entry) => entry.tag === tag)

function readAll(value: Der | undefined): Certificate[] {
  return (value?.children ?? []).flatMap((entry) => {
    try {
      return [readCertificate(entry.whole)]
    } catch {
      return []
    }
  })
}

type Opened = { inner: Der | undefined; signer: Der; certificates: Certificate[]; innerKind: string }

function takeApart(bytes: Uint8Array): Opened {
  const root = parseDer(bytes)
  if (oidOf(child(root, 0)) !== OID.signedData) throw new DerError()
  const signed = child(child(root, 1), 0)
  const content = child(signed, 2)
  const signers = signed.children[signed.children.length - 1]
  return {
    innerKind: oidOf(child(content, 0)),
    inner: content.children[1]?.children[0],
    certificates: readAll(taggedChild(signed, 0xa0)),
    signer: child(signers, 0),
  }
}

/** `content` is what the signature should be about: the bytes of the PDF around it. */
export async function readEnvelope(bytes: Uint8Array, content: Uint8Array): Promise<Envelope> {
  const { inner, innerKind, signer, certificates } = takeApart(bytes)
  const parts = signer.children
  const who = child(signer, 1)
  const certificate = certificates.find((one) =>
    who.tag === 0x30
      ? sameBytes(one.issuer, child(who, 0).whole) && sameBytes(one.serial, child(who, 1).whole)
      : certificates.length === 1,
  )
  const hash = hashOf(child(signer, 2))
  const signedAttributes = parts[3]?.tag === 0xa0 ? parts[3] : undefined
  const [algorithm, signature] = parts.slice(signedAttributes ? 4 : 3)
  const extra = parts.find(({ tag }) => tag === 0xa1)
  const find = (from: Der | undefined, kind: string) =>
    from?.children.find((entry) => oidOf(child(entry, 0)) === kind)?.children[1]?.children[0]

  // Old signatures sign the check sum of the file, and time stamps a small note with it.
  const middle = inner ? octets(inner) : null
  let contentFits = Boolean(hash)
  if (middle && innerKind === OID.timeStampInfo) {
    const print = child(parseDer(middle), 2)
    const used = hashOf(child(print, 0))
    contentFits = used ? sameBytes(octets(child(print, 1)), await digest(used, content)) : false
  } else if (middle?.length) contentFits = sameBytes(middle, await digest('SHA-1', content))

  const about = middle?.length ? middle : content
  const written = find(signedAttributes, OID.messageDigest)
  if (hash && signedAttributes) {
    contentFits &&= Boolean(written) && sameBytes(octets(written!), await digest(hash, about))
  }
  // The attributes are signed as a set, though they are stored under another tag.
  const signedBytes = signedAttributes ? concat(Uint8Array.of(0x31), signedAttributes.whole.subarray(1)) : about
  const signatureFits =
    certificate && algorithm && signature
      ? await checkSignature(certificate.keyInfo, algorithm, octets(signature), signedBytes, hash)
      : null
  // Without attributes the signature is directly about the content, so both are one check.
  if (!signedAttributes && signatureFits === false) contentFits = false

  const time = find(signedAttributes, OID.signingTime)
  let stamped: Envelope['stamped'] = null
  const stamp = find(extra, OID.timeStamp)
  if (innerKind === OID.timeStampInfo && middle) {
    stamped = { time: stampTime(middle), by: certificate?.owner.name ?? '' }
  } else if (stamp && signature) {
    const read = await readEnvelope(stamp.whole, octets(signature)).catch(() => null)
    if (read?.contentFits && read.signatureFits && read.stamped) stamped = read.stamped
  }
  return {
    certificates,
    signer: certificate ?? null,
    time: time ? timeOf(time) : null,
    stamped,
    hash,
    contentFits,
    signatureFits,
  }
}

function stampTime(info: Uint8Array): Date {
  return timeOf(child(parseDer(info), 4))
}
