import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { searchEverything, searchNote } from '../app/searchEverything'
import { SessionTrayBar } from '../app/SessionTray'
import { SessionTrayContext, type SessionTrayValue } from '../app/useSessionTray'
import { STARTER_SETS } from '../catalog/starterSets'
import { STARTER_TOOLS } from '../catalog/starterTools'
import { photoJobs, toolsForFiles } from '../lib/fileRoutes'
import { suggestPath } from '../lib/handoff'
import { clearHomeInput, stageHomeInput } from '../lib/homeStage'
import { makeTranslator } from '../lib/i18n'
import { pageMeta } from '../lib/pageMeta'
import { findTools, GAME_COUNT, getTool, TOOL_COUNT } from '../registry'

const photo = (name = 'me.jpg') => new File(['x'], name, { type: 'image/jpeg' })

describe('starter sets', () => {
  it('has the six sets, each with real tools named once and explained in both languages', () => {
    expect(STARTER_SETS.map((set) => set.id)).toEqual(Object.keys(STARTER_TOOLS))
    expect(STARTER_SETS).toHaveLength(6)
    for (const [set, rows] of Object.entries(STARTER_TOOLS)) {
      expect(rows.length).toBeGreaterThanOrEqual(6)
      expect(new Set(rows.map(([id]) => id)).size, set).toBe(rows.length)
      for (const [id, en, hi] of rows) {
        expect(getTool(id), `${set}: ${id}`).toBeDefined()
        expect(en).toMatch(/^[A-Z].*\.$/)
        expect(hi).toMatch(/[\u0900-\u097f].*।$/)
      }
    }
  })
})

describe('a photo that arrives without a choice of tool', () => {
  it('is asked about: smaller, format, crop, background, location, marks', () => {
    expect(photoJobs([photo()]).map((job) => job.tool)).toEqual([
      ...['compress', 'image-convert', 'finish', 'cutout', 'strip', 'markup'],
    ])
    expect(suggestPath([photo()])).toBe('/share')
    expect(suggestPath([photo(), photo('two.jpg')])).toBe('/share')
  })

  it('offers only tools that are real and are in the full list too', () => {
    for (const files of [[photo()], [photo(), photo('two.jpg')]]) {
      const all = toolsForFiles(files).map((tool) => tool.id)
      for (const { tool } of photoJobs(files)) expect(all, tool).toContain(tool)
    }
  })

  it('offers cropping for HEIC too, and says nothing for other files', () => {
    expect(photoJobs([photo('IMG_1.HEIC')]).map((job) => job.tool)).toContain('finish')
    expect(photoJobs([new File(['x'], 'a.pdf', { type: 'application/pdf' })])).toEqual([])
    expect(photoJobs([photo(), new File(['x'], 'a.pdf')])).toEqual([])
    expect(photoJobs([])).toEqual([])
  })
})

describe('one search for Home and the palette', () => {
  it('lists the tools findTools gives, with the actions beside them', () => {
    const { rows, tools, actions, actionsFirst } = searchEverything('compress an image to 300 KB')
    expect(actionsFirst).toBe(true)
    expect(rows[0].kind).toBe('action')
    expect(rows).toHaveLength(tools.length + actions.length)
    expect(tools).toEqual(findTools('compress an image to 300 KB').tools)
    expect(searchEverything('sudoku').rows[0]).toMatchObject({ kind: 'tool', tool: { id: 'sudoku' } })
  })

  it('explains a result that is not simply what was typed', () => {
    const note = (query: string, language: 'en' | 'hi' = 'en') => searchNote(findTools(query), query, language)
    expect(note('pdf to excel')).toBe('BitKit cannot turn PDF into Excel yet. These tools come closest.')
    expect(note('pdf to excel', 'hi')).toContain('नहीं बदल सकता')
    expect(note('pasword generator')).toContain('Showing “password generator”')
    expect(note('sudoku')).toBeNull()
    expect(note('pdf to word')).toBeNull()
  })
})

describe('how many there are', () => {
  it('counts tools and games apart wherever the site is described', () => {
    const said = `${TOOL_COUNT - GAME_COUNT} private tools and ${GAME_COUNT} games`
    expect(pageMeta('/', 'en').title).toContain(said)
    const counts = { tools: TOOL_COUNT - GAME_COUNT, games: GAME_COUNT }
    for (const language of ['en', 'hi'] as const) {
      const lede = makeTranslator(language)('home.lede', counts)
      expect(lede).toContain(String(counts.tools))
      expect(lede).toContain(String(counts.games))
      expect(lede).not.toContain('{')
    }
  })
})

describe('the files kept in this tab', () => {
  let host: HTMLDivElement
  let root: Root
  const files = Array.from({ length: 8 }, (_, i) => photo(`p${i}.jpg`))
  const value: SessionTrayValue = {
    items: files.map((file, i) => ({ id: String(i), file })),
    full: false,
    add: vi.fn(),
    remove: vi.fn(),
    clear: vi.fn(),
    send: vi.fn(),
  }
  const show = (at: string) =>
    act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: [at], key: at },
          createElement(SessionTrayContext.Provider, { value }, createElement(SessionTrayBar)),
        ),
      ),
    )

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    host.remove()
    clearHomeInput()
    vi.unstubAllGlobals()
  })

  it('is one line until it is opened', async () => {
    await show('/json')
    const toggle = host.querySelector<HTMLButtonElement>('.session-tray-toggle')!
    const more = host.querySelector<HTMLElement>('#session-tray-more')!
    expect(toggle.textContent).toBe('8 files in this tab')
    expect(more.hidden).toBe(true)
    await act(async () => toggle.click())
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(more.hidden).toBe(false)
    expect(more.querySelectorAll('.row .btn').length).toBeGreaterThan(0)
  })

  it('does not repeat the tools Home is already offering', async () => {
    stageHomeInput(files)
    await show('/')
    expect(host.querySelectorAll('.row .btn')).toHaveLength(0)
    await show('/json')
    expect(host.querySelectorAll('.row .btn').length).toBeGreaterThan(0)
  })
})
