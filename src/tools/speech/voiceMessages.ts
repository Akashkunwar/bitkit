import type { Language } from '../../lib/i18n'
import type { VoiceStep } from '../../lib/naturalSpeech/engine'

/** What the natural voice is doing, in the visitor's language. */
export function voiceStep(at: VoiceStep, language: Language): string {
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  if (at.step === 'download')
    return L(`Downloading the voice: ${at.percent}%`, `आवाज़ डाउनलोड हो रही है: ${at.percent}%`)
  if (at.step === 'words') {
    return L(
      `Downloading the English word list: ${at.percent}%`,
      `अंग्रेज़ी शब्दों की सूची डाउनलोड हो रही है: ${at.percent}%`,
    )
  }
  return L('Starting the voice…', 'आवाज़ शुरू हो रही है…')
}

export function voiceProblem(error: unknown, language: Language): string {
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  // The engine is loaded only on use, so its error class cannot be imported here.
  const code = error instanceof Error && 'code' in error ? error.code : null
  if (code === 'download') {
    return L(
      'The natural voice did not download. Check your connection and try again, or choose a device voice.',
      'प्राकृतिक आवाज़ डाउनलोड नहीं हुई। इंटरनेट देखकर दोबारा कोशिश करें, या डिवाइस की आवाज़ चुनें।',
    )
  }
  return L(
    'The natural voice could not start. Try again, or choose a device voice.',
    'प्राकृतिक आवाज़ शुरू नहीं हो सकी। दोबारा कोशिश करें, या डिवाइस की आवाज़ चुनें।',
  )
}
