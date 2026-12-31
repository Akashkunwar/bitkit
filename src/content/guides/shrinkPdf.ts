import type { Guide } from './types'

export const shrinkPdfGuide: Guide = {
  slug: 'make-pdf-small-enough-to-send',
  tools: ['shrink', 'pages'],
  updated: '2026-12-23',
  en: {
    intro:
      'Email often stops at 20 or 25 MB, and many portals stop at 2 MB or less. Scans are usually the reason, because every page is a large photo. Here is how to get under the limit.',
    steps: [
      {
        title: 'Open the PDF',
        text: 'Go to [[shrink]] and choose the file. Add several to get them all back in one ZIP file.',
      },
      {
        title: 'Decide if the text must stay text',
        text: '**Keep the text** is chosen for you. It makes only the pictures smaller, so words can still be selected and searched. **Pages as pictures** gets scans smaller still, but the words you see become part of a picture.',
      },
      {
        title: 'Choose the size you need',
        text: 'Tap a limit such as 200 KB or 1 MB, or type another one. BitKit lowers the quality step by step until the file fits.',
      },
      {
        title: 'Pick the quality',
        text: 'Reading suits most documents. Print keeps more detail. Screen makes the smallest file.',
      },
      {
        title: 'Shrink, then read a page',
        text: 'Press **Shrink PDF**, open **Before and after** to see a page close up, and save the file if the smallest print can be read.',
      },
    ],
    tips: [
      'For a black and white document, tick **Pictures without colour**. On scans it often saves a lot more.',
      'If it still does not fit, split the file into two parts with [[pages]] and send both.',
      'Keep the original. The smaller copy cannot be turned back into it.',
    ],
    questions: [
      {
        q: 'Why did my PDF not get smaller?',
        a: 'A PDF that holds only text is already small, so there is little to save. BitKit then gives you your own file back, never a bigger one.',
      },
      {
        q: 'Will links and form fields still work?',
        a: 'Yes, links and form fields stay. Only when you turn pages into pictures do they stop working.',
      },
      {
        q: 'Can I shrink a PDF with a password?',
        a: 'Yes, if you know the password. The page asks for it. The smaller copy has no password. Add one again with [[pdflock]].',
      },
    ],
  },
  hi: {
    intro:
      'ईमेल अक्सर 20 या 25 MB पर रुक जाता है, और कई पोर्टल 2 MB या उससे भी कम पर। वजह ज़्यादातर स्कैन होते हैं, क्योंकि उनका हर पेज एक बड़ी फ़ोटो होता है। सीमा के अंदर आने का तरीका यह है।',
    steps: [
      {
        title: 'PDF खोलें',
        text: '[[shrink]] खोलें और फ़ाइल चुनें। एक साथ कई डालने पर सब एक ZIP फ़ाइल में मिलती हैं।',
      },
      {
        title: 'तय करें कि टेक्स्ट टेक्स्ट ही रहे या नहीं',
        text: '**टेक्स्ट बना रहे** पहले से चुना है। इससे सिर्फ़ तस्वीरें छोटी होती हैं, और शब्द चुने और खोजे जा सकते हैं। **पेज तस्वीर बनें** से स्कैन और छोटे होते हैं, पर जो शब्द दिखते हैं वे तस्वीर का हिस्सा बन जाते हैं।',
      },
      {
        title: 'जो आकार चाहिए, चुनें',
        text: '200 KB या 1 MB जैसी सीमा छुएँ, या कोई और लिखें। BitKit फ़ाइल के समाने तक क्वालिटी धीरे-धीरे घटाता है।',
      },
      {
        title: 'क्वालिटी चुनें',
        text: 'ज़्यादातर दस्तावेज़ों के लिए “पढ़ना” ठीक है। “प्रिंट” में ज़्यादा बारीकी रहती है। “स्क्रीन” सबसे छोटी फ़ाइल बनाता है।',
      },
      {
        title: 'छोटा करें, फिर एक पेज पढ़कर देखें',
        text: '**PDF छोटी करें** दबाएँ, **पहले और बाद में** खोलकर एक पेज पास से देखें, और सबसे छोटे अक्षर पढ़े जाएँ तो फ़ाइल सेव करें।',
      },
    ],
    tips: [
      'दस्तावेज़ काला-सफ़ेद हो तो **तस्वीरें बिना रंग की** पर निशान लगाएँ। स्कैन में इससे अक्सर काफ़ी और बचत होती है।',
      'फिर भी न समाए, तो [[pages]] से फ़ाइल के दो हिस्से करें और दोनों भेजें।',
      'मूल फ़ाइल सँभालकर रखें। छोटी कॉपी से वह वापस नहीं बन सकती।',
    ],
    questions: [
      {
        q: 'मेरी PDF छोटी क्यों नहीं हुई?',
        a: 'जिस PDF में सिर्फ़ टेक्स्ट हो वह पहले से छोटी होती है, इसलिए घटाने को कम बचता है। तब BitKit आपको आपकी ही फ़ाइल देता है, बड़ी फ़ाइल कभी नहीं।',
      },
      {
        q: 'क्या लिंक और फ़ॉर्म के खाने चलेंगे?',
        a: 'हाँ, लिंक और फ़ॉर्म के खाने बने रहते हैं। सिर्फ़ पेज को तस्वीर बनाने पर वे काम नहीं करते।',
      },
      {
        q: 'क्या पासवर्ड वाली PDF छोटी हो सकती है?',
        a: 'हाँ, अगर आपको पासवर्ड पता है। पेज आपसे पूछेगा। छोटी कॉपी पर पासवर्ड नहीं रहता। [[pdflock]] से फिर लगा लें।',
      },
    ],
  },
}
