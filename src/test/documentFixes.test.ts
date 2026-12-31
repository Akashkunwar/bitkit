import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  PDFButton,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFName,
  PDFOptionList,
  PDFRadioGroup,
  PDFSignature,
  PDFString,
  PDFTextField,
} from '@cantoo/pdf-lib'
import { pumpBytes } from '../lib/byteStream'
import { gunzip, tarExtract, tarGzip, tarPack } from '../lib/tar'
import { zipDeflate } from '../lib/zip'
import { unzip } from '../lib/zipRead'
import { fillForm, isFillable, listFormFields } from '../lib/pdfForm'
import { blocksToPdf, documentToPdf, nonLatinWarning, undrawableChars } from '../lib/docPdf'
import { cutPages, packGrey } from '../lib/docPdfBrowser'
import { createTextLayer, visualOrder } from '../lib/pdfTextLayer'
import { dropControls } from '../lib/winAnsi'
import type { DocBlock } from '../lib/docBlocks'

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const bytesOf = (value: string) => new TextEncoder().encode(value)
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (ch) => ch.charCodeAt(0))

/** Data that does not shrink, so the stream really has to hand its output on while it is being fed. */
function noise(length: number): Uint8Array {
  const out = new Uint8Array(length)
  let seed = 1
  for (let i = 0; i < length; i += 1) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    out[i] = seed >>> 16
  }
  return out
}

function same(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i])
}

/** jsdom's Blob has no arrayBuffer(). */
function blobBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

async function pdfText(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 }).promise
  let out = ''
  for (let n = 1; n <= doc.numPages; n += 1) {
    const content = await (await doc.getPage(n)).getTextContent()
    for (const item of content.items) if ('str' in item) out += item.str + (item.hasEOL ? '\n' : '')
    out += '\f'
  }
  return out
}

describe('compressing without a deadlock', () => {
  it('feeds and reads a stream that waits for its reader, as browsers do', async () => {
    // Nothing is buffered on the readable side: write() settles only once somebody reads.
    const strict = new TransformStream<Uint8Array, Uint8Array>(
      { transform: (chunk, out) => out.enqueue(chunk) },
      { highWaterMark: 0 },
      { highWaterMark: 0 },
    )
    const data = noise(700_000)
    expect(same(await pumpBytes(data, strict as never), data)).toBe(true)
  }, 5000)

  it('packs and reopens a compressed ZIP and a .tar.gz larger than any buffer', async () => {
    const data = noise(1_500_000)
    const zipped = await unzip(await zipDeflate([{ name: 'big.bin', data }]))
    expect(same(zipped[0].data, data)).toBe(true)
    const packed = await tarGzip([{ name: 'big.bin', data }])
    const files = tarExtract(await gunzip(packed))
    expect(files.map((file) => file.name)).toEqual(['big.bin'])
    expect(same(files[0].data, data)).toBe(true)
  }, 15_000)

  it('says a .gz file is damaged instead of waiting or crashing', async () => {
    const packed = await tarGzip([{ name: 'a.bin', data: noise(200_000) }])
    await expect(gunzip(packed.slice(0, 5000))).rejects.toThrow(/damaged|cut short/)
    await expect(gunzip(new Uint8Array([0x1f, 0x8b, 9, 9, 9, 9]))).rejects.toThrow(/damaged/)
  }, 5000)
})

describe('archives made by other tools', () => {
  const LONG = `d/${'long-name-'.repeat(12)}.txt`
  // Both made with the tar command: a long name and a Hindi name in each.
  const PAX =
    'H4sIALW7KmsAA+2Yv26DMBDGmfMUfoEE/zu7DNk79hUsYTWVIKnAkRirLp36Fqbq1Lmd+ip+lBopihJEwwJUDf4tZwkkm/v47g7SOBodjLEEQD4SCfg0HkEEGKHAAAQgTAiXPEIw/tGiaF8aVfij7EtdXL5PF+WF64fnOMZ/QhrfqepWq1QXcbbb3i+3KtfLQVdNSgTnv+tPuTjXnzEOEKFqigTMXH/CBHpUZrNOx5K/d7UylVkwjHLzkOs1kYlMBBWErRjcCJz4l2Hx11m6XqaQvc//GEPb/0C9//EUCZi5/xuNgr3mSxqrpv6Ouke//1v9n1AOJPh/CjY6y3ahAMyW0/nf2S9nv519dvbN1U+D1YVe/0t+7n9KAFiY/6fAz92H8b9D/e6p3H+cMSlFEqrGFdCp+8B79Pqfslb/l9D8/wn9f3ycfXf2w9lPV786a139EmwdCAQCc+AHHR0WhAAaAAA='
  const GNU =
    'H4sIALW7KmsAA+2XPU7EMBCFXXMKX2Djv0zScoBcIlIsFhESKRsEJaLZam/hICpqqLjKHAW7iERWIlvZW2S+ZlyM5JGf35PdCBYd6SkBQlUlyL91hikwSoMBKHyfklrljEP80Rh7Ooz1wLmvdljvs8MhxUBpyUQmbqu+u6vuu4dIe8wa/1P9ZSgXd0EqVSrDeBVpngWz/kPfj2t9z3tr2xQDpaURrRd/19WPdpd2lY0vqwdOpCCF/sHURZ6v5D8s899onQPjMsUBbDz/g0Y31x6CuBqNqKMH8WX/F2fvv/AAIP+nYG/btqcA2CyNQPeN7gfdG7p3nF4jpMFF/2tz5v/ChP8f+T8+6D7QfaL7wumEzuF0pDAgCILYAr/851BWABYAAA=='

  it.each([
    ['pax', PAX],
    ['GNU', GNU],
  ])('reads long and Hindi names from a %s archive', async (_, archive) => {
    const files = tarExtract(await gunzip(fromBase64(archive)))
    expect(Object.fromEntries(files.map((file) => [file.name.normalize('NFC'), text(file.data)]))).toEqual({
      'd/a.txt': 'hello\n',
      ['d/हिंदी.txt'.normalize('NFC')]: 'नमस्ते\n',
      [LONG]: 'long\n',
    })
  })

  it('keeps long and Hindi names when packing', () => {
    const names = [LONG, 'नोट्स/हिंदी फ़ाइल.txt', 'plain.txt', `${'अ'.repeat(60)}.txt`]
    const files = tarExtract(tarPack(names.map((name) => ({ name, data: bytesOf(name) }))))
    expect(files.map((file) => file.name)).toEqual(names)
    expect(files.map((file) => text(file.data))).toEqual(names)
  })

  it('leaves out the Finder twins macOS adds, but not a real file that starts the same way', () => {
    const files = tarExtract(
      tarPack([
        { name: 'd/._a.txt', data: new Uint8Array([0, 5, 0x16, 7, 0, 2, 0, 0]) },
        { name: 'd/a.txt', data: bytesOf('hello') },
        { name: 'd/._mine.txt', data: bytesOf('mine') },
      ]),
    )
    expect(files.map((file) => file.name)).toEqual(['d/a.txt', 'd/._mine.txt'])
  })

  it('names the problem with a file that is not a tar, or is cut short', () => {
    expect(() => tarExtract(noise(2048))).toThrow(/does not hold a tar/)
    const whole = tarPack([{ name: 'a.bin', data: noise(4000) }])
    expect(() => tarExtract(whole.slice(0, 2000))).toThrow(/cut short/)
  })
})

describe('PDF forms', () => {
  async function sampleForm(): Promise<Uint8Array> {
    const doc = await PDFDocument.create()
    const page = doc.addPage([400, 400])
    const form = doc.getForm()
    form.createTextField('name').addToPage(page, { x: 20, y: 340, width: 200, height: 20 })
    form.createCheckBox('agree').addToPage(page, { x: 20, y: 300, width: 14, height: 14 })
    const city = form.createDropdown('city')
    city.addOptions(['Delhi', 'Pune'])
    city.select('Delhi')
    city.addToPage(page, { x: 20, y: 260, width: 120, height: 20 })
    const langs = form.createOptionList('langs')
    langs.addOptions(['English', 'Hindi'])
    langs.addToPage(page, { x: 20, y: 200, width: 120, height: 40 })
    const plan = form.createRadioGroup('plan')
    plan.addOptionToPage('Basic', page, { x: 20, y: 170, width: 14, height: 14 })
    plan.addOptionToPage('Pro', page, { x: 60, y: 170, width: 14, height: 14 })
    form.createButton('reset').addToPage('Reset', page, { x: 20, y: 130, width: 60, height: 20 })
    // An empty signature box, as most office forms have: a widget with nothing to show.
    const box = doc.context.obj({ FT: 'Sig', Type: 'Annot', Subtype: 'Widget', Rect: [20, 60, 200, 100], F: 4 })
    box.set(PDFName.of('T'), PDFString.of('sign'))
    const ref = doc.context.register(box)
    page.node.addAnnot(ref)
    form.acroForm.addField(ref)
    return doc.save()
  }

  const VALUES = { name: 'Asha Verma', agree: 'true', city: 'Pune', langs: 'Hindi', plan: 'Pro' }
  const TYPES = ['text', 'checkbox', 'dropdown', 'dropdown', 'radio', 'button', 'signature']
  const CLASSES = [
    PDFTextField,
    PDFCheckBox,
    PDFDropdown,
    PDFOptionList,
    PDFRadioGroup,
    PDFButton,
    PDFSignature,
  ] as unknown as { name: string }[]
  const names = CLASSES.map((item) => item.name)

  afterEach(() => {
    CLASSES.forEach((item, i) => Object.defineProperty(item, 'name', { value: names[i], configurable: true }))
  })

  it('knows and fills every field type when the build has shortened the class names', async () => {
    const bytes = await sampleForm()
    for (const item of CLASSES) Object.defineProperty(item, 'name', { value: 't', configurable: true })

    const before = await listFormFields(bytes)
    expect(before.map((field) => field.type)).toEqual(TYPES)
    expect(before.filter((field) => isFillable(field.type)).map((field) => field.name)).toEqual(Object.keys(VALUES))

    const after = await listFormFields(await fillForm(bytes, VALUES))
    expect(Object.fromEntries(after.filter((f) => isFillable(f.type)).map((f) => [f.name, f.value]))).toEqual(VALUES)
  })

  it('clears a choice, and leaves fields alone that were not changed', async () => {
    const filled = await fillForm(await sampleForm(), VALUES)
    const after = await listFormFields(await fillForm(filled, { ...VALUES, city: '', plan: '' }))
    const value = (name: string) => after.find((field) => field.name === name)?.value
    expect([value('city'), value('plan'), value('name')]).toEqual(['', '', 'Asha Verma'])
    // Clearing must not add an empty choice to the list.
    expect(after.find((field) => field.name === 'city')?.options).toEqual(['Delhi', 'Pune'])
  })

  /** A list that stores "KA" and shows "Karnataka", and a tick box that came without any looks. */
  async function codedForm(): Promise<Uint8Array> {
    const doc = await PDFDocument.create()
    const page = doc.addPage([400, 400])
    const { acroForm } = doc.getForm()
    const add = (dict: Record<string, unknown>, title: string) => {
      const box = doc.context.obj({ Type: 'Annot', Subtype: 'Widget', F: 4, ...dict } as never) as unknown as PDFDict
      box.set(PDFName.of('T'), PDFString.of(title))
      const ref = doc.context.register(box)
      page.node.addAnnot(ref)
      acroForm.addField(ref)
      return box
    }
    const pairs = [
      ['MH', 'Maharashtra'],
      ['KA', 'Karnataka'],
    ].map((pair) => pair.map((value) => PDFString.of(value)))
    const state = add({ FT: 'Ch', Ff: 131072, Rect: [20, 300, 200, 320] }, 'state')
    state.set(PDFName.of('Opt'), doc.context.obj(pairs))
    state.set(PDFName.of('V'), PDFString.of('MH'))
    const bank = add({ FT: 'Ch', Ff: 393216, Rect: [20, 260, 200, 280] }, 'bank')
    bank.set(PDFName.of('Opt'), doc.context.obj([PDFString.of('SBI'), PDFString.of('HDFC')]))
    bank.set(PDFName.of('V'), PDFString.of('Village bank'))
    add({ FT: 'Btn', Rect: [20, 220, 34, 234] }, 'agree')
    return doc.save({ updateFieldAppearances: false })
  }

  it('shows the names of a list that stores codes, and saves the code', async () => {
    const bytes = await codedForm()
    const [state, bank] = await listFormFields(bytes)
    expect([state.value, state.options]).toEqual(['Maharashtra', ['Maharashtra', 'Karnataka']])
    expect([bank.value, bank.options]).toEqual(['Village bank', ['SBI', 'HDFC', 'Village bank']])

    const filled = await PDFDocument.load(await fillForm(bytes, { state: 'Karnataka' }))
    const stored = (field: string) => String(filled.getForm().getField(field).acroField.dict.get(PDFName.of('V')))
    // The same bytes as the list entry, not the same text in another encoding.
    expect([stored('state'), stored('bank')]).toEqual(['(KA)', '(Village bank)'])

    const flat = await pdfText(await fillForm(bytes, { state: 'Karnataka' }, { flatten: true }))
    expect(flat).toContain('Karnataka')
    expect(flat).toContain('Village bank')
    expect(await pdfText(await fillForm(bytes, {}, { flatten: true }))).toContain('Maharashtra')
  })

  it('ticks a box that came without looks so that the tick shows', async () => {
    const filled = await PDFDocument.load(await fillForm(await codedForm(), { agree: 'true' }))
    const box = filled.getForm().getCheckBox('agree')
    expect(box.isChecked()).toBe(true)
    expect(box.acroField.getWidgets()[0].getAppearanceState()).toBe(PDFName.of('Yes'))
  })

  it('lists the font it draws answers with, so other readers can edit them', async () => {
    const { dict } = (await PDFDocument.load(await fillForm(await sampleForm(), VALUES))).getForm().acroForm
    const fonts = dict.lookup(PDFName.of('DR'), PDFDict).lookup(PDFName.of('Font'), PDFDict)
    expect(fonts.has(PDFName.of('Helvetica'))).toBe(true)
  })

  it('flattens a form that has an empty signature box, keeping the answers on the page', async () => {
    const flat = await fillForm(await sampleForm(), VALUES, { flatten: true })
    expect(await listFormFields(flat)).toEqual([])
    const shown = await pdfText(flat)
    expect(shown).toContain('Asha Verma')
    expect(shown).toContain('Pune')
  })
})

describe('PDFs in any script', () => {
  const opts = { pageSize: 'a4', marginMm: 18 } as const
  const doc = (value: string): DocBlock[] => [{ kind: 'p', runs: [{ text: value }] }]

  it.each([
    ['Hindi', 'नमस्ते'],
    ['Cyrillic', 'Привет'],
    ['Greek', 'Καλημέρα'],
    ['the rupee sign', '₹1500'],
    ['Polish', 'Łódź'],
    ['an arrow', 'a → b'],
  ])('never sends %s to the built-in fonts', async (_, value) => {
    expect(undrawableChars(value).length).toBeGreaterThan(0)
    expect(nonLatinWarning(`Plain text with ${value}`)).toMatch(/browser's fonts/)
    await expect(blocksToPdf(doc(value), opts)).rejects.toThrow(/cannot draw/)
    await expect(blocksToPdf(doc('plain'), { ...opts, header: value })).rejects.toThrow(/cannot draw/)
    await expect(blocksToPdf(doc('plain'), { ...opts, footer: value })).rejects.toThrow(/cannot draw/)
    await expect(blocksToPdf([{ kind: 'table', rows: [['a', value]], header: false }], opts)).rejects.toThrow(
      /cannot draw/,
    )
  })

  it('hands other scripts to the browser fonts, and plain Latin to the built-in ones', async () => {
    const drawn = vi.fn(async () => new Blob(['drawn']))
    vi.doMock('../lib/docPdfBrowser', () => ({ blocksToBrowserPdf: drawn }))
    try {
      await documentToPdf(doc('Total ₹1500'), opts)
      expect(drawn).toHaveBeenCalledTimes(1)
      await documentToPdf(doc('Total 1500'), { ...opts, title: 'बिल' })
      expect(drawn).toHaveBeenCalledTimes(2)
      const latin = await documentToPdf(doc('Total € 1500'), opts)
      expect(drawn).toHaveBeenCalledTimes(2)
      expect(await pdfText(await blobBytes(latin))).toContain('Total € 1500')
    } finally {
      vi.doUnmock('../lib/docPdfBrowser')
    }
  })

  it('draws the whole built-in set, and look-alikes of it, as the same letters', async () => {
    const latin = 'Café “quoted” ‘it’ – dash — €20 £5 • ½ × ÷ Œuvre Žižek Ÿ ƒ ™ ©'
    expect(nonLatinWarning(latin)).toBeNull()
    // A decomposed accent, a non-breaking hyphen, a thin space and a zero-width space.
    const typed = 'Cafe\u0301 non\u2011breaking thin\u2009space zero\u200bwidth'
    expect(nonLatinWarning(typed)).toBeNull()
    const blob = await blocksToPdf([...doc(latin), ...doc(typed)], opts)
    const shown = await pdfText(await blobBytes(blob))
    expect(shown).toContain(latin)
    expect(shown).toContain('Café non-breaking thin space zerowidth')
  })

  it('keeps the lines of a code block apart', async () => {
    const blob = await blocksToPdf([{ kind: 'pre', text: 'if x:\n    print("hi")\n\nend' }], opts)
    const lines = (await pdfText(await blobBytes(blob))).split('\n').map((line) => line.trim())
    expect(lines).toEqual(expect.arrayContaining(['if x:', 'print("hi")']))
  })

  it('shows whole letters in the note, and has it in Hindi', () => {
    expect(nonLatinWarning('स्त्री')).toContain('स त र')
    expect(nonLatinWarning('₹5', 'hi')).toContain('ब्राउज़र')
  })

  it('drops characters that would break the page being drawn', () => {
    expect(dropControls('a\u0000b\u000bc\ud800d😀e\udc00\tf\n')).toBe('abcd😀e\tf\n')
  })
})

describe('invisible text layer', () => {
  it('gives back the words in Hindi, Arabic, Japanese, Latin and emoji', async () => {
    const pdf = await PDFDocument.create()
    const page = pdf.addPage([600, 300])
    const layer = createTextLayer(pdf)
    const line = (words: string[], y: number) =>
      words.map((value, i) => ({ text: value, x: 20 + i * 70, y, width: 60, height: 14, space: true }))
    const arabic = line(['مرحبا', 'بالعالم'], 80)
    arabic[0].x = 200
    arabic[1].x = 100
    arabic[1].width = 96
    layer.draw(page, [...line(['क्षत्रिय', 'नमस्ते', '₹1500'], 20), ...line(['日本語', 'Привет', '🎉'], 50), ...arabic])
    layer.finish()
    const shown = await pdfText(await pdf.save())
    for (const value of ['क्षत्रिय नमस्ते ₹1500', '日本語 Привет 🎉', 'مرحبا بالعالم']) expect(shown).toContain(value)
  })

  it('starts another font when one runs out of codes', async () => {
    const pdf = await PDFDocument.create()
    const page = pdf.addPage([600, 300])
    const layer = createTextLayer(pdf)
    const many = Array.from({ length: 600 }, (_, i) => String.fromCodePoint(0x4e00 + i))
    const rows = Array.from({ length: 6 }, (_, r) => many.slice(r * 100, r * 100 + 100).join(''))
    layer.draw(
      page,
      rows.map((value, r) => ({ text: value, x: 10, y: 10 + r * 30, width: 580, height: 12 })),
    )
    layer.finish()
    const shown = await pdfText(await pdf.save())
    for (const value of rows) expect(shown).toContain(value)
  })

  it('turns right-to-left words round without tearing marks off their letters', () => {
    expect(visualOrder('abc')).toEqual(['a', 'b', 'c'])
    expect(visualOrder('بَت')).toEqual(['ت', 'ب', '\u064e'])
  })
})

describe('page cuts and tables', () => {
  const lines = (count: number, height = 10) =>
    Array.from({ length: count }, (_, i) => ({ top: i * height, bottom: (i + 1) * height }))

  it('never cuts through a line, and covers every line once', () => {
    const pages = cutPages(lines(25), 95)
    expect(pages.map((page) => [page.top, page.bottom])).toEqual([
      [0, 90],
      [90, 180],
      [180, 250],
    ])
  })

  it('moves a heading to the next page with the text it belongs to', () => {
    const spans = lines(12).map((span, i) => ({ ...span, keepWithNext: i === 8 }))
    expect(cutPages(spans, 90)[1].top).toBe(80)
  })

  it('splits only what is taller than a page, and finishes when all lines are headings', () => {
    expect(
      cutPages(
        [
          { top: 0, bottom: 250 },
          { top: 250, bottom: 260 },
        ],
        100,
      ),
    ).toHaveLength(4)
    expect(
      cutPages(
        lines(30).map((span) => ({ ...span, keepWithNext: true })),
        100,
      ),
    ).toHaveLength(3)
    expect(cutPages([], 100)).toEqual([])
  })

  it('packs grey pages two pixels to a byte and refuses colour', () => {
    const grey = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 136, 136, 136, 255])
    expect(packGrey(grey, 3, 1)).toEqual(new Uint8Array([0x0f, 0x80]))
    expect(packGrey(new Uint8ClampedArray([255, 0, 0, 255]), 1, 1)).toBeNull()
  })
})
