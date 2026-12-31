import { PDFDocument, PDFName, PDFRawStream, StandardFonts, decodePDFRawStream, degrees } from '@cantoo/pdf-lib'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { describe, expect, it } from 'vitest'
import { exportPdf, type PageState } from '../lib/pdfEdit'
import { rewriteContent, scanContent } from '../lib/pdfContent'
import { pageText, type TextUnit } from '../lib/pdfGlyphs'
import { openPdfJs } from '../lib/pdfJs'
import {
  findDifference,
  replaceOnPage,
  rewritePage,
  textAfter,
  withEdit,
  wordPattern,
  type TextEdit,
} from '../lib/pdfTextEdit'

const bytesOf = (text: string) => Uint8Array.from(text, (ch) => ch.charCodeAt(0))
const textOf = (bytes: Uint8Array) => Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')

async function open(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  return openPdfJs(pdfjs as never, bytes)
}

async function wordsOf(bytes: Uint8Array): Promise<string[]> {
  const doc = await open(bytes)
  return (await pageText(doc, 0)).units.map((unit) => unit.text)
}

const page = (edits: TextEdit[]): PageState => ({ id: 'p', sourceIndex: 0, rotation: 0, annotations: [], edits })

async function edit(source: Uint8Array, change: (units: TextUnit[]) => TextEdit[]): Promise<Uint8Array> {
  const doc = await open(source)
  const edits = change((await pageText(doc, 0)).units)
  return exportPdf(source, [page(edits)], undefined, async (out, copy, state) => {
    return (await rewritePage(out, copy, doc, 0, state.edits!)).old
  })
}

/** Everything in the file, unpacked, drawn text included. */
async function everythingIn(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes)
  let all = ''
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    all += `${object instanceof PDFRawStream ? object.dict.toString() : object.toString()}\n`
    if (object instanceof PDFRawStream) all += textOf(decodePDFRawStream(object).decode())
  }
  return all.replace(/<([0-9A-Fa-f]{2,})>/g, (_, hex: string) =>
    hex.replace(/../g, (pair) => String.fromCharCode(parseInt(pair, 16))),
  )
}

/** A page with instructions written by hand, and Helvetica as /F1 and Times as /F2. */
async function withContent(content: string, properties?: Record<string, object>): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const made = doc.addPage([595, 842])
  const f1 = await doc.embedFont(StandardFonts.Helvetica)
  const f2 = await doc.embedFont(StandardFonts.TimesRomanBold)
  made.node.setFontDictionary(PDFName.of('F1'), f1.ref)
  made.node.setFontDictionary(PDFName.of('F2'), f2.ref)
  if (properties) made.node.Resources()!.set(PDFName.of('Properties'), doc.context.obj(properties as never))
  made.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream(bytesOf(content))))
  return doc.save()
}

describe('reading a page’s instructions', () => {
  it('counts text and skips strings, comments and pictures that look like it', () => {
    const scan = scanContent(
      bytesOf(
        `q /F1 12 Tf (a \\(Tj\\) \\101) Tj % (no) Tj\n[(b) -20.5 <6364>] TJ Q /F2 9 Tf (x) ' 1 2 (y) "
        BI /W 4 /H 1 /CS /G /BPC 8 ID \x00EI EI\nEI Q (z) Tj /Span <</ActualText (old) /MCID 3>> BDC (w) Tj EMC (v) Tj`,
      ),
    )
    expect(scan.shows.map((op) => op.items.map((item) => (typeof item === 'number' ? item : textOf(item))))).toEqual([
      ['a (Tj) A'],
      ['b', -20.5, 'cd'],
      ['x'],
      ['y'],
      ['z'],
      ['w'],
      ['v'],
    ])
    expect(scan.shows.map((op) => op.font)).toEqual(['F1', 'F1', 'F2', 'F2', 'F2', 'F2', 'F2'])
    expect(scan.shows[2].lead).toBe('T* ')
    expect(scan.shows[3].lead).toBe('1 Tw 2 Tc T* ')
    expect(scan.shows.map((op) => op.within)).toEqual([[], [], [], [], [], [0], []])
    expect(scan.deficit).toBe(1)
  })

  it('changes only what it is asked to, and drops a second copy of the words', () => {
    const content = bytesOf('/Span <</ActualText (old) /MCID 3>> BDC (old) Tj EMC (keep) Tj')
    const out = rewriteContent(content, scanContent(content), new Map([[0, [bytesOf('new'), -5]]]), () => true)
    expect(textOf(out).replace(/\s+/g, ' ')).toBe(' /Span <</MCID 3>> BDC [<6e6577> -5] TJ EMC (keep) Tj')
  })

  it('does not hang on broken content', () => {
    for (const broken of ['(open', '[ (a) ', '<< /A ', ']]>> )', 'BI /W', 'BI ID abc', '\\', '/']) {
      expect(() => scanContent(bytesOf(broken))).not.toThrow()
    }
  })
})

describe('letters drawn with an outline', () => {
  it('can be changed and stay thick, and hidden words are left alone', async () => {
    const source = await withContent(
      'q 0.5 0 0 0.5 0 0 cm 2 w 0 0 1 RG 2 Tr BT /F1 40 Tf 100 1400 Td (Thick title) Tj ET Q BT 3 Tr /F1 20 Tf 50 600 Td (Unseen) Tj ET',
    )
    const { units } = await pageText(await open(source), 0)
    expect(units.map((unit) => [unit.text, unit.run.visible, unit.editable])).toEqual([
      ['Thick title', true, true],
      ['Unseen', false, false],
    ])
    const made = await edit(source, ([title]) => [{ unit: title.id, text: 'Thick words' }])
    expect(await wordsOf(made)).toEqual(expect.arrayContaining(['Thick', 'words', 'Unseen']))
    const added = (await pageText(await open(made), 0)).units.find((unit) => unit.text === 'words')!
    expect(added.run.mode).toBe(2)
    expect(added.run.outline.colour).toBe('#0000ff')
    expect(added.run.outline.width).toBeCloseTo(1)
    expect(await everythingIn(made)).not.toContain('title')
  })
})

describe('letters and lines', () => {
  it('knows where every letter is', async () => {
    const source = await withContent('BT /F1 20 Tf 2 Tc 100 700 Td [(AB) -500 (C)] TJ 0 Tc ( D) Tj ET')
    const { units } = await pageText(await open(source), 0)
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    const wide = (text: string) => font.widthOfTextAtSize(text, 20)
    const glyphs = units.flatMap((unit) => unit.chars).flatMap(({ glyph }) => (glyph ? [glyph] : []))
    const at = (letter: string) => glyphs.find((glyph) => glyph.text === letter)!.start.x
    expect(at('A')).toBeCloseTo(100, 2)
    expect(at('B')).toBeCloseTo(102 + wide('A'), 2)
    expect(at('C')).toBeCloseTo(104 + wide('AB') + 10, 1)
    expect(at('D')).toBeCloseTo(106 + wide('ABC') + 10 + wide(' '), 1)
  })

  it('joins pieces of a line, sees gaps as spaces and keeps columns apart', async () => {
    const source = await withContent(
      `BT /F1 10 Tf 1 0 0 1 50 700 Tm (Pay) Tj 1 0 0 1 72 700 Tm (now) Tj 1 0 0 1 300 700 Tm (Total) Tj
       /F2 10 Tf 1 0 0 1 95 700 Tm (please) Tj ET`,
    )
    const { units } = await pageText(await open(source), 0)
    expect(units.map((unit) => unit.text)).toEqual(['Pay now', 'Total', 'please'])
    expect(units[2].after).toBe(units[0].id)
    expect(units[1].after).toBeNull()
  })

  it('finds the words that differ', () => {
    const chars = (text: string) => [...text].map((ch) => ({ text: ch, glyph: null }))
    const change = (from: string, to: string) => {
      const found = findDifference(chars(from), to)
      return [from.slice(found.from, found.to), found.text]
    }
    expect(change('Invoice 2023 paid', 'Invoice 2024 paid')).toEqual(['2023', '2024'])
    expect(change('a b c', 'a c')).toEqual(['b ', ''])
    expect(change('cat sat', 'cats sat')).toEqual(['cat', 'cats'])
    expect(change('abc', 'abc def')).toEqual(['', ' def'])
    expect(change('abc', 'def abc')).toEqual(['', 'def '])
    expect(change('a b', 'ab')).toEqual([' ', ''])
    expect(change('one two', 'नमस्ते')).toEqual(['one two', 'नमस्ते'])
    expect(change('aaa', 'aa')).toEqual(['aaa', 'aa'])
    expect(change('old', '')).toEqual(['old', ''])
  })
})

describe('changing words', () => {
  it('replaces a word, leaves no trace of the old one and moves the rest of the line', async () => {
    const source = await withContent(
      'BT /F1 12 Tf 50 700 Td (Dear Mister Secretname and all) Tj /F2 12 Tf ( bold) Tj 0 -20 Td /F1 12 Tf (Next line) Tj ET',
    )
    const before = (await pageText(await open(source), 0)).units
    const out = await edit(source, ([line]) => [{ unit: line.id, text: 'Dear Mister Bo and all' }])
    expect(await everythingIn(out)).not.toContain('Secretname')
    const after = (await pageText(await open(out), 0)).units
    const spot = (units: TextUnit[], word: string) => {
      const unit = units.find(({ text }) => text.includes(word))!
      return unit.chars[unit.text.indexOf(word)].glyph!.start
    }
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    const shift = font.widthOfTextAtSize('Bo', 12) - font.widthOfTextAtSize('Secretname', 12)
    expect(spot(after, 'Dear').x).toBeCloseTo(50, 1)
    expect(spot(after, 'Bo')).toMatchObject({ x: expect.closeTo(spot(before, 'Secretname').x, 1), y: 700 })
    expect(spot(after, 'and').x).toBeCloseTo(spot(before, 'and').x + shift, 1)
    expect(spot(after, 'bold').x).toBeCloseTo(spot(before, 'bold').x + shift, 1)
    expect(spot(after, 'Next')).toMatchObject({ x: expect.closeTo(50, 1), y: 680 })
  })

  it('works on turned, scaled and flipped text and keeps the place of what follows', async () => {
    const source = await withContent(
      `q .5 0 0 -.5 0 842 cm BT /F1 1 Tf 24 0 0 -24 100 200 Tm (Old words) Tj 0 -2 Td (Same) Tj ET Q
       BT /F1 14 Tf 0 1 -1 0 300 300 Tm (Side old) Tj ET`,
    )
    const before = (await pageText(await open(source), 0)).units
    const out = await edit(source, (units) => [
      { unit: units[0].id, text: 'Brand words' },
      { unit: units[2].id, text: 'Side brandnew' },
    ])
    const after = (await pageText(await open(out), 0)).units
    const find = (units: TextUnit[], text: string) =>
      units.flatMap((u) => u.chars).find((c) => c.text === text)!.glyph!.start
    expect(find(after, 'B').x).toBeCloseTo(find(before, 'O').x, 1)
    expect(find(after, 'B').y).toBeCloseTo(find(before, 'O').y, 1)
    expect(after.find((unit) => unit.text === 'Same')).toMatchObject({ from: expect.closeTo(before[1].from, 1) })
    const side = after.filter((unit) => Math.abs(unit.direction.y) > 0.9).map((unit) => unit.text)
    expect(side.join(' ')).toContain('brandnew')
    expect(find(after, 'b').x).toBeCloseTo(300, 1)
    expect(await everythingIn(out)).not.toMatch(/Old/)
  })

  it('writes other scripts, and takes shadows and hidden wording along', async () => {
    const source = await withContent(
      `/Span /P0 BDC BT /F1 12 Tf 50 700 Td (Name: Hidden) Tj ET EMC
       BT /F1 12 Tf 50.4 699.8 Td (Name: Hidden) Tj ET`,
      { P0: { ActualText: 'Name: Hidden', MCID: 0 } },
    )
    const out = await edit(source, ([line]) => [{ unit: line.id, text: 'Name: नमस्ते' }])
    const page = (await PDFDocument.load(out)).getPage(0)
    const content = page.node.Contents()!.toString()
    expect(content).toBeTruthy()
    const { items } = await (await (await open(out)).getPage(1)).getTextContent()
    const words = items.map((item) => ('str' in item ? item.str : '')).join('')
    expect(words).toContain('नमस्ते')
    expect(words).not.toContain('Hidden')
    const streams = await everythingIn(out)
    expect(streams).not.toMatch(/\/P0 BDC/)
  })

  it('leaves the space after new words as wide as it was', async () => {
    // Letters that are not in the page's own font, so a standard font takes over, and "Yo" is a kerned pair.
    const source = await withContent('BT /F2 20 Tf 3 Tc 50 700 Td [(Dear all) -400] TJ /F1 20 Tf (Bob) Tj ET')
    const doc = await open(source)
    const { units } = await pageText(doc, 0)
    const saved = await edit(source, () => withEdit(withEdit([], units[0], 'Yo Yo Yo'), units[1], 'Bob'))
    const next = (await pageText(await open(saved), 0)).units
    const gap = (list: TextUnit[]) => {
      const first = list.find((unit) => /all|Yo/.test(unit.text))!
      return list.find((unit) => unit.text === 'Bob')!.from - first.to
    }
    expect(gap(next)).toBeCloseTo(gap(units), 0)
  })

  it('keeps marks in place on an edited page', async () => {
    const source = await withContent('BT /F1 12 Tf 50 700 Td (Old) Tj ET')
    const doc = await open(source)
    const state: PageState = {
      ...page([{ unit: 0, text: 'New' }]),
      annotations: [{ id: 't', kind: 'text', x: 100, y: 100, text: 'Mark', size: 10, color: '#000000' }],
    }
    const out = await exportPdf(
      source,
      [state, { ...state, id: 'q', edits: undefined }],
      undefined,
      async (o, copy, s) => {
        return (await rewritePage(o, copy, doc, 0, s.edits!)).old
      },
    )
    expect(await wordsOf(out)).toEqual(['New', 'Mark'])
    // The second copy was not edited, so its words must survive.
    const second = await pageText(await open(out), 1)
    expect(second.units.map((unit) => unit.text)).toEqual(['Old', 'Mark'])
  })

  it('refuses a page it cannot be sure about', async () => {
    const doc = await PDFDocument.create()
    const inner = doc.context.register(
      doc.context.stream(bytesOf('BT /F1 12 Tf 10 10 Td (Inside) Tj ET'), {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, 200, 200],
        Resources: { Font: { F1: (await doc.embedFont(StandardFonts.Helvetica)).ref } },
      }),
    )
    const made = doc.addPage([595, 842])
    made.node.setXObject(PDFName.of('X1'), inner)
    made.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream(bytesOf('/X1 Do'))))
    made.setRotation(degrees(90))
    const { units } = await pageText(await open(await doc.save()), 0)
    expect(units[0]).toMatchObject({ text: 'Inside', editable: false })
    expect(replaceOnPage(units, [], /Inside/g, 'Out')).toEqual({ edits: [], count: 0, left: 1 })
  })
})

describe('find and replace', () => {
  it('replaces on top of earlier edits and undoes itself when the text is as it was', async () => {
    const source = await withContent('BT /F1 12 Tf 50 700 Td (Total 10 of 10) Tj 0 -20 Td (10) Tj ET')
    const { units } = await pageText(await open(source), 0)
    const pattern = wordPattern('10', { matchCase: true, wholeWords: true })!
    const first = replaceOnPage(units, undefined, pattern, '$&12')
    expect(first.count).toBe(3)
    expect(textAfter(units[0], first.edits)).toBe('Total $&12 of $&12')
    const back = withEdit(withEdit(first.edits, units[0], 'Total 10 of 10'), units[1], '10')
    expect(back).toEqual([])
    expect(wordPattern('  ', { matchCase: true, wholeWords: true })).toBeNull()
    expect('Fort fort'.match(wordPattern('for', { matchCase: false, wholeWords: true })!)).toBeNull()
  })
})
