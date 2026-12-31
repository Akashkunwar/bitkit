/** Digits typed on a Hindi, Bengali, Arabic or other keyboard, as 0 to 9. The rest of the text stays as it is. */
export function plainDigits(text: string): string {
  return text.replace(/\p{Nd}/gu, (typed) => {
    // Wide and styled digits have a plain form of their own.
    const digit = typed.normalize('NFKC')
    if (digit <= '9') return digit
    const code = digit.codePointAt(0)!
    let zero = code
    // Every script keeps its ten digits in a row, starting at its own zero.
    while (code - zero < 9 && /\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero -= 1
    return String(code - zero)
  })
}
