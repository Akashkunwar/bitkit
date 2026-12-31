/** The languages OCR can read, and what each of them has to download. */
import { hasEngineConsent, type EngineId } from './cdnConsent'
import { OCR_ASSETS, OCR_DATA, type OcrLanguage } from './engineAssets'
import type { Language } from './i18n'

export type { OcrLanguage } from './engineAssets'

export type OcrEngineId = Extract<EngineId, 'ocr' | `ocr-${string}`>

type Entry = { code: OcrLanguage; name: Record<Language, string>; own: string }

const entry = (code: OcrLanguage, en: string, hi: string, own: string): Entry => ({ code, name: { en, hi }, own })

/** Indian languages first, as most visitors look for one of them. */
export const OCR_LANGUAGES: Entry[] = [
  entry('eng', 'English', 'अंग्रेज़ी', 'English'),
  entry('hin', 'Hindi', 'हिंदी', 'हिन्दी'),
  entry('mar', 'Marathi', 'मराठी', 'मराठी'),
  entry('ben', 'Bengali', 'बांग्ला', 'বাংলা'),
  entry('tam', 'Tamil', 'तमिल', 'தமிழ்'),
  entry('tel', 'Telugu', 'तेलुगु', 'తెలుగు'),
  entry('guj', 'Gujarati', 'गुजराती', 'ગુજરાતી'),
  entry('kan', 'Kannada', 'कन्नड़', 'ಕನ್ನಡ'),
  entry('mal', 'Malayalam', 'मलयालम', 'മലയാളം'),
  entry('pan', 'Punjabi', 'पंजाबी', 'ਪੰਜਾਬੀ'),
  entry('urd', 'Urdu', 'उर्दू', 'اردو'),
  entry('nep', 'Nepali', 'नेपाली', 'नेपाली'),
  entry('fra', 'French', 'फ़्रेंच', 'Français'),
  entry('deu', 'German', 'जर्मन', 'Deutsch'),
  entry('spa', 'Spanish', 'स्पेनिश', 'Español'),
  entry('por', 'Portuguese', 'पुर्तगाली', 'Português'),
]

/** Each language is a download of its own, so each has a yes of its own. English is the one the engine comes with. */
export const ocrConsentId = (code: OcrLanguage): OcrEngineId => (code === 'eng' ? 'ocr' : `ocr-${code}`)

export function ocrLanguageOf(id: string): OcrLanguage | null {
  return OCR_LANGUAGES.find(({ code }) => ocrConsentId(code) === id)?.code ?? null
}

/**
 * What Tesseract has to know to read these languages, in the order it should ask. Its Hindi was never taught the
 * digit 1, and turns 1,25,000 into ,25,000. Marathi has the same letters and all the digits, so it goes first and
 * Hindi settles the words.
 */
export function ocrFiles(codes: readonly OcrLanguage[]): OcrLanguage[] {
  return [...new Set(codes.flatMap((code): OcrLanguage[] => (code === 'hin' ? ['mar', 'hin'] : [code])))]
}

/** The three builds of the core are within 10 KB of each other. */
const ENGINE_BYTES = OCR_ASSETS.worker.bytes + OCR_ASSETS.simd.bytes

/** What reading these languages would download that nobody has said yes to yet. */
export function ocrAsks(codes: readonly OcrLanguage[]): { ids: OcrEngineId[]; codes: OcrLanguage[]; bytes: number } {
  const asked = codes.filter((code) => !hasEngineConsent(ocrConsentId(code)))
  const allowed = OCR_LANGUAGES.map(({ code }) => code).filter((code) => hasEngineConsent(ocrConsentId(code)))
  const here = ocrFiles(allowed)
  const wanted = ocrFiles(codes).filter((code) => !here.includes(code))
  return {
    ids: asked.map(ocrConsentId),
    codes: asked,
    bytes: asked.length
      ? wanted.reduce((sum, code) => sum + OCR_DATA[code].bytes, allowed.length ? 0 : ENGINE_BYTES)
      : 0,
  }
}
