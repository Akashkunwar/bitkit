import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { GUIDES } from '../content/guides'
import { TOOL_NOTES } from '../content/toolNotes'
import { OUTSIDE_CONNECTIONS } from '../lib/outsideConnections'

const src = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (...path: string[]) => readFileSync(join(src, ...path), 'utf8')

/** The code of a tool, found by its id: `image-pdf` lives in `imagePdf`. */
const folders = readdirSync(join(src, 'tools'))
function codeOf(id: string): string {
  const folder = folders.find((name) => name.toLowerCase() === id.replace(/-/g, '').toLowerCase())
  if (!folder) return ''
  return readdirSync(join(src, 'tools', folder), { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => read('tools', folder, name))
    .join('\n')
}

function texts(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(texts)
  return value && typeof value === 'object' ? Object.values(value).flatMap(texts) : []
}

/** In guides and notes, bold is used for the name of a button and nothing else. */
const buttons = (value: unknown) => [
  ...new Set(texts(value).flatMap((text) => [...text.matchAll(/\*\*([^*]+)\*\*/g)].map(([, name]) => name!))),
]

/** What the tool's button says in Hindi, when the tool has been translated. */
function hindiLabel(code: string, english: string): string | undefined {
  const name = english.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`'${name}',\\s*(?:hi:\\s*)?'([^']*[\\u0900-\\u097f][^']*)'`).exec(code)?.[1]
}

const pieces = [
  ...GUIDES.map((guide) => {
    const ids = new Set(texts(guide).flatMap((text) => [...text.matchAll(/\[\[([\w-]+)/g)].map(([, id]) => id!)))
    return { name: `guide ${guide.slug}`, code: [...ids].map(codeOf).join('\n'), copy: guide }
  }),
  ...Object.entries(TOOL_NOTES).map(([id, notes]) => ({ name: `help for ${id}`, code: codeOf(id), copy: notes })),
]

describe('guides and help name the buttons a reader will see', () => {
  it.each(pieces)('$name', ({ code, copy }) => {
    for (const language of ['en', 'hi'] as const)
      expect(buttons(copy[language]).filter((label) => !code.includes(label))).toEqual([])
    // When a tool gains Hindi labels, the Hindi copy has to use them too.
    const stale = buttons(copy.hi).flatMap((label) => {
      const now = hindiLabel(code, label)
      return now ? [`${label} is now ${now}`] : []
    })
    expect(stale).toEqual([])
  })
})

describe('the example of a tool that contacts another company', () => {
  // Reading text in pictures runs on an engine that BitKit serves itself.
  const connects = (id: string) =>
    OUTSIDE_CONNECTIONS.some((group) => group.id === 'engines' && group.items.some((item) => item.toolId === id))

  it.each([
    ['the About page', 'app/pages/About.tsx'],
    ['the privacy page', 'app/Privacy.tsx'],
  ])('is a real one on %s', (_name, path) => {
    const page = read(path)
    expect(connects('ocr')).toBe(false)
    expect(page).not.toMatch(/text-reading engine|engine that reads text|टेक्स्ट पढ़ने वाला इंजन/)
    expect(connects('cutout')).toBe(true)
    expect(page).toContain('for example to download the model that cuts out a background')
  })
})
