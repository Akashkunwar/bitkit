/**
 * Triple DES and RC2, only to open certificate files. The browser has neither,
 * and many .p12 and .pfx files are still locked with them. Never use these to
 * protect anything.
 */

type Block = (bytes: Uint8Array) => Uint8Array

/** Undoes CBC chaining and the filling at the end. Null when the filling is wrong, which means a wrong password. */
function decrypt(block: Block, iv: Uint8Array, data: Uint8Array): Uint8Array | null {
  if (!data.length || data.length % 8) return null
  const out = new Uint8Array(data.length)
  let before = iv
  for (let at = 0; at < data.length; at += 8) {
    const packed = data.subarray(at, at + 8)
    const plain = block(packed)
    for (let i = 0; i < 8; i += 1) out[at + i] = plain[i] ^ before[i]
    before = packed
  }
  const fill = out[out.length - 1]
  if (!fill || fill > 8 || out.subarray(-fill).some((byte) => byte !== fill)) return null
  return out.slice(0, -fill)
}

// ---------------------------------------------------------------- DES (FIPS 46-3)

const list = (text: string) => text.split(' ').map(Number)

const IP = list(
  '58 50 42 34 26 18 10 2 60 52 44 36 28 20 12 4 62 54 46 38 30 22 14 6 64 56 48 40 32 24 16 8 57 49 41 33 25 17 9 1 59 51 43 35 27 19 11 3 61 53 45 37 29 21 13 5 63 55 47 39 31 23 15 7',
)
const FP = list(
  '40 8 48 16 56 24 64 32 39 7 47 15 55 23 63 31 38 6 46 14 54 22 62 30 37 5 45 13 53 21 61 29 36 4 44 12 52 20 60 28 35 3 43 11 51 19 59 27 34 2 42 10 50 18 58 26 33 1 41 9 49 17 57 25',
)
const E = list(
  '32 1 2 3 4 5 4 5 6 7 8 9 8 9 10 11 12 13 12 13 14 15 16 17 16 17 18 19 20 21 20 21 22 23 24 25 24 25 26 27 28 29 28 29 30 31 32 1',
)
const P = list('16 7 20 21 29 12 28 17 1 15 23 26 5 18 31 10 2 8 24 14 32 27 3 9 19 13 30 6 22 11 4 25')
const PC1 = list(
  '57 49 41 33 25 17 9 1 58 50 42 34 26 18 10 2 59 51 43 35 27 19 11 3 60 52 44 36 63 55 47 39 31 23 15 7 62 54 46 38 30 22 14 6 61 53 45 37 29 21 13 5 28 20 12 4',
)
const PC2 = list(
  '14 17 11 24 1 5 3 28 15 6 21 10 23 19 12 4 26 8 16 7 27 20 13 2 41 52 31 37 47 55 30 40 51 45 33 48 44 49 39 56 34 53 46 42 50 36 29 32',
)
const SHIFTS = list('1 1 2 2 2 2 2 2 1 2 2 2 2 2 2 1')
const S = [
  'e4d12fb83a6c5907 0f74e2d1a6cb9538 41e8d62bfc973a50 fc8249175b3ea06d',
  'f18e6b34972dc05a 3d47f28ec01a69b5 0e7ba4d158c6932f d8a13f42b67c05e9',
  'a09e63f51dc7b428 d709346a285ecbf1 d6498f30b12c5ae7 1ad069874fe3b52c',
  '7de3069a1285bc4f d8b56f03472c1ae9 a690cb7df13e5284 3f06a1d8945bc72e',
  '2c417ab6853fd0e9 eb2c47d150fa3986 421bad78f9c5630e b8c71e2d6f09a453',
  'c1af92680d34e75b af427c9561de0b38 9ef528c3704a1db6 432c95fabe17608d',
  '4b2ef08d3c975a61 d0b7491ae35c2f86 14bdc37eaf680592 6bd814a7950fe23c',
  'd2846fb1a93e50c7 1fd8a374c56b0e92 7b419ce206adf358 21e74a8dfc90356b',
].map((rows) => [...rows.replace(/ /g, '')].map((digit) => parseInt(digit, 16)))

const bitsOf = (bytes: Uint8Array) =>
  [...bytes].flatMap((byte) => Array.from({ length: 8 }, (_, i) => (byte >> (7 - i)) & 1))
const pick = (bits: number[], table: number[]) => table.map((place) => bits[place - 1])

function desKeys(key: Uint8Array): number[][] {
  let bits = pick(bitsOf(key), PC1)
  return SHIFTS.map((by) => {
    const [c, d] = [bits.slice(0, 28), bits.slice(28)]
    bits = [...c.slice(by), ...c.slice(0, by), ...d.slice(by), ...d.slice(0, by)]
    return pick(bits, PC2)
  })
}

function des(bytes: Uint8Array, keys: number[][]): Uint8Array {
  const bits = pick(bitsOf(bytes), IP)
  let [left, right] = [bits.slice(0, 32), bits.slice(32)]
  for (const key of keys) {
    const mixed = pick(right, E).map((bit, i) => bit ^ key[i])
    const small: number[] = []
    for (let box = 0; box < 8; box += 1) {
      const [a, b, c, d, e, f] = mixed.slice(box * 6, box * 6 + 6)
      const value = S[box][(a * 2 + f) * 16 + b * 8 + c * 4 + d * 2 + e]
      small.push(value >> 3, (value >> 2) & 1, (value >> 1) & 1, value & 1)
    }
    const next = pick(small, P).map((bit, i) => bit ^ left[i])
    left = right
    right = next
  }
  const done = pick([...right, ...left], FP)
  return Uint8Array.from({ length: 8 }, (_, i) => done.slice(i * 8, i * 8 + 8).reduce((sum, bit) => sum * 2 + bit, 0))
}

/** `key` has 24 bytes, or 16 when the first part is used again as the third. */
export function tripleDesDecrypt(key: Uint8Array, iv: Uint8Array, data: Uint8Array): Uint8Array | null {
  const [first, second, third] = [0, 8, key.length > 16 ? 16 : 0].map((at) => desKeys(key.subarray(at, at + 8)))
  const [back1, back3] = [[...first].reverse(), [...third].reverse()]
  return decrypt((bytes) => des(des(des(bytes, back3), second), back1), iv, data)
}

// ---------------------------------------------------------------- RC2 (RFC 2268)

const PI = Uint8Array.from(
  (
    'd978f9c419ddb5ed28e9fd794aa0d89dc67e37832b76538e624c6488448bfba2179a59f587b34f1361456d8d09817d32bd8f40eb86b77b0bf09521225c6b4e82' +
    '54d66593ce60b21c7356c014a78cf1dc1275ca1f3bbee4d1423dd430a33cb6266fbf0eda4669075727f21d9bbc944303f811c7f690ef3ee706c3d52fc8661ed7' +
    '08e8eade8052eef784aa72ac354d6a2a961ad2715a1549744b9fd05e0418a4ecc2e0416e0f51cbcc2491af50a1f47039997c3a8523b8b47afc02365b25559731' +
    '2d5dfa98e38a92ae05df2910676cbac9d300e6cfe19ea82c6316013f58e289a90d38341bab33ffb0bb480c5fb9b1cd2ec5f3db47e5a59c770aa62068fe7fc1ad'
  ).match(/../g)!,
  (pair) => parseInt(pair, 16),
)

/** The strength in bits is that of the key itself, as the two kinds in certificate files have it. */
export function rc2Decrypt(key: Uint8Array, iv: Uint8Array, data: Uint8Array): Uint8Array | null {
  const L = new Uint8Array(128)
  L.set(key)
  for (let i = key.length; i < 128; i += 1) L[i] = PI[(L[i - 1] + L[i - key.length]) & 255]
  L[128 - key.length] = PI[L[128 - key.length]]
  for (let i = 127 - key.length; i >= 0; i -= 1) L[i] = PI[L[i + 1] ^ L[i + key.length]]
  const K = Array.from({ length: 64 }, (_, i) => L[2 * i] + 256 * L[2 * i + 1])
  const turns = [1, 2, 3, 5]
  const block: Block = (bytes) => {
    const R = [0, 2, 4, 6].map((at) => bytes[at] + 256 * bytes[at + 1])
    let j = 63
    const mix = () => {
      for (let i = 3; i >= 0; i -= 1) {
        const by = turns[i]
        R[i] = ((R[i] >> by) | (R[i] << (16 - by))) & 0xffff
        const [a, b, c] = [R[(i + 3) % 4], R[(i + 2) % 4], R[(i + 1) % 4]]
        R[i] = (R[i] - K[j] - (a & b) - (~a & c)) & 0xffff
        j -= 1
      }
    }
    const mash = () => {
      for (let i = 3; i >= 0; i -= 1) R[i] = (R[i] - K[R[(i + 3) % 4] & 63]) & 0xffff
    }
    for (let round = 0; round < 16; round += 1) {
      if (round === 5 || round === 11) mash()
      mix()
    }
    return Uint8Array.from(R.flatMap((word) => [word & 255, word >> 8]))
  }
  return decrypt(block, iv, data)
}
