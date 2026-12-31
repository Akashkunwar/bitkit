/**
 * The font files bundled for PDFs, and which characters each one is there for.
 *
 * They are Noto Sans, cut by script, so a Hindi letter costs one 60 KB file and
 * not a whole family. Every file is a part of the app of its own, loaded with
 * import() only when a text needs it. Licence: SIL Open Font License 1.1, which allows bundling and
 * embedding; each package under @fontsource carries its copy.
 */
import { bytesOf } from './bytesOf'

/** WOFF and not WOFF2: browsers can unpack it, and WOFF2 would need a decoder of its own. */
const FILES = import.meta.glob<string>(
  [
    '/node_modules/@fontsource/noto-sans/files/noto-sans-{latin,latin-ext,vietnamese,greek,greek-ext,cyrillic,cyrillic-ext,devanagari}-{400,700}-normal.woff',
    '/node_modules/@fontsource/noto-sans-arabic/files/noto-sans-arabic-arabic-{400,700}-normal.woff',
    '/node_modules/@fontsource/noto-sans-bengali/files/noto-sans-bengali-bengali-{400,700}-normal.woff',
    '/node_modules/@fontsource/noto-sans-gujarati/files/noto-sans-gujarati-gujarati-{400,700}-normal.woff',
    '/node_modules/@fontsource/noto-sans-gurmukhi/files/noto-sans-gurmukhi-gurmukhi-{400,700}-normal.woff',
    '/node_modules/@fontsource/noto-sans-hebrew/files/noto-sans-hebrew-hebrew-{400,700}-normal.woff',
    '/node_modules/@fontsource/noto-sans-kannada/files/noto-sans-kannada-kannada-{400,700}-normal.woff',
    '/node_modules/@fontsource/noto-sans-malayalam/files/noto-sans-malayalam-malayalam-{400,700}-normal.woff',
    '/node_modules/@fontsource/noto-sans-oriya/files/noto-sans-oriya-oriya-{400,700}-normal.woff',
    '/node_modules/@fontsource/noto-sans-tamil/files/noto-sans-tamil-tamil-{400,700}-normal.woff',
    '/node_modules/@fontsource/noto-sans-telugu/files/noto-sans-telugu-telugu-{400,700}-normal.woff',
    '/node_modules/@fontsource/noto-sans-thai/files/noto-sans-thai-thai-{400,700}-normal.woff',
  ],
  { query: '?inline', import: 'default' },
)

/**
 * Unicode ranges of each file. Order matters where two files hold
 * the same sign: ₹ comes from the Devanagari file, which is smaller than the
 * one with the rest of the currency signs.
 */
type Range = readonly [from: number, to: number]

const RANGES = {
  latin: [
    [0x0020, 0x007e],
    [0x00a0, 0x00ff],
    [0x0131, 0x0131],
    [0x0152, 0x0153],
    [0x02bb, 0x02bc],
    [0x02c6, 0x02c6],
    [0x02da, 0x02da],
    [0x02dc, 0x02dc],
    [0x2000, 0x206f],
    [0x20ac, 0x20ac],
    [0x2122, 0x2122],
    [0x2191, 0x2193],
    [0x2212, 0x2215],
    [0xfffd, 0xfffd],
  ],
  devanagari: [
    [0x0900, 0x097f],
    [0x1cd0, 0x1cf9],
    [0x20a8, 0x20a8],
    [0x20b9, 0x20b9],
    [0x20f0, 0x20f0],
    [0x25cc, 0x25cc],
    [0xa830, 0xa839],
    [0xa8e0, 0xa8ff],
    [0x11b00, 0x11b09],
  ],
  vietnamese: [
    [0x0102, 0x0103],
    [0x0110, 0x0111],
    [0x0128, 0x0129],
    [0x0168, 0x0169],
    [0x01a0, 0x01a1],
    [0x01af, 0x01b0],
    [0x0300, 0x0329],
    [0x1ea0, 0x1ef9],
    [0x20ab, 0x20ab],
  ],
  'latin-ext': [
    [0x0100, 0x02ff],
    [0x0304, 0x0329],
    [0x1d00, 0x1dbf],
    [0x1e00, 0x1eff],
    [0x2020, 0x2020],
    [0x20a0, 0x20c0],
    [0x2113, 0x2113],
    [0x2c60, 0x2c7f],
    [0xa720, 0xa7ff],
  ],
  greek: [[0x0370, 0x03ff]],
  'greek-ext': [[0x1f00, 0x1fff]],
  cyrillic: [
    [0x0301, 0x0301],
    [0x0400, 0x045f],
    [0x0490, 0x0491],
    [0x04b0, 0x04b1],
    [0x2116, 0x2116],
  ],
  'cyrillic-ext': [
    [0x0460, 0x052f],
    [0x1c80, 0x1c8a],
    [0x20b4, 0x20b4],
    [0x2de0, 0x2dff],
    [0xa640, 0xa69f],
    [0xfe2e, 0xfe2f],
  ],
  bengali: [
    [0x0964, 0x0965],
    [0x0980, 0x09fe],
  ],
  gurmukhi: [
    [0x0964, 0x0965],
    [0x0a00, 0x0a7f],
    [0x262c, 0x262c],
  ],
  gujarati: [
    [0x0964, 0x0965],
    [0x0a80, 0x0aff],
  ],
  oriya: [
    [0x0964, 0x0965],
    [0x0b00, 0x0b7f],
  ],
  tamil: [
    [0x0964, 0x0965],
    [0x0b80, 0x0bff],
  ],
  telugu: [
    [0x0964, 0x0965],
    [0x0c00, 0x0c7f],
  ],
  kannada: [
    [0x0964, 0x0965],
    [0x0c80, 0x0cff],
  ],
  malayalam: [
    [0x0964, 0x0965],
    [0x0d00, 0x0d7f],
  ],
  thai: [[0x0e00, 0x0e7f]],
  hebrew: [
    [0x0590, 0x05ff],
    [0x20aa, 0x20aa],
    [0xfb1d, 0xfb4f],
  ],
  arabic: [
    [0x0600, 0x06ff],
    [0x0750, 0x077f],
    [0x0870, 0x08ff],
    [0xfb50, 0xfdff],
    [0xfe70, 0xfefc],
  ],
} as const satisfies Record<string, readonly Range[]>

export type FontWeight = 400 | 700
export type FontSubset = keyof typeof RANGES

export const FONT_SUBSETS = Object.keys(RANGES) as FontSubset[]

/** The files that may hold a character, best first. The font itself has the last word. */
export function subsetsFor(codePoint: number): FontSubset[] {
  return FONT_SUBSETS.filter((name) => RANGES[name].some(([from, to]) => codePoint >= from && codePoint <= to))
}

export async function loadFontFile(subset: FontSubset, weight: FontWeight): Promise<Uint8Array<ArrayBuffer>> {
  const ending = `-${subset}-${weight}-normal.woff`
  const found = Object.keys(FILES).find((path) => path.endsWith(ending))
  if (!found) throw new Error(`The ${subset} font is missing.`)
  return bytesOf(await FILES[found]())
}
