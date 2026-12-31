/**
 * Reads the headers of a RAR, not its content. libarchive hands over the bytes
 * of a damaged or locked RAR as if nothing was wrong, so what its headers say
 * about locks and checksums is looked at here.
 */
export type RarFacts = {
  locked: boolean
  /** One part of several. */
  parts: boolean
  /** The checksum of every entry in order, folders too. Null where there is none. */
  sums: (number | null)[]
}

const RAR5 = [0x52, 0x61, 0x72, 0x21, 0x1a, 7, 1, 0]
const RAR4 = [0x52, 0x61, 0x72, 0x21, 0x1a, 7, 0]

function readNew(bytes: Uint8Array, facts: RarFacts): void {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let p = RAR5.length
  /** Numbers are written seven bits at a time, and the top bit says that more follow. */
  const number = () => {
    let value = 0
    for (let scale = 1; p < bytes.length; scale *= 128) {
      const byte = bytes[p++]
      value += (byte & 127) * scale
      if (byte < 128) break
    }
    return value
  }
  while (p + 7 <= bytes.length) {
    p += 4
    const size = number()
    const start = p
    const end = start + size
    if (!size || end > bytes.length) return
    const type = number()
    const flags = number()
    const extra = flags & 1 ? number() : 0
    const data = flags & 2 ? number() : 0
    if (type === 4) {
      facts.locked = true
      return
    }
    if (type === 1 && number() & 1) facts.parts = true
    if (type === 2) {
      const about = number()
      number()
      number()
      if (about & 2) p += 4
      facts.sums.push(about & 4 && p + 4 <= end ? dv.getUint32(p, true) : null)
      p = end - extra
      while (extra && p < end) {
        const length = number()
        const next = p + length
        if (number() === 1) facts.locked = true
        if (!length) break
        p = next
      }
    }
    if (type === 5) return
    p = end + data
  }
}

function readOld(bytes: Uint8Array, facts: RarFacts): void {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let p = RAR4.length
  while (p + 7 <= bytes.length) {
    const type = bytes[p + 2]
    const flags = dv.getUint16(p + 3, true)
    const size = dv.getUint16(p + 5, true)
    if (size < 7) return
    let data = 0
    if (type === 0x73) {
      if (flags & 1) facts.parts = true
      if (flags & 0x80) {
        facts.locked = true
        return
      }
    } else if (type === 0x74 || type === 0x7a) {
      if (p + 32 > bytes.length) return
      data = dv.getUint32(p + 7, true)
      if (flags & 0x100 && p + 36 <= bytes.length) data += dv.getUint32(p + 32, true) * 2 ** 32
      if (type === 0x74) {
        if (flags & 4) facts.locked = true
        if (flags & 3) facts.parts = true
        facts.sums.push(dv.getUint32(p + 16, true))
      }
    } else if (type === 0x7b) return
    else if (flags & 0x8000 && p + 11 <= bytes.length) data = dv.getUint32(p + 7, true)
    p += size + data
  }
}

/** Null when this is not a RAR, or one with a program in front. */
export function rarFacts(bytes: Uint8Array): RarFacts | null {
  const facts: RarFacts = { locked: false, parts: false, sums: [] }
  if (RAR5.every((byte, i) => bytes[i] === byte)) readNew(bytes, facts)
  else if (RAR4.every((byte, i) => bytes[i] === byte)) readOld(bytes, facts)
  else return null
  return facts
}
