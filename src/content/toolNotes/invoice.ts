import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Enter who the invoice is from, who it is for, its number and the dates.',
      'Add a line for each item, with its quantity and rate.',
      'Set the tax and any discount, then download the PDF.',
    ],
    saves: 'PDF',
    limits: [
      'One draft is kept in this browser when you press Save draft. Download each invoice you send.',
      'BitKit does not know the tax rules of your country. Check what an invoice must show where you live.',
    ],
    questions: [
      {
        q: 'Is this a valid tax invoice?',
        a: 'That depends on your country. Many places need a tax number, a running invoice number and the tax shown for each rate. Compare the PDF with the official rules or ask an accountant.',
      },
      {
        q: 'Does BitKit keep a copy of my invoices?',
        a: 'No. Nothing is sent to us. Only the draft you save stays in this browser.',
      },
      {
        q: 'How should I number my invoices?',
        a: 'Use a simple series without gaps, such as 2026-001 and 2026-002.',
      },
    ],
  },
  hi: {
    steps: [
      'लिखें कि बिल किसकी तरफ़ से है, किसके लिए है, उसका नंबर और तारीख़ें।',
      'हर चीज़ के लिए एक पंक्ति जोड़ें, मात्रा और दर के साथ।',
      'टैक्स और छूट तय करें, फिर PDF डाउनलोड करें।',
    ],
    saves: 'PDF',
    limits: [
      'मसौदा सहेजें दबाने पर इस ब्राउज़र में एक मसौदा रहता है। भेजा गया हर बिल डाउनलोड कर लें।',
      'BitKit आपके देश के टैक्स नियम नहीं जानता। देख लें कि आपके यहाँ बिल पर क्या-क्या होना चाहिए।',
    ],
    questions: [
      {
        q: 'क्या यह मान्य टैक्स बिल है?',
        a: 'यह आपके देश पर निर्भर है। कई जगह टैक्स नंबर, क्रम वाला बिल नंबर और हर दर का टैक्स दिखाना ज़रूरी है। PDF को आधिकारिक नियमों से मिलाएँ या अकाउंटेंट से पूछें।',
      },
      {
        q: 'क्या BitKit मेरे बिलों की कॉपी रखता है?',
        a: 'नहीं। हमें कुछ नहीं भेजा जाता। सिर्फ़ आपका सेव किया मसौदा इस ब्राउज़र में रहता है।',
      },
      {
        q: 'बिल के नंबर कैसे रखूँ?',
        a: 'बिना छूटे सीधा क्रम रखें, जैसे 2026-001 और 2026-002।',
      },
    ],
  },
}

export default notes
