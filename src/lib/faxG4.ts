/**
 * Fax Group 4 (ITU T.6), the packing courts, offices and archives expect inside
 * a black and white TIFF. Every row is written as its difference from the row above.
 */

/** Codes for run lengths 0 to 63, then the longer ones in steps of 64. */
const WHITE = (
  '00110101 000111 0111 1000 1011 1100 1110 1111 10011 10100 00111 01000 001000 000011 110100 110101 101010 101011 ' +
  '0100111 0001100 0001000 0010111 0000011 0000100 0101000 0101011 0010011 0100100 0011000 00000010 00000011 00011010 ' +
  '00011011 00010010 00010011 00010100 00010101 00010110 00010111 00101000 00101001 00101010 00101011 00101100 ' +
  '00101101 00000100 00000101 00001010 00001011 01010010 01010011 01010100 01010101 00100100 00100101 01011000 ' +
  '01011001 01011010 01011011 01001010 01001011 00110010 00110011 00110100'
).split(' ')
const BLACK = (
  '0000110111 010 11 10 011 0011 0010 00011 000101 000100 0000100 0000101 0000111 00000100 00000111 000011000 ' +
  '0000010111 0000011000 0000001000 00001100111 00001101000 00001101100 00000110111 00000101000 00000010111 ' +
  '00000011000 000011001010 000011001011 000011001100 000011001101 000001101000 000001101001 000001101010 ' +
  '000001101011 000011010010 000011010011 000011010100 000011010101 000011010110 000011010111 000001101100 ' +
  '000001101101 000011011010 000011011011 000001010100 000001010101 000001010110 000001010111 000001100100 ' +
  '000001100101 000001010010 000001010011 000000100100 000000110111 000000111000 000000100111 000000101000 ' +
  '000001011000 000001011001 000000101011 000000101100 000001011010 000001100110 000001100111'
).split(' ')
const WHITE_LONG = (
  '11011 10010 010111 0110111 00110110 00110111 01100100 01100101 01101000 01100111 011001100 011001101 011010010 ' +
  '011010011 011010100 011010101 011010110 011010111 011011000 011011001 011011010 011011011 010011000 010011001 ' +
  '010011010 011000 010011011'
).split(' ')
const BLACK_LONG = (
  '0000001111 000011001000 000011001001 000001011011 000000110011 000000110100 000000110101 0000001101100 ' +
  '0000001101101 0000001001010 0000001001011 0000001001100 0000001001101 0000001110010 0000001110011 0000001110100 ' +
  '0000001110101 0000001110110 0000001110111 0000001010010 0000001010011 0000001010100 0000001010101 0000001011010 ' +
  '0000001011011 0000001100100 0000001100101'
).split(' ')
/** From 1792 on, both colours use the same ones. */
const LONGEST = (
  '00000001000 00000001100 00000001101 000000010010 000000010011 000000010100 000000010101 000000010110 000000010111 ' +
  '000000011100 000000011101 000000011110 000000011111'
).split(' ')

const PASS = '0001'
const HORIZONTAL = '001'
/** For an edge that is 3 places left of the one above, up to 3 places right of it. */
const VERTICAL = ['0000010', '000010', '010', '1', '011', '000011', '0000011']
const END = '000000000001'.repeat(2)

class Bits {
  private bytes = new Uint8Array(4096)
  private at = 0
  private held = 0
  private count = 0

  put(code: string) {
    for (let i = 0; i < code.length; i += 1) {
      this.held = (this.held << 1) | (code.charCodeAt(i) & 1)
      if ((this.count += 1) === 8) this.flush()
    }
  }

  private flush() {
    if (this.at === this.bytes.length) {
      const wider = new Uint8Array(this.bytes.length * 2)
      wider.set(this.bytes)
      this.bytes = wider
    }
    this.bytes[this.at] = this.held
    this.at += 1
    this.held = 0
    this.count = 0
  }

  done(): Uint8Array<ArrayBuffer> {
    if (this.count) {
      this.held <<= 8 - this.count
      this.flush()
    }
    return this.bytes.slice(0, this.at)
  }
}

function putRun(out: Bits, length: number, black: boolean) {
  let left = length
  while (left >= 2560) {
    out.put(LONGEST[12])
    left -= 2560
  }
  if (left >= 1792) out.put(LONGEST[(left - 1792) >> 6])
  else if (left >= 64) out.put((black ? BLACK_LONG : WHITE_LONG)[(left >> 6) - 1])
  out.put((black ? BLACK : WHITE)[left & 63])
}

/** The first place from `from` on whose colour is not `colour`. */
function endOfRun(row: Uint8Array, from: number, colour: number, width: number): number {
  let x = from
  while (x < width && row[x] === colour) x += 1
  return x
}

/** `dots` has one byte for each dot, row after row: 1 is black. */
export function packG4(dots: Uint8Array, width: number, height: number): Uint8Array<ArrayBuffer> {
  const out = new Bits()
  let above: Uint8Array = new Uint8Array(width)
  for (let y = 0; y < height; y += 1) {
    const row = dots.subarray(y * width, (y + 1) * width)
    /** The place reached, and the colour there. The start lies one place before the row and is white. */
    let a0 = -1
    let colour = 0
    while (a0 < width) {
      const from = Math.max(a0, 0)
      const a1 = endOfRun(row, from, colour, width)
      // b1: the next place in the row above where the other colour begins.
      let b1 = a0 < 0 ? 0 : a0 + 1
      if (a0 < 0 ? above[0] !== 1 : !(above[b1] !== colour && above[b1 - 1] === colour)) {
        if (a0 >= 0 && b1 < width && above[b1] !== colour) b1 = endOfRun(above, b1, 1 - colour, width)
        b1 = endOfRun(above, b1, colour, width)
      }
      if (b1 > width) b1 = width
      const b2 = endOfRun(above, b1, 1 - colour, width)
      if (b2 < a1) {
        out.put(PASS)
        a0 = b2
      } else if (Math.abs(a1 - b1) <= 3) {
        out.put(VERTICAL[a1 - b1 + 3])
        a0 = a1
        colour = 1 - colour
      } else {
        const a2 = endOfRun(row, a1, 1 - colour, width)
        out.put(HORIZONTAL)
        putRun(out, a1 - from, colour === 1)
        putRun(out, a2 - a1, colour === 0)
        a0 = a2
      }
    }
    above = row
  }
  out.put(END)
  return out.done()
}
