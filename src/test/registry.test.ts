import { describe, expect, it } from 'vitest'
import { searchTools, tools, TOOL_COUNT } from '../registry'

describe('tool registry', () => {
  it('registers all tools with unique ids, paths, and titles', () => {
    const ids = tools.map((t) => t.id)
    const paths = tools.map((t) => t.path)
    const titles = tools.map((t) => t.title)
    expect(tools.filter((tool) => tool.category !== 'Site').length).toBe(TOOL_COUNT)
    expect(TOOL_COUNT).toBeGreaterThanOrEqual(200)
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(paths).size).toBe(paths.length)
    expect(new Set(titles).size).toBe(titles.length)
    // Every tool must be reachable and describable.
    for (const tool of tools) {
      expect(tool.path.startsWith('/')).toBe(true)
      expect(tool.blurb.length).toBeGreaterThan(8)
      expect(tool.keywords.length).toBeGreaterThan(0)
    }
  })

  it('keeps commercial game and toy names out of the catalogue', () => {
    const names =
      /tetris|(?<!ping )\bpong\b|breakout|\basteroids\b|battleship|\btron\b|\bsimon\b|flappy|frogger|space invaders|lights out|lunar lander|whac-?a-?mole|connect four|mastermind|othello|sokoban|yahtzee|wordle|missile command|pac-?man|\bmario\b|\bcontra\b|road rash|battle city|bomberman|double dragon|\b1942\b|donkey kong|punch-?out|hill climb racing|doodle jump|bomb party|agar\.io|slither|hole\.io|paper\.io|human ?benchmark|pop ?sauce|\blego\b|minecraft|perler/i
    for (const tool of tools) {
      // Its mock screens are named after the apps they imitate.
      if (tool.id === 'mockup') continue
      const shown = [tool.path, tool.title, tool.blurb, ...tool.keywords].join(' | ')
      expect(names.test(shown), `${tool.id}: ${shown}`).toBe(false)
    }
  })

  it('finds tools by synonym', () => {
    expect(searchTools('450').some((t) => t.id === 'compress')).toBe(true)
    expect(searchTools('scratch').some((t) => t.id === 'notes')).toBe(true)
    expect(searchTools('uuid').some((t) => t.id === 'password')).toBe(true)
    expect(searchTools('wifi').some((t) => t.id === 'qr')).toBe(true)
    expect(searchTools('signature').some((t) => t.id === 'pdf')).toBe(true)
    expect(searchTools('oklch').some((t) => t.id === 'tailwind')).toBe(true)
    expect(searchTools('unix').some((t) => t.id === 'convert')).toBe(true)
    expect(searchTools('jwt').some((t) => t.id === 'encode')).toBe(true)
    expect(searchTools('whatsapp').some((t) => t.id === 'links')).toBe(true)
    expect(searchTools('tesseract').some((t) => t.id === 'ocr')).toBe(true)
    expect(searchTools('wpm').some((t) => t.id === 'typing')).toBe(true)
    expect(searchTools('gamepad').some((t) => t.id === 'diagnose')).toBe(true)
    expect(searchTools('dead pixel').some((t) => t.id === 'diagnose')).toBe(true)
    expect(searchTools('totp').some((t) => t.id === 'totp')).toBe(true)
    expect(searchTools('jsonpath').some((t) => t.id === 'jsonquery')).toBe(true)
    expect(searchTools('hex dump').some((t) => t.id === 'hex')).toBe(true)
  })
})
