import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const SMALL = readFileSync('src/styles/symbolFonts.css', 'utf8')

/** Every code point range named in a stylesheet, with the file it leads to. */
function ranges(css: string) {
  return css
    .split('@font-face')
    .slice(1)
    .flatMap((rule) => {
      const file = /([\w-]+)\.woff2/.exec(rule)?.[1] ?? ''
      const list = /unicode-range:([^;]+);/.exec(rule)?.[1] ?? ''
      return [...list.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/gi)].map(([, from, to]) => ({
        file,
        from: parseInt(from, 16),
        to: parseInt(to ?? from, 16),
      }))
    })
}

const small = ranges(SMALL)
const large = ranges(readFileSync(require.resolve('@fontsource-variable/inter/index.css'), 'utf8'))
const within = (list: ReturnType<typeof ranges>, point: number) => list.filter((r) => point >= r.from && point <= r.to)

/** The large file a browser would fetch to draw this character, if any. */
function largeFileFor(symbol: string): string | null {
  const point = symbol.codePointAt(0)!
  const files = within(large, point).map((r) => r.file)
  if (within(small, point).length || files.some((file) => file.includes('-latin-wght'))) return null
  return files[0] ?? null
}

function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name)
    return entry.isDirectory() ? sources(path) : /\.tsx?$/.test(path) ? [path] : []
  })
}

describe('symbol fonts', () => {
  it('draws currency signs and maths letters from the small files', () => {
    for (const symbol of '₹₺₩₪₦₱₽₿ʸˣπφΩ') expect(largeFileFor(symbol), symbol).toBeNull()
    expect(largeFileFor('ł')).toContain('latin-ext')
    expect(largeFileFor('ж')).toContain('cyrillic')
  })

  it('has every file it names, and each is small', () => {
    const files = [...SMALL.matchAll(/url\('\.\/(fonts\/[^']+)'\)/g)].map(([, file]) => join('src/styles', file))
    expect(files).toHaveLength(2)
    for (const file of files) {
      expect(existsSync(file), file).toBe(true)
      expect(statSync(file).size, file).toBeLessThan(12_000)
    }
  })

  it('loads after Inter, or the large files would win', () => {
    const main = readFileSync('src/main.tsx', 'utf8')
    expect(main.indexOf('symbolFonts.css')).toBeGreaterThan(main.indexOf('@fontsource-variable/inter'))
  })

  it('keeps other alphabets out of the labels every visitor sees', () => {
    // The text tidier shows samples of the odd letters it straightens.
    const meant = new Set([join('src/tools/extract', 'ExtractTool.tsx')])
    const found = [...sources('src/tools'), ...sources('src/app'), ...sources('src/components')]
      .filter((path) => !meant.has(path))
      .flatMap((path) =>
        [...new Set(readFileSync(path, 'utf8'))]
          .filter((symbol) => largeFileFor(symbol))
          .map((symbol) => `${path}: ${symbol} (add it in scripts/generate-symbol-fonts.mjs)`),
      )
    expect(found).toEqual([])
  })
})
