import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CATEGORIES, TOOL_COUNT, tools } from '../registry'
import { makeTranslator } from '../lib/i18n'
import { readmeText } from '../../scripts/generate-readme.mjs'

const root = process.cwd()
const text: string = readmeText()
const t = makeTranslator('en')
/** The name the app shows for a group. */
const label = (category: string) => t(`category.${category}`)

/** The titles in a group's row of the table. */
function row(category: string): string[] {
  const line = text.split('\n').find((candidate) => candidate.startsWith(`| **${label(category)}** `)) ?? ''
  return line.split(' | ')[1]?.replace(/ \|$/, '').split('; ') ?? []
}

describe('the table of tools in the README', () => {
  it('has a row for every group with every tool in it, in the order of the app', () => {
    for (const category of CATEGORIES) {
      const titles = tools.filter((tool) => tool.category === category).map((tool) => tool.title)
      expect(row(category), category).toEqual(titles)
      expect(text).toContain(`| **${label(category)}** (${titles.length}) |`)
    }
  })

  it('counts tools and games apart', () => {
    const games = tools.filter((tool) => tool.category === 'Games').length
    expect(text).toContain(`\n${TOOL_COUNT - games} tools and ${games} games.\n`)
  })

  it('leaves everything outside the table alone', () => {
    const outside = (value: string) => value.replace(/<!-- tools:start[\s\S]*<!-- tools:end -->/, '')
    expect(outside(text)).toBe(outside(readFileSync(join(root, 'README.md'), 'utf8')))
  })
})

describe('links in the project documents', () => {
  it.each([
    'README.md',
    'docs/ROADMAP.md',
    'docs/PRODUCT_SPEC.md',
    'docs/LISTINGS.md',
    'docs/PRIVACY_AND_LIMITATIONS.md',
  ])('point to files that exist in %s', (name) => {
    const folder = join(root, name, '..')
    const links = [...readFileSync(join(root, name), 'utf8').matchAll(/\]\((?!https?:|#)([^)#]+)[^)]*\)/g)]
    for (const [, target] of links) expect(() => readFileSync(join(folder, target))).not.toThrow(/ENOENT/)
  })
})
