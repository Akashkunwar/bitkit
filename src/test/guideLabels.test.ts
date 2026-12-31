import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GUIDES } from '../content/guides'
import { TOOL_NOTES } from '../content/toolNotes'

const root = process.cwd()

/** The source of each tool, by the tool's id. */
const SOURCES = new Map(
  readdirSync(join(root, 'src/catalog'))
    .map((file) => readFileSync(join(root, 'src/catalog', file), 'utf8'))
    .flatMap((text) => [...text.matchAll(/\bid: '([\w-]+)'(?:(?!\bid: ')[\s\S])*?import\('\.\.\/tools\/([\w-]+)\//g)])
    .map(([, id, folder]) => {
      const dir = join(root, 'src/tools', folder)
      const files = readdirSync(dir).filter((file) => file.endsWith('.tsx'))
      return [id, files.map((file) => readFileSync(join(dir, file), 'utf8')).join('\n')] as const
    }),
)

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** What the tool shows in Hindi for an English label, or nothing when the label is not translated. */
const inHindi = (source: string, label: string) =>
  [...source.matchAll(new RegExp(`(?:L\\(|\\ben:)\\s*'${escaped(label)}',\\s*(?:hi: )?'([^']+)'`, 'g'))].map(
    ([, hi]) => hi,
  )

const bold = (texts: string[]) =>
  texts.flatMap((text) => [...text.matchAll(/\*\*([^*]+)\*\*/g)].map(([, label]) => label))

const HELP: [string, string[], Record<'en' | 'hi', string[]>][] = [
  ...GUIDES.map((guide): [string, string[], Record<'en' | 'hi', string[]>] => [
    guide.slug,
    // A guide may lead on to another tool it links to.
    [...guide.tools, ...[...JSON.stringify(guide.en).matchAll(/\[\[([\w-]+)/g)].map(([, id]) => id)],
    { en: guide.en.steps.map(({ text }) => text), hi: guide.hi.steps.map(({ text }) => text) },
  ]),
  ...Object.entries(TOOL_NOTES).map(([id, { en, hi }]): [string, string[], Record<'en' | 'hi', string[]>] => [
    id,
    [id],
    {
      en: [...en.steps, ...en.limits, ...en.questions.map(({ a }) => a)],
      hi: [...hi.steps, ...hi.limits, ...hi.questions.map(({ a }) => a)],
    },
  ]),
]

/** Bold words in the help are names of buttons, so they have to be the ones on the screen. */
describe('buttons named in the guides and the help', () => {
  it.each(HELP)('%s names buttons the tool has, in both languages', (_name, ids, words) => {
    const source = ids.map((id) => SOURCES.get(id) ?? '').join('\n')
    const english = bold(words.en)
    const hindi = bold(words.hi)
    expect(english.filter((label) => !source.includes(label))).toEqual([])
    expect(hindi.length).toBe(english.length)
    english.forEach((label, index) => {
      const shown = inHindi(source, label)
      expect(shown.length ? shown : [label]).toContain(hindi[index])
    })
  })
})
