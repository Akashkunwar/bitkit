import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Paste Markdown or open a .md file.',
      'Choose a style, the paper and the margins, and look at the pages.',
      'Download the PDF, or print it.',
    ],
    opens: 'Markdown and HTML',
    saves: 'PDF, HTML and Markdown',
    limits: [
      'Pictures from the web are not loaded, so that opening a file does not contact another site. Drop the picture files in instead.',
      'With **Exact look** the pages are pictures, so words cannot be selected. The Text engine and Print keep them selectable.',
    ],
    questions: [
      {
        q: 'What is Markdown?',
        a: 'Plain text with a few signs for layout, such as # for a heading and * for a list. Many note apps and AI chats use it.',
      },
      {
        q: 'How do I start a new page?',
        a: 'Put `\\pagebreak` on a line of its own.',
      },
      {
        q: 'Does it handle Hindi and emoji?',
        a: 'Yes, they come out as you see them in the preview. If the words must stay selectable, choose the Text engine.',
      },
    ],
  },
  hi: {
    steps: [
      'Markdown चिपकाएँ या .md फ़ाइल खोलें।',
      'स्टाइल, काग़ज़ और मार्जिन चुनें, और पेज देखें।',
      'PDF डाउनलोड करें, या छापें।',
    ],
    opens: 'Markdown और HTML',
    saves: 'PDF, HTML और Markdown',
    limits: [
      'वेब की तस्वीरें लोड नहीं होतीं, ताकि फ़ाइल खोलने से किसी दूसरी साइट से संपर्क न हो। उनकी जगह तस्वीर की फ़ाइलें डालें।',
      '**Exact look** में पेज तस्वीर होते हैं, इसलिए शब्द चुने नहीं जा सकते। Text इंजन और Print में चुने जा सकते हैं।',
    ],
    questions: [
      {
        q: 'Markdown क्या है?',
        a: 'सादा टेक्स्ट, जिसमें रूप के लिए कुछ चिह्न होते हैं, जैसे शीर्षक के लिए # और सूची के लिए *। कई नोट ऐप और AI चैट इसे इस्तेमाल करते हैं।',
      },
      {
        q: 'नया पेज कैसे शुरू करूँ?',
        a: 'एक अलग लाइन पर सिर्फ़ `\\pagebreak` लिखें।',
      },
      {
        q: 'क्या हिंदी और इमोजी चलते हैं?',
        a: 'हाँ, वे वैसे ही आते हैं जैसे झलक में दिखते हैं। शब्द चुनने लायक चाहिए हों, तो Text इंजन चुनें।',
      },
    ],
  },
}

export default notes
