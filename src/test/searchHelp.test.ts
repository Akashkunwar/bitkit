import { describe, expect, it } from 'vitest'
import * as help from '../app/searchHelp'
import { searchEverything } from '../app/searchEverything'
import { CANNOT_DO, cannotFor } from '../catalog/cannotDo'
import { actionText, searchActions } from '../lib/actions'
import { askedBytes, askedPixels, askedPreset, sizedJobs } from '../lib/askedSize'
import { findTools, getTool, tools } from '../registry'

describe('requests BitKit cannot do', () => {
  it.each([
    ['translate', 'translate'],
    ['hindi to english translation', 'translate'],
    ['अनुवाद', 'translate'],
    ['youtube downloader', 'video-download'],
    ['download instagram reel', 'video-download'],
    ['internet speed test', 'speed-test'],
    ['what is my ip', 'my-ip'],
    ['plagiarism checker', 'plagiarism'],
    ['url shortener', 'short-link'],
    ['shorten a link', 'short-link'],
    ['weather', 'live-facts'],
    ['latest news', 'live-facts'],
    ['chatgpt', 'ai'],
    ['grammar checker', 'grammar'],
    ['vpn', 'vpn'],
  ])('explains %s', (query, id) => expect(cannotFor(query)?.id).toBe(id))

  it.each([
    ...['typing speed test', 'translate audio to english', 'numbers to words in english', 'ip address', 'short link'],
    ...['remove background from photo', 'video to gif', 'send pdf file', 'new', 'text to speech', 'link', ''],
  ])('leaves %s to the tools', (query) => expect(cannotFor(query)).toBeNull())

  it('never hides a tool behind its own name or keyword', () => {
    const hidden = tools.flatMap((tool) =>
      [tool.title, tool.hi?.title ?? '', ...tool.keywords].filter((words) => cannotFor(words)).map((w) => [tool.id, w]),
    )
    expect(hidden).toEqual([])
  })

  it('names tools that exist, in both languages', () => {
    for (const { near, title, why } of CANNOT_DO) {
      expect(near.length).toBeGreaterThan(0)
      for (const id of near) expect(getTool(id), id).toBeDefined()
      for (const copy of [title, why]) expect(copy.hi).toMatch(/[\u0900-\u097f]/)
    }
  })
})

describe('the search with everything loaded', () => {
  it('puts the reason first and near tools under it', () => {
    const found = searchEverything('url shortener', { help })
    expect(found.cannot?.id).toBe('short-link')
    expect(found.tools[0].id).toBe('qr')
    expect(found).toMatchObject({ close: false, actions: [] })
  })

  it('puts an answer in the first row, with its tool next', () => {
    const { rows } = searchEverything('10 ft in m', { help })
    expect(rows[0]).toMatchObject({ kind: 'answer', answer: { shown: '3.048 m' } })
    expect(rows[1]).toMatchObject({ kind: 'tool', tool: { id: 'units' } })
  })

  it('finds a tool by the short name somebody gave it', () => {
    const nicknames = { compress: 'Office form', qr: 'q' }
    expect(searchEverything('office form', { nicknames }).tools[0].id).toBe('compress')
    expect(
      searchEverything('offi', { nicknames })
        .tools.slice(0, 2)
        .map((tool) => tool.id),
    ).toContain('compress')
    expect(searchEverything('q', { nicknames }).tools[0].id).toBe('qr')
    expect(searchEverything('sudoku', { nicknames }).tools[0].id).toBe('sudoku')
  })
})

describe('a size typed into the search', () => {
  it('is read in any unit and any digits', () => {
    expect(askedBytes('compress pdf to 200kb')).toEqual({ limit: '200kb', shown: '200 KB' })
    expect(askedBytes('1.5 MB')?.limit).toBe('1.5mb')
    expect(askedBytes('1,000 kb')?.limit).toBe('1000kb')
    expect(askedBytes('फोटो ५० केबी')?.limit).toBe('50kb')
    expect(askedBytes('photo 20kb to 50kb')?.limit).toBe('50kb')
    expect(askedBytes('0 kb')).toBeNull()
    expect(askedBytes('100 mbps')).toBeNull()
    expect(askedPixels('resize image to 800x600')).toEqual({ width: 800, height: 600 })
    expect(askedPixels('1200 by 630')).toEqual({ width: 1200, height: 630 })
    expect(askedPixels('photo 35x45 mm')).toBeNull()
    expect(askedPixels('300 x 400 mm')).toBeNull()
  })

  it('goes to the tool it is meant for', () => {
    expect(askedPreset('shrink', 'compress pdf to 200kb')).toEqual({ limit: '200kb' })
    expect(askedPreset('compress', 'compress pdf to 200kb')).toBeNull()
    expect(askedPreset('compress', 'signature 20 kb')).toMatchObject({ maxBytes: '20kb' })
    expect(askedPreset('compress', 'photo 200x230 under 50kb')).toEqual({
      maxBytes: '50kb',
      width: '200',
      height: '230',
      fit: 'cover',
    })
    expect(askedPreset('password', '16 character password')).toEqual({ mode: 'password', length: 16 })
    expect(sizedJobs('compress to 70kb').map((job) => job.toolId)).toEqual(['compress', 'shrink'])
    expect(sizedJobs('compress video to 10mb')).toEqual([])
    expect(sizedJobs('compress image')).toEqual([])
  })

  it('makes a button for exactly that size, above the tools', () => {
    const [action] = searchActions('compress pdf to 70 kb')
    expect(action.label).toBe('Shrink a PDF under 70KB')
    expect(actionText('hi', action).label).toMatch(/70 KB/)
    expect(searchEverything('compress pdf to 70 kb').rows[0]).toMatchObject({ kind: 'action' })
    expect(searchActions('compress video to 10mb')).toEqual([])
    expect(searchEverything('resize photo 200x230 under 50kb').tools[0].id).toBe('compress')
  })
})

describe('games by what they are', () => {
  const ids = (query: string) => {
    const { tools: found, close } = findTools(query)
    return close ? [] : found.map((tool) => tool.id)
  }
  it.each([
    ['falling blocks', 'blocks'],
    ['falling block puzzle', 'blocks'],
    ['word guessing', 'guess'],
    ['guess the word', 'guess'],
    ['sliding numbers', 'slide'],
    ['whack a mole', 'mole'],
    ['sink the ships', 'ships'],
    ['colour sequence', 'repeat'],
    ['bike race', 'rally'],
    ['car race', 'haul'],
    ['space shooter', 'invaders'],
  ])('%s finds %s', (query, id) => expect(ids(query)).toContain(id))

  it.each(['2 player games', 'two player games', 'games for two', 'multiplayer games'])('%s', (query) => {
    expect(ids(query)).toEqual(expect.arrayContaining(['tictactoe', 'pong', 'connect']))
  })
})

describe('a search understood by its size', () => {
  it.each(['16 character password', 'resize photo 200x230 under 50kb'])('does not apologise for "%s"', (query) => {
    expect(searchEverything(query).close).toBe(false)
  })
})
