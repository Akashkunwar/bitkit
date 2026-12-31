import type { Guide } from './types'

export const passwordPdf: Guide = {
  slug: 'put-a-password-on-a-pdf',
  tools: ['pdflock', 'password'],
  updated: '2026-12-23',
  en: {
    intro:
      'A password keeps a PDF closed to anyone who gets hold of the file, for example when an email goes to the wrong person. You can also take a password off, as long as you know it.',
    steps: [
      {
        title: 'Open the PDF',
        text: 'Go to [[pdflock]] and choose the file. The page tells you if it already has a password.',
      },
      {
        title: 'Make a strong password',
        text: 'Length matters most. Four or five words that do not belong together, or 16 random characters from [[password]], are both good.',
      },
      {
        title: 'Protect it',
        text: 'Choose **Protect**, type the open password twice, and download the new file. It is locked with AES-256.',
      },
      {
        title: 'Test it',
        text: 'Open the new file in another app. It should ask for the password before it shows anything.',
      },
      {
        title: 'Send the password another way',
        text: 'If the file goes by email, give the password by phone or in a message. Never put both in the same email.',
      },
    ],
    tips: [
      'Write the password down somewhere safe. Nobody can recover it for you, BitKit included.',
      'Limits such as “no printing” are only a request. Many apps ignore them, so use an open password for anything private.',
      'Keep an unlocked copy for yourself in a safe place.',
    ],
    questions: [
      {
        q: 'How do I remove a password?',
        a: 'Open the file in [[pdflock]], choose **Remove password**, and type the password. You get a copy that opens for everyone.',
      },
      {
        q: 'I forgot the password. Can BitKit break it?',
        a: 'No. It does not guess or crack passwords.',
      },
      {
        q: 'Will the file open on every phone?',
        a: 'Current PDF readers open AES-256 files. Very old ones, from before about 2010, may not.',
      },
    ],
  },
  hi: {
    intro:
      'पासवर्ड से PDF उन लोगों के लिए बंद रहती है जिनके हाथ फ़ाइल गलती से लग जाए, जैसे ईमेल गलत व्यक्ति को चला जाए। पासवर्ड पता हो तो उसे हटा भी सकते हैं।',
    steps: [
      {
        title: 'PDF खोलें',
        text: '[[pdflock]] खोलें और फ़ाइल चुनें। पेज बता देता है कि उस पर पहले से पासवर्ड है या नहीं।',
      },
      {
        title: 'मज़बूत पासवर्ड बनाएँ',
        text: 'सबसे ज़रूरी है लंबाई। आपस में बेमेल चार-पाँच शब्द, या [[password]] से बने 16 अक्षर, दोनों अच्छे हैं।',
      },
      {
        title: 'पासवर्ड लगाएँ',
        text: '**Protect** चुनें, खोलने का पासवर्ड दो बार लिखें और नई फ़ाइल डाउनलोड करें। वह AES-256 से बंद होती है।',
      },
      {
        title: 'जाँचें',
        text: 'नई फ़ाइल किसी दूसरे ऐप में खोलें। कुछ भी दिखाने से पहले उसे पासवर्ड पूछना चाहिए।',
      },
      {
        title: 'पासवर्ड दूसरे रास्ते से भेजें',
        text: 'फ़ाइल ईमेल से भेजें तो पासवर्ड फ़ोन पर या मैसेज में बताएँ। दोनों एक ही ईमेल में कभी न रखें।',
      },
    ],
    tips: [
      'पासवर्ड किसी सुरक्षित जगह लिख लें। उसे कोई वापस नहीं ला सकता, BitKit भी नहीं।',
      '“छपाई मना है” जैसी रोक सिर्फ़ एक अनुरोध है। कई ऐप इसे नहीं मानते, इसलिए निजी चीज़ पर खोलने का पासवर्ड ही लगाएँ।',
      'अपने लिए बिना पासवर्ड वाली एक कॉपी सुरक्षित जगह रखें।',
    ],
    questions: [
      {
        q: 'पासवर्ड कैसे हटाऊँ?',
        a: 'फ़ाइल [[pdflock]] में खोलें, **Remove password** चुनें और पासवर्ड लिखें। आपको ऐसी कॉपी मिलेगी जो सबके लिए खुलती है।',
      },
      {
        q: 'पासवर्ड भूल गया हूँ। क्या BitKit उसे तोड़ सकता है?',
        a: 'नहीं। यह पासवर्ड का अंदाज़ा नहीं लगाता और उसे तोड़ता नहीं।',
      },
      {
        q: 'क्या फ़ाइल हर फ़ोन पर खुलेगी?',
        a: 'आज के PDF रीडर AES-256 वाली फ़ाइलें खोलते हैं। लगभग 2010 से पहले के बहुत पुराने रीडर शायद न खोलें।',
      },
    ],
  },
}
