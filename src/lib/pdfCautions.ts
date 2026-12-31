import type { Language } from './i18n'
import type { CarryNotes } from './pdfCarry'

/** What a file loses when its pages move to a new one. Said at once, so that nobody finds out later. */
export function carryCaution({ signatures, xfa }: CarryNotes, language: Language): string | null {
  const parts = [
    signatures
      ? {
          en: 'This had a digital signature. Any change to a file ends such a signature, so only its picture is kept.',
          hi: 'इसमें डिजिटल हस्ताक्षर था। फ़ाइल में कोई भी बदलाव ऐसे हस्ताक्षर को ख़त्म कर देता है, इसलिए सिर्फ़ उसकी तस्वीर रखी गई है।',
        }
      : null,
    xfa
      ? {
          en: 'This had a form made for Adobe Reader only. Its ordinary fields are kept; check that everything is there.',
          hi: 'इसमें सिर्फ़ Adobe Reader के लिए बना फ़ॉर्म था। इसके सामान्य खाने रखे गए हैं; देख लें कि सब कुछ मौजूद है।',
        }
      : null,
  ].flatMap((part) => (part ? [part[language]] : []))
  return parts.length ? parts.join(' ') : null
}
