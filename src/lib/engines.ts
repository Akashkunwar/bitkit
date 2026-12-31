/** The engines a visitor has allowed, what they take up, and how to take one back. Data & settings lists them. */
import { hasEngineConsent, revokeEngineConsent, type EngineId } from './cdnConsent'
import { dropAssets, engineUrl, OCR_ASSETS, OCR_DATA, PERSON_ASSETS, type EngineAsset } from './engineAssets'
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
import { OCR_LANGUAGES, ocrConsentId, ocrFiles, type OcrLanguage } from './ocrLanguages'
import type { Copy } from './outsideConnections'
import { forgetFiles, keptFiles, type PinnedFile } from './pinnedFile'
import { modelBytes, modelIsHere, removeModel, SPEECH_MODELS, type SpeechModelId } from './transcribe'

export type Engine = {
  id: EngineId
  name: Copy
  /** Bytes kept in this browser now. */
  kept: () => Promise<number>
  /** Deletes the files. */
  remove: () => Promise<void>
  /** Runs in ONNX Runtime, a 15 MB file from this site that several engines share. */
  onnx: boolean
}

/** Files from this site are kept by the service worker, in whichever cache it chose. */
const sameSite = (assets: EngineAsset[]) => ({
  kept: async () => {
    const found = await Promise.all(assets.map((asset) => caches.match(engineUrl(asset))))
    return assets.reduce((sum, asset, i) => sum + (found[i] ? asset.bytes : 0), 0)
  },
  remove: () => dropAssets(assets),
})

const pinned = (files: PinnedFile[], cache: string) => ({
  kept: async () => {
    const found = await keptFiles(files, cache)
    return files.reduce((sum, file, i) => sum + (found[i] ? file.bytes : 0), 0)
  },
  remove: () => forgetFiles(files, cache),
})

const speechModel = (id: SpeechModelId) => ({
  kept: async () => ((await modelIsHere(id)) ? modelBytes(id) : 0),
  remove: () => removeModel(id),
})

const personEngine = sameSite(Object.values(PERSON_ASSETS))
const personModel = pinned([PERSON_MODEL], CUTOUT_CACHE)

const SPEECH_NAMES: Record<SpeechModelId, Copy> = {
  quick: { en: 'Transcribe, quick model', hi: 'आवाज़ से लिखाई, तेज़ मॉडल' },
  better: { en: 'Transcribe, better model', hi: 'आवाज़ से लिखाई, बेहतर मॉडल' },
  best: { en: 'Transcribe, best model', hi: 'आवाज़ से लिखाई, सबसे अच्छा मॉडल' },
}

const dataOf = (codes: OcrLanguage[]): EngineAsset[] => ocrFiles(codes).map((code) => OCR_DATA[code])

export const ENGINES: Engine[] = [
  ...OCR_LANGUAGES.map(({ code, name }) => ({
    id: ocrConsentId(code),
    name: { en: `OCR, ${name.en}`, hi: `OCR, ${name.hi}` },
    onnx: false,
    // The engine itself is counted once, with the first language somebody allowed.
    kept: () => {
      const first = OCR_LANGUAGES.find((other) => hasEngineConsent(ocrConsentId(other.code)))?.code ?? 'eng'
      const { english: _english, ...engine } = OCR_ASSETS
      return sameSite([...dataOf([code]), ...(code === first ? Object.values(engine) : [])]).kept()
    },
    remove: async () => {
      const others = OCR_LANGUAGES.map((other) => other.code).filter(
        (other) => other !== code && hasEngineConsent(ocrConsentId(other)),
      )
      const inUse = dataOf(others)
      await dropAssets(dataOf([code]).filter((data) => !inUse.includes(data)))
      if (!others.length) await dropAssets(Object.values(OCR_ASSETS))
    },
  })),
  {
    id: 'cutout-object',
    name: { en: 'Cutout, object or product', hi: 'कटआउट, चीज़ या प्रोडक्ट' },
    onnx: true,
    ...pinned([OBJECT_MODEL], CUTOUT_CACHE),
  },
  {
    id: 'cutout-person',
    name: { en: 'Cutout, person', hi: 'कटआउट, व्यक्ति' },
    onnx: false,
    kept: async () => (await personEngine.kept()) + (await personModel.kept()),
    remove: async () => {
      await personEngine.remove()
      await personModel.remove()
    },
  },
  {
    id: 'natural-voice',
    name: { en: 'Natural voice', hi: 'प्राकृतिक आवाज़' },
    onnx: true,
    ...pinned([...Object.values(VOICE_FILES), ...Object.values(ENGLISH_WORDS).flat()], VOICE_CACHE),
  },
  {
    id: 'vocals',
    name: { en: 'Vocal remover', hi: 'गाने से आवाज़ हटाना' },
    onnx: true,
    ...pinned(Object.values(VOCALS_FILES), VOCALS_CACHE),
  },
  ...SPEECH_MODELS.map((id) => ({
    id: `transcribe-${id}` as const,
    name: SPEECH_NAMES[id],
    onnx: true,
    ...speechModel(id),
  })),
]

export type EngineState = { engine: Engine; allowed: boolean; bytes: number }

/** Those that are allowed or have files here. */
export async function engineStates(): Promise<EngineState[]> {
  const states = await Promise.all(
    ENGINES.map(async (engine) => ({
      engine,
      allowed: hasEngineConsent(engine.id),
      // Some private windows have no storage to look in.
      bytes: await engine.kept().catch(() => 0),
    })),
  )
  return states.filter((state) => state.allowed || state.bytes > 0)
}

async function dropOnnx(): Promise<void> {
  for (const name of await caches.keys()) {
    const cache = await caches.open(name)
    for (const request of await cache.keys()) if (/\/ort-wasm[^/]*$/.test(request.url)) await cache.delete(request)
  }
}

/** Takes back the yes and deletes the files. The tool asks again before its next download. */
export async function forgetEngine(engine: Engine): Promise<void> {
  revokeEngineConsent(engine.id)
  await engine.remove()
  if (engine.onnx && !ENGINES.some((other) => other.onnx && hasEngineConsent(other.id))) await dropOnnx()
}
