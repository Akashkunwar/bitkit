/**
 * Cuts the few symbols the interface uses, such as the rupee sign and pi, out of two large Inter files.
 *
 * Inter comes as one file per alphabet. A browser that needs one character from an alphabet fetches the whole file:
 * 85 KB of extended Latin for a rupee sign, 19 KB of Greek for a pi. src/styles/symbolFonts.css names the small files
 * after the large ones, so they win for these characters. A visitor who types Greek or Polish still gets the full files.
 *
 * Run: npm run symbol-fonts, after changing the lists below or updating Inter.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { format, resolveConfig } from 'prettier'
import subsetFont from 'subset-font'

const require = createRequire(import.meta.url)
const STYLES = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'styles')

const currency = Array.from({ length: 0x20c0 - 0x20a0 + 1 }, (_, i) => String.fromCodePoint(0x20a0 + i))
  // The dong, euro and hryvnia signs are in other Inter files.
  .filter((sign) => !'₫€₴'.includes(sign))

const FONTS = [
  { name: 'inter-signs', from: 'latin-ext', symbols: [...currency, ...'ʸˣ†ƒℓ'] },
  { name: 'inter-maths', from: 'greek', symbols: [...'ΓΔΣΩθλμπρστφ'] },
]

/** Sorted code points as CSS wants them: U+20A0-20AA,U+20AD */
function ranges(symbols) {
  const points = symbols.map((symbol) => symbol.codePointAt(0)).sort((a, b) => a - b)
  const runs = []
  for (const point of points) {
    const run = runs.at(-1)
    if (run && point === run[1] + 1) run[1] = point
    else runs.push([point, point])
  }
  const hex = (point) => point.toString(16).toUpperCase().padStart(4, '0')
  return runs.map(([from, to]) => `U+${hex(from)}${to > from ? `-${hex(to)}` : ''}`)
}

mkdirSync(resolve(STYLES, 'fonts'), { recursive: true })
const rules = []
for (const { name, from, symbols } of FONTS) {
  const source = readFileSync(require.resolve(`@fontsource-variable/inter/files/inter-${from}-wght-normal.woff2`))
  const font = await subsetFont(source, symbols.join(''), { targetFormat: 'woff2' })
  writeFileSync(resolve(STYLES, 'fonts', `${name}.woff2`), font)
  rules.push(`@font-face {
  font-family: 'Inter Variable';
  font-style: normal;
  font-display: swap;
  font-weight: 100 900;
  src: url('./fonts/${name}.woff2') format('woff2-variations');
  unicode-range:
    ${ranges(symbols).join(',\n    ')};
}
`)
  console.log(`${name}.woff2: ${symbols.length} symbols, ${font.length} bytes instead of ${source.length}`)
}
const sheet = resolve(STYLES, 'symbolFonts.css')
const css = `/* Written by scripts/generate-symbol-fonts.mjs. Must load after Inter, so that these files win. */\n${rules.join('\n')}`
writeFileSync(sheet, await format(css, { ...(await resolveConfig(sheet)), filepath: sheet }))
