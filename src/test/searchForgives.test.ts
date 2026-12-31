import { describe, expect, it } from 'vitest'
import { searchActions } from '../lib/actions'
import { suggestSpellings } from '../lib/spelling'
import { tools } from '../registry'

describe('did you mean', () => {
  it('never offers back a word that is itself misspelt', () => {
    const offered = suggestSpellings(tools, 'compres imge')
    expect(offered[0]).toBe('compress image')
    for (const text of offered) expect(text.split(' ')).not.toContain('compres')
  })

  it('corrects one word when another is not known here at all', () => {
    expect(suggestSpellings(tools, 'pasport xqzzwvk')[0]).toBe('passport')
    expect(suggestSpellings(tools, 'pasport foto')[0]).toBe('passport foto')
    expect(suggestSpellings(tools, 'xqzzwvk sudko')[0]).toBe('sudoku')
    expect(suggestSpellings(tools, 'xqzzwvk zzkqv')).toEqual([])
  })
})

describe('command search in everyday phrases', () => {
  const ids = (query: string) => searchActions(query).map((action) => action.id)

  it('finds a theme however it is asked for', () => {
    expect(ids('switch to dark theme')).toContain('theme-dark')
    expect(ids('turn on dark mode')).toContain('theme-dark')
    expect(ids('change theme')).toEqual(expect.arrayContaining(['theme-toggle', 'theme-dark', 'theme-light']))
    expect(ids('switch theme')[0]).toBe('theme-toggle')
  })

  it('finds a size limit however it is asked for', () => {
    expect(ids('shrink my pdf below 1 mb please')).toEqual(['shrink-1mb'])
    expect(ids('reduce pdf size to less than 500 kb')).toEqual(['shrink-500kb'])
    expect(ids('compress photo to under 200kb')).toEqual(['compress-200'])
  })

  it('lets everyday extra words through', () => {
    expect(ids('keyboard shortcuts list please')[0]).toBe('shortcuts')
    expect(ids('backup all my notes now')[0]).toBe('backup')
    expect(ids('back up everything')[0]).toBe('backup')
    expect(ids('install app on my phone')[0]).toBe('install')
  })

  it('does not stretch to a different thing', () => {
    expect(ids('compress video to 10mb')).toEqual([])
    expect(ids('install windows')).toEqual([])
  })
})
