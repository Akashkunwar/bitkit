/** Shapes people ask for by name, widest first within landscape and then portrait. */
export const COMMON_RATIOS: { width: number; height: number; en: string; hi: string }[] = [
  { width: 16, height: 9, en: 'Video, TV and YouTube', hi: 'वीडियो, टीवी और YouTube' },
  { width: 9, height: 16, en: 'Phone video and stories', hi: 'फ़ोन वीडियो और स्टोरी' },
  { width: 1, height: 1, en: 'Square', hi: 'चौकोर' },
  { width: 4, height: 5, en: 'Portrait post', hi: 'खड़ी पोस्ट' },
  { width: 3, height: 2, en: 'Camera photo', hi: 'कैमरे की फ़ोटो' },
  { width: 4, height: 3, en: 'Phone photo', hi: 'फ़ोन की फ़ोटो' },
  { width: 21, height: 9, en: 'Wide film', hi: 'चौड़ी फ़िल्म' },
]

const gcd = (a: bigint, b: bigint): bigint => (b ? gcd(b, a % b) : a)

/** The digits as a whole number, and how many of them came after the point: "2.35" is [235n, 2]. */
function digits(text: string): [bigint, number] | null {
  const match = /^(\d*)\.?(\d*)$/.exec(text.trim())
  if (!match || !(match[1] || match[2]) || text.length > 40) return null
  return [BigInt(match[1] + match[2]), match[2].length]
}

/** The smallest whole numbers with the same shape. Null unless both sides are above zero. */
export function simplestRatio(width: string, height: string): { width: bigint; height: bigint } | null {
  const [w, h] = [digits(width), digits(height)]
  if (!w || !h || !w[0] || !h[0]) return null
  const places = Math.max(w[1], h[1])
  const a = w[0] * 10n ** BigInt(places - w[1])
  const b = h[0] * 10n ** BigInt(places - h[1])
  const by = gcd(a, b)
  return { width: a / by, height: b / by }
}

/** A well-known shape within 1% of this one, such as 16:9 for 1366 × 768. */
export function nearRatio(width: number, height: number) {
  const shape = width / height
  return COMMON_RATIOS.find((common) => Math.abs(common.width / common.height / shape - 1) < 0.01) ?? null
}
