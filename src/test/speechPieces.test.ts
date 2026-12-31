import { describe, expect, it } from 'vitest'
import { chunkText, needsYes, pickVoice, readsScript, speechPieces, writtenIn } from '../lib/speech'

describe('cutting a text for speech', () => {
  const letters = (text: string) => text.replace(/\s/g, '')

  it('keeps all of a text that has no spaces', () => {
    const link = 'x'.repeat(500)
    expect(chunkText(link, 280).join('')).toBe(link)
    const japanese = 'これはとても長い文章です'.repeat(60)
    const pieces = chunkText(japanese, 280)
    expect(pieces.join('')).toBe(japanese)
    expect(Math.max(...pieces.map((piece) => piece.length))).toBeLessThanOrEqual(280)
  })

  it('keeps every letter of mixed text, a long word included', () => {
    const text = `Start here. https://example.com/${'path/'.repeat(90)} and then, at last, the end!\n\n...odd start`
    expect(letters(chunkText(text, 120).join(''))).toBe(letters(text))
  })

  it('cuts Chinese at its own full stops', () => {
    expect(chunkText('你好。今天天气很好。我们走吧。', 11)).toEqual(['你好。今天天气很好。', '我们走吧。'])
  })

  it('never cuts an emoji or a Hindi letter in two', () => {
    for (const piece of chunkText('😀'.repeat(40), 7)) expect(piece).not.toMatch(/^[\udc00-\udfff]|[\ud800-\udbff]$/)
    for (const piece of chunkText('कि'.repeat(40), 7)) expect(piece).not.toMatch(/^\p{M}/u)
  })

  it('says where each piece is in the text, and where a paragraph ends', () => {
    const text = '  Title\n\nFirst line\nof two. Second one.  \n \nLast'
    const pieces = speechPieces(text, 20)
    for (const { text: said, start, end } of pieces) expect(text.slice(start, end).replace(/\s/g, ' ')).toBe(said)
    expect(pieces.map((piece) => [piece.text, piece.pause])).toEqual([
      ['Title', true],
      ['First line of two.', false],
      ['Second one.', true],
      ['Last', true],
    ])
  })

  it('does not take a number apart at its decimal point', () => {
    expect(chunkText('It costs 5.25 today and 6.75 tomorrow', 14)).toEqual([
      'It costs 5.25',
      'today and 6.75',
      'tomorrow',
    ])
  })

  it('manages empty and very long input', () => {
    expect(chunkText(' \n\n ')).toEqual([])
    expect(letters(chunkText('word '.repeat(200_000)).join(''))).toHaveLength(800_000)
  })
})

describe('voices that send the text away', () => {
  const online = { name: 'Cloud', default: true, localService: false }
  const local = { name: 'Local', default: false, localService: true }

  it('need a yes, and voices on the device do not', () => {
    expect(needsYes(pickVoice([online]), false)).toBe(true)
    expect(needsYes(pickVoice([online]), true)).toBe(false)
    expect(needsYes(pickVoice([online, local]), false)).toBe(false)
    expect(needsYes(undefined, false)).toBe(false)
  })
})

describe('the writing of a text', () => {
  it('is told apart', () => {
    expect(writtenIn('नमस्ते दुनिया, hello')).toBe('hi')
    expect(writtenIn('Hello world')).toBe('latin')
    expect(writtenIn('今日は天気がいいですね')).toBe('ja')
    expect(writtenIn('今天天气很好')).toBe('zh')
    expect(writtenIn('123 !?')).toBeNull()
  })
})

describe('which voice can read which writing', () => {
  it('goes by the writing, not by the language alone', () => {
    expect(readsScript('mr-IN', 'hi')).toBe(true)
    expect(readsScript('en-US', 'hi')).toBe(false)
    expect(readsScript('en-US', 'latin')).toBe(true)
    expect(readsScript('hi-IN', 'latin')).toBe(false)
    expect(readsScript('zh_CN', 'zh')).toBe(true)
    expect(readsScript('en-US', null)).toBe(true)
  })
})
