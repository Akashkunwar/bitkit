import type { Guide } from './types'

export const hideDetails: Guide = {
  slug: 'hide-private-details-before-sharing',
  tools: ['markup', 'pdf', 'strip'],
  updated: '2026-12-23',
  en: {
    intro:
      'Before you share a screenshot, a bill or an ID card, cover the parts that are nobody’s business. Done the wrong way, the hidden words can still be read. This is the safe way.',
    steps: [
      {
        title: 'Decide what to hide',
        text: 'Look for names, addresses, phone numbers, account and card numbers, signatures, faces, and codes such as QR and bar codes, which can be read by any phone.',
      },
      {
        title: 'For a picture or screenshot',
        text: 'Open it in [[markup]], choose **Redact**, and drag a black box over each part. The black replaces the picture underneath, so nothing is left to uncover.',
      },
      {
        title: 'For a PDF',
        text: 'Open it in [[pdf]], choose **Redact**, and drag over the words, or search for them and black out every match at once. When you download, each page with a box becomes a picture, so the words are gone from the file too.',
      },
      {
        title: 'Check the saved copy',
        text: 'Open the file you are about to send. In a PDF, try to select and copy the text around the box. Nothing hidden should come along.',
      },
    ],
    tips: [
      'Use blur only for faces and backgrounds. Blurred or pixelated words can sometimes be worked out.',
      'A white box over text in a PDF only covers it. The words are still in the file and can be copied.',
      'Photos can carry a location. Run them through [[strip]] as well.',
      'Hide the same detail everywhere it appears. A name is often in the header, the footer and the file name.',
    ],
    questions: [
      {
        q: 'Can someone remove the black box later?',
        a: 'Not from a file saved with Redact in these two tools. The part under the box is not in the saved file.',
      },
      {
        q: 'Why is the text on a redacted page no longer selectable?',
        a: 'The whole page is saved as a picture. That is what makes sure no hidden words stay behind. Pages without a box keep their text.',
      },
      {
        q: 'I drew black over text with my phone’s pen. Is that safe?',
        a: 'Not always. Some pens are slightly see-through, and brightening the picture can show the words again. A solid box is safer.',
      },
    ],
  },
  hi: {
    intro:
      'स्क्रीनशॉट, बिल या पहचान पत्र शेयर करने से पहले वे हिस्से ढक दें जो किसी और के काम के नहीं हैं। गलत तरीके से ढके शब्द फिर भी पढ़े जा सकते हैं। सुरक्षित तरीका यह है।',
    steps: [
      {
        title: 'तय करें कि क्या छिपाना है',
        text: 'नाम, पता, फ़ोन नंबर, खाता और कार्ड नंबर, हस्ताक्षर, चेहरे, और QR या बारकोड देखें, जिन्हें कोई भी फ़ोन पढ़ सकता है।',
      },
      {
        title: 'तस्वीर या स्क्रीनशॉट के लिए',
        text: 'उसे [[markup]] में खोलें, **छिपाएँ** चुनें और हर हिस्से पर खींचकर काला बॉक्स बनाएँ। काला रंग नीचे की तस्वीर की जगह ले लेता है, इसलिए बाद में हटाकर देखने को कुछ नहीं बचता।',
      },
      {
        title: 'PDF के लिए',
        text: 'उसे [[pdf]] में खोलें, **काला बॉक्स** चुनें और शब्दों पर खींचें, या उन्हें ढूँढकर सब एक साथ काले करें। डाउनलोड करने पर बॉक्स वाला हर पेज तस्वीर बन जाता है, इसलिए शब्द फ़ाइल से भी हट जाते हैं।',
      },
      {
        title: 'सेव की हुई कॉपी जाँचें',
        text: 'जो फ़ाइल भेजनी है, उसे खोलें। PDF में बॉक्स के आस-पास का टेक्स्ट चुनकर कॉपी करने की कोशिश करें। छिपा हुआ कुछ भी साथ नहीं आना चाहिए।',
      },
    ],
    tips: [
      'धुंधला करना सिर्फ़ चेहरे और बैकग्राउंड के लिए रखें। धुंधले या पिक्सेल वाले शब्द कभी-कभी समझ में आ जाते हैं।',
      'PDF में टेक्स्ट पर सफ़ेद बॉक्स उसे सिर्फ़ ढकता है। शब्द फ़ाइल में रहते हैं और कॉपी हो सकते हैं।',
      'फ़ोटो में लोकेशन हो सकती है। उसे [[strip]] से भी गुज़ारें।',
      'वही जानकारी हर जगह छिपाएँ। नाम अक्सर ऊपर, नीचे और फ़ाइल के नाम में भी होता है।',
    ],
    questions: [
      {
        q: 'क्या कोई बाद में काला बॉक्स हटा सकता है?',
        a: 'इन दोनों टूल से सेव की हुई फ़ाइल में नहीं। बॉक्स के नीचे का हिस्सा सेव की हुई फ़ाइल में होता ही नहीं।',
      },
      {
        q: 'बॉक्स वाले पेज का टेक्स्ट अब चुना क्यों नहीं जाता?',
        a: 'पूरा पेज तस्वीर बनकर सेव होता है। इसी से पक्का होता है कि कोई छिपा शब्द पीछे न रहे। बिना बॉक्स वाले पेजों का टेक्स्ट बना रहता है।',
      },
      {
        q: 'मैंने फ़ोन के पेन से टेक्स्ट पर काला रंग फेरा। क्या यह सुरक्षित है?',
        a: 'हमेशा नहीं। कुछ पेन थोड़े पारदर्शी होते हैं, और तस्वीर की चमक बढ़ाने पर शब्द फिर दिख सकते हैं। पूरा काला बॉक्स ज़्यादा सुरक्षित है।',
      },
    ],
  },
}
