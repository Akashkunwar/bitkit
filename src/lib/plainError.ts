import type { Language } from './i18n'
import { LOAD_FAILURE } from './loadFailure'

/**
 * Tools often show the words of an error as they come. The ones from the PDF,
 * ZIP and picture readers, and the browser's own about a missing file, are
 * written for programmers, so ErrorText puts them in plain words. Anything else is left as it is.
 */
const PLAIN: [RegExp, { en: string; hi: string }][] = [
  [
    LOAD_FAILURE,
    {
      en: 'A part of this tool did not load. Check your connection, reload the page and try again.',
      hi: 'इस उपकरण का एक हिस्सा लोड नहीं हुआ। अपना इंटरनेट देखें, पेज रीलोड करें और फिर कोशिश करें।',
    },
  ],
  [
    /^(?:Could not (?:open|read) (?:that|this) PDF: )*(Failed to parse PDF document|Invalid PDF structure|No PDF header found|Expected instance of PDF\w+|Missing PDF|The PDF file is empty)/i,
    {
      en: 'This PDF could not be read. It may be damaged, or not a PDF at all. Open it in a PDF reader to check, then try again.',
      hi: 'यह PDF पढ़ी नहीं जा सकी। हो सकता है यह ख़राब हो या PDF ही न हो। इसे किसी PDF रीडर में खोलकर देखें, फिर दोबारा कोशिश करें।',
    },
  ],
  [
    /^That file is not a ZIP container/i,
    {
      en: 'This file could not be opened. It may be damaged, or saved with the wrong ending.',
      hi: 'यह फ़ाइल नहीं खुल सकी। हो सकता है यह ख़राब हो या इसका नाम ग़लत प्रकार का हो।',
    },
  ],
  [
    /^That \.gz file is damaged|^That tar header|^That archive is cut short/i,
    {
      en: 'This archive is damaged or was cut short. Download or copy it again, then try once more.',
      hi: 'यह आर्काइव ख़राब है या अधूरा है। इसे दोबारा डाउनलोड या कॉपी करें, फिर कोशिश करें।',
    },
  ],
  [
    /^That file does not hold a tar archive/i,
    {
      en: 'This .gz file opened, but there is no tar archive inside it.',
      hi: 'यह .gz फ़ाइल खुली, पर इसके अंदर tar आर्काइव नहीं है।',
    },
  ],
  [/^That archive has no files/i, { en: 'This archive holds no files.', hi: 'इस आर्काइव में कोई फ़ाइल नहीं है।' }],
  [
    /^(Could not decode this image|The source image could not be decoded|The image could not be decoded)/i,
    {
      en: 'This picture could not be opened. It may be damaged, or a kind this browser does not know. Try a JPG or PNG copy.',
      hi: 'यह तस्वीर नहीं खुल सकी। हो सकता है यह ख़राब हो या यह ब्राउज़र इस प्रकार को न जानता हो। JPG या PNG कॉपी आज़माएँ।',
    },
  ],
  [
    /^This (?:file is too short to be a GIF|is not a GIF file|GIF has (?:a damaged block|no frames))/i,
    {
      en: 'This GIF could not be opened. It may be damaged, or another kind of file with a .gif name.',
      hi: 'यह GIF नहीं खुल सका। हो सकता है यह ख़राब हो, या किसी और प्रकार की फ़ाइल हो जिसका नाम .gif है।',
    },
  ],
]

export function plainError(message: string, language: Language): string {
  return PLAIN.find(([technical]) => technical.test(message.trim()))?.[1][language] ?? message
}
