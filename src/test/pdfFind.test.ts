import { PDFDocument, StandardFonts, degrees } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { findInText, findOnPage, ruleFor, uncovered, wordsUnder, type FindKind } from '../lib/pdfFind'
import { readPageText } from '../lib/pdfGlyphs'
import { openPdfJs } from '../lib/pdfJs'

const every: FindKind[] = ['email', 'phone', 'card', 'pan', 'aadhaar']
const find = (text: string, kinds: FindKind[] = every, words = '', wholeWords = false) =>
  findInText(text, { words, wholeWords, kinds }).map((hit) => [hit.kind, hit.text])

async function onPage(lines: string[], turn = 0) {
  const made = await PDFDocument.create()
  const font = await made.embedFont(StandardFonts.Helvetica)
  const page = made.addPage([400, 600])
  lines.forEach((line, i) => page.drawText(line, { x: 50, y: 500 - i * 30, size: 12, font }))
  page.setRotation(degrees(turn))
  const doc = await openPdfJs((await import('pdfjs-dist/legacy/build/pdf.mjs')) as never, await made.save())
  const shown = await doc.getPage(1)
  return { text: await readPageText(doc, shown), viewport: shown.getViewport({ scale: 1 }), font }
}

describe('finding private numbers', () => {
  it('finds each kind once', () => {
    expect(find('Mail a.b@example.com, call +91 98765 43210, PAN ABCPE1234F, Aadhaar 2341 2341 2346.')).toEqual([
      ['email', 'a.b@example.com'],
      ['phone', '+91 98765 43210'],
      ['pan', 'ABCPE1234F'],
      ['aadhaar', '2341 2341 2346'],
    ])
  })

  it('does not take the start of a card for an Aadhaar number', () => {
    expect(find('4111 1111 1111 1111')).toEqual([['card', '4111 1111 1111 1111']])
    expect(find('4111 1111 1111 1111', ['aadhaar'])).toEqual([])
  })

  it('finds Hindi words whose vowel signs are missing or stored first', () => {
    for (const page of ['यह किराया है', 'यह कराया है', 'यह \u093fकराया है']) {
      const [hit] = findInText(page, { words: 'किराया', wholeWords: false, kinds: ['words'] })
      expect(page.slice(hit.start, hit.end).replace(/\u093f/g, '')).toBe('कराया')
      expect(findInText(page, { words: 'समझौता', wholeWords: false, kinds: ['words'] })).toEqual([])
    }
    // Accents in other scripts still count.
    expect(find('résumé', ['words'], 'resume')).toEqual([])
  })

  it('finds phone numbers that are not mobiles', () => {
    for (const phone of [
      '022-2345 6789',
      '(080) 4123 4567',
      '02223456789',
      '+91 22 2345 6789',
      '+91 (0) 98765 43210',
      '020 7946 0958',
      '01.23.45.67.89',
      '1800 123 4567',
      '1860-500-1234',
    ]) {
      expect(find(`Office ${phone}, open daily`, ['phone'])).toEqual([['phone', phone]])
    }
    expect(find('Tel: 2345 6789', ['phone'])).toEqual([['phone', '2345 6789']])
    expect(find('फ़ोन नंबर 2345 6789', ['phone'])).toEqual([['phone', '2345 6789']])
    for (const other of ['Total 7,450.00', 'On 01-02-2024 10:30', 'Item 0012 costs 450', 'Hotel 12345678']) {
      expect(find(other, ['phone'])).toEqual([])
    }
  })

  it('reads the spaces and dashes that programs put in place of plain ones', () => {
    expect(find('4991\u00a01866\u00a05246', ['aadhaar'])).toHaveLength(1)
    expect(find('4991  1866  5246', ['aadhaar'])).toHaveLength(1)
    expect(find('4111\u20111111\u20111111\u20111111', ['card'])).toHaveLength(1)
    expect(find('pan abcpe1234f', ['pan'])).toEqual([['pan', 'abcpe1234f']])
    expect(find('Asha\u2019s  house', ['words'], "asha's house")).toHaveLength(1)
  })

  it('finds a word that is cut in two at the end of a line', () => {
    const page = 'This agree-\nment is new. A well-\nknown word.'
    const [hit] = findInText(page, { words: 'agreement', wholeWords: true, kinds: ['words'] })
    expect(page.slice(hit.start, hit.end)).toBe('agree-\nment')
    expect(hit.text).toBe('agreement')
  })

  it('does not join two rows into one number', () => {
    expect(find('98765\n43210', ['phone'])).toEqual([])
  })

  it('looks for several words, any case, whole or not', () => {
    expect(find('Rent is current rent', ['words'], 'rent, nothing')).toHaveLength(3)
    expect(find('Rent is current rent', ['words'], 'rent', true)).toHaveLength(2)
    expect(find('कुल किराया १२०', ['words'], '120')).toEqual([['words', '१२०']])
    expect(find('a.c abc', ['words'], 'a.c')).toEqual([['words', 'a.c']])
    expect(find('anything', ['words'], ' , ')).toEqual([])
  })
})

describe('where words are on the page', () => {
  it('puts the box over the found word only', async () => {
    const { text, viewport, font } = await onPage(['Name: Asha Example'])
    const [match] = findOnPage(text, viewport, { words: 'Asha', wholeWords: false, kinds: ['words'] })
    const [box] = match.boxes
    const start = 50 + font.widthOfTextAtSize('Name: ', 12)
    expect(box.x).toBeCloseTo(start, -0.5)
    expect(box.x).toBeLessThanOrEqual(start)
    expect(box.x + box.w).toBeGreaterThanOrEqual(start + font.widthOfTextAtSize('Asha', 12))
    expect(box.x + box.w).toBeLessThan(start + font.widthOfTextAtSize('Asha E', 12))
    // The line stands on y = 100 from the top.
    expect(box.y).toBeLessThan(92)
    expect(box.y + box.h).toBeGreaterThan(101)
  })

  it('follows a page that is turned', async () => {
    const { text, viewport } = await onPage(['Name: Asha Example'], 90)
    const [match] = findOnPage(text, viewport, { words: 'Asha', wholeWords: false, kinds: ['words'] })
    expect(match.boxes[0].h).toBeGreaterThan(match.boxes[0].w)
  })

  it('leaves out what is covered already', () => {
    const box = { x: 10, y: 10, w: 20, h: 10 }
    expect(uncovered([box], [{ x: 5, y: 5, w: 40, h: 20 }])).toEqual([])
    expect(uncovered([box], [{ x: 5, y: 5, w: 15, h: 20 }])).toEqual([box])
  })

  it('snaps an underline to whole words', async () => {
    const { text, viewport, font } = await onPage(['Alpha beta gamma', 'Second line'])
    const beta = 50 + font.widthOfTextAtSize('Alpha ', 12)
    const [span, ...others] = wordsUnder(text, viewport, { x: beta + 5, y: 97, w: 8, h: 2 })
    expect(others).toEqual([])
    const [from, to] = ruleFor(span, viewport, 'underline')
    expect(from.x).toBeCloseTo(beta, 0)
    expect(to.x).toBeCloseTo(beta + font.widthOfTextAtSize('beta', 12), 0)
    expect(from.y).toBeGreaterThan(100)
    expect(ruleFor(span, viewport, 'strike')[0].y).toBeLessThan(100)
    expect(wordsUnder(text, viewport, { x: 60, y: 400, w: 50, h: 2 })).toEqual([])
  })
})
