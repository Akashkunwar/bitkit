import { describe, expect, it } from 'vitest'
import { child, der, integer, oid, oidOf, parseDer, setOf, textOf, timeOf, utcTime } from '../lib/certs/der'
import { rc2Decrypt, tripleDesDecrypt } from '../lib/certs/oldCiphers'

const hex = (text: string) => Uint8Array.from(text.match(/../g)!, (pair) => parseInt(pair, 16))
const words = (bytes: Uint8Array | null) => bytes && new TextDecoder().decode(bytes)

describe('the locks of older certificate files', () => {
  // Made with openssl enc.
  const key = '0123456789abcdeffedcba98765432100f1e2d3c4b5a6978'
  const iv = hex('0011223344556677')
  it.each([
    ['triple DES', tripleDesDecrypt, key, 'e71b346cfed4b0af7fcd75f06471001e190a998ba4bd0500'],
    [
      'triple DES with two keys',
      tripleDesDecrypt,
      key.slice(0, 32),
      'b4c2199d536b24435a4b5d3696043eb8ee3f6037228bace3',
    ],
    ['RC2 with 40 bits', rc2Decrypt, '0123456789', '7fb6b33460c7379e70b0271970333bf61d5aca7a2f322983'],
    ['RC2 with 128 bits', rc2Decrypt, key.slice(0, 32), '8835456adf3d42ef94a781e87ce379c9b2990f0bf95faab8'],
  ])('opens %s', (_, open, secret, locked) => {
    expect(words(open(hex(secret), iv, hex(locked)))).toBe('The quick brown fox')
    expect(open(hex(secret.replace(/^../, 'f1')), iv, hex(locked))).toBeNull()
  })
})

describe('ASN.1', () => {
  it('writes what it reads', () => {
    expect(oidOf(parseDer(oid('1.2.840.113549.1.7.2')))).toBe('1.2.840.113549.1.7.2')
    expect(oidOf(parseDer(oid('2.16.840.1.101.3.4.2.1')))).toBe('2.16.840.1.101.3.4.2.1')
    const long = der(0x30, der(0x04, new Uint8Array(300)))
    expect([...long.subarray(0, 4)]).toEqual([0x30, 0x82, 0x01, 0x30])
    expect(child(parseDer(long), 0).content.length).toBe(300)
    expect([...integer(Uint8Array.of(0, 0, 200))]).toEqual([2, 2, 0, 200])
    expect([...setOf(Uint8Array.of(2, 1, 9), Uint8Array.of(2, 1, 3))]).toEqual([0x31, 6, 2, 1, 3, 2, 1, 9])
    const now = new Date('2026-12-30T18:05:00Z')
    expect(timeOf(parseDer(utcTime(now)))).toEqual(now)
  })

  it('reads the form without lengths, names in other scripts, and refuses rubbish', () => {
    const open = hex('30800201050401410000')
    expect(parseDer(open).children.map(({ tag }) => tag)).toEqual([2, 4])
    expect(textOf(parseDer(hex('1e0409060936')))).toBe('आश')
    for (const bad of ['30', '3005', '30800201', '308a01']) expect(() => parseDer(hex(bad))).toThrow('ASN.1')
  })
})
