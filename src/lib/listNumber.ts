/** The number of a list item in letters, Roman numerals or digits, by the names Word gives those formats. */
const ROMAN: [number, string][] = [
  ...([
    [1000, 'm'],
    [900, 'cm'],
    [500, 'd'],
    [400, 'cd'],
    [100, 'c'],
    [90, 'xc'],
  ] as [number, string][]),
  ...([
    [50, 'l'],
    [40, 'xl'],
    [10, 'x'],
    [9, 'ix'],
    [5, 'v'],
    [4, 'iv'],
    [1, 'i'],
  ] as [number, string][]),
]

export function listNumber(value: number, format: string): string {
  if (/roman/i.test(format) && value > 0 && value < 4000) {
    let left = value
    let out = ''
    for (const [size, letters] of ROMAN) for (; left >= size; left -= size) out += letters
    return format.startsWith('upper') ? out.toUpperCase() : out
  }
  if (/letter/i.test(format) && value > 0) {
    const letter = String.fromCharCode(97 + ((value - 1) % 26)).repeat(Math.ceil(value / 26))
    return format.startsWith('upper') ? letter.toUpperCase() : letter
  }
  if (format === 'decimalZero') return String(value).padStart(2, '0')
  if (format === 'hindiNumbers') return String(value).replace(/\d/g, (d) => String.fromCharCode(0x966 + Number(d)))
  return String(value)
}
