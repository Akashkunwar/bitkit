import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop a PDF form, or choose “Make a form” to put fields on a PDF or a blank page.',
      'Fill in the fields on the page. On a phone, tap a field and type in the box above the page.',
      'Look at the list of answers that do not fit, if there is one.',
      'Download the filled PDF. Tick the box first if nobody should change the answers.',
    ],
    opens: 'PDF, also with a password if you know it, and answers as CSV or JSON',
    saves: 'PDF, a ZIP of filled copies, and your answers as CSV or JSON',
    limits: [
      'Forms made only for Adobe Reader (XFA) cannot be filled.',
      'Sums that Adobe Reader works out by itself are not worked out here. Type the result.',
      'A signature field stays empty. Sign the finished file with [[pdfsign]] or [[pdf]].',
      'Saving a PDF that was signed with a certificate breaks that signature. The page says so.',
    ],
    questions: [
      {
        q: 'Can I fill in a form in Hindi?',
        a: 'Yes. Answers can be in Hindi and most other languages, with joined letters drawn correctly.',
      },
      {
        q: 'My form is a scan and has no fields. What can I do?',
        a: 'Open it under “Make a form”, put fields where the lines are, then press “Try filling it in”. Or write on it in [[pdf]].',
      },
      {
        q: 'How do I fill the same form for many people?',
        a: 'Save the answers as CSV, add one line for each person in a spreadsheet, and open the file again here. You get a ZIP with one PDF for each line.',
      },
      {
        q: 'Are my answers kept?',
        a: 'Only if you tick “Keep my answers on this device”. They then stay in this browser for 90 days. Otherwise they are gone when you close the tab.',
      },
    ],
  },
  hi: {
    steps: [
      'PDF फ़ॉर्म डालें, या PDF या ख़ाली पेज पर खाने लगाने के लिए “फ़ॉर्म बनाएँ” चुनें।',
      'पेज पर ही खाने भरें। फ़ोन पर खाने को छुएँ और पेज के ऊपर वाले बॉक्स में लिखें।',
      'जो जवाब नहीं बैठते उनकी सूची आए तो उसे देखें।',
      'भरी हुई PDF डाउनलोड करें। जवाब कोई न बदले, इसके लिए पहले बॉक्स पर टिक करें।',
    ],
    opens: 'PDF, पासवर्ड पता हो तो पासवर्ड वाली भी, और CSV या JSON में जवाब',
    saves: 'PDF, भरी हुई कॉपियों की ZIP, और CSV या JSON में आपके जवाब',
    limits: [
      'सिर्फ़ Adobe Reader के लिए बने फ़ॉर्म (XFA) नहीं भरे जा सकते।',
      'जो जोड़ Adobe Reader ख़ुद लगाता है, वे यहाँ नहीं लगते। नतीजा ख़ुद लिखें।',
      'हस्ताक्षर का खाना ख़ाली रहता है। तैयार फ़ाइल पर [[pdfsign]] या [[pdf]] से हस्ताक्षर करें।',
      'सर्टिफ़िकेट से हस्ताक्षर की गई PDF को सेव करने पर वह हस्ताक्षर टूट जाता है। पेज यह बता देता है।',
    ],
    questions: [
      {
        q: 'क्या मैं फ़ॉर्म हिंदी में भर सकता हूँ?',
        a: 'हाँ। जवाब हिंदी और ज़्यादातर दूसरी भाषाओं में हो सकते हैं, और जुड़े हुए अक्षर सही बनते हैं।',
      },
      {
        q: 'मेरा फ़ॉर्म स्कैन है और उसमें खाने नहीं हैं। क्या करूँ?',
        a: 'उसे “फ़ॉर्म बनाएँ” में खोलें, लाइनों की जगह खाने लगाएँ, फिर “भरकर देखें” दबाएँ। या [[pdf]] में उस पर लिखें।',
      },
      {
        q: 'एक ही फ़ॉर्म कई लोगों के लिए कैसे भरूँ?',
        a: 'जवाब CSV में सेव करें, स्प्रेडशीट में हर व्यक्ति की एक लाइन जोड़ें, और फ़ाइल यहाँ फिर खोलें। हर लाइन की एक PDF वाली ZIP मिलेगी।',
      },
      {
        q: 'क्या मेरे जवाब रखे जाते हैं?',
        a: 'सिर्फ़ तब, जब आप “मेरे जवाब इसी डिवाइस पर रखें” पर टिक करें। तब वे इस ब्राउज़र में 90 दिन रहते हैं। नहीं तो टैब बंद करते ही मिट जाते हैं।',
      },
    ],
  },
}

export default notes
