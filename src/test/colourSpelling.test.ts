import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { findTools, tools } from '../registry'

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return files(path)
    return name.endsWith('.tsx') ? [path] : []
  })

describe('one spelling of colour', () => {
  it('is used in every tool name and description', () => {
    expect(tools.filter((tool) => /\bcolor/i.test(`${tool.title} ${tool.blurb}`)).map((tool) => tool.id)).toEqual([])
  })

  it('is used in the words on the pages', () => {
    const wrong = files('src').flatMap((path) =>
      readFileSync(path, 'utf8')
        .split('\n')
        .filter((line) =>
          /(?:label|title|lede|aria-label|placeholder)="[^"]*\bcolors?\b|>[^<>{}=;]*\bcolors?\b[^<>{}=;]*</i.test(line),
        )
        .map((line) => `${path}: ${line.trim()}`),
    )
    expect(wrong).toEqual([])
  })

  it('does not matter in the search', () => {
    for (const words of ['picker', 'mix', 'vision']) {
      const ids = (query: string) => findTools(query).tools.map((tool) => tool.id)
      expect(ids(`color ${words}`)).toEqual(ids(`colour ${words}`))
      expect(ids(`colour ${words}`)[0]).toBe(words)
    }
  })
})
