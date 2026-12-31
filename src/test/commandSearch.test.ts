import { describe, expect, it } from 'vitest'
import { ACTIONS, actionLeads, actionText, searchActions } from '../lib/actions'
import { chordsByTool } from '../lib/chords'
import { HI_ACTIONS } from '../lib/hiActions'
import { findShortcuts } from '../lib/shortcutSearch'
import { findTools } from '../registry'

const first = (query: string) => searchActions(query)[0]?.id
const leads = (query: string) => {
  const action = searchActions(query)[0]
  const found = findTools(query)
  return !!action && actionLeads(action, found.close ? undefined : found.tools[0], query)
}

describe('actions in the command palette', () => {
  it('lets an extra word through', () => {
    expect(first('merge several pdf files into one')).toBe('merge-pdfs')
    expect(first('please redact a pdf')).toBe('redact-pdf')
    expect(first('passport photo sheet maker')).toBe('passport-sheet')
    expect(first('dark mode theme')).toBe('theme-dark')
    expect(first('generate a uuid online')).toBe('uuid')
  })

  it('takes the words in any order, and in Hindi', () => {
    expect(first('pdf merge')).toBe('merge-pdfs')
    expect(first('photo passport')).toBe('passport-sheet')
    expect(first('मज़बूत पासवर्ड')).toBe('password-strong')
  })

  it('keeps to the size that was asked for', () => {
    expect(first('compress an image to 300')).toBe('compress-300')
    expect(searchActions('compress image to 300 kb').map((action) => action.id)).toEqual(['compress-300'])
    expect(searchActions('compress image to 50kb').map((action) => action.label)).toEqual([
      'Compress an image to 50 KB',
    ])
  })

  it('offers nothing for words no action has', () => {
    expect(searchActions('sudoku')).toEqual([])
    expect(searchActions('tax horoscope')).toEqual([])
    expect(searchActions('   ')).toEqual([])
  })

  it('puts a tool first when it fits the words better', () => {
    expect(leads('compress image')).toBe(false)
    expect(leads('password generator')).toBe(false)
    expect(leads('pdf editor')).toBe(false)
    expect(leads('compress an image to 300')).toBe(true)
    expect(leads('redact pdf')).toBe(true)
    expect(leads('theme')).toBe(true)
    expect(leads('back up my notes')).toBe(true)
  })

  it('has every action in Hindi, and no leftovers', () => {
    expect(Object.keys(HI_ACTIONS).sort()).toEqual(ACTIONS.map((action) => action.id).sort())
    for (const action of ACTIONS) expect(actionText('hi', action).label).toMatch(/[\u0900-\u097f]/)
  })
})

describe('the filter in the shortcut list', () => {
  const rows = chordsByTool()
  const titles = (query: string) => findShortcuts(rows, query).map((row) => row.tool.title)

  it('shows everything until something is typed', () => {
    expect(findShortcuts(rows, '  ')).toBe(rows)
  })

  it('lets an extra word through', () => {
    expect(titles('json formatter tool')[0]).toBe('JSON formatter')
    expect(titles('sudoku game online')[0]).toBe('Sudoku')
  })

  it('finds a tool by its keys, spaced or not', () => {
    expect(titles('g 4 d')).toContain('Data table')
    expect(titles('g4d')).toEqual(['Data table'])
  })

  it('finds a whole category by its name on screen', () => {
    const name = (tool: { category: string }) => (tool.category === 'Time' ? 'Date & time' : tool.category)
    const found = findShortcuts(rows, 'date & time', name)
    expect(found.length).toBeGreaterThan(5)
    expect(found.some((row) => row.tool.id === 'timers')).toBe(true)
  })

  it('finds nothing for nonsense', () => {
    expect(titles('zzqx')).toEqual([])
  })
})
