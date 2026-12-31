import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop a PDF whose text you can select.',
      'Read the result and change how headings, page breaks and repeated headers are handled.',
      'Save it as Word, Markdown, HTML or plain text.',
    ],
    opens: 'PDF, also with a password if you know it',
    saves: 'Word (.docx), Markdown, HTML and plain text',
    limits: [
      'Pictures, columns and the exact look of the page are not carried over.',
      'A scan holds no text, only pictures. Use [[ocr]] for it.',
    ],
    questions: [
      {
        q: 'Why does the Word file look different from the PDF?',
        a: 'A PDF stores letters at fixed places, not paragraphs. The words, headings and lists are rebuilt from those places, and the design is left behind.',
      },
      {
        q: 'It says there is no text in my PDF.',
        a: 'The pages are probably photos or scans. Try to select a word in a PDF reader. If you cannot, that is the reason.',
      },
      {
        q: 'Can I change just one word in the PDF instead?',
        a: 'Yes. In [[pdf]] you can cover the old word and type a new one over it.',
      },
    ],
  },
  hi: {
    steps: [
      'ऐसी PDF डालें जिसका टेक्स्ट चुना जा सके।',
      'नतीजा पढ़ें और तय करें कि शीर्षक, पेज के अंत और दोहराए गए हेडर का क्या हो।',
      'उसे Word, Markdown, HTML या सादे टेक्स्ट में सेव करें।',
    ],
    opens: 'PDF, पासवर्ड पता हो तो पासवर्ड वाली भी',
    saves: 'Word (.docx), Markdown, HTML और सादा टेक्स्ट',
    limits: [
      'तस्वीरें, कॉलम और पेज का हूबहू रूप नहीं आता।',
      'स्कैन में टेक्स्ट नहीं, सिर्फ़ तस्वीर होती है। उसके लिए [[ocr]] इस्तेमाल करें।',
    ],
    questions: [
      {
        q: 'Word फ़ाइल PDF जैसी क्यों नहीं दिखती?',
        a: 'PDF पैराग्राफ़ नहीं, तय जगहों पर रखे अक्षर सेव करती है। शब्द, शीर्षक और सूचियाँ उन्हीं जगहों से फिर बनाई जाती हैं, और डिज़ाइन छूट जाता है।',
      },
      {
        q: 'लिखा आता है कि मेरी PDF में टेक्स्ट नहीं है।',
        a: 'पेज शायद फ़ोटो या स्कैन हैं। PDF रीडर में एक शब्द चुनकर देखें। न चुना जाए, तो यही वजह है।',
      },
      {
        q: 'क्या PDF का सिर्फ़ एक शब्द बदल सकता हूँ?',
        a: 'हाँ। [[pdf]] में पुराने शब्द को ढककर उसके ऊपर नया लिख सकते हैं।',
      },
    ],
  },
}

export default notes
