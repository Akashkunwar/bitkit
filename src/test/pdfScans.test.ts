import { Blob as NodeBlob } from 'node:buffer'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { PDFDocument, PDFName, PDFRawStream } from '@cantoo/pdf-lib'
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { pdfjsAssets } from '../../scripts/pdfjs-assets'
import { PDF_ASSET_FOLDERS, pdfAssetDir } from '../lib/pdfAssets'
import { destroyPdfJs, openPdfJs } from '../lib/pdfJs'
import { pdfjs } from '../lib/pdfjsRuntime'
import { assertPageDrawn, findPageProblem, isPageDrawError, pageProblemMessage } from '../lib/pdfPageCheck'
import { shrinkPdf } from '../lib/pdfShrink'

/**
 * Scans stored as JPEG 2000, JBIG2 or fax pictures came out as blank white
 * pages, and PDF shrink saved the blank pages as a success (TECH-005).
 */

const decode = (text: string) => Uint8Array.from(atob(text), (ch) => ch.charCodeAt(0))

const JPX = decode(
  'AAAADGpQICANCocKAAAAFGZ0eXBqcDIgAAAAAGpwMiAAAAAtanAyaAAAABZpaGRyAAAAEAAAABAAAwcHAAAAAAAPY29scgEAAAAA' +
    'ABAAAAHCanAyY/9P/1EALwAAAAAAEAAAABAAAAAAAAAAAAAAABAAAAAQAAAAAAAAAAAAAwcBAQcBAQcBAf9SAAwAAAABAAQEBAAB' +
    '/1wAEEBASEhQSEhQSEhQSEhQ/2QAJQABQ3JlYXRlZCBieSBPcGVuSlBFRyB2ZXJzaW9uIDIuNS40/5AACgAAAAABPgAB/5PH1AQG' +
    '78+0CAbPw+cCAs/ACn4AUfgBAASPBIsFf8HzgoPnBQPnBAW/Bd8Bf8/ACn4AUfgBAAclByUC58faCx9oLB9QGAeeMXN/B3JazYcG' +
    '3u/B84SD5wkB8gQE8INnBMVXgQRsT3/H2gsfaCwfUCADG4zsFwD5CLonBC7jicfaEx9oVB9QOBcR1MKqLWkHkwxnHv8ffubdJX8W' +
    'Ak4myPF/wfOGg+cNAfIEF74C6j1BDxbnTr53FrBsj8faEx9oVB9QOBe91sKpzgN9Hw8XJv8hVp3SDY8WrlAwSed/x9oTH2hEH1Ag' +
    'IW0BtNIqGNI/AMrRHfuW4VUk3VNPwfOHg+cPAfIDJCHSBpwhySQgydLcOugkLE3H2hEfaDwfUCAiGQO00nZU8wN62R39qcUkK2N/' +
    '/9k=',
)
const JBIG2 = decode(
  'AAAAADAAAQAAABMAAAIAAAACAAAAAAAAAAAAAAAAAAAAASYAAQAAAZsAAAIAAAACAAAAAAAAAAAAAAH/////////8pYZAM//////' +
    '//////////////52shn52Fhp87LAVedlAG/BA+CB8ED4QfBA+EHwg+EHwg+EH0+EHwg+n0+EH0+nwg+n0+n0+n0+n0+n0+n0+n0+' +
    'n/p9Pp/6fT6f+n/p9P/T/0/9P/T/0//6f+n//T//p//0///0////p//////6f///////////////a//////2v///tf//tf/2v/7X' +
    '/9r/a//tf7X+1/tf7X+12v9r/a7Xa/2u12v9rtdrtdrtdrtdrtdrtdrtdrhhdrtcMLtdrhhcMLtcMLhhcMLhhcMLgwXDC4MFwYLg' +
    'wXOywFXnYWGnztZDPx/////////////////////////5KTMIwjCNxyOIxl15XdJAjCQIwl/9AgTC8UugRT/6XbKyKXQQX4OPYLj/' +
    '8FBAinRHQfBFOCCC//6WbWyo/v9L2Vag0v+IiIiIiI/////////////////////////////////////////////x//////////gA' +
    'gAg=',
)
const FAX = decode(
  '//////////KWGQDP///////////////////+drIZ+dhYafOywFXnZQBvwQPggfBA+EHwQPhB8IPhB8IPhB9PhB8IPp9PhB9Pp8IP' +
    'p9Pp9Pp9Pp9Pp9Pp9Pp9Pp/6fT6f+n0+n/p/6fT/0/9P/T/0/9P/+n/p//0//6f/9P//9P///6f/////+n///////////////2v/' +
    '////9r///7X//7X/9r/+1//a/2v/7X+1/tf7X+1/tdr/a/2u12v9rtdr/a7Xa7Xa7Xa7Xa7Xa7Xa7Xa4YXa7XDC7Xa4YXDC7XDC4' +
    'YXDC4YXDC4MFwwuDBcGC4MFzssBV52Fhp87WQz8f////////////////////////+SkzCMIwjccjiMZdeV3SQIwkCMJf/QIEwvFL' +
    'oEU/+l2ysil0EF+Dj2C4//BQQIp0R0HwRTgggv/+lm1sqP7/S9lWoNL/iIiIiIiP////////////////////////////////////' +
    '////////8f/////////4AIAI',
)
const JPEG = decode(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYn' +
    'KSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgo' +
    'KCgoKCgoKCj/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUF' +
    'BAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVW' +
    'V1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi' +
    '4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAEC' +
    'AxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVm' +
    'Z2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq' +
    '8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDyytSiijPs+/tj2f7vk5L9b3vbyXY+/wAgyD+x/afvOfnt0ta1/N9z/9k=',
)

type Picture = { dict: Record<string, unknown>; data: Uint8Array }

const bits = { Width: 512, Height: 512, BitsPerComponent: 1 }
const faxParms = { K: -1, Columns: 512, Rows: 512 }
const jpx: Picture = { dict: { Width: 16, Height: 16, Filter: 'JPXDecode' }, data: JPX }
const jbig2: Picture = { dict: { ...bits, ColorSpace: 'DeviceGray', Filter: 'JBIG2Decode' }, data: JBIG2 }
const jbig2Stencil: Picture = { dict: { ...bits, ImageMask: true, Filter: 'JBIG2Decode' }, data: JBIG2 }
const fax: Picture = {
  dict: { ...bits, ColorSpace: 'DeviceGray', Filter: 'CCITTFaxDecode', DecodeParms: faxParms },
  data: FAX,
}
const faxStencil: Picture = {
  dict: { ...bits, ImageMask: true, Filter: 'CCITTFaxDecode', DecodeParms: faxParms },
  data: FAX,
}
const jpeg: Picture = {
  dict: { Width: 16, Height: 16, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' },
  data: JPEG,
}
const damaged: Picture = { dict: jpx.dict, data: JPX.map((byte, i) => (i < 85 ? byte : (i * 37) & 255)) }

/** A PDF with one page per picture, each picture filling its page as a scan does. */
async function scanPdf(pictures: Picture[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (const { dict, data } of pictures) {
    const page = doc.addPage([200, 200])
    const image = PDFRawStream.of(doc.context.obj({ Type: 'XObject', Subtype: 'Image', ...dict } as never), data)
    const name = page.node.newXObject('Im', doc.context.register(image))
    const content = doc.context.stream(`q 200 0 0 200 0 0 cm ${name} Do Q`)
    page.node.set(PDFName.of('Contents'), doc.context.register(content))
  }
  return doc.save({ useObjectStreams: false })
}

const root = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))

/** Answers for the site: the pdf.js files come from the package, as the dev server serves them. */
function serve(answer: (file: string) => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown) => {
      const url = String(input)
      const at = url.indexOf('pdfjs-dist/')
      if (at === -1) throw new Error(`Unexpected request: ${url}`)
      return answer(path.join(root, url.slice(at + 'pdfjs-dist/'.length)))
    }),
  )
}
/** Newer Node answers with jsdom's Blob, which cannot be read back as bytes the way a browser's can. */
function found(file: string): Response {
  const bytes = readFileSync(file)
  return Object.assign(new Response(bytes), { blob: async () => new NodeBlob([bytes]) as unknown as Blob })
}
const online = () => serve((file) => (existsSync(file) ? found(file) : new Response('', { status: 404 })))

const opened: PDFDocumentProxy[] = []
async function open(pictures: Picture[]): Promise<PDFDocumentProxy> {
  const doc = await openPdfJs(pdfjs, await scanPdf(pictures))
  opened.push(doc)
  // jsdom clones into another realm's Uint8Array, which pdf-lib does not accept.
  const getData = doc.getData.bind(doc)
  doc.getData = async () => new Uint8Array(await getData())
  return doc
}

/** jsdom cannot paint, so this does what painting does before that: reads the page and waits for its pictures. */
async function draw(page: PDFPageProxy): Promise<void> {
  const { fnArray, argsArray } = await page.getOperatorList()
  const needed = fnArray.flatMap((fn, i) => (fn === pdfjs.OPS.dependency ? (argsArray[i] as string[]) : []))
  await Promise.all(
    needed.map((id) => {
      const store = id.startsWith('g_') ? page.commonObjs : page.objs
      return new Promise((resolve) => store.get(id, resolve))
    }),
  )
}

async function problemOn(pictures: Picture[]) {
  const doc = await open(pictures)
  const page = await doc.getPage(1)
  await draw(page)
  return findPageProblem(doc, page)
}

beforeAll(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
})

/**
 * In a browser every document has a worker, and so decoders, of its own. In
 * Node they all share one, so a decoder fetched by one test would still be
 * there in the next. A new address makes Node load the worker afresh.
 */
const loadWorker = Object.getOwnPropertyDescriptor(pdfjs.PDFWorker, '_setupFakeWorkerGlobal')!
let workers = 0
function freshWorker() {
  workers += 1
  pdfjs.GlobalWorkerOptions.workerSrc = `${pathToFileURL(path.join(root, 'legacy/build/pdf.worker.min.mjs')).href}?test=${workers}`
  delete (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker
  Object.defineProperty(pdfjs.PDFWorker, '_setupFakeWorkerGlobal', loadWorker)
}

beforeEach(() => {
  online()
  freshWorker()
})

afterEach(async () => {
  for (const doc of opened.splice(0)) {
    await destroyPdfJs(doc)
    await doc.loadingTask.destroy()
  }
  vi.unstubAllGlobals()
})

describe('scanned PDF pages', () => {
  const scans: [string, Picture][] = [
    ['JPEG 2000', jpx],
    ['JBIG2', jbig2],
    ['JBIG2 stencil', jbig2Stencil],
    ['fax', fax],
    ['fax stencil', faxStencil],
    ['JPEG', jpeg],
  ]

  it.each(scans)('decodes a %s scan', async (_name, picture) => {
    expect(await problemOn([picture])).toBeNull()
  })

  it.each(scans.slice(0, 5))('notices a %s scan it has no decoder for', async (_name, picture) => {
    serve(() => new Response('', { status: 404 }))
    expect(await problemOn([picture])).toBe('offline')
  })

  it('is not fooled by a host that answers a missing file with its home page', async () => {
    serve(() => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }))
    expect(await problemOn([jpx])).toBe('offline')
  })

  it('tells a damaged picture from a missing decoder', async () => {
    expect(await problemOn([damaged])).toBe('unreadable')
  })

  it('blames only the page the damaged picture is on', async () => {
    const doc = await open([jpx, damaged])
    const pages = [await doc.getPage(1), await doc.getPage(2)]
    for (const page of pages) await draw(page)
    await expect(assertPageDrawn(doc, pages[0])).resolves.toBeUndefined()
    await expect(assertPageDrawn(doc, pages[1])).rejects.toMatchObject({ problem: 'unreadable', pages: [2] })
  })

  it('explains itself in both languages', () => {
    for (const problem of ['offline', 'unreadable'] as const) {
      const en = pageProblemMessage(problem, [4], 'en')
      const hi = pageProblemMessage(problem, [4], 'hi')
      expect(hi).toMatch(/[\u0900-\u097f]/)
      expect(en).not.toBe(hi)
    }
    expect(pageProblemMessage('unreadable', [4, 7], 'en')).toContain('4, 7')
  })
})

describe('PDF shrink with a page it cannot read', () => {
  /** Every page encodes to the same small JPEG. */
  async function shrink(pictures: Picture[]) {
    const context = { fillRect: () => undefined, fillStyle: '' }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) =>
      done({ arrayBuffer: async () => JPEG.slice().buffer } as Blob),
    )
    const doc = await open(pictures)
    const getPage = doc.getPage.bind(doc)
    vi.spyOn(doc, 'getPage').mockImplementation(async (n) => {
      const page = await getPage(n)
      page.render = (() => ({ promise: draw(page) })) as never
      return page
    })
    return shrinkPdf(doc, { preset: 'screen' })
  }

  it('saves nothing when no page could be read', async () => {
    const error = await shrink([damaged]).catch((err: unknown) => err)
    expect(isPageDrawError(error)).toBe(true)
  })

  it('saves nothing when the decoder did not download', async () => {
    serve(() => new Response('', { status: 404 }))
    await expect(shrink([jpeg, jpx])).rejects.toMatchObject({ problem: 'offline', pages: [2] })
  })

  it('keeps an unreadable page as it was, in its place, and says which one', async () => {
    const result = await shrink([jpx, damaged, jpeg])
    expect(result.keptPages).toEqual([2])
    const saved = await PDFDocument.load(result.bytes)
    const filters = saved.getPages().map((page) => {
      const images = page.node.Resources()!.lookup(PDFName.of('XObject')) as unknown as {
        values(): never[]
      }
      const image = saved.context.lookup(images.values()[0]) as PDFRawStream
      return image.dict.get(PDFName.of('Filter'))!.toString()
    })
    expect(filters).toEqual(['/DCTDecode', '/JPXDecode', '/DCTDecode'])
  })
})

describe('the published site', () => {
  it('carries every file pdf.js may ask for, at the address the app asks', () => {
    const files = new Map<string, Uint8Array>()
    const plugin = pdfjsAssets()
    const emitFile = (file: { fileName: string; source: Uint8Array }) => files.set(file.fileName, file.source)
    ;(plugin.generateBundle as unknown as (this: unknown) => void).call({ emitFile })
    const dir = pdfAssetDir(pdfjs.version)
    const has = (folder: keyof typeof PDF_ASSET_FOLDERS, name: string) =>
      expect(files.get(`${dir}${PDF_ASSET_FOLDERS[folder]}${name}`)?.length, name).toBeGreaterThan(0)
    has('wasmUrl', 'openjpeg.wasm')
    has('wasmUrl', 'jbig2.wasm')
    has('cMapUrl', 'UniGB-UCS2-H.bcmap')
    has('standardFontDataUrl', 'LiberationSans-Regular.ttf')
    expect([...files.keys()].some((name) => name.includes('quickjs'))).toBe(false)
  })

  it('is built with that plugin', () => {
    const config = readFileSync(path.resolve(__dirname, '../../vite.config.ts'), 'utf8')
    expect(config).toMatch(/plugins:[\s\S]*pdfjsAssets\(\)/)
  })
})
