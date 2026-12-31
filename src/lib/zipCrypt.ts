/**
 * The two ways a ZIP can be locked with a password.
 *
 * AES is the strong one, as WinZip describes it: PBKDF2 makes the keys, AES
 * counts its blocks from the low byte up, and ten bytes of an HMAC at the end
 * show that nothing was changed. The browser's own AES counts the other way
 * round, so the cipher is written out here. The old scheme (ZipCrypto) is weak,
 * but it is the only one that Windows opens by itself.
 */
import { CRC_TABLE } from './zip'

// --- AES, encryption only: counter mode needs nothing else ---

const SBOX = new Uint8Array(256)
const T0 = new Uint32Array(256)
const T1 = new Uint32Array(256)
const T2 = new Uint32Array(256)
const T3 = new Uint32Array(256)

{
  let p = 1
  let q = 1
  do {
    p = (p ^ (p << 1) ^ (p & 0x80 ? 0x11b : 0)) & 0xff
    q ^= q << 1
    q ^= q << 2
    q ^= q << 4
    q &= 0xff
    if (q & 0x80) q ^= 0x09
    const x = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4))
    SBOX[p] = (x ^ 0x63) & 0xff
  } while (p !== 1)
  SBOX[0] = 0x63
  for (let i = 0; i < 256; i += 1) {
    const s = SBOX[i]
    const twice = ((s << 1) ^ (s & 0x80 ? 0x11b : 0)) & 0xff
    const word = ((twice << 24) | (s << 16) | (s << 8) | (twice ^ s)) >>> 0
    T0[i] = word
    T1[i] = ((word >>> 8) | (word << 24)) >>> 0
    T2[i] = ((word >>> 16) | (word << 16)) >>> 0
    T3[i] = ((word >>> 24) | (word << 8)) >>> 0
  }
}

function expandKey(key: Uint8Array): Uint32Array {
  const words = key.length / 4
  const rounds = words + 6
  const out = new Uint32Array(4 * (rounds + 1))
  const view = new DataView(key.buffer, key.byteOffset, key.byteLength)
  for (let i = 0; i < words; i += 1) out[i] = view.getUint32(i * 4)
  const sub = (w: number) =>
    (SBOX[w >>> 24] << 24) | (SBOX[(w >>> 16) & 0xff] << 16) | (SBOX[(w >>> 8) & 0xff] << 8) | SBOX[w & 0xff]
  let round = 1
  for (let i = words; i < out.length; i += 1) {
    let t = out[i - 1]
    if (i % words === 0) {
      t = sub((t << 8) | (t >>> 24)) ^ (round << 24)
      round = ((round << 1) ^ (round & 0x80 ? 0x11b : 0)) & 0xff
    } else if (words > 6 && i % words === 4) t = sub(t)
    out[i] = out[i - words] ^ t
  }
  return out
}

/** Turns bytes into their locked form and back: in counter mode both are the same step. */
export class AesCounter {
  private readonly key: Uint32Array
  private readonly pad = new Uint8Array(16)
  private used = 16
  private count = 0

  constructor(key: Uint8Array) {
    this.key = expandKey(key)
  }

  private nextPad(): void {
    this.count += 1
    const k = this.key
    // The count stands in the first eight bytes, lowest byte first.
    const low = this.count >>> 0
    const high = Math.floor(this.count / 2 ** 32)
    const swap = (w: number) => ((w << 24) | ((w & 0xff00) << 8) | ((w >>> 8) & 0xff00) | (w >>> 24)) >>> 0
    let a = swap(low) ^ k[0]
    let b = swap(high) ^ k[1]
    let c = k[2]
    let d = k[3]
    let at = 4
    for (const last = k.length - 4; at < last; at += 4) {
      const e = T0[a >>> 24] ^ T1[(b >>> 16) & 0xff] ^ T2[(c >>> 8) & 0xff] ^ T3[d & 0xff] ^ k[at]
      const f = T0[b >>> 24] ^ T1[(c >>> 16) & 0xff] ^ T2[(d >>> 8) & 0xff] ^ T3[a & 0xff] ^ k[at + 1]
      const g = T0[c >>> 24] ^ T1[(d >>> 16) & 0xff] ^ T2[(a >>> 8) & 0xff] ^ T3[b & 0xff] ^ k[at + 2]
      const h = T0[d >>> 24] ^ T1[(a >>> 16) & 0xff] ^ T2[(b >>> 8) & 0xff] ^ T3[c & 0xff] ^ k[at + 3]
      a = e
      b = f
      c = g
      d = h
    }
    const { pad } = this
    const put = (to: number, w: number, x: number, y: number, z: number, own: number) => {
      pad[to] = SBOX[w >>> 24] ^ (own >>> 24)
      pad[to + 1] = SBOX[(x >>> 16) & 0xff] ^ (own >>> 16)
      pad[to + 2] = SBOX[(y >>> 8) & 0xff] ^ (own >>> 8)
      pad[to + 3] = SBOX[z & 0xff] ^ own
    }
    put(0, a, b, c, d, k[at])
    put(4, b, c, d, a, k[at + 1])
    put(8, c, d, a, b, k[at + 2])
    put(12, d, a, b, c, k[at + 3])
    this.used = 0
  }

  apply(data: Uint8Array): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(data.length)
    const { pad } = this
    let at = 0
    while (at < data.length) {
      if (this.used === 16) this.nextPad()
      const end = Math.min(data.length, at + 16 - this.used)
      let from = this.used
      while (at < end) out[at] = data[at++] ^ pad[from++]
      this.used = from
    }
    return out
  }
}

// --- HMAC-SHA1 that can be fed piece by piece. The browser's own wants the whole file at once. ---

class Sha1 {
  private readonly state = new Int32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0])
  private readonly block = new Uint8Array(64)
  private readonly words = new Int32Array(80)
  private filled = 0
  private length = 0

  private mix(data: Uint8Array, start: number): void {
    const { words: w, state } = this
    for (let i = 0, p = start; i < 16; i += 1, p += 4) {
      w[i] = (data[p] << 24) | (data[p + 1] << 16) | (data[p + 2] << 8) | data[p + 3]
    }
    for (let i = 16; i < 80; i += 1) {
      const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]
      w[i] = (x << 1) | (x >>> 31)
    }
    let [a, b, c, d, e] = state
    for (let i = 0; i < 80; i += 1) {
      const f =
        i < 20
          ? ((b & c) | (~b & d)) + 0x5a827999
          : i < 40
            ? (b ^ c ^ d) + 0x6ed9eba1
            : i < 60
              ? ((b & c) | (b & d) | (c & d)) - 0x70e44324
              : (b ^ c ^ d) - 0x359d3e2a
      const next = (((a << 5) | (a >>> 27)) + f + e + w[i]) | 0
      e = d
      d = c
      c = (b << 30) | (b >>> 2)
      b = a
      a = next
    }
    state[0] += a
    state[1] += b
    state[2] += c
    state[3] += d
    state[4] += e
  }

  feed(data: Uint8Array): this {
    this.length += data.length
    let at = 0
    if (this.filled) {
      at = Math.min(64 - this.filled, data.length)
      this.block.set(data.subarray(0, at), this.filled)
      this.filled += at
      if (this.filled < 64) return this
      this.mix(this.block, 0)
      this.filled = 0
    }
    for (; at + 64 <= data.length; at += 64) this.mix(data, at)
    this.block.set(data.subarray(at))
    this.filled = data.length - at
    return this
  }

  end(): Uint8Array {
    const bits = this.length * 8
    const tail = new Uint8Array((this.filled < 56 ? 56 : 120) - this.filled + 8)
    tail[0] = 0x80
    const view = new DataView(tail.buffer)
    view.setUint32(tail.length - 8, Math.floor(bits / 2 ** 32))
    view.setUint32(tail.length - 4, bits >>> 0)
    this.feed(tail)
    const out = new Uint8Array(20)
    const words = new DataView(out.buffer)
    this.state.forEach((word, i) => words.setInt32(i * 4, word))
    return out
  }
}

export class HmacSha1 {
  private readonly inner = new Sha1()
  private readonly outer = new Sha1()

  constructor(key: Uint8Array) {
    const block = new Uint8Array(64)
    block.set(key.length > 64 ? new Sha1().feed(key).end() : key)
    this.inner.feed(block.map((byte) => byte ^ 0x36))
    this.outer.feed(block.map((byte) => byte ^ 0x5c))
  }

  feed(data: Uint8Array): void {
    this.inner.feed(data)
  }

  end(): Uint8Array {
    return this.outer.feed(this.inner.end()).end()
  }
}

// --- the AES lock ---

/** 1 is 128 bits, 2 is 192 and 3 is 256. New files are always locked with 256. */
export type AesStrength = 1 | 2 | 3

export const saltLength = (strength: AesStrength) => 4 + strength * 4
/** Salt, two bytes to try a password on, and ten at the end that show the file is whole. */
export const aesExtra = (strength: AesStrength) => saltLength(strength) + 12

export type AesKeys = { cipher: AesCounter; hmac: HmacSha1; check: Uint8Array }

export async function aesKeys(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  strength: AesStrength,
): Promise<AesKeys> {
  const size = 8 + strength * 8
  const secret = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-1', salt, iterations: 1000 },
    secret,
    (size * 2 + 2) * 8,
  )
  const all = new Uint8Array(bits)
  return {
    cipher: new AesCounter(all.slice(0, size)),
    hmac: new HmacSha1(all.slice(size, size * 2)),
    check: all.slice(size * 2),
  }
}

export const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i])

// --- the old lock ---

export const OLD_HEADER = 12

export class OldCipher {
  private a = 0x12345678
  private b = 0x23456789
  private c = 0x34567890

  constructor(password: string) {
    for (const byte of new TextEncoder().encode(password)) this.turn(byte)
  }

  private turn(byte: number): void {
    this.a = CRC_TABLE[(this.a ^ byte) & 0xff] ^ (this.a >>> 8)
    this.b = (Math.imul((this.b + (this.a & 0xff)) | 0, 134775813) + 1) | 0
    this.c = CRC_TABLE[(this.c ^ (this.b >>> 24)) & 0xff] ^ (this.c >>> 8)
  }

  private get mask(): number {
    const t = (this.c | 2) & 0xffff
    return (Math.imul(t, t ^ 1) >>> 8) & 0xff
  }

  lock(data: Uint8Array): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(data.length)
    for (let i = 0; i < data.length; i += 1) {
      out[i] = data[i] ^ this.mask
      this.turn(data[i])
    }
    return out
  }

  open(data: Uint8Array): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(data.length)
    for (let i = 0; i < data.length; i += 1) {
      const byte = data[i] ^ this.mask
      this.turn(byte)
      out[i] = byte
    }
    return out
  }
}
