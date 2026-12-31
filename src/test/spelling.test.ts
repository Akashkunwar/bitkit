import { describe, expect, it } from 'vitest'
import { tools, findTools } from '../registry'
import { slips, suggestSpellings } from '../lib/spelling'

describe('counting slips', () => {
  it('counts a wrong, missing, extra or swapped letter as one', () => {
    expect(slips('sudoku', 'sudoku', 2)).toBe(0)
    expect(slips('sudoko', 'sudoku', 2)).toBe(1)
    expect(slips('sudku', 'sudoku', 2)).toBe(1)
    expect(slips('suddoku', 'sudoku', 2)).toBe(1)
    expect(slips('pfd', 'pdf', 1)).toBe(1)
  })

  it('stops counting past the limit', () => {
    expect(slips('kitten', 'spreadsheet', 2)).toBe(3)
    expect(slips('abcdef', 'uvwxyz', 2)).toBe(3)
  })
})

describe('did you mean', () => {
  it.each([
    ['sudko', 'sudoku'],
    ['solitare', 'solitaire'],
    ['calulator', 'calculator'],
    ['pasword', 'password'],
    ['barcdoe', 'barcode'],
    ['qr cdoe', 'qr code'],
    ['chekers', 'checkers'],
    ['invioce', 'invoice'],
    ['pfd compres', 'pdf compress'],
  ])('offers the nearest spelling of %s', (typed, meant) => {
    expect(suggestSpellings(tools, typed)).toContain(meant)
  })

  it('leaves out words that are much further off than the best one', () => {
    expect(suggestSpellings(tools, 'solitare')).toEqual(['solitaire'])
    expect(suggestSpellings(tools, 'sudko')[0]).toBe('sudoku')
  })

  it('reads Hindi too', () => {
    expect(suggestSpellings(tools, 'पासवड')[0]).toBe('पासवर्ड')
  })

  it('only offers a spelling that finds tools, and never what was typed', () => {
    for (const typed of ['sudko', 'pasword genrator', 'imgae resiez', 'pfd']) {
      const offered = suggestSpellings(tools, typed)
      expect(offered.length).toBeGreaterThan(0)
      expect(offered.length).toBeLessThanOrEqual(3)
      expect(offered).not.toContain(typed)
      for (const text of offered) expect(findTools(text)).toMatchObject({ close: false })
    }
  })

  it('stays quiet when nothing is near', () => {
    expect(suggestSpellings(tools, 'xqzzwvk')).toEqual([])
    expect(suggestSpellings(tools, '')).toEqual([])
    expect(suggestSpellings(tools, '!!! ???')).toEqual([])
    expect(suggestSpellings(tools, 'json')).toEqual([])
  })

  it('takes a pasted paragraph without slowing down', () => {
    const started = performance.now()
    suggestSpellings(tools, 'zxqv wvut kjhg mnbv '.repeat(2000))
    expect(performance.now() - started).toBeLessThan(1500)
  })
})
