import { createHash } from 'node:crypto'
import { base64ToBytes, bytesToBase64, decodeUriComponentSafe } from '../lib/encode'
import { crc32 } from '../lib/zip'
import type { Say } from './io'

export const CODECS = ['base64', 'base64url', 'hex', 'url'] as const
export type Codec = (typeof CODECS)[number]

export const HASHES = ['sha256', 'sha1', 'sha384', 'sha512', 'md5', 'crc32'] as const
export type Hash = (typeof HASHES)[number]

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

export function encode(bytes: Uint8Array, codec: Codec): string {
  if (codec === 'base64') return bytesToBase64(bytes)
  if (codec === 'base64url') return bytesToBase64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  if (codec === 'hex') return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return encodeURIComponent(text(bytes))
}

export function decode(bytes: Uint8Array, codec: Codec, L: Say): Uint8Array {
  const input = text(bytes)
  const bad = () =>
    new Error(
      L(`This is not ${codec}, or part of it is missing.`, `यह ${codec} नहीं है, या इसका कुछ हिस्सा छूट गया है।`),
    )
  if (codec === 'hex') {
    const digits = input.replace(/\s+/g, '')
    if (digits.length % 2 || /[^0-9a-f]/i.test(digits)) throw bad()
    return Uint8Array.from(digits.match(/../g) ?? [], (pair) => parseInt(pair, 16))
  }
  try {
    return codec === 'url'
      ? new TextEncoder().encode(decodeUriComponentSafe(input.replace(/\r?\n$/, '')))
      : base64ToBytes(input)
  } catch {
    throw bad()
  }
}

export function hash(bytes: Uint8Array, algo: Hash): string {
  return algo === 'crc32' ? crc32(bytes).toString(16).padStart(8, '0') : createHash(algo).update(bytes).digest('hex')
}
