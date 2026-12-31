import type { Language } from './i18n'

export type ArchiveProblem =
  /** Not a kind of archive this can open. */
  | 'unknown'
  | 'damaged'
  | 'cut'
  | 'empty'
  /** A password is needed, or the one given is wrong. */
  | 'locked'
  | 'password'
  /** Locked in a way that cannot be opened here. */
  | 'sealed'
  /** One of several files that belong together. */
  | 'parts'
  /** Packed in a way that is not known here. */
  | 'method'
  | 'large'
  | 'browser'
  /** The unpacker did not arrive. */
  | 'engine'

/** Carries a code, so that it survives the way out of a worker and the page can say it in either language. */
export class ArchiveError extends Error {
  constructor(readonly code: ArchiveProblem) {
    super(code)
    this.name = 'ArchiveError'
  }
}

const WORDS: Record<ArchiveProblem, Record<Language, string>> = {
  unknown: {
    en: 'This is not an archive that BitKit can open. It opens ZIP, RAR, 7z, TAR, GZ, ISO and CAB files.',
    hi: 'यह ऐसा आर्काइव नहीं है जिसे BitKit खोल सके। यहाँ ZIP, RAR, 7z, TAR, GZ, ISO और CAB फ़ाइलें खुलती हैं।',
  },
  damaged: {
    en: 'This archive is damaged. Download or copy it again, then try once more.',
    hi: 'यह आर्काइव ख़राब है। इसे दोबारा डाउनलोड या कॉपी करें, फिर कोशिश करें।',
  },
  cut: {
    en: 'This archive was cut short, so its end is missing. Download or copy it again.',
    hi: 'यह आर्काइव अधूरा है, इसका आख़िरी हिस्सा नहीं है। इसे दोबारा डाउनलोड या कॉपी करें।',
  },
  empty: { en: 'This archive holds no files.', hi: 'इस आर्काइव में कोई फ़ाइल नहीं है।' },
  locked: {
    en: 'This file is locked. Type the password first.',
    hi: 'यह फ़ाइल लॉक है। पहले पासवर्ड लिखें।',
  },
  password: {
    en: 'That password is not right. Capital and small letters count.',
    hi: 'यह पासवर्ड सही नहीं है। बड़े और छोटे अक्षरों का फ़र्क़ पड़ता है।',
  },
  sealed: {
    en: 'This RAR or 7z file is locked with a password. BitKit can open locked ZIP files, but not these. Use 7-Zip or The Unarchiver on a computer.',
    hi: 'यह RAR या 7z फ़ाइल पासवर्ड से लॉक है। BitKit लॉक की हुई ZIP खोल सकता है, पर ये नहीं। कंप्यूटर पर 7-Zip या The Unarchiver इस्तेमाल करें।',
  },
  parts: {
    en: 'This is one part of an archive that was split into several files. BitKit cannot join them. Put all parts in one folder and open the first with 7-Zip or The Unarchiver.',
    hi: 'यह कई टुकड़ों में बँटे आर्काइव का एक हिस्सा है। BitKit उन्हें जोड़ नहीं सकता। सारे हिस्से एक फ़ोल्डर में रखें और पहला हिस्सा 7-Zip या The Unarchiver से खोलें।',
  },
  method: {
    en: 'This file was packed in a rare way that BitKit does not know.',
    hi: 'यह फ़ाइल एक अनोखे तरीके से पैक हुई है, जिसे BitKit नहीं जानता।',
  },
  large: {
    en: 'This is too large for the memory of this browser. Try on a computer, or with a smaller archive.',
    hi: 'यह इस ब्राउज़र की मेमोरी के लिए बहुत बड़ा है। कंप्यूटर पर या छोटे आर्काइव के साथ कोशिश करें।',
  },
  browser: {
    en: 'This browser is too old to unpack archives. Update it, or use a current Chrome, Edge, Safari or Firefox.',
    hi: 'यह ब्राउज़र आर्काइव खोलने के लिए बहुत पुराना है। इसे अपडेट करें, या नया Chrome, Edge, Safari या Firefox इस्तेमाल करें।',
  },
  engine: {
    en: 'The part that opens this kind of archive did not load. Check your connection and try again.',
    hi: 'इस तरह के आर्काइव खोलने वाला हिस्सा लोड नहीं हुआ। इंटरनेट देखें और फिर कोशिश करें।',
  },
}

export const archiveProblem = (code: ArchiveProblem, language: Language): string => WORDS[code][language]
