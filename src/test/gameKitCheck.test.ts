import { existsSync, globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { TOOL_NOTES } from '../content/toolNotes'
import { hudWord } from '../lib/games/hudWords'
import { HOW_TO as en } from '../lib/games/howto/en'
import { HOW_TO as hi } from '../lib/games/howto/hi'
import { GAME_ROSTER, levelName } from '../lib/games/roster'
import { summarize } from '../lib/games/summary'
import { pageHelp } from '../prerender/help'
import { getTool } from '../registry'

const SRC = join(__dirname, '..')
const source = (path: string) => readFileSync(join(SRC, path), 'utf8')

describe('reflex tests are a game like the others', () => {
  it('has rules for each drill in both languages', () => {
    for (const drill of ['reaction', 'lights', 'cps', 'breath']) {
      const id = `play.${drill}`
      expect(en[id]?.rules.length, id).toBeGreaterThanOrEqual(2)
      expect(hi[id]?.rules.length, id).toBe(en[id].rules.length)
    }
  })

  it('shows its results on the statistics page', () => {
    expect(GAME_ROSTER.play).toBeDefined()
    const stored: Record<string, unknown> = { 'play.reaction.colour.best': 238, 'play.cps.5.best': 74 }
    const [game] = summarize(Object.keys(stored), (key) => stored[key])
    expect(game.id).toBe('play')
    expect(game.levels.map((level) => level.best).sort()).toEqual([238, 74])
    expect(game.levels.every((level) => level.name)).toBe(true)
  })
})

describe('names of levels', () => {
  it('calls the hard computer in tic-tac-toe what the game calls it', () => {
    expect(levelName('tictactoe.hard')?.[0]).toBe('Unbeatable')
    expect(source('tools/games/TicTool.tsx')).toContain("'Unbeatable'")
  })
})

describe('labels above a game', () => {
  it('are in Hindi when the page is, and unknown ones stay as written', () => {
    expect(hudWord('Score', true)).toBe('स्कोर')
    expect(hudWord('Score', false)).toBe('Score')
    expect(hudWord('Zz', true)).toBe('Zz')
  })
})

describe('changing level or day', () => {
  it('keeps the frame, so full screen and keyboard focus stay', () => {
    const tools = globSync(join(SRC, 'tools/{games,play}/*.tsx'))
    expect(tools.length).toBeGreaterThan(50)
    const keyed = tools.filter((file) => /<GameShell\s+key=/.test(readFileSync(file, 'utf8')))
    expect(keyed).toEqual([])
  })
})

describe('dialogs over a full-screen board', () => {
  it('are left out of the rule that stacks the board on a phone held sideways', () => {
    expect(existsSync(join(SRC, 'styles/games-landscape.css'))).toBe(true)
    expect(source('styles/games-landscape.css')).toContain(':not(.game-dialog-backdrop)')
  })
})

describe('help under the statistics page', () => {
  it('does not tell people to press Play', () => {
    const tool = getTool('gamestats')!
    for (const language of ['en', 'hi'] as const) {
      const help = pageHelp(tool, language)
      expect(help.game).toBe(false)
      expect(help.steps).toEqual(TOOL_NOTES.gamestats[language].steps)
      expect(help.steps.join(' ')).not.toMatch(/Press Play|खेलें बटन/)
    }
  })
})
