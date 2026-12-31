import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Paste your JSON.',
      'Press Format for a readable layout, or Minify for the shortest one.',
      'Fix any error at the line and column shown, then copy or download the result.',
    ],
    opens: 'JSON and XML as text',
    saves: 'JSON, XML, and TypeScript or Zod types',
    limits: [
      'Comments and a comma after the last item are not allowed in JSON, so they are shown as errors.',
      'Files of many megabytes can make the page slow.',
    ],
    questions: [
      {
        q: 'Will it change my numbers?',
        a: 'No. Only the spacing changes. A long number such as 12345678901234567890 stays exactly as you wrote it.',
      },
      {
        q: 'What does “Unexpected token” mean?',
        a: 'Something is there that JSON does not allow at that place, often a missing comma or quotation mark just before it.',
      },
      {
        q: 'Is it safe to paste private data?',
        a: 'The text stays in this tab and is not sent anywhere. It is still wise to take out passwords and keys before you share the result.',
      },
    ],
  },
  hi: {
    steps: [
      'अपना JSON चिपकाएँ।',
      'पढ़ने लायक रूप के लिए Format, या सबसे छोटे रूप के लिए Minify दबाएँ।',
      'दिखाई गई लाइन और कॉलम पर गलती ठीक करें, फिर नतीजा कॉपी या डाउनलोड करें।',
    ],
    opens: 'JSON और XML, टेक्स्ट के रूप में',
    saves: 'JSON, XML, और TypeScript या Zod के टाइप',
    limits: [
      'JSON में टिप्पणी और आख़िरी चीज़ के बाद कॉमा नहीं चलता, इसलिए वे गलती दिखाए जाते हैं।',
      'कई मेगाबाइट की फ़ाइल से पेज धीमा हो सकता है।',
    ],
    questions: [
      {
        q: 'क्या मेरी संख्याएँ बदल जाएँगी?',
        a: 'नहीं। सिर्फ़ खाली जगह बदलती है। 12345678901234567890 जैसी लंबी संख्या ठीक वैसी ही रहती है।',
      },
      {
        q: '“Unexpected token” का क्या मतलब है?',
        a: 'उस जगह कुछ ऐसा है जो JSON में नहीं चलता। अक्सर उससे ठीक पहले कॉमा या उद्धरण चिह्न छूटा होता है।',
      },
      {
        q: 'क्या निजी डेटा चिपकाना सुरक्षित है?',
        a: 'टेक्स्ट इसी टैब में रहता है और कहीं नहीं भेजा जाता। फिर भी नतीजा शेयर करने से पहले पासवर्ड और कुंजियाँ हटा दें।',
      },
    ],
  },
}

export default notes
