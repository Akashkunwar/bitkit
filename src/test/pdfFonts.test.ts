import { PDFDocument, StandardFonts, degrees, type PDFFont } from '@cantoo/pdf-lib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { exportPdf, lettersBeyondLatin, type PageState, type TextAnnotation } from '../lib/pdfEdit'
import { followEdges, inkOf, simplify } from '../lib/pdfFont/trace'
import { embedTextFont, needsUnicodeFont, startsFromRight, textShapes, wrapToWidth } from '../lib/pdfFonts'
import { paintAnnotations } from '../lib/pdfRedact'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** The lines a PDF reader gets when someone selects and copies. */
async function readBack(bytes: Uint8Array): Promise<string[]> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const loading = getDocument({ data: bytes.slice(), verbosity: 0 })
  const doc = await loading.promise
  const lines: string[] = []
  for (let n = 1; n <= doc.numPages; n += 1) {
    const { items } = await (await doc.getPage(n)).getTextContent()
    for (const item of items) if ('str' in item && item.str.trim()) lines.push(item.str)
  }
  await loading.destroy()
  return lines
}

async function printed(lines: string[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  const font = await embedTextFont(pdf, lines)
  const page = pdf.addPage([595, 842])
  lines.forEach((line, i) => page.drawText(line, { x: 40, y: 800 - i * 30, size: 16, font }))
  return pdf.save()
}

const textAt = (text: string, extra: Partial<TextAnnotation> = {}): TextAnnotation => ({
  id: text,
  kind: 'text',
  x: 60,
  y: 200,
  text,
  size: 20,
  color: '#10201f',
  ...extra,
})

describe('PDF text in every script', () => {
  it('can be copied out exactly as it was typed', async () => {
    const lines = [
      'नमस्ते दुनिया, क्षत्रिय ज्ञान श्रृंखला कृष्ण ट्रॉली',
      'कुल राशि ₹1,20,000 (GST 18%)',
      'বাংলা ভাষায় ক্ষমতা স্ত্রী',
      'ਪੰਜਾਬੀ ਵਿੱਚ ਲਿਖਿਆ',
      'ગુજરાતી ક્ષેત્ર સ્ત્રી',
      'தமிழ் எழுத்து ஸ்ரீ கொ',
      'తెలుగు అక్షరాలు స్త్రీ',
      'ಕನ್ನಡ ಅಕ್ಷರ ಸ್ತ್ರೀ',
      'മലയാളം അക്ഷരം സ്ത്രീ',
      'اردو میں لکھا ہوا خط!',
      'مَرْحَبًا بِالعَالَم لَا',
      'שלום עולם',
      'สวัสดีชาวโลก น้ำ',
      'Łódź Žižek Việt Nam',
      'Привет, мир! Ελληνικά',
    ].map((line) => line.normalize('NFC'))
    expect((await readBack(await printed(lines))).map((line) => line.normalize('NFC'))).toEqual(lines)
  })

  it('joins letters the way the script is written', async () => {
    const pdf = await PDFDocument.create()
    const font = await embedTextFont(pdf, 'क्षि')
    const wide = (text: string) => font.widthOfTextAtSize(text, 100)
    // Drawn letter by letter, the two consonants and the vowel sign would each take their own room.
    expect(wide('क्ष')).toBeLessThan(wide('क') + wide('ष'))
    const [joined] = await textShapes('क्षि')
    const [apart] = await textShapes('क ष ि')
    expect(joined.path).not.toBe('')
    expect(joined.width).toBeLessThan(apart.width)
  })

  it('leaves plain Latin text on the built-in font', async () => {
    expect(needsUnicodeFont('Café “50 €”')).toBe(false)
    expect(needsUnicodeFont('₹500')).toBe(true)
    const pdf = await PDFDocument.create()
    expect((await embedTextFont(pdf, 'Hello')).name).toBe(StandardFonts.Helvetica)
    expect((await embedTextFont(pdf, 'Hello', { bold: true })).name).toBe(StandardFonts.HelveticaBold)
  })

  it('works in form fields and in turned or slanted text', async () => {
    const pdf = await PDFDocument.create()
    const font = await embedTextFont(pdf, ['सुनीता शर्मा', 'गोपनीय'])
    const page = pdf.addPage([400, 400])
    page.drawText('गोपनीय', { x: 100, y: 100, size: 30, font, rotate: degrees(45), ySkew: degrees(12) })
    const form = pdf.getForm()
    const field = form.createTextField('name')
    field.addToPage(page, { x: 20, y: 300, width: 300, height: 30, font })
    field.setText('सुनीता शर्मा')
    form.updateFieldAppearances(font)
    form.flatten()
    const lines = await readBack(await pdf.save())
    expect(lines).toContain('गोपनीय')
    expect(lines).toContain('सुनीता शर्मा')
  })

  it('says so when text is added after the file was made', async () => {
    const pdf = await PDFDocument.create()
    const font = await embedTextFont(pdf, 'नमस्ते')
    const page = pdf.addPage()
    page.drawText('नम', { font })
    await pdf.save()
    expect(() => page.drawText('स्ते', { font })).toThrow(/already saved/)
  })

  it('knows which lines start from the right', () => {
    expect(startsFromRight('اردو 2024')).toBe(true)
    expect(startsFromRight('हिन्दी')).toBe(false)
  })
})

describe('letters traced from the fonts of the device', () => {
  /** Stands in for a canvas and notes what it was asked to draw. */
  function stubCanvas(): string[] {
    const drawn: string[] = []
    const box = {
      width: 100,
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: 10,
      actualBoundingBoxAscent: 10,
      actualBoundingBoxDescent: 0,
    }
    const context = {
      measureText: () => box,
      fillText: (text: string) => drawn.push(text),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never)
    return drawn
  }

  it('turns a bracket around in a line that runs from the right', async () => {
    const drawn = stubCanvas()
    await textShapes('שלום ⟨א⟩')
    expect(drawn).toEqual(['⟨', '⟩'])
    drawn.length = 0
    await textShapes('नाम ⟨क⟩ ≤')
    expect(drawn).toEqual(['⟨', '⟩', '≤'])
  })

  it('asks for the plain form of an emoji, but keeps number keys whole', async () => {
    const drawn = stubCanvas()
    await textShapes('☎️ 1️⃣')
    expect(drawn).toEqual(['☎\ufe0e', '1️⃣'])
  })
})

describe('breaking PDF text into lines', () => {
  const fixed = { widthOfTextAtSize: (text: string, size: number) => [...text].length * size } as unknown as PDFFont

  it('breaks at spaces and keeps every line within the width', () => {
    expect(wrapToWidth(fixed, 'one two three', 1, 7)).toEqual(['one two', 'three'])
    expect(wrapToWidth(fixed, 'a\n\nb', 1, 7)).toEqual(['a', '', 'b'])
  })

  it('never cuts a joined letter in two', async () => {
    const pdf = await PDFDocument.create()
    const word = 'क्षत्रियक्षत्रियक्षत्रिय'
    const font = await embedTextFont(pdf, word)
    const lines = wrapToWidth(font, word, 20, 60)
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.join('')).toBe(word)
    for (const line of lines) {
      expect(font.widthOfTextAtSize(line, 20)).toBeLessThanOrEqual(60)
      expect(line).not.toMatch(/^\p{M}|्$/u)
    }
  })

  it('keeps a minus sign with its number, and Chinese closing marks with their word', () => {
    expect(wrapToWidth(fixed, 'due -500', 1, 5)).toEqual(['due', '-500'])
    expect(wrapToWidth(fixed, '你好。世界', 1, 3)).toEqual(['你好。', '世界'])
  })
})

describe('following the edge of drawn letters', () => {
  /** A picture from rows of # and dots. */
  const bitmap = (rows: string[]) => ({
    ink: Float32Array.from(rows.join('').split(''), (ch) => (ch === '#' ? 1 : 0)),
    width: rows[0].length,
    height: rows.length,
  })
  const area = (loop: { x: number; y: number }[]) =>
    loop.reduce((sum, p, i) => {
      const q = loop[(i + 1) % loop.length]
      return sum + (p.x * q.y - q.x * p.y) / 2
    }, 0)

  it('finds an outer edge and a hole, going opposite ways', () => {
    const { ink, width, height } = bitmap(['.......', '.#####.', '.#...#.', '.#...#.', '.#####.', '.......'])
    const areas = followEdges(ink, width, height).map(area)
    expect(areas).toHaveLength(2)
    expect(areas[0] * areas[1]).toBeLessThan(0)
  })

  it('drops points along a straight edge and keeps the corners', () => {
    const square = [0, 1, 2, 3].flatMap((side) =>
      Array.from(
        { length: 10 },
        (_, i) =>
          [
            { x: i, y: 0 },
            { x: 10, y: i },
            { x: 10 - i, y: 10 },
            { x: 0, y: 10 - i },
          ][side],
      ),
    )
    expect(simplify(square, 0.25)).toHaveLength(4)
  })

  it('turns a colour picture into lines, and leaves black letters filled', () => {
    const size = 21
    const filled = (r: number, g: number, b: number) =>
      Uint8ClampedArray.from({ length: size * size * 4 }, (_, i) => {
        const [x, y] = [(i >> 2) % size, Math.floor((i >> 2) / size)]
        const inside = x > 1 && y > 1 && x < size - 2 && y < size - 2
        return inside ? [r, g, b, 255][i % 4] : 0
      })
    const middle = 10 * size + 10
    const edge = 10 * size + 2
    const yellow = inkOf(filled(255, 210, 40), size, size, 2)
    expect([yellow[edge], yellow[middle]]).toEqual([1, 0])
    expect(inkOf(filled(0, 0, 0), size, size, 2)[middle]).toBe(1)
  })

  it('leaves white letters open on a coloured sign, and fills a shaded ball', () => {
    const size = 41
    const shade = (at: (x: number, y: number) => number[]) =>
      Uint8ClampedArray.from({ length: size * size * 4 }, (_, i) => {
        const [x, y] = [(i >> 2) % size, Math.floor((i >> 2) / size)]
        const inside = x > 1 && y > 1 && x < size - 2 && y < size - 2
        return inside ? [...at(x, y), 255][i % 4] : 0
      })
    const inkAt = (ink: Float32Array, x: number, y: number) => ink[y * size + x]
    // Like 🆗: white in the middle of a blue that is lighter than half.
    const sign = inkOf(
      shade((x, y) => (Math.abs(x - 20) < 6 && Math.abs(y - 20) < 9 ? [255, 255, 255] : [125, 150, 175])),
      size,
      size,
      2,
    )
    expect([inkAt(sign, 20, 20), inkAt(sign, 8, 20)]).toEqual([0, 1])
    // Like 🔵: one colour, brighter at the top.
    const ball = inkOf(
      shade((_, y) => [20, 170 - y * 3, 250 - y * 2]),
      size,
      size,
      2,
    )
    expect([inkAt(ball, 20, 5), inkAt(ball, 20, 35)]).toEqual([1, 1])
  })
})

describe('PDF editor: text in Hindi and other scripts', () => {
  const page = (annotations: TextAnnotation[], rotation: PageState['rotation'] = 0): PageState => ({
    id: 'p',
    sourceIndex: 0,
    rotation,
    annotations,
  })
  const blank = async () => {
    const pdf = await PDFDocument.create()
    pdf.addPage([595, 842])
    return pdf.save()
  }

  it('saves the words, not question marks', async () => {
    const out = await exportPdf(await blank(), [page([textAt('नमस्ते ₹500'), textAt('Plain', { y: 300 })])])
    expect(await readBack(out)).toEqual(['नमस्ते ₹500', 'Plain'])
  })

  it('saves them on a turned page too', async () => {
    const out = await exportPdf(await blank(), [page([textAt('नमस्ते', { turn: 90 })], 90)])
    expect(await readBack(out)).toEqual(['नमस्ते'])
  })

  it('asks for a bigger font only for text that needs one', () => {
    expect(lettersBeyondLatin([page([textAt('Plain'), textAt('हाँ'), textAt('हाँ')])])).toEqual(['हाँ'])
  })

  it('draws the same shapes on a page that is saved as a picture', async () => {
    vi.stubGlobal(
      'Path2D',
      class {
        constructor(readonly path: string) {}
      },
    )
    const filled: string[] = []
    const typed: string[] = []
    const ctx = new Proxy(
      {},
      {
        get: (_, name) => (value: { path: string } & string) => {
          if (name === 'fill') filled.push(value.path)
          if (name === 'fillText') typed.push(value)
        },
        set: () => true,
      },
    ) as unknown as CanvasRenderingContext2D
    const shapes = await textShapes('नमस्ते\nदुनिया')
    paintAnnotations(
      ctx,
      [textAt('नमस्ते\nदुनिया'), textAt('Plain')],
      1,
      new Map(),
      new Map([['नमस्ते\nदुनिया', shapes]]),
    )
    expect(filled).toEqual(shapes.map((shape) => shape.path))
    expect(typed).toEqual(['Plain'])
  })
})
