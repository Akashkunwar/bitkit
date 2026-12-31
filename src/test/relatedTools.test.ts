import { describe, expect, it } from 'vitest'
import { MOVED_IDS } from '../catalog/moved'
import { NEXT_TOOLS, relatedTools } from '../lib/relatedTools'
import { getTool, tools } from '../registry'

const next = (id: string) => relatedTools(getTool(id)!).map((tool) => tool.id)

describe('more tools at the foot of a tool', () => {
  it('names only tools that exist, and never the tool itself', () => {
    const known = new Set(tools.map((tool) => tool.id))
    for (const [id, list] of Object.entries(NEXT_TOOLS)) {
      expect(known.has(MOVED_IDS[id] ?? id), id).toBe(true)
      for (const other of list.split(' ')) expect(known.has(MOVED_IDS[other] ?? other), `${id}: ${other}`).toBe(true)
      expect(list.split(' ')).not.toContain(id)
    }
  })

  it('offers what people do next', () => {
    expect(next('image-convert').slice(0, 2)).toEqual(['compress', 'image-pdf'])
    expect(next('finance')).not.toContain('totp')
    expect(next('finance')).toContain('salary')
  })

  it('gives every tool four different ones, games of the same kind for a game', () => {
    for (const tool of tools) {
      const list = relatedTools(tool)
      expect(new Set(list.map((other) => other.id)).size, tool.id).toBe(4)
      expect(list, tool.id).not.toContain(tool)
      if (tool.category === 'Games')
        expect(
          list.every((other) => other.category === 'Games' || !!NEXT_TOOLS[tool.id]),
          tool.id,
        ).toBe(true)
    }
  })

  it('leads from one game to different ones', () => {
    expect(next('sudoku')).not.toEqual(next('mines'))
  })
})
