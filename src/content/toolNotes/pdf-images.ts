import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop one PDF or several and pick the pages you want, or keep them all.',
      'Choose the format and how the pages are saved: one picture each, or one long picture.',
      'Download one page, or all of them together in a ZIP with a folder for each PDF.',
    ],
    opens: 'PDF, also with a password if you know it',
    saves: 'PNG, JPEG, WebP, TIFF or SVG',
    limits: [
      'Text becomes part of the picture and can no longer be selected. In an SVG it becomes shapes.',
      'Many pages at 300 DPI need a lot of memory. On a phone, do a few pages at a time.',
      'A long picture has a largest size. With many pages it comes out less sharp, and the page tells you.',
    ],
    questions: [
      {
        q: 'PNG or JPEG?',
        a: 'PNG keeps text and drawings sharp. JPEG makes smaller files and suits photos and scans.',
      },
      {
        q: 'When do I need TIFF?',
        a: 'When a printer, an office or a court asks for it. One TIFF can hold every page. Black and white uses fax Group 4, the usual kind for filings.',
      },
      {
        q: 'Is the SVG a real drawing?',
        a: 'Yes. Lines and letters stay sharp at any size. A few effects cannot be drawn in SVG; such a page is put in as a sharp picture, and you are told which one.',
      },
      {
        q: 'Which DPI should I choose?',
        a: '150 looks sharp on a screen. Choose 300 for printing.',
      },
      {
        q: 'Can I get only the photos that are inside the PDF?',
        a: 'Yes. Use the option to extract the pictures inside. It saves them as they are stored, not as whole pages.',
      },
    ],
  },
  hi: {
    steps: [
      'एक या कई PDF डालें और जो पेज चाहिए चुनें, या सब रहने दें।',
      'फ़ॉर्मेट चुनें, और यह भी कि हर पेज अलग मिले या सब एक लंबी तस्वीर में।',
      'एक पेज डाउनलोड करें, या सब एक साथ ZIP में, हर PDF का अलग फ़ोल्डर।',
    ],
    opens: 'PDF, पासवर्ड पता हो तो पासवर्ड वाली भी',
    saves: 'PNG, JPEG, WebP, TIFF या SVG',
    limits: [
      'टेक्स्ट तस्वीर का हिस्सा बन जाता है और चुना नहीं जा सकता। SVG में अक्षर आकृतियाँ बन जाते हैं।',
      '300 DPI पर बहुत से पेज ज़्यादा मेमरी लेते हैं। फ़ोन पर एक बार में कुछ ही पेज करें।',
      'लंबी तस्वीर के आकार की एक हद है। पेज बहुत हों तो वह कम साफ़ बनती है, और पेज यह बता देता है।',
    ],
    questions: [
      {
        q: 'PNG लूँ या JPEG?',
        a: 'PNG में टेक्स्ट और रेखाचित्र साफ़ रहते हैं। JPEG की फ़ाइल छोटी होती है और फ़ोटो व स्कैन के लिए ठीक है।',
      },
      {
        q: 'TIFF कब चाहिए?',
        a: 'जब प्रिंटर, दफ़्तर या अदालत माँगे। एक TIFF में सारे पेज आ सकते हैं। काला-सफ़ेद में फ़ैक्स Group 4 है, जो फ़ाइलिंग में आम है।',
      },
      {
        q: 'क्या SVG सचमुच रेखाओं से बनता है?',
        a: 'हाँ। रेखाएँ और अक्षर हर आकार पर साफ़ रहते हैं। कुछ असर SVG में नहीं बन सकते; ऐसा पेज साफ़ तस्वीर के रूप में रखा जाता है, और आपको बताया जाता है कि कौन सा।',
      },
      {
        q: 'कितना DPI चुनूँ?',
        a: 'स्क्रीन पर 150 साफ़ दिखता है। छापने के लिए 300 चुनें।',
      },
      {
        q: 'क्या सिर्फ़ PDF के अंदर की फ़ोटो मिल सकती हैं?',
        a: 'हाँ। अंदर की तस्वीरें निकालने वाला विकल्प चुनें। वे वैसी ही सेव होती हैं जैसी फ़ाइल में रखी हैं, पूरे पेज की तरह नहीं।',
      },
    ],
  },
}

export default notes
