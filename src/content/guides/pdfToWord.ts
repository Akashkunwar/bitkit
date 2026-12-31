import type { Guide } from './types'

export const pdfToWord: Guide = {
  slug: 'get-editable-text-out-of-a-pdf',
  tools: ['pdf-text', 'ocr'],
  updated: '2026-12-23',
  en: {
    intro:
      'You have a PDF but need to change the words. There are two kinds of PDF, and the way to get the text out depends on which one you have.',
    steps: [
      {
        title: 'Find out which kind you have',
        text: 'Open the PDF in any reader and try to select a word. If the word lights up, the PDF holds real text. If you can only draw a box, it is a scan.',
      },
      {
        title: 'Real text: turn it into Word',
        text: 'Open [[pdf-text]] and choose the PDF. Read the text on the page, then save it as a Word file, plain text, Markdown or HTML.',
      },
      {
        title: 'A scan: read it with OCR',
        text: 'Open the PDF in [[ocr]] and choose the language on the page. The first time, it downloads a reading engine, and it asks you before it does.',
      },
      {
        title: 'Save what was read',
        text: 'Each page stands beside its text, so you can correct it there. Then save it for Word, or as a PDF you can search.',
      },
      {
        title: 'Proofread',
        text: 'Check names, numbers and dates against the original. These are the places where mistakes hurt most.',
      },
    ],
    tips: [
      'The Word file has the words, headings and lists, not the exact look of the page. Pictures and columns are not copied over.',
      'To change one line in a PDF without converting it, cover it with a white box and type over it in [[pdf]].',
      'For a table, copy the text into your spreadsheet and check that each number is in the right column.',
    ],
    questions: [
      {
        q: 'Why does the page say the PDF has no text?',
        a: 'The PDF is a scan, so its pages are pictures. Follow the steps for a scan.',
      },
      {
        q: 'Does reading scans work for Hindi?',
        a: 'Yes. Choose Hindi in [[ocr]]. It also reads pages with Hindi and English together, and several other Indian languages.',
      },
      {
        q: 'Is my PDF uploaded?',
        a: 'No. The text is taken out in your browser. For scans, only the reading engine is downloaded. Your pages are not sent.',
      },
    ],
  },
  hi: {
    intro: 'आपके पास PDF है, पर शब्द बदलने हैं। PDF दो तरह की होती है, और टेक्स्ट निकालने का तरीका इसी पर निर्भर है।',
    steps: [
      {
        title: 'पहचानें कि PDF किस तरह की है',
        text: 'PDF किसी भी रीडर में खोलें और एक शब्द चुनकर देखें। शब्द चुना जाए, तो उसमें असली टेक्स्ट है। सिर्फ़ बॉक्स बने, तो वह स्कैन है।',
      },
      {
        title: 'असली टेक्स्ट: Word में बदलें',
        text: '[[pdf-text]] खोलें और PDF चुनें। पेज पर टेक्स्ट पढ़ें, फिर उसे Word, सादे टेक्स्ट, Markdown या HTML में सेव करें।',
      },
      {
        title: 'स्कैन: OCR से पढ़वाएँ',
        text: 'PDF को [[ocr]] में खोलें और पेज की भाषा चुनें। पहली बार यह पढ़ने वाला इंजन डाउनलोड करता है, और उससे पहले आपसे पूछता है।',
      },
      {
        title: 'पढ़ा हुआ सेव करें',
        text: 'हर पेज अपने टेक्स्ट के बगल में दिखता है, इसलिए वहीं सुधार सकते हैं। फिर उसे Word के लिए या खोजी जा सकने वाली PDF में सेव करें।',
      },
      {
        title: 'मिलाकर पढ़ें',
        text: 'नाम, संख्याएँ और तारीख़ें मूल से मिलाएँ। गलती सबसे ज़्यादा यहीं भारी पड़ती है।',
      },
    ],
    tips: [
      'Word फ़ाइल में शब्द, शीर्षक और सूचियाँ आती हैं, पेज का हूबहू रूप नहीं। तस्वीरें और कॉलम नहीं आते।',
      'PDF की एक लाइन बदलनी हो तो बदलने की ज़रूरत नहीं। [[pdf]] में उसे सफ़ेद बॉक्स से ढकें और ऊपर लिखें।',
      'तालिका हो तो टेक्स्ट अपनी स्प्रेडशीट में डालें और देख लें कि हर संख्या सही कॉलम में है।',
    ],
    questions: [
      {
        q: 'पेज क्यों कहता है कि PDF में टेक्स्ट नहीं है?',
        a: 'PDF स्कैन है, यानी उसके पेज तस्वीरें हैं। स्कैन वाले कदम अपनाएँ।',
      },
      {
        q: 'क्या हिंदी के स्कैन पढ़े जाते हैं?',
        a: 'हाँ। [[ocr]] में हिंदी चुनें। यह हिंदी और अंग्रेज़ी वाले पेज, और कई दूसरी भारतीय भाषाएँ भी पढ़ता है।',
      },
      {
        q: 'क्या मेरी PDF अपलोड होती है?',
        a: 'नहीं। टेक्स्ट आपके ब्राउज़र में ही निकलता है। स्कैन के लिए सिर्फ़ पढ़ने वाला इंजन डाउनलोड होता है। आपके पेज कहीं नहीं भेजे जाते।',
      },
    ],
  },
}
