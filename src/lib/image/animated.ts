import { latin1 } from '../exifTiff'
import { sniffPicture, walkPng, walkWebp } from '../exifStrip'

/** Whether a GIF holds a second picture. Walks its blocks without unpacking any of them. */
function gifMoves(bytes: Uint8Array): boolean {
  const skipBlocks = (at: number): number => {
    let i = at
    while (i < bytes.length && bytes[i]) i += bytes[i] + 1
    return i + 1
  }
  const table = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0)
  let i = 13 + table(bytes[10])
  let pictures = 0
  while (i < bytes.length) {
    if (bytes[i] === 0x21) i = skipBlocks(i + 2)
    else if (bytes[i] === 0x2c) {
      pictures += 1
      if (pictures > 1) return true
      i = skipBlocks(i + 10 + table(bytes[i + 9]) + 1)
    } else break
  }
  return false
}

/** True for a GIF, WebP, PNG or AVIF that moves. */
export function isAnimated(bytes: Uint8Array): boolean {
  if (/^GIF8[79]a$/.test(latin1(bytes, 0, 6))) return gifMoves(bytes)
  const kind = sniffPicture(bytes)
  if (kind === 'image/webp') return walkWebp(bytes).chunks.filter((c) => c.type === 'ANMF').length > 1
  if (kind === 'image/png') {
    const control = walkPng(bytes).chunks.find((c) => c.type === 'acTL')
    return !!control && new DataView(control.data.buffer, control.data.byteOffset).getUint32(0) > 1
  }
  return latin1(bytes, 4, 8) === 'ftypavis'
}

const MAY_MOVE = /^image\/(?:gif|webp|png|apng|avif)$/

export async function fileMoves(file: Blob): Promise<boolean> {
  if (!MAY_MOVE.test(file.type)) return false
  return isAnimated(new Uint8Array(await file.arrayBuffer()))
}
