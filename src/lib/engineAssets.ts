/**
 * Engines that are too large to load with the page and that nothing imports: they have to be fetched by address.
 *
 * The build copies them out of node_modules (scripts/engine-files.ts), so their code comes from BitKit and never from
 * somebody else's server, where it could change without us. In development they are read from node_modules directly.
 *
 * The version is in the address because everything under /assets is cached for good. The build stops if it no longer
 * matches the installed package.
 */
export const TESSERACT = 'tesseract-7.0.0'
export const MEDIAPIPE = 'mediapipe-1.0.1'

export type EngineAsset = {
  /** Where it is served, under assets/engines/. */
  path: string
  /** The same file in node_modules. */
  source: string
  bytes: number
}

const asset = (path: string, source: string, bytes: number): EngineAsset => ({ path, source, bytes })

export const OCR_ASSETS = {
  worker: asset(`${TESSERACT}/worker.min.js`, 'tesseract.js/dist/worker.min.js', 111_307),
  // One of these three, whichever is the fastest this browser can run.
  relaxed: asset(
    `${TESSERACT}/core-relaxedsimd-lstm.wasm.js`,
    'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
    3_905_767,
  ),
  simd: asset(`${TESSERACT}/core-simd-lstm.wasm.js`, 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 3_899_472),
  plain: asset(`${TESSERACT}/core-lstm.wasm.js`, 'tesseract.js-core/tesseract-core-lstm.wasm.js', 3_896_484),
  english: asset(
    `${TESSERACT}/eng.traineddata.gz`,
    '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
    2_952_873,
  ),
}

const language = (code: string, bytes: number) =>
  asset(
    `${TESSERACT}/${code}.traineddata.gz`,
    `@tesseract.js-data/${code}/4.0.0_best_int/${code}.traineddata.gz`,
    bytes,
  )

/** What OCR knows about each language, by Tesseract's name for it. The names people see are in ocrLanguages.ts. */
export const OCR_DATA = {
  eng: OCR_ASSETS.english,
  hin: language('hin', 1_389_692),
  mar: language('mar', 1_966_154),
  nep: language('nep', 1_594_252),
  ben: language('ben', 1_373_429),
  tam: language('tam', 1_446_167),
  tel: language('tel', 1_735_518),
  guj: language('guj', 1_219_824),
  kan: language('kan', 1_914_250),
  mal: language('mal', 2_794_667),
  pan: language('pan', 1_396_216),
  urd: language('urd', 1_023_740),
  fra: language('fra', 707_406),
  deu: language('deu', 1_333_102),
  spa: language('spa', 2_100_190),
  por: language('por', 1_392_239),
} satisfies Record<string, EngineAsset>

export type OcrLanguage = keyof typeof OCR_DATA

const VISION = '@mediapipe/tasks-vision/wasm'

export const PERSON_ASSETS = {
  loader: asset(`${MEDIAPIPE}/vision.js`, `${VISION}/vision_wasm_internal.js`, 323_377),
  binary: asset(`${MEDIAPIPE}/vision.wasm`, `${VISION}/vision_wasm_internal.wasm`, 11_756_954),
  // For browsers without SIMD.
  plainLoader: asset(`${MEDIAPIPE}/vision-nosimd.js`, `${VISION}/vision_wasm_nosimd_internal.js`, 323_180),
  plainBinary: asset(`${MEDIAPIPE}/vision-nosimd.wasm`, `${VISION}/vision_wasm_nosimd_internal.wasm`, 10_960_242),
}

export const ENGINE_ASSETS: EngineAsset[] = [
  ...new Set([...Object.values(OCR_ASSETS), ...Object.values(OCR_DATA), ...Object.values(PERSON_ASSETS)]),
]

export const ENGINE_DIR = 'assets/engines/'

/** A whole address, because a worker resolves a short one against itself. */
export function engineUrl({ path, source }: EngineAsset): string {
  const local = import.meta.env.DEV ? `/node_modules/${source}` : `${import.meta.env.BASE_URL}${ENGINE_DIR}${path}`
  return new URL(local, window.location.href).href
}

async function eachKept(act: (cache: Cache, request: Request, path: string) => Promise<unknown> | void): Promise<void> {
  for (const name of await caches.keys()) {
    const cache = await caches.open(name)
    for (const request of await cache.keys()) await act(cache, request, new URL(request.url).pathname)
  }
}

/** Deletes the service worker's copies of these files. */
export async function dropAssets(assets: EngineAsset[]): Promise<void> {
  const paths = new Set(assets.map((asset) => new URL(engineUrl(asset)).pathname))
  await eachKept((cache, request, path) => (paths.has(path) ? cache.delete(request) : undefined))
}

/** Clears out an engine's earlier versions. Their addresses are never asked for again, so nothing else would. */
export async function dropOlder(folder: string): Promise<void> {
  const name = folder.replace(/[\d.]+$/, '')
  await eachKept((cache, request, path) => {
    const at = path.split(`/${ENGINE_DIR}`)[1]
    return at?.startsWith(name) && !at.startsWith(`${folder}/`) ? cache.delete(request) : undefined
  })
}
