import { describe, expect, it } from 'vitest'
import { findTools, scoreTool, searchTools, tools } from '../registry'

const ids = (query: string) => searchTools(query).map((tool) => tool.id)
const top = (query: string) => searchTools(query)[0]?.id

describe('search with one extra everyday word', () => {
  it.each([
    ['resume maker', 'stationery'],
    ['resume builder', 'stationery'],
    ['currency converter', 'exchange'],
    ['GST calculator', 'convert'],
    ['invoice generator', 'invoice'],
    ['meme maker', 'meme'],
    ['image compressor', 'compress'],
    ['best image compressor online', 'compress'],
    ['collage maker', 'collage'],
    ['favicon generator', 'appicons'],
    ['citation generator', 'cite'],
    ['graph maker', 'chart'],
    ['image convertor', 'image-convert'],
    ['timestamp converter', 'convert'],
    ['online notepad', 'notes'],
    ['add watermark', 'stamp'],
    ['add page numbers to pdf', 'stamp'],
    ['age calculator', 'age'],
    ['free pdf editor', 'pdf'],
    ['jwt decoder', 'encode'],
  ])('"%s" opens %s', (query, id) => {
    expect(top(query)).toBe(id)
    expect(findTools(query).close).toBe(false)
  })

  it('never does worse than the same search without the extra word', () => {
    for (const extra of ['maker', 'generator', 'converter', 'calculator', 'online', 'free', 'tool', 'app']) {
      for (const subject of ['invoice', 'gst', 'meme', 'sudoku', 'barcode', 'loan', 'resume', 'jwt']) {
        const plain = ids(subject)
        const found = ids(`${subject} ${extra}`)
        expect(plain.length, subject).toBeGreaterThan(0)
        expect(new Set(found), `${subject} ${extra}`).toEqual(new Set(plain))
      }
    }
  })

  it('finds every tool by its own title with an extra word on either side', () => {
    for (const tool of tools) {
      for (const query of [`${tool.title} online`, `free ${tool.title}`, `${tool.title} app`]) {
        expect(ids(query).slice(0, 3), query).toContain(tool.id)
      }
    }
  }, 60_000)

  it('does the same in Hindi, whichever way the word is spelled', () => {
    expect(top('ब्याज कैलकुलेटर')).toBe('finance')
    expect(top('मुफ़्त पासवर्ड जनरेटर')).toBe('password')
    expect(new Set(ids('फ़ोटो मेकर'))).toEqual(new Set(ids('फोटो')))
  })

  it('still answers a search made only of such words', () => {
    expect(top('calculator')).toBe('calculator')
    expect(top('converter')).toBe('image-convert')
    expect(ids('450')).toContain('compress')
  })
})

describe('an extra word that is not a helper', () => {
  it.each([
    ['photo compressor', 'compress'],
    ['photo compressor 50kb', 'compress'],
    ['compress jpeg to 100 kb', 'compress'],
    ['reduce image size', 'compress'],
    ['compress image without losing quality', 'compress'],
    ['best free online image compressor without watermark', 'compress'],
    ['pdf joiner', 'pages'],
    ['merge pdf no sign up', 'pages'],
    ['pdf editor without watermark', 'pdf'],
    ['PDF एडिटर', 'pdf'],
    ['diff checker', 'diff'],
    ['percentage calculator', 'convert'],
    ['play sudoku online', 'sudoku'],
    ['resume format', 'stationery'],
  ])('"%s" opens %s as a real match', (query, id) => {
    expect(top(query)).toBe(id)
    expect(findTools(query).close).toBe(false)
  })

  it.each([
    ['image compressor for whatsapp', 'compress'],
    ['image compressor for android', 'compress'],
    ['meme maker with my cat', 'meme'],
    ['invoice sample', 'invoice'],
    ['calculator for kids', 'calculator'],
  ])('"%s" still leads with %s', (query, id) => {
    expect(top(query)).toBe(id)
    expect(findTools(query).close).toBe(true)
  })

  it('puts the tools that have every word before those that only have the subject', () => {
    expect(top('pdf reader')).toBe('pdfview')
    expect(ids('pdf reader').length).toBeGreaterThan(10)
    expect(top('hex editor')).toBe('hex')
    expect(top('checkers')).toBe('draughts')
  })

  it('keeps "without" when it names what is wanted', () => {
    expect(top('photo without background')).toBe('cutout')
    expect(ids('open pdf without password')).toEqual(ids('open pdf password'))
  })

  it('shows nothing, and does not call it close, when nothing is known', () => {
    for (const query of ['zzzqqq for kids', 'zzzqqq format', 'zzzqqq remover', 'for kids']) {
      expect(findTools(query), query).toEqual({ tools: [], close: false })
    }
  })

  it('reads a size on its own', () => {
    expect(ids('50kb')).toContain('compress')
    expect(ids('50 kb')).toEqual(ids('50kb'))
  })
})

describe('close matches', () => {
  it('offers the nearest tools, marked as such, when no tool has every word', () => {
    const { tools: found, close } = findTools('parking qr code')
    expect(close).toBe(true)
    expect(found[0].id).toBe('qr')
    expect(found.length).toBeLessThanOrEqual(12)
  })

  it('puts the thing before what is done to it', () => {
    expect(top('emoji picker')).toBe('emoji')
    expect(top('readability checker')).toBe('readability')
  })

  it('weighs the rarer word more', () => {
    expect(top('aadhaar loan document')).toBe('finance')
  })

  it('finds nothing when only the helper word is known', () => {
    for (const query of ['plagiarism checker', 'zzzqqq maker', 'zzzqqq', '!!!', '...']) {
      expect(findTools(query), query).toEqual({ tools: [], close: false })
    }
  })

  it('searches inside a list, so a match elsewhere cannot empty it', () => {
    const images = tools.filter((tool) => tool.category === 'Image')
    const found = findTools('compress pdf', images)
    expect(found.close).toBe(true)
    expect(found.tools[0].id).toBe('compress')
    expect(found.tools.every((tool) => tool.category === 'Image')).toBe(true)
  })
})

describe('word matching', () => {
  it('matches from the start of a word, not inside another one', () => {
    const finance = tools.find((tool) => tool.id === 'finance')!
    expect(finance.keywords.join(' ')).toContain('mortgage')
    expect(scoreTool(finance, 'age')).toBe(0)
  })

  it('matches a word that is only half typed', () => {
    expect(top('sudok')).toBe('sudoku')
    expect(top('barcod')).toBe('barcode')
    for (const query of ['resume m', 'resume mak', 'resume make', 'resume maker']) {
      expect(ids(query), query).toEqual(ids('resume'))
    }
  })

  it('copes with odd input', () => {
    expect(searchTools('   ')).toEqual(tools)
    expect(ids('.docx')).toEqual(ids('docx'))
    expect(() => findTools('a'.repeat(5000))).not.toThrow()
    expect(() => findTools('word '.repeat(5000))).not.toThrow()
    expect(() => findTools('(.*)+[\\')).not.toThrow()
  })
})
