/**
 * The one place pdf.js is loaded, its worker configured, and the files it
 * needs at run time supplied.
 *
 * This is the "legacy" build on purpose. pdf.js 6's modern build calls very
 * new built-ins (Map.prototype.getOrInsertComputed, among others) and fails
 * to render a single page in current Safari, Firefox ESR, and Chromium a few
 * releases old. The legacy build ships the polyfills for exactly those, at a
 * small size cost, for a tool people open expecting it to just work.
 *
 * Import `pdfjs` from here instead of 'pdfjs-dist' so the worker and the
 * decoder files are always set before the first document opens.
 */
import * as lib from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { PDF_ASSET_FOLDERS, pdfAssetDir, type PdfAssetKind } from './pdfAssets'
import { trackMissingFiles } from './pdfJs'

lib.GlobalWorkerOptions.workerSrc = workerUrl

const ROOT = import.meta.env.DEV
  ? '/node_modules/pdfjs-dist/'
  : `${import.meta.env.BASE_URL}${pdfAssetDir(lib.version)}`

// The worker resolves addresses against itself, so these have to be absolute.
const folderUrl = (kind: PdfAssetKind) => new URL(ROOT + PDF_ASSET_FOLDERS[kind], document.baseURI).href

const FILES = {
  cMapUrl: folderUrl('cMapUrl'),
  standardFontDataUrl: folderUrl('standardFontDataUrl'),
  wasmUrl: folderUrl('wasmUrl'),
}

const WASM_MAGIC = [0x00, 0x61, 0x73, 0x6d]

/** One of the files that come with pdf.js, also for tools that need its fonts themselves. */
export async function readFile(kind: PdfAssetKind, filename: string): Promise<Uint8Array> {
  // Not 'bytes': that needs Response.bytes(), which Safari 17 and older lack.
  const blob = (await lib.fetchData(FILES[kind] + filename, 'blob')) as Blob
  const data = new Uint8Array(await blob.arrayBuffer())
  // A single-page host can answer a missing file with its home page and a 200.
  if (kind === 'wasmUrl' && WASM_MAGIC.some((byte, i) => data[i] !== byte)) throw new Error(`${filename} is not wasm.`)
  if (kind === 'cMapUrl' && blob.type.startsWith('text/html')) throw new Error(`${filename} is not a character map.`)
  return data
}

type DocumentSource = Parameters<typeof lib.getDocument>[0] & object

function getDocument(source: DocumentSource): ReturnType<typeof lib.getDocument> {
  const missing = new Set<PdfAssetKind>()
  const task = lib.getDocument({
    ...FILES,
    // Files are read on this side of the worker so that a failed one is known
    // here. The worker only logs it, and draws the page without the picture.
    useWorkerFetch: false,
    BinaryDataFactory: class {
      readonly fetch = async ({ kind, filename }: { kind: PdfAssetKind; filename: string }) => {
        try {
          return await readFile(kind, filename)
        } catch (err) {
          missing.add(kind)
          throw err
        }
      }
    },
    ...source,
  })
  task.promise.then(
    (doc) => trackMissingFiles(doc, missing),
    () => undefined,
  )
  return task
}

export const pdfjs = { ...lib, getDocument }
