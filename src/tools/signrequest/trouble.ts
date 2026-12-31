import { isLoadFailure } from '../../lib/loadFailure'
import { SignRequestError, type SignTrouble } from '../../lib/signRequest'

export function troubleText(error: unknown, L: (en: string, hi: string) => string): string {
  const texts: Record<SignTrouble, string> = {
    'not-pdf': L('This file is not a PDF, or it is damaged.', 'यह फ़ाइल PDF नहीं है, या ख़राब है।'),
    locked: L(
      'This PDF has a password. Remove it with the PDF password tool first.',
      'इस PDF पर पासवर्ड है। पहले PDF पासवर्ड टूल से उसे हटाएँ।',
    ),
    'pages-changed': L(
      'Pages were added to this request or taken out of it, so it cannot be signed here. Ask for the file again.',
      'इस अनुरोध में पेज जोड़े या हटाए गए हैं, इसलिए यहाँ हस्ताक्षर नहीं हो सकते। फ़ाइल दोबारा मँगाएँ।',
    ),
    'already-signed': L('This person has already signed.', 'यह व्यक्ति पहले ही हस्ताक्षर कर चुका है।'),
    finished: L('Everybody has already signed.', 'सब लोग पहले ही हस्ताक्षर कर चुके हैं।'),
  }
  if (error instanceof SignRequestError) return texts[error.kind]
  // ErrorText puts this one in plain words.
  if (isLoadFailure(error)) return error.message
  return L(
    'Something went wrong with this PDF. Try another copy of it.',
    'इस PDF में कुछ गड़बड़ हुई। इसकी दूसरी कॉपी आज़माएँ।',
  )
}
