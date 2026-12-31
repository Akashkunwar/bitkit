import { grantEngineConsent, hasEngineConsent, type EngineId } from './cdnConsent'
import { engineUrl, OCR_ASSETS, OCR_DATA, PERSON_ASSETS, type EngineAsset } from './engineAssets'
import {
  CUTOUT_CACHE,
  ENGLISH_WORDS,
  OBJECT_MODEL,
  PERSON_MODEL,
  VOCALS_CACHE,
  VOCALS_FILES,
  VOICE_CACHE,
  VOICE_FILES,
} from './engineFiles'
import { ENGINES, forgetEngine } from './engines'
import { forgetTools, loadOfflineList, offlineState, storedToolBytes, storeTools } from './offlineTools'
import { OCR_LANGUAGES, ocrConsentId, ocrFiles, ocrLanguageOf, type OcrEngineId } from './ocrLanguages'
import type { Copy } from './outsideConnections'
import { getPinned, keptFiles, type PinnedFile } from './pinnedFile'
import { modelBytes, modelIsHere, storeModel, type SpeechModelId } from './transcribe'

/**
 * Everything that can be fetched ahead of a trip, as one list: the tools, which
 * are small and come from this site, and each engine, which is large and may
 * come from another host. Data & settings shows it.
 */

type OnBytes = (count: number) => void

export type OfflinePart = {
  id: 'tools' | EngineId
  name: Copy
  /** Everything it takes, in bytes. */
  bytes: number
  /** How much of that still has to be fetched. */
  missing: number
  /** What removing it would free. */
  stored: number
  /** An engine the visitor said yes to. Removing it takes the yes back. */
  allowed: boolean
  /** Other sites it comes from, none when it comes from BitKit's own. */
  hosts: string[]
  /** How much of `bytes` those sites send. The rest is BitKit's own. */
  outside: number
  /** How much of `missing` is ONNX Runtime, which other parts may be missing as well. */
  sharedMissing: number
  /** Fetches what is missing. Rejects when it cannot finish. */
  store: (onBytes: OnBytes, signal: AbortSignal) => Promise<void>
  remove: () => Promise<void>
}

/** Where the service worker looks. Also named in offlineTools.ts and scripts/pwa-options.ts. */
const TOOL_CACHE = 'kit-tools'

type SiteFile = { url: string; bytes: number }

const isHere = async ({ url }: SiteFile) => Boolean(await caches.match(url).catch(() => undefined))

async function storeSiteFiles(files: SiteFile[], onBytes: OnBytes, signal: AbortSignal): Promise<void> {
  const cache = await caches.open(TOOL_CACHE)
  let done = 0
  for (const file of files) {
    if (!(await isHere(file))) {
      const response = await fetch(file.url, { signal })
      if (response.status !== 200 || response.headers.get('content-type')?.includes('text/html')) {
        throw new Error(`${file.url} is not there.`)
      }
      await cache.put(file.url, response)
    }
    onBytes((done += file.bytes))
  }
}

async function storePinned(files: PinnedFile[], cache: string, onBytes: OnBytes, signal: AbortSignal): Promise<void> {
  let done = 0
  for (const file of files) {
    await getPinned(file, cache, (count) => onBytes(done + count), signal)
    done += file.bytes
  }
}

const sizeOf = (files: { bytes: number }[]) => files.reduce((sum, file) => sum + file.bytes, 0)
const siteFiles = (assets: EngineAsset[]): SiteFile[] =>
  assets.map((asset) => ({ url: engineUrl(asset), bytes: asset.bytes }))

type Needs = {
  site: SiteFile[]
  pinned: PinnedFile[]
  cache: string
  speech?: SpeechModelId
}

/** What fetching all of these would download. The file they share comes only once. */
export function missingBytes(parts: Pick<OfflinePart, 'missing' | 'sharedMissing'>[]): number {
  const own = parts.reduce((sum, part) => sum + part.missing - part.sharedMissing, 0)
  return own + Math.max(0, ...parts.map((part) => part.sharedMissing))
}

/** ONNX Runtime, which several engines share. Its name changes with each build, so it is looked up. */
async function onnxFiles(): Promise<SiteFile[]> {
  const list = await loadOfflineList()
  return (list?.files ?? [])
    .filter(([path]) => /\/ort[-.][^/]*$/.test(path))
    .map(([path, bytes]) => ({ url: new URL(`/${path}`, window.location.href).href, bytes }))
}

/** The files one engine needs in this browser, which is not every version there is. */
async function needsOf(id: EngineId): Promise<Needs> {
  const none = { site: [], pinned: [], cache: '' }
  const language = ocrLanguageOf(id)
  if (language) {
    const { pickCore } = await import('./ocr')
    return {
      ...none,
      site: siteFiles([OCR_ASSETS.worker, await pickCore(), ...ocrFiles([language]).map((code) => OCR_DATA[code])]),
    }
  }
  if (id === 'cutout-person') {
    const { simd } = await import('wasm-feature-detect')
    const { loader, binary, plainLoader, plainBinary } = PERSON_ASSETS
    const site = siteFiles((await simd()) ? [loader, binary] : [plainLoader, plainBinary])
    return { site, pinned: [PERSON_MODEL], cache: CUTOUT_CACHE }
  }
  const site = await onnxFiles()
  if (id === 'cutout-object') return { site, pinned: [OBJECT_MODEL], cache: CUTOUT_CACHE }
  if (id === 'natural-voice') {
    const pinned = [...Object.values(VOICE_FILES), ...Object.values(ENGLISH_WORDS).flat()]
    return { site, pinned, cache: VOICE_CACHE }
  }
  if (id === 'vocals') return { site, pinned: Object.values(VOCALS_FILES), cache: VOCALS_CACHE }
  return { ...none, site, speech: id.replace('transcribe-', '') as SpeechModelId }
}

/** The tool each engine belongs to, whose own code is needed as well. */
const TOOL_OF: Record<EngineId, string> = {
  ...(Object.fromEntries(OCR_LANGUAGES.map(({ code }) => [ocrConsentId(code), 'ocr'])) as Record<OcrEngineId, string>),
  'cutout-object': 'cutout',
  'cutout-person': 'cutout',
  'natural-voice': 'speech',
  vocals: 'vocals',
  'transcribe-quick': 'transcribe',
  'transcribe-better': 'transcribe',
  'transcribe-best': 'transcribe',
}

/** Small beside any engine, so it is not counted. */
async function storeToolOf(id: EngineId, signal: AbortSignal): Promise<void> {
  if (!(await loadOfflineList())) return
  if (!(await storeTools([TOOL_OF[id]], { signal }))) throw new Error('The tool itself was not stored.')
}

const hostsOf = (files: PinnedFile[]) => [...new Set(files.map((file) => new URL(file.url).host))]

async function enginePart({ id, name, ...engine }: (typeof ENGINES)[number]): Promise<OfflinePart> {
  const { site, pinned, cache, speech } = await needsOf(id)
  const speechBytes = speech ? modelBytes(speech) : 0
  const [siteHere, pinnedHere, speechHere] = await Promise.all([
    Promise.all(site.map(isHere)),
    pinned.length ? keptFiles(pinned, cache) : [],
    speech ? modelIsHere(speech).catch(() => false) : false,
  ])
  const siteMissing = sizeOf(site.filter((_, i) => !siteHere[i]))
  const missing = siteMissing + sizeOf(pinned.filter((_, i) => !pinnedHere[i])) + (speechHere ? 0 : speechBytes)
  const siteBytes = sizeOf(site)
  return {
    id,
    name,
    bytes: siteBytes + sizeOf(pinned) + speechBytes,
    missing,
    stored: await engine.kept().catch(() => 0),
    allowed: hasEngineConsent(id),
    hosts: speech ? ['huggingface.co'] : hostsOf(pinned),
    outside: sizeOf(pinned) + speechBytes,
    sharedMissing: engine.onnx ? siteMissing : 0,
    store: async (onBytes, signal) => {
      // Pressing Download beside the size and the host is the yes the tool would have asked for.
      grantEngineConsent(id)
      await storeToolOf(id, signal)
      await storeSiteFiles(site, onBytes, signal)
      const later: OnBytes = (count) => onBytes(siteBytes + count)
      if (speech) await storeModel(speech, later, signal)
      else await storePinned(pinned, cache, later, signal)
    },
    remove: () => forgetEngine({ id, name, ...engine }),
  }
}

/** Large parts that come with BitKit and belong to one tool, such as the diagram renderer. */
async function largeToolFiles(): Promise<SiteFile[]> {
  const list = await loadOfflineList()
  if (!list) return []
  const places = new Set(Object.values(list.engines).flat())
  return [...places]
    .map((at) => list.files[at])
    .filter(([path]) => !path.startsWith('assets/engines/') && !/\/ort[-.][^/]*$/.test(path))
    .map(([path, bytes]) => ({ url: new URL(`/${path}`, window.location.href).href, bytes }))
}

/** Null when the build left no list, as in development. */
async function toolsPart(): Promise<OfflinePart | null> {
  const [list, state, large] = await Promise.all([loadOfflineList(), offlineState(), largeToolFiles()])
  if (!list || !state) return null
  const here = await Promise.all(large.map(isHere))
  const largeMissing = sizeOf(large.filter((_, i) => !here[i]))
  const all = new Set(Object.values(list.tools).flat())
  const smallBytes = [...all].reduce((sum, at) => sum + list.files[at][1], 0)
  return {
    id: 'tools',
    name: { en: `All ${state.all.length} tools`, hi: `सभी ${state.all.length} टूल` },
    bytes: smallBytes + sizeOf(large),
    missing: state.missing + largeMissing,
    stored: await storedToolBytes(),
    allowed: false,
    hosts: [],
    outside: 0,
    sharedMissing: 0,
    store: async (onBytes, signal) => {
      const here = smallBytes - state.missing
      const onProgress = (count: number) => onBytes(here + count)
      if (!(await storeTools(state.all, { signal, onProgress }))) throw new Error('Not every tool was stored.')
      await storeSiteFiles(large, (count) => onBytes(smallBytes + count), signal)
    },
    remove: forgetTools,
  }
}

export async function offlineParts(): Promise<OfflinePart[]> {
  if (!('caches' in globalThis)) return []
  const [tools, ...found] = await Promise.all([toolsPart(), ...ENGINES.map(enginePart)])
  // OCR knows many languages. Those nobody asked for would only make the list long; the tool offers them itself.
  const engines = (found as OfflinePart[]).filter(
    ({ id, allowed, stored }) => !/^ocr-(?!hin)/.test(id) || allowed || stored > 0,
  )
  return tools ? [tools, ...engines] : engines
}

/** Fetches several parts one after another. `onBytes` counts all of them together. */
export async function storeParts(
  parts: OfflinePart[],
  onBytes: (count: number, part: OfflinePart) => void,
  signal: AbortSignal,
): Promise<void> {
  let before = 0
  for (const part of parts) {
    signal.throwIfAborted()
    onBytes(before, part)
    await part.store((count) => onBytes(before + Math.min(count, part.bytes), part), signal)
    before += part.bytes
  }
}
