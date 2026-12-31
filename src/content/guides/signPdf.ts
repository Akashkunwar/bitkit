import type { Guide } from './types'

export const signPdf: Guide = {
  slug: 'sign-a-pdf-without-printing',
  tools: ['pdf', 'signrequest', 'pdflock'],
  updated: '2026-12-30',
  en: {
    intro:
      'You do not need a printer, a scanner or an account to put your signature on a PDF. Draw it with a finger or a mouse, place it on the page, and save the signed copy.',
    steps: [
      {
        title: 'Open the document',
        text: 'Go to [[pdf]] and choose the PDF. Pick the page that needs your signature from the list of pages.',
      },
      {
        title: 'Draw your signature',
        text: 'Choose **Sign** and draw in the box, or type your name to get it in a handwriting style. Then press the button to use it.',
      },
      {
        title: 'Place it',
        text: 'Click or tap the page where the signature belongs. If it lands in the wrong spot, drag it to where it should be.',
      },
      {
        title: 'Add the date and your name',
        text: 'Choose **Text**, click the page where the date goes, and type it. Do the same for your name if the document asks for it.',
      },
      {
        title: 'Download and keep both copies',
        text: 'Save the signed file, open it once to check it, and keep the unsigned original as well.',
      },
    ],
    tips: [
      'On a phone, turn it sideways before you draw. The box gets wider and the signature looks more natural.',
      'To stop people from opening the signed file, add a password with [[pdflock]].',
      'Agree on how you will send it. A signed PDF in an email can be read by anyone who gets that email.',
    ],
    questions: [
      {
        q: 'Is this a legal signature?',
        a: 'In many places a drawn signature is accepted for everyday agreements, but some documents need a certified digital signature or paper. Ask the person who needs it. This tool adds a picture of your signature, not a digital certificate.',
      },
      {
        q: 'Can the other person sign too?',
        a: 'Yes. Use [[signrequest]] to mark where each person should sign. You send the file yourself, because BitKit has no accounts and no server.',
      },
      {
        q: 'Does BitKit keep my signature?',
        a: 'Only if you tick the box that says so. Then it stays in this browser for next time, and you can remove it there. Otherwise it is gone when you close the tab.',
      },
    ],
  },
  hi: {
    intro:
      'PDF पर हस्ताक्षर करने के लिए न प्रिंटर चाहिए, न स्कैनर, न अकाउंट। उंगली या माउस से हस्ताक्षर बनाएँ, पेज पर रखें और हस्ताक्षर वाली कॉपी सेव करें।',
    steps: [
      {
        title: 'दस्तावेज़ खोलें',
        text: '[[pdf]] खोलें और PDF चुनें। पेजों की सूची से वह पेज चुनें जिस पर हस्ताक्षर चाहिए।',
      },
      {
        title: 'हस्ताक्षर बनाएँ',
        text: '**हस्ताक्षर** चुनें और खाने में हस्ताक्षर करें, या नाम टाइप करें ताकि वह हाथ की लिखावट जैसा दिखे। फिर उसे इस्तेमाल करने वाला बटन दबाएँ।',
      },
      {
        title: 'सही जगह रखें',
        text: 'पेज पर जहाँ हस्ताक्षर चाहिए, वहाँ क्लिक या टैप करें। गलत जगह लग जाए, तो उसे खींचकर सही जगह ले जाएँ।',
      },
      {
        title: 'तारीख़ और नाम जोड़ें',
        text: '**टेक्स्ट** चुनें, पेज पर जहाँ तारीख़ चाहिए वहाँ दबाएँ और उसे लिखें। दस्तावेज़ माँगे तो नाम भी इसी तरह जोड़ें।',
      },
      {
        title: 'डाउनलोड करें और दोनों कॉपियाँ रखें',
        text: 'हस्ताक्षर वाली फ़ाइल सेव करें, एक बार खोलकर देखें, और बिना हस्ताक्षर वाली मूल फ़ाइल भी सँभालकर रखें।',
      },
    ],
    tips: [
      'फ़ोन पर हस्ताक्षर बनाने से पहले उसे आड़ा कर लें। खाना चौड़ा हो जाता है और हस्ताक्षर ज़्यादा असली लगता है।',
      'हस्ताक्षर वाली फ़ाइल हर कोई न खोल पाए, इसके लिए [[pdflock]] से पासवर्ड लगाएँ।',
      'भेजने का तरीका सोच-समझकर चुनें। ईमेल में भेजी PDF उसे पाने वाला कोई भी पढ़ सकता है।',
    ],
    questions: [
      {
        q: 'क्या यह क़ानूनी हस्ताक्षर है?',
        a: 'कई जगह रोज़मर्रा के समझौतों में बनाया हुआ हस्ताक्षर मान लिया जाता है, लेकिन कुछ दस्तावेज़ों में प्रमाणित डिजिटल हस्ताक्षर या काग़ज़ चाहिए। जिसे दस्तावेज़ देना है, उससे पूछ लें। यह टूल आपके हस्ताक्षर की तस्वीर जोड़ता है, डिजिटल सर्टिफ़िकेट नहीं।',
      },
      {
        q: 'क्या दूसरा व्यक्ति भी हस्ताक्षर कर सकता है?',
        a: 'हाँ। [[signrequest]] से बताएँ कि किसे कहाँ हस्ताक्षर करने हैं। फ़ाइल आपको खुद भेजनी होगी, क्योंकि BitKit में न अकाउंट हैं, न सर्वर।',
      },
      {
        q: 'क्या BitKit मेरा हस्ताक्षर रखता है?',
        a: 'सिर्फ़ तब, जब आप उसे रखने वाले खाने पर निशान लगाएँ। तब वह अगली बार के लिए इसी ब्राउज़र में रहता है और आप उसे वहीं से मिटा सकते हैं। नहीं तो टैब बंद करते ही हट जाता है।',
      },
    ],
  },
}
