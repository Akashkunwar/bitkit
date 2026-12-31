import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import {
  PDFDocument,
  PDFName,
  concatTransformationMatrix,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
  type PDFRef,
} from '@cantoo/pdf-lib'
import { ALL_ALLOWED, protectPdf } from '../lib/pdfLock'
import { embeddedImages, extractEmbeddedImages, toRgba, type RawImage } from '../lib/pdfExtract'
import { openPdfJs, PdfPasswordError } from '../lib/pdfJs'
import { pdfjs } from '../lib/pdfjsRuntime'

type Pixel = [number, number, number]

const RED: Pixel = [200, 30, 30]
const BLUE: Pixel = [20, 60, 220]

/** Registers a flat RGB picture. */
function addPicture(doc: PDFDocument, [r, g, b]: Pixel, width = 40, height = 20): PDFRef {
  const data = new Uint8Array(width * height * 3)
  for (let i = 0; i < data.length; i += 3) data.set([r, g, b], i)
  return doc.context.register(
    doc.context.flateStream(data, {
      Type: 'XObject',
      Subtype: 'Image',
      Width: width,
      Height: height,
      ColorSpace: 'DeviceRGB',
      BitsPerComponent: 8,
    }),
  )
}

function addPage(doc: PDFDocument, ...pictures: PDFRef[]): void {
  const page = doc.addPage([300, 300])
  pictures.forEach((ref, i) => {
    page.pushOperators(
      pushGraphicsState(),
      concatTransformationMatrix(80, 0, 0, 40, 20, 20 + i * 60),
      drawObject(page.node.newXObject('Im', ref)),
      popGraphicsState(),
    )
  })
}

async function pictures(bytes: Uint8Array): Promise<(RawImage | null)[]> {
  const doc = await openPdfJs(pdfjs, bytes)
  try {
    const found: (RawImage | null)[] = []
    for await (const image of embeddedImages(doc)) found.push(image)
    return found
  } finally {
    await doc.loadingTask.destroy()
  }
}

const firstPixel = (image: RawImage | null) => (image ? [...toRgba(image).slice(0, 3)] : null)

beforeAll(() => {
  const require = createRequire(import.meta.url)
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
    require.resolve('pdfjs-dist/legacy/build/pdf.worker.min.mjs'),
  ).href
})

describe('embeddedImages', () => {
  it('finishes when a logo repeats on two pages, and returns it once', async () => {
    const doc = await PDFDocument.create()
    const logo = addPicture(doc, RED)
    addPage(doc, logo)
    addPage(doc, logo)
    const found = await pictures(await doc.save())
    expect(found.map(firstPixel)).toEqual([RED])
  })

  it('still finds a picture that comes after a repeated logo', async () => {
    const doc = await PDFDocument.create()
    const logo = addPicture(doc, RED)
    const photo = addPicture(doc, BLUE)
    addPage(doc, logo)
    addPage(doc, logo)
    addPage(doc, logo, photo)
    addPage(doc, logo)
    const found = await pictures(await doc.save())
    expect(found.map(firstPixel)).toEqual([RED, BLUE])
  })

  it('finishes when the repeated picture is large enough for pdf.js to copy between pages', async () => {
    const doc = await PDFDocument.create()
    const scan = addPicture(doc, BLUE, 600, 500)
    addPage(doc, scan)
    addPage(doc, scan)
    addPage(doc, scan)
    const found = await pictures(await doc.save())
    expect(found.map((image) => [image?.width, image?.height])).toEqual([[600, 500]])
  })

  it('returns two different pictures on one page', async () => {
    const doc = await PDFDocument.create()
    addPage(doc, addPicture(doc, RED), addPicture(doc, BLUE))
    const found = await pictures(await doc.save())
    expect(found.map(firstPixel)).toEqual([RED, BLUE])
  })

  it('finds small pictures written straight into the page', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([300, 300])
    const picture = 'BI /W 2 /H 1 /CS /RGB /BPC 8 /F /AHx ID FF000000FF00> EI'
    const content = doc.context.flateStream(`q 80 0 0 40 20 20 cm ${picture} Q q 80 0 0 40 20 90 cm ${picture} Q`)
    page.node.set(PDFName.of('Contents'), doc.context.register(content))
    const found = await pictures(await doc.save())
    expect(found).toHaveLength(1)
    expect([...toRgba(found[0]!)]).toEqual([255, 0, 0, 255, 0, 255, 0, 255])
  })

  it('finds a picture that only fills a shape, once however often it is used', async () => {
    const doc = await PDFDocument.create()
    const tile = doc.context.stream('q 40 0 0 20 0 0 cm /Im Do Q', {
      Type: 'Pattern',
      PatternType: 1,
      PaintType: 1,
      TilingType: 1,
      BBox: [0, 0, 40, 20],
      XStep: 40,
      YStep: 20,
      Resources: { XObject: { Im: addPicture(doc, RED) } },
    })
    const pattern = doc.context.register(tile)
    for (let i = 0; i < 2; i += 1) {
      const page = doc.addPage([300, 300])
      page.node.set(PDFName.of('Resources'), doc.context.obj({ Pattern: { P1: pattern } }))
      const content = doc.context.flateStream('/Pattern cs /P1 scn 20 20 200 200 re f /P1 scn 30 230 50 50 re f')
      page.node.set(PDFName.of('Contents'), doc.context.register(content))
    }
    const found = await pictures(await doc.save())
    expect(found.map(firstPixel)).toEqual([RED])
  })

  it('returns nothing for a PDF without pictures', async () => {
    const doc = await PDFDocument.create()
    addPage(doc)
    expect(await pictures(await doc.save())).toEqual([])
  })
})

describe('toRgba', () => {
  it('unpacks one-bit scans whose rows end part way through a byte', () => {
    const image = { width: 10, height: 2, kind: pdfjs.ImageKind.GRAYSCALE_1BPP, data: new Uint8Array(4) }
    image.data.set([0b10000000, 0b01000000, 0b00000001, 0b10000000])
    const rgba = toRgba(image)
    const white = Array.from({ length: 20 }, (_, i) => i).filter((i) => rgba[i * 4] === 255)
    expect(white).toEqual([0, 9, 17, 18])
    expect(rgba[3]).toBe(255)
  })

  it('refuses a layout it does not know', () => {
    expect(() => toRgba({ width: 1, height: 1, kind: 99, data: new Uint8Array(4) })).toThrow(/pixel layout/)
  })
})

describe('extractEmbeddedImages', () => {
  // jsdom has no canvas, so stand in for the PNG encoder only.
  beforeEach(() => {
    vi.stubGlobal(
      'ImageData',
      class {
        constructor(
          readonly data: Uint8ClampedArray,
          readonly width: number,
          readonly height: number,
        ) {}
      },
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ putImageData: () => {} } as never)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['png'])))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  async function logoOnTwoPages(): Promise<Uint8Array> {
    const doc = await PDFDocument.create()
    const logo = addPicture(doc, RED)
    addPage(doc, logo)
    addPage(doc, logo)
    return doc.save()
  }

  it('saves the picture and reports each page', async () => {
    const onProgress = vi.fn()
    const result = await extractEmbeddedImages(await logoOnTwoPages(), { onProgress })
    expect(result.files.map((file) => file.name)).toEqual(['image-1.png'])
    expect(result.incomplete).toBe(false)
    expect(onProgress.mock.calls).toEqual([
      [1, 2],
      [2, 2],
    ])
  })

  it('opens a locked PDF with the password already given', async () => {
    const locked = await protectPdf(await logoOnTwoPages(), {
      userPassword: 'test-open',
      ownerPassword: 'test-owner',
      permissions: ALL_ALLOWED,
    } as Parameters<typeof protectPdf>[1])
    await expect(extractEmbeddedImages(locked)).rejects.toBeInstanceOf(PdfPasswordError)
    const result = await extractEmbeddedImages(locked, { password: 'test-open' })
    expect(result.files).toHaveLength(1)
  })

  it('keeps the good pictures and says so when another cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const doc = await PDFDocument.create()
    const broken = doc.context.register(
      doc.context.stream(new Uint8Array([1, 2, 3]), {
        Type: 'XObject',
        Subtype: 'Image',
        Width: 40,
        Height: 20,
        ColorSpace: 'DeviceRGB',
        BitsPerComponent: 8,
        Filter: 'DCTDecode',
      }),
    )
    addPage(doc, broken, addPicture(doc, BLUE))
    addPage(doc, broken)
    const result = await extractEmbeddedImages(await doc.save())
    expect(result.files).toHaveLength(1)
    expect(result.incomplete).toBe(true)
  })

  it('stops when cancelled', async () => {
    const control = new AbortController()
    const work = extractEmbeddedImages(await logoOnTwoPages(), {
      signal: control.signal,
      onProgress: () => control.abort(),
    })
    await expect(work).rejects.toMatchObject({ name: 'AbortError' })
  })
})
