import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop one photo or many.',
      'See which of them hold a location.',
      'Download the clean copies and share those.',
    ],
    opens: 'JPEG, PNG, WebP, HEIC, AVIF, JPEG XL and TIFF',
    saves: 'The same format. Only TIFF, GIF, BMP and rare kinds of HEIC become a new PNG.',
    limits: [
      'It removes information stored beside the picture. A watermark or a sign in the photo stays.',
      'Your original file is not changed, so make sure you send the copy.',
    ],
    questions: [
      {
        q: 'What is taken out?',
        a: 'The place, the date, the camera or phone model, the small preview picture and other hidden notes. Only what is needed to show the picture the right way up is kept.',
      },
      {
        q: 'Does the picture get worse?',
        a: 'No. JPEG, PNG, WebP, HEIC and AVIF pictures are copied without being compressed again.',
      },
      {
        q: 'Can I keep my name and copyright?',
        a: 'Yes. When a photo has them, tick what should stay in the clean copy. The location still goes.',
      },
      {
        q: 'How do I check that it worked?',
        a: 'Open the copy in [[exif]]. It lists whatever is still inside.',
      },
    ],
  },
  hi: {
    steps: ['एक या कई फ़ोटो डालें।', 'देखें कि किनमें लोकेशन है।', 'साफ़ कॉपी डाउनलोड करें और वही शेयर करें।'],
    opens: 'JPEG, PNG, WebP, HEIC, AVIF, JPEG XL और TIFF',
    saves: 'उसी फ़ॉर्मैट में। सिर्फ़ TIFF, GIF, BMP और कुछ अलग तरह की HEIC नई PNG बनती हैं।',
    limits: [
      'यह तस्वीर के साथ रखी जानकारी हटाता है। फ़ोटो में दिखता वॉटरमार्क या बोर्ड रहता है।',
      'आपकी मूल फ़ाइल नहीं बदलती, इसलिए ध्यान रखें कि कॉपी ही भेजें।',
    ],
    questions: [
      {
        q: 'क्या-क्या हटता है?',
        a: 'जगह, तारीख़, कैमरे या फ़ोन का मॉडल, छोटी झलक वाली तस्वीर और दूसरी छिपी बातें। सिर्फ़ उतना रहता है जितना तस्वीर को सीधा दिखाने के लिए चाहिए।',
      },
      {
        q: 'क्या तस्वीर खराब होती है?',
        a: 'नहीं। JPEG, PNG, WebP, HEIC और AVIF की तस्वीर दोबारा कंप्रेस हुए बिना कॉपी होती है।',
      },
      {
        q: 'क्या मेरा नाम और कॉपीराइट रह सकता है?',
        a: 'हाँ। फ़ोटो में वे हों तो चुनें कि साफ़ कॉपी में क्या रहे। लोकेशन फिर भी हटती है।',
      },
      {
        q: 'कैसे जाँचूँ कि काम हुआ?',
        a: 'कॉपी को [[exif]] में खोलें। जो कुछ अंदर बचा है, वह दिख जाएगा।',
      },
    ],
  },
}

export default notes
