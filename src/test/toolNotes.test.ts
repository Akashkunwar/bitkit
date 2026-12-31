import { describe, expect, it } from 'vitest'
import { RICH_TEXT_MARK } from '../app/pages/richTextMarks'
import { TOOL_NOTES, type ToolNotes } from '../content/toolNotes'
import { SITE_PAGES } from '../lib/sitePages'
import { helpForPath } from '../prerender/help'
import { getTool, tools } from '../registry'

const HINDI = /[ऀ-ॿ]/
const LANGUAGES = ['en', 'hi'] as const
const entries = Object.entries(TOOL_NOTES)

const words = (notes: ToolNotes) => [
  ...notes.steps,
  notes.opens ?? '',
  notes.saves ?? '',
  ...notes.limits,
  ...notes.questions.flatMap(({ q, a }) => [q, a]),
]

/** Links in our own copy that lead nowhere. */
function deadLinks(text: string): string[] {
  const pages = new Set(['/', ...SITE_PAGES.map((page) => page.path), ...tools.map((tool) => tool.path)])
  return [...text.matchAll(RICH_TEXT_MARK)].flatMap(([, id, , , href]) => {
    if (id) return getTool(id) ? [] : [id]
    return href?.startsWith('/') && !pages.has(href.replace(/#.*/, '')) ? [href] : []
  })
}

describe('help under the popular tools', () => {
  it('covers at least thirty tools, each one real', () => {
    expect(entries.length).toBeGreaterThanOrEqual(30)
    expect(entries.map(([id]) => id).filter((id) => !getTool(id))).toEqual([])
  })

  it.each(entries)('%s has steps, limits and three to five questions in both languages', (_id, notes) => {
    for (const language of LANGUAGES) {
      const { steps, limits, questions } = notes[language]
      expect(steps.length).toBeGreaterThanOrEqual(2)
      expect(limits.length).toBeGreaterThanOrEqual(1)
      expect(questions.length).toBeGreaterThanOrEqual(3)
      expect(questions.length).toBeLessThanOrEqual(5)
      expect(new Set(words(notes[language]).filter(Boolean)).size).toBe(words(notes[language]).filter(Boolean).length)
    }
    expect(notes.hi.steps.length).toBe(notes.en.steps.length)
    expect(notes.hi.limits.length).toBe(notes.en.limits.length)
    expect(notes.hi.questions.length).toBe(notes.en.questions.length)
    expect(Boolean(notes.hi.opens)).toBe(Boolean(notes.en.opens))
    expect(Boolean(notes.hi.saves)).toBe(Boolean(notes.en.saves))
    for (const line of [...notes.hi.steps, ...notes.hi.limits, ...notes.hi.questions.flatMap(({ q, a }) => [q, a])])
      expect(line).toMatch(HINDI)
  })

  it('links only to tools and pages that exist', () => {
    for (const [id, notes] of entries)
      for (const language of LANGUAGES) expect(deadLinks(words(notes[language]).join('\n')), id).toEqual([])
  })

  it('says what a tool opens unless it takes only typing', () => {
    const silent = entries
      .filter(([id, notes]) => getTool(id)?.accepts?.some((kind) => kind !== 'text') && !notes.en.opens)
      .map(([id]) => id)
    expect(silent).toEqual([])
  })

  it('reaches the page', () => {
    const help = helpForPath('/pages', 'en')
    expect(help?.steps).toEqual(TOOL_NOTES.pages.en.steps)
    expect(help?.questions).toEqual(TOOL_NOTES.pages.en.questions)
    expect(help?.facts).toContain(`**Opens:** ${TOOL_NOTES.pages.en.opens}`)
    expect(help?.facts).toEqual(expect.arrayContaining(TOOL_NOTES.pages.en.limits))
    expect(helpForPath('/pages', 'hi')?.steps).toEqual(TOOL_NOTES.pages.hi.steps)
  })

  it('does not say that speech stays in the browser', () => {
    const facts = helpForPath(getTool('speech')!.path, 'en')!.facts.join(' ')
    expect(facts).not.toContain('is handled in your browser')
    expect(facts).toContain('/privacy')
  })
})
