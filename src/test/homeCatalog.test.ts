import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { GAME_GROUPS, gameSections, gamesIn, GROUP_NAMES, isPhoneGame, isTwoPlayer } from '../catalog/gameGroups'
import { nextInGrid } from '../lib/gridKeys'
import { MOVED, MOVED_CATEGORIES } from '../catalog/moved'
import { dictKeys } from '../lib/i18n'
import { CATEGORIES, CATEGORY_META, categoryTools, getTool, popularTools, tools } from '../registry'

describe('categories', () => {
  it('starts with documents, pictures and calculators, and ends with games', () => {
    expect(CATEGORIES.slice(0, 3)).toEqual(['Document', 'Image', 'Calculators'])
    expect(CATEGORIES.at(-1)).toBe('Games')
  })

  it('has every category in use, and every tool on one category page', () => {
    // Data & settings and Pipelines are pages of BitKit itself, so they sit on no shelf.
    const own = tools.filter((tool) => tool.category === 'Site')
    expect(own.map((tool) => tool.id).sort()).toEqual(['pipelines', 'settings'])
    const shelved = tools.filter((tool) => tool.category !== 'Site')
    expect(new Set(shelved.map((tool) => tool.category))).toEqual(new Set(CATEGORIES))
    const listed = CATEGORIES.flatMap(categoryTools)
    expect(listed).toHaveLength(shelved.length)
    expect(new Set(listed)).toEqual(new Set(shelved))
  })

  it('leads each category with six of its own tools', () => {
    for (const category of CATEGORIES) {
      const { top } = CATEGORY_META[category]
      expect(new Set(top).size).toBe(top.length)
      for (const id of top) expect(getTool(id)?.category, `${id} leads ${category}`).toBe(category)
      const list = categoryTools(category)
      expect(top.length).toBeGreaterThanOrEqual(Math.min(6, list.length))
      expect(list.slice(0, top.length).map((tool) => tool.id)).toEqual(top)
    }
  })

  it('has no category too small to be worth a section of its own', () => {
    for (const category of CATEGORIES) expect(categoryTools(category).length, category).toBeGreaterThanOrEqual(5)
  })

  it('files a tool where people would look for it', () => {
    const group = (id: string) => getTool(id)?.category
    for (const id of ['invoice', 'bizdocs', 'letters', 'stationery', 'salary', 'marketing', 'qr', 'barcode'])
      expect(group(id), id).toBe('Business')
    for (const id of ['archive', 'rename', 'filecheck', 'checksum', 'hex', 'encryptfile', 'keys', 'password', 'totp'])
      expect(group(id), id).toBe('Files')
    for (const id of ['sort', 'aim', 'diagnose', 'sims']) expect(group(id), id).toBe('Explore')
    for (const id of ['counter', 'mdtable', 'mdkit', 'notes']) expect(group(id), id).toBe('Writing')
    expect(group('sitecopy')).toBe(group('seo'))
    for (const id of ['age', 'timers', 'dates', 'live']) expect(group(id), id).toBe('Time')
  })

  it('has a name, a phrase and a description for each, in both languages, and a colour', () => {
    const css = readFileSync('src/styles/tokens.css', 'utf8')
    for (const category of CATEGORIES) {
      for (const language of ['en', 'hi'] as const) {
        for (const kind of ['category', 'categoryMany', 'categoryBlurb'])
          expect(dictKeys(language), language).toContain(`${kind}.${category}`)
      }
      // Light, dark and midnight. The picture for link previews reads it by this name too.
      expect(css.split(`--cat-${category.toLowerCase()}:`), category).toHaveLength(4)
      expect(CATEGORY_META[category].color).toBe(`var(--cat-${category.toLowerCase()})`)
    }
  })

  it('sends every category there used to be to one there is', () => {
    for (const old of ['Daily', 'Notes', 'Diagnostics', 'Labs']) {
      expect(CATEGORIES).toContain(MOVED_CATEGORIES[old])
      expect(CATEGORIES).not.toContain(old)
    }
    const paths = CATEGORIES.map((category) => CATEGORY_META[category].path)
    for (const old of ['/everyday-tools', '/notes-and-data', '/device-tests', '/labs'])
      expect(paths).toContain(MOVED[old])
  })

  it('gives each category an address no tool has', () => {
    const paths = CATEGORIES.map((category) => CATEGORY_META[category].path)
    expect(new Set(paths).size).toBe(paths.length)
    for (const path of paths) expect(tools.some((tool) => tool.path === path)).toBe(false)
  })

  it('names real tools in the popular row, each once', () => {
    const popular = popularTools().map((tool) => tool.id)
    expect(popular).toHaveLength(9)
    expect(new Set(popular).size).toBe(popular.length)
  })
})

describe('kinds of game', () => {
  const games = categoryTools('Games')

  it('has a kind for every game', () => {
    const loose = gameSections(games).find((section) => section.id === 'more')?.games ?? []
    expect(
      loose.map((game) => game.id),
      'Add these games to a group in src/catalog/gameGroups.ts, and to TWO_PLAYERS and PHONE if they fit.',
    ).toEqual([])
  })

  it('shows each game once on the page, and names only real games', () => {
    const shown = gameSections(games).flatMap((section) => section.games)
    expect(shown).toHaveLength(games.length)
    expect(new Set(shown).size).toBe(games.length)
    for (const group of GROUP_NAMES) {
      for (const id of GAME_GROUPS[group].ids) expect(getTool(id)?.category, `${id} in ${group}`).toBe('Games')
      expect(gamesIn(group, games).length).toBeGreaterThan(0)
    }
  })

  it('marks two-player and phone games', () => {
    expect(isTwoPlayer('tictactoe')).toBe(true)
    expect(isTwoPlayer('sudoku')).toBe(false)
    expect(isPhoneGame('sudoku')).toBe(true)
    expect(isPhoneGame('tanks')).toBe(false)
  })

  it('still lists a game nobody has sorted yet', () => {
    const extra = { ...games[0], id: 'brand-new' }
    expect(gameSections([...games, extra]).find((section) => section.id === 'more')?.games).toEqual([extra])
  })
})

describe('arrow keys in a grid of results', () => {
  // Three across, seven in all: the last row has one.
  const boxes = Array.from({ length: 7 }, (_, i) => ({
    left: (i % 3) * 110,
    top: Math.floor(i / 3) * 90,
    width: 100,
    height: 80,
  }))

  it('goes down and up a column', () => {
    expect(nextInGrid(boxes, 1, 'ArrowDown')).toBe(4)
    expect(nextInGrid(boxes, 4, 'ArrowUp')).toBe(1)
    expect(nextInGrid(boxes, 5, 'ArrowDown')).toBe(6)
  })

  it('leaves off the top, and stops at the end', () => {
    expect(nextInGrid(boxes, 2, 'ArrowUp')).toBe(-1)
    expect(nextInGrid(boxes, 6, 'ArrowDown')).toBe(6)
    expect(nextInGrid(boxes, 6, 'ArrowRight')).toBe(6)
    expect(nextInGrid(boxes, 0, 'ArrowLeft')).toBe(0)
  })

  it('steps one at a time in a single column', () => {
    const list = boxes.map((box, i) => ({ ...box, left: 0, top: i * 56, height: 56 }))
    expect(nextInGrid(list, 0, 'ArrowDown')).toBe(1)
    expect(nextInGrid(list, 3, 'ArrowUp')).toBe(2)
  })
})
