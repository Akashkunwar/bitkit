import { beforeEach, describe, expect, it } from 'vitest'
import { hiddenCategories, setCategoryHidden, showAllCategories } from '../lib/hiddenCategories'
import { isNewTool, NEW_FOR_DAYS } from '../lib/newTool'
import { tools } from '../registry'

const KEY = 'bitkit-hidden-categories'

describe('categories somebody hides', () => {
  beforeEach(() => localStorage.clear())

  it('are remembered in this browser, and gone when all are shown', () => {
    setCategoryHidden('Games', true)
    setCategoryHidden('Social', true)
    setCategoryHidden('Social', false)
    expect([...hiddenCategories()]).toEqual(['Games'])
    expect(localStorage.getItem(KEY)).toBe('["Games"]')
    showAllCategories()
    expect(hiddenCategories().size).toBe(0)
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('never include the pages that bring them back', () => {
    localStorage.setItem(KEY, '["Site","Games"]')
    expect([...hiddenCategories()]).toEqual(['Games'])
  })

  it('are none when the saved value is broken', () => {
    for (const broken of ['{', '7', '{"a":1}']) {
      localStorage.setItem(KEY, broken)
      expect(hiddenCategories().size, broken).toBe(0)
    }
  })

  it('stay the same set until something changes, so that React does not draw again', () => {
    setCategoryHidden('Data', true)
    expect(hiddenCategories()).toBe(hiddenCategories())
  })
})

describe('the "New" label', () => {
  const added = '2026-12-01'
  const day = (count: number) => Date.parse(added) + count * 86_400_000

  it('ends by itself after 30 days', () => {
    expect(NEW_FOR_DAYS).toBe(30)
    expect(isNewTool({ added }, day(0))).toBe(true)
    expect(isNewTool({ added }, day(29.9))).toBe(true)
    expect(isNewTool({ added }, day(30))).toBe(false)
    expect(isNewTool({}, day(0))).toBe(false)
  })

  it('goes by a real date on every tool that has one', () => {
    const dated = tools.filter((tool) => tool.added)
    expect(dated.length).toBeGreaterThan(0)
    for (const tool of dated) expect(tool.added, tool.id).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
