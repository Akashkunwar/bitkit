export const ICO_SIZES = [16, 32, 48] as const

function u8(...n: number[]): Uint8Array {
  return Uint8Array.from(n)
}

/** ICO container with embedded PNGs (supported by modern browsers). */
export function buildIco(pngs: { size: number; bytes: Uint8Array }[]): Uint8Array {
  const count = pngs.length
  const header = u8(0, 0, 1, 0, count & 0xff, (count >> 8) & 0xff)
  const entries: Uint8Array[] = []
  const bodies: Uint8Array[] = []
  let offset = 6 + 16 * count
  for (const png of pngs) {
    const w = png.size >= 256 ? 0 : png.size
    const size = png.bytes.length
    entries.push(
      u8(
        w,
        w,
        0,
        0,
        1,
        0,
        32,
        0,
        size & 0xff,
        (size >> 8) & 0xff,
        (size >> 16) & 0xff,
        (size >> 24) & 0xff,
        offset & 0xff,
        (offset >> 8) & 0xff,
        (offset >> 16) & 0xff,
        (offset >> 24) & 0xff,
      ),
    )
    bodies.push(png.bytes)
    offset += size
  }
  const total = 6 + entries.reduce((n, e) => n + e.length, 0) + bodies.reduce((n, b) => n + b.length, 0)
  const out = new Uint8Array(total)
  out.set(header, 0)
  let o = 6
  for (const e of entries) {
    out.set(e, o)
    o += e.length
  }
  for (const b of bodies) {
    out.set(b, o)
    o += b.length
  }
  return out
}
