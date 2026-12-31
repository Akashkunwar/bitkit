import { describe, expect, it } from 'vitest'
import { GAMES_WITH_QUESTIONS, gameQuestions } from '../content/gameQuestions'
import { HOW_TO } from '../lib/games/howto/en'
import { TIPS as EN } from '../lib/games/howto/tipsEn'
import { TIPS as HI } from '../lib/games/howto/tipsHi'
import { pageHelp } from '../prerender/help'
import { getTool, tools } from '../registry'

const HINDI = /[\u0900-\u097f]/
const games = tools.filter((tool) => tool.category === 'Games' && tool.id !== 'gamestats')

describe('the help under a game', () => {
  it('has tips for every game that has rules, in both languages', () => {
    const known = Object.keys(HOW_TO).sort()
    expect(Object.keys(EN).sort()).toEqual(known)
    expect(Object.keys(HI).sort()).toEqual(known)
    for (const id of known) {
      expect(EN[id].length, id).toBeGreaterThanOrEqual(3)
      expect(HI[id].length, id).toBe(EN[id].length)
      for (const tip of HI[id]) expect(tip, id).toMatch(HINDI)
      for (const tip of EN[id]) expect(tip, id).not.toMatch(HINDI)
    }
  })

  it('answers questions on every game page, in both languages', () => {
    for (const game of games) {
      for (const language of ['en', 'hi'] as const) {
        const help = pageHelp(game, language)
        expect(help.questions?.length, `${game.id} ${language}`).toBeGreaterThanOrEqual(2)
        for (const { q, a } of help.questions ?? [])
          expect(HINDI.test(q + a), `${game.id}: ${q}`).toBe(language === 'hi')
      }
    }
    expect(GAMES_WITH_QUESTIONS.filter((id) => !getTool(id))).toEqual([])
    expect(gameQuestions('json', 'en')).toBeUndefined()
  })

  it('shows the rules and tips of the How to play panel', () => {
    const chess = pageHelp(getTool('connect')!, 'en')
    expect(chess.rules).toEqual(HOW_TO.connect.rules)
    expect(chess.tips).toEqual(EN.connect)
    expect(chess.example).toBe(HOW_TO.connect.example)
    expect(pageHelp(getTool('json')!, 'en').rules).toBeUndefined()
  })

  it('names each test on a page that has several', () => {
    for (const [id, count] of [
      ['bench', 8],
      ['play', 4],
    ] as const) {
      for (const language of ['en', 'hi'] as const) {
        const { rules, tips } = pageHelp(getTool(id)!, language)
        expect(rules).toHaveLength(count)
        expect(tips).toHaveLength(count)
        for (const line of [...rules!, ...tips!]) expect(line, id).toMatch(/^\*\*[^*]+:\*\* ./)
      }
    }
  })

  it('says how each game is played, and never only to press Play', () => {
    for (const game of games) {
      if (game.id === 'bench' || game.id === 'play') continue
      for (const language of ['en', 'hi'] as const) {
        const { about, steps } = pageHelp(game, language)
        expect(steps.join(' '), `${game.id} ${language}`).not.toMatch(
          /Try to beat your best|अपना सबसे अच्छा स्कोर तोड़ने/,
        )
        expect(HINDI.test(about + steps.join('')), game.id).toBe(language === 'hi')
      }
    }
    expect(pageHelp(getTool('clock')!, 'en').facts.join(' ')).not.toContain('scores')
  })
})
