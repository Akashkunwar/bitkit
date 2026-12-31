import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop a PDF.',
      'Set the watermark, in words or as a picture such as a logo, and the page numbers, Bates numbers, header or footer you want.',
      'Choose the pages, such as `1-3,7`, then apply and download.',
    ],
    opens: 'PDF, also with a password if you know it',
    saves: 'PDF',
    limits: [
      'A watermark is a visible mark, not a lock. Someone with the right software can remove it.',
      'The marked copy of a protected PDF has no password. Add one again with [[pdflock]].',
    ],
    questions: [
      {
        q: 'Can I start numbering after the cover page?',
        a: 'Yes. Tick the box that leaves the cover page unnumbered, and set the number to start at.',
      },
      {
        q: 'Can the text still be copied after stamping?',
        a: 'Yes. The marks are drawn on top, and the original page stays as it was. Written marks are text too, in any language.',
      },
      {
        q: 'What is Bates numbering?',
        a: 'A fixed code with a running number on every page, such as ABC-000123. Law firms use it so that each page can be named exactly.',
      },
    ],
  },
  hi: {
    steps: [
      'PDF डालें।',
      'वॉटरमार्क (शब्द या लोगो जैसी तस्वीर), पेज नंबर, Bates नंबर, हेडर या फ़ुटर, जो चाहिए तय करें।',
      'पेज चुनें, जैसे `1-3,7`, फिर लगाएँ और डाउनलोड करें।',
    ],
    opens: 'PDF, पासवर्ड पता हो तो पासवर्ड वाली भी',
    saves: 'PDF',
    limits: [
      'वॉटरमार्क दिखने वाला निशान है, ताला नहीं। सही सॉफ़्टवेयर वाला उसे हटा सकता है।',
      'पासवर्ड वाली PDF की नई कॉपी पर पासवर्ड नहीं रहता। [[pdflock]] से फिर लगा लें।',
    ],
    questions: [
      {
        q: 'क्या गिनती कवर के बाद से शुरू हो सकती है?',
        a: 'हाँ। कवर पर नंबर न लगाने वाले खाने पर निशान लगाएँ, और शुरू का नंबर तय करें।',
      },
      {
        q: 'क्या निशान लगाने के बाद टेक्स्ट कॉपी होगा?',
        a: 'हाँ। निशान ऊपर बनते हैं और मूल पेज वैसा ही रहता है। लिखे हुए निशान भी टेक्स्ट ही होते हैं, किसी भी भाषा में।',
      },
      {
        q: 'Bates नंबर क्या है?',
        a: 'हर पेज पर एक तय कोड और बढ़ता हुआ नंबर, जैसे ABC-000123। वकील इसे इस्तेमाल करते हैं ताकि हर पेज को ठीक नाम से बताया जा सके।',
      },
    ],
  },
}

export default notes
