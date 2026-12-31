import { describe, expect, it } from 'vitest'
import { asTyped, searchEverything, searchNote } from '../app/searchEverything'
import { suggestSpellings } from '../lib/spelling'
import { findTools, searchTools, tools } from '../registry'

const top = (query: string) => searchTools(query)[0]?.id
const note = (query: string, language: 'en' | 'hi' = 'en') => searchNote(searchEverything(query), query, language)

describe('one kind of file to another, in the words people use', () => {
  it.each([
    ['google docs to pdf', 'office'],
    ['google sheets to pdf', 'office'],
    ['json to pdf', 'textpdf'],
    ['एमपी4 से एमपी3', 'audioconvert'],
    ['text to mp3', 'speech'],
    ['epub to mp3', 'speech'],
  ])('"%s" opens %s', (query, id) => {
    expect(top(query)).toBe(id)
    expect(findTools(query).close).toBe(false)
  })

  it.each([
    ['jpg to excel', 'ocr'],
    ['xml to csv', 'json'],
    ['gif to video', 'gif'],
    ['tif to jpg', 'image-convert'],
    ['avi to mp4', 'videotransform'],
    ['mobi to pdf', 'textpdf'],
  ])('says it cannot do "%s", and names only what gets near', (query, id) => {
    const { pair, tools: found } = findTools(query)
    expect(pair?.able).toEqual([])
    expect(found[0].id).toBe(id)
    expect(found.length).toBeLessThanOrEqual(2)
  })

  it('never puts a button for the opposite on top', () => {
    expect(searchEverything('gif to video').actions).toEqual([])
    expect(searchEverything('video to gif').actions.map((action) => action.id)).toEqual(['video-gif'])
  })

  it('says how to bring a web page, and does not offer to host a picture', () => {
    expect(note('website to pdf')).toContain('Save the page from your browser first')
    expect(searchEverything('website to pdf').rows).toHaveLength(3)
    expect(note('url to pdf', 'hi')).toContain('ब्राउज़र से पेज सेव करें')
    expect(findTools('image to url').pair).toBeUndefined()
  })
})

describe('spelling', () => {
  it('asks before it changes a real word, and still corrects a slip beside a word that is right', () => {
    for (const word of ['house', 'charm', 'khata']) expect(findTools(word).meant, word).toBeUndefined()
    expect(suggestSpellings(tools, 'house')).toContain('horse')
    expect(findTools('marge pdf').meant).toBe('merge pdf')
  })

  it('knows a verb in its other forms, and a word whose vowels were guessed', () => {
    expect(findTools('encripted file').meant).toBe('encrypted file')
    expect(suggestSpellings(tools, 'soduko')).toContain('sudoku')
    expect(findTools('color blindness simulator')).toMatchObject({ close: false })
    expect(findTools('color blindness simulator').meant).toBeUndefined()
  })
})

describe('more everyday words', () => {
  it.each([
    ['arzi likhna', 'letters'],
    ['do pdf ko ek karna', 'pages'],
    ['दो पीडीएफ को एक करें', 'pages'],
    ['kitne din bache', 'timers'],
    ['meri age kitni hai', 'age'],
    ['बीएमआई', 'health'],
    ['सिक्का उछालें', 'random'],
    ['बारकोड स्कैनर', 'barcode'],
    ['होम लोन', 'finance'],
    ['khata', 'bizdocs'],
    ['km to miles', 'units'],
    ['height converter', 'units'],
    ['strikethrough text', 'styler'],
    ['how many days until christmas', 'timers'],
  ])('"%s" opens %s', (query, id) => expect(top(query)).toBe(id))
})

describe('what is said about the results', () => {
  it('does not apologise when an action is exactly what was asked for', () => {
    expect(searchEverything('shrink a pdf under 1mb').actionsFirst).toBe(true)
    expect(note('shrink a pdf under 1mb')).toBeNull()
  })

  it('repeats only the start of a pasted page', () => {
    expect(asTyped('merge pdf')).toBe('merge pdf')
    expect(asTyped('क'.repeat(500))).toBe(`${'क'.repeat(60)}…`)
  })
})
