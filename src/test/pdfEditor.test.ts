import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFString,
  StandardFonts,
  decodePDFRawStream,
  degrees,
  type PDFPage,
  type PDFRef,
} from '@cantoo/pdf-lib'
import {
  exportPdf,
  pagesUntouched,
  readableCopies,
  turnAnnotation,
  type Annotation,
  type PagePicture,
  type PageState,
  type RedactAnnotation,
} from '../lib/pdfEdit'
import { flattenPage, paintAnnotations } from '../lib/pdfRedact'
import { padPoint } from '../lib/signaturePad'

// The page below is a stand-in, not a real pdf.js page.
vi.mock('../lib/pdfPageCheck', () => ({ assertPageDrawn: vi.fn(async () => undefined) }))

const TINY_PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='),
  (char) => char.charCodeAt(0),
)

const box = (extra: Partial<RedactAnnotation> = {}): RedactAnnotation => ({
  id: 'r',
  kind: 'redact',
  x: 50,
  y: 40,
  w: 200,
  h: 40,
  color: '#111111',
  opacity: 1,
  ...extra,
})

const state = (
  sourceIndex: number,
  annotations: Annotation[] = [],
  rotation: PageState['rotation'] = 0,
): PageState => ({
  id: `p${Math.random()}`,
  sourceIndex,
  rotation,
  annotations,
})

const picture = async (): Promise<PagePicture> => ({ bytes: TINY_PNG, type: 'png', width: 842, height: 595 })

async function sample(count = 2, prepare?: (doc: PDFDocument, pages: PDFPage[]) => void): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const pages = Array.from({ length: count }, (_, i) => {
    const page = doc.addPage([595, 842])
    page.drawText(`SECRET${i + 1}`, { x: 60, y: 780, size: 20, font })
    return page
  })
  prepare?.(doc, pages)
  return doc.save()
}

/** Every string and stream in the file, unpacked: what someone digging through it could read. */
async function everythingIn(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes)
  const parts: string[] = []
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    parts.push(object instanceof PDFRawStream ? object.dict.toString() : object.toString())
    if (!(object instanceof PDFRawStream)) continue
    try {
      parts.push(new TextDecoder('latin1').decode(decodePDFRawStream(object).decode()))
    } catch {
      /* a picture */
    }
  }
  // Drawn text is written as hex.
  return parts
    .join('\n')
    .replace(/<([0-9A-Fa-f]{2,})>/g, (_, hex: string) =>
      hex.replace(/../g, (pair) => String.fromCharCode(parseInt(pair, 16))),
    )
}

const contentOf = async (bytes: Uint8Array, index: number): Promise<string> => {
  const one = await PDFDocument.create()
  const [page] = await one.copyPages(await PDFDocument.load(bytes), [index])
  one.addPage(page)
  return everythingIn(await one.save())
}

afterEach(() => vi.restoreAllMocks())

describe('PDF editor: redaction', () => {
  it('never saves the text of a page that has a redact box', async () => {
    const source = await sample(2)
    await expect(exportPdf(source, [state(0, [box()]), state(1)])).rejects.toThrow(/picture/)

    const out = await exportPdf(source, [state(0, [box()]), state(1)], picture)
    const all = await everythingIn(out)
    expect(all).not.toContain('SECRET1')
    expect(all).toContain('SECRET2')
  })

  it('gives the page the shape it was shown in', async () => {
    const out = await exportPdf(await sample(1), [state(0, [box()], 90)], picture)
    const page = (await PDFDocument.load(out)).getPage(0)
    expect([page.getWidth(), page.getHeight(), page.getRotation().angle]).toEqual([842, 595, 0])
  })

  it('flattens the copy that was marked, not the first page with the same source', async () => {
    const plain = state(0)
    const marked = state(0, [box()])
    const flatten = vi.fn(picture)
    const out = await exportPdf(await sample(1), [plain, marked], flatten)
    expect(flatten.mock.calls).toEqual([[marked]])
    expect(await contentOf(out, 0)).toContain('SECRET1')
    expect(await contentOf(out, 1)).not.toContain('SECRET1')
    expect(readableCopies([plain, marked, state(1)])).toEqual([1])
    expect(readableCopies([marked, marked])).toEqual([])
  })

  it('renders with the visitor’s rotation and puts the box on the words', async () => {
    const calls: unknown[][] = []
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, key: string) => target[key] ?? ((...args: unknown[]) => calls.push([key, ...args])),
    })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (done) {
      done({ arrayBuffer: async () => TINY_PNG.slice().buffer } as Blob)
    })
    const rotations: number[] = []
    const page = {
      rotate: 90,
      getViewport: ({ scale, rotation }: { scale: number; rotation: number }) => {
        rotations.push(rotation)
        const [w, h] = rotation % 180 ? [842, 595] : [595, 842]
        return { width: w * scale, height: h * scale }
      },
      render: () => {
        calls.push(['render'])
        return { promise: Promise.resolve() }
      },
    }
    const doc = { getPage: async () => page } as never
    const marked = state(0, [box({ x: 700, y: 50, w: 36, h: 72 })], 180)
    const result = await flattenPage(doc, marked)
    expect([result.width, result.height]).toEqual([842, 595])
    expect(new Set(rotations)).toEqual(new Set([270]))
    const at = calls.findIndex(([name]) => name === 'render')
    const [, left, top, width, height] = calls.slice(at).find(([name]) => name === 'fillRect') as number[]
    const scale = 200 / 72
    expect(left / scale).toBeCloseTo(700, 0)
    expect(top / scale).toBeCloseTo(50, 0)
    expect(width / scale).toBeGreaterThanOrEqual(36)
    expect(height / scale).toBeGreaterThanOrEqual(72)
  })

  it('burns in the other marks in the order they were drawn', () => {
    const painted: string[] = []
    const ctx = {
      save() {},
      restore() {},
      translate() {},
      rotate() {},
      fillRect: () => painted.push('box'),
      fillText: (text: string) => painted.push(text),
      drawImage: () => painted.push('image'),
    } as unknown as CanvasRenderingContext2D
    const text = (value: string): Annotation => ({
      id: value,
      kind: 'text',
      x: 0,
      y: 0,
      text: value,
      size: 10,
      color: '#000000',
    })
    paintAnnotations(ctx, [text('under'), box(), text('label')], 1, new Map())
    expect(painted).toEqual(['under', 'box', 'label'])
    const sign: Annotation = { id: 's', kind: 'image', x: 0, y: 0, w: 1, h: 1, dataUrl: 'data:gone' }
    expect(() => paintAnnotations(ctx, [sign], 1, new Map())).toThrow(/signature/i)
  })
})

describe('PDF editor: pages that were removed or redacted', () => {
  const link = (target: (pages: PDFPage[]) => PDFRef) => (doc: PDFDocument, pages: PDFPage[]) => {
    const note = doc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [0, 0, 50, 50],
      A: { S: 'GoTo', D: [target(pages), 'Fit'] },
    })
    pages[1].node.addAnnot(doc.context.register(note))
  }

  it('does not hide a linked page inside the file', async () => {
    const source = await sample(
      2,
      link((pages) => pages[0].ref),
    )
    expect(await everythingIn(await exportPdf(source, [state(0, [box()]), state(1)], picture))).not.toContain('SECRET1')
    expect(await everythingIn(await exportPdf(source, [state(1)]))).not.toContain('SECRET1')
  })

  it('does not hide form answers from another page inside the file', async () => {
    const source = await sample(2, (doc, pages) => {
      const form = doc.getForm()
      for (const [i, value] of ['HIDDEN-ID', 'Pune'].entries()) {
        const field = form.createTextField(`top.page${i}.answer`)
        field.setText(value)
        field.addToPage(pages[i])
      }
    })
    const out = await exportPdf(source, [state(0, [box()]), state(1)], picture)
    const all = await everythingIn(out)
    expect(all).not.toContain('HIDDEN-ID')
    expect(all).toContain('Pune')
  })

  it('drops a shared picture that only the removed page showed, and keeps the ones in use', async () => {
    const source = await sample(2, (doc, pages) => {
      const image = (label: string) =>
        doc.context.register(
          doc.context.stream('x', { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, Label: label }),
        )
      const resources = doc.context.obj({ XObject: { Scan1: image('ScanOne'), Scan2: image('ScanTwo') } })
      const ref = doc.context.register(resources)
      pages.forEach((page, i) => {
        page.node.set(PDFName.of('Resources'), ref)
        page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream(`q /Scan${i + 1} Do Q`)))
      })
    })
    const all = await everythingIn(await exportPdf(source, [state(1)]))
    expect(all).toContain('ScanTwo')
    expect(all).not.toContain('ScanOne')
  })

  it('looks inside drawings that list the pictures of every page', async () => {
    const source = await sample(2, (doc, pages) => {
      const image = (label: string) =>
        doc.context.register(
          doc.context.stream('x', { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, Label: label }),
        )
      const xObjects = doc.context.obj({ Scan1: image('ScanOne'), Scan2: image('ScanTwo') })
      const ref = doc.context.register(doc.context.obj({ XObject: xObjects }))
      const drawing = { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 9, 9], Resources: ref }
      xObjects.set(PDFName.of('Both'), doc.context.register(doc.context.stream('q /Scan2 Do Q', drawing)))
      pages.forEach((page, i) => {
        page.node.set(PDFName.of('Resources'), ref)
        page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream(i ? '/Both Do' : '/Scan1 Do')))
      })
    })
    const all = await everythingIn(await exportPdf(source, [state(0, [box()]), state(1)], picture))
    expect(all).toContain('ScanTwo')
    expect(all).not.toContain('ScanOne')
  })

  it('drops the word lists and comments of a removed page', async () => {
    const source = await sample(2, (doc, pages) => {
      const words = (value: string) => ({ ActualText: PDFString.of(value) })
      const shared = doc.context.obj({ Properties: { MC0: words('WORDS-ONE'), MC1: words('WORDS-TWO') } })
      const ref = doc.context.register(shared)
      const note = (page: PDFPage, value: string, extra = {}) => {
        const entry = { Type: 'Annot', Subtype: 'Text', Rect: [0, 0, 9, 9], P: page.ref, Contents: PDFString.of(value) }
        const made = doc.context.register(doc.context.obj({ ...entry, ...extra }))
        page.node.set(PDFName.of('Annots'), doc.context.obj([made]))
        return made
      }
      const asked = note(pages[0], 'COMMENT-ONE')
      note(pages[1], 'COMMENT-TWO', { IRT: asked })
      pages.forEach((page, i) => {
        page.node.set(PDFName.of('Resources'), ref)
        page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream(`/Span /MC${i} BDC EMC`)))
      })
    })
    const all = await everythingIn(await exportPdf(source, [state(1)]))
    expect(all).toContain('WORDS-TWO')
    expect(all).toContain('COMMENT-TWO')
    expect(all).not.toMatch(/WORDS-ONE|COMMENT-ONE/)
  })

  it('leaves a file alone when every page is kept', async () => {
    const source = await sample(
      2,
      link((pages) => pages[0].ref),
    )
    const out = await PDFDocument.load(await exportPdf(source, [state(0), state(1)]))
    expect(out.getPageCount()).toBe(2)
    expect(out.getPage(1).node.Annots()?.size()).toBe(1)
  })
})

describe('PDF editor: marks', () => {
  it('keeps a mark on the one copy it was drawn on', async () => {
    const note: Annotation = { id: 't', kind: 'text', x: 10, y: 10, text: 'ONLYCOPY', size: 12, color: '#000000' }
    const out = await exportPdf(await sample(1), [state(0), state(0, [note])])
    expect(await contentOf(out, 0)).not.toContain('ONLYCOPY')
    expect(await contentOf(out, 1)).toContain('ONLYCOPY')
  })

  it('turns marks with the page and brings them back after four turns', () => {
    const marks: Annotation[] = [
      box(),
      {
        id: 'p',
        kind: 'pen',
        points: [
          { x: 1, y: 2 },
          { x: 30, y: 40 },
        ],
        color: '#000000',
        width: 2,
      },
      { id: 't', kind: 'text', x: 60, y: 700, text: 'Hi', size: 12, color: '#000000' },
    ]
    expect(turnAnnotation(marks[0], 842)).toMatchObject({ x: 762, y: 50, w: 40, h: 200 })
    expect(turnAnnotation(marks[2], 842)).toMatchObject({ x: 142, y: 60, turn: 90 })
    for (const mark of marks) {
      const back = [842, 595, 842, 595].reduce(turnAnnotation, mark)
      expect(back).toEqual(mark.kind === 'text' ? { ...mark, turn: 0 } : mark)
    }
  })

  it('saves turned text along the same line of the page', async () => {
    const note: Annotation = { id: 't', kind: 'text', x: 60, y: 700, text: 'Hi', size: 12, color: '#000000' }
    const matrix = async (page: PageState) => {
      const content = await everythingIn(await exportPdf(await sample(1), [page]))
      return content
        .match(/([-\d.e ]+) Tm\s+Hi/)?.[1]
        .trim()
        .split(' ')
        .map((n) => Number(Number(n).toFixed(3)) + 0)
    }
    const upright = await matrix(state(0, [note]))
    expect(upright).toEqual([1, 0, 0, 1, 60, 130])
    expect(await matrix(state(0, [turnAnnotation(note, 842)], 90))).toEqual(upright)
  })

  it('knows when nothing was changed', () => {
    expect(pagesUntouched([state(0), state(1)], 2)).toBe(true)
    expect(pagesUntouched([state(1), state(0)], 2)).toBe(false)
    expect(pagesUntouched([state(0)], 2)).toBe(false)
    expect(pagesUntouched([state(0, [], 90), state(1)], 2)).toBe(false)
    expect(pagesUntouched([state(0, [box()]), state(1)], 2)).toBe(false)
  })

  it('copes with pages that already carry a rotation', async () => {
    const source = await sample(1, (_, [page]) => page.setRotation(degrees(270)))
    const out = await PDFDocument.load(await exportPdf(source, [state(0, [], 180)]))
    expect(out.getPage(0).getRotation().angle).toBe(90)
  })
})

describe('signature pad', () => {
  const frame = { left: 1000, top: 500, borderLeft: 1, borderTop: 1, shownWidth: 220, shownHeight: 140 }

  it('puts ink under the pointer whatever size the pad is shown at', () => {
    for (const canvas of [
      { width: 360, height: 140 },
      { width: 660, height: 420 },
    ]) {
      for (const part of [0, 0.5, 1]) {
        const p = padPoint({ clientX: 1001 + 220 * part, clientY: 501 + 140 * part }, frame, canvas)
        expect(p.x).toBeCloseTo(canvas.width * part)
        expect(p.y).toBeCloseTo(canvas.height * part)
      }
    }
  })

  it('does not divide by zero while the pad is hidden', () => {
    expect(padPoint({ clientX: 5, clientY: 5 }, { ...frame, shownWidth: 0 }, { width: 10, height: 10 })).toEqual({
      x: 0,
      y: 0,
    })
  })
})
