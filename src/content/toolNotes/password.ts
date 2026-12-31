import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Choose Password, API token or PIN.',
      'Set the length and the kinds of characters.',
      'Copy one of the results, or make new ones.',
    ],
    limits: [
      'Passwords are 8 to 128 characters long, and PINs 4 to 12 digits.',
      'BitKit does not store what it makes. Save it in a password manager before you leave the page.',
    ],
    questions: [
      {
        q: 'How long should a password be?',
        a: 'At least 16 random characters for anything that matters. Length helps more than symbols do.',
      },
      {
        q: 'Are the passwords really random?',
        a: 'Yes. They come from the secure random source of your browser, the same one used for encryption.',
      },
      {
        q: 'Can anyone see the passwords I make?',
        a: 'They are made in your browser and not sent anywhere. Only someone looking at your screen or your clipboard could see them.',
      },
      {
        q: 'Why leave out look-alikes?',
        a: 'Letters such as l, I and 1, or O and 0, are easy to mix up when you have to read a password aloud or type it by hand.',
      },
    ],
  },
  hi: {
    steps: [
      'Password, API token या PIN चुनें।',
      'लंबाई और अक्षरों के प्रकार तय करें।',
      'कोई एक नतीजा कॉपी करें, या नए बनाएँ।',
    ],
    limits: [
      'पासवर्ड 8 से 128 अक्षर का, और PIN 4 से 12 अंक का होता है।',
      'BitKit बनाया हुआ पासवर्ड नहीं रखता। पेज छोड़ने से पहले उसे पासवर्ड मैनेजर में सेव करें।',
    ],
    questions: [
      {
        q: 'पासवर्ड कितना लंबा होना चाहिए?',
        a: 'ज़रूरी चीज़ों के लिए कम से कम 16 बेतरतीब अक्षर। चिह्नों से ज़्यादा फ़ायदा लंबाई से होता है।',
      },
      {
        q: 'क्या पासवर्ड सच में बेतरतीब हैं?',
        a: 'हाँ। वे आपके ब्राउज़र के सुरक्षित रैंडम स्रोत से बनते हैं, वही जो एन्क्रिप्शन में काम आता है।',
      },
      {
        q: 'क्या मेरे बनाए पासवर्ड कोई देख सकता है?',
        a: 'वे आपके ब्राउज़र में बनते हैं और कहीं नहीं भेजे जाते। सिर्फ़ वही देख सकता है जो आपकी स्क्रीन या क्लिपबोर्ड देख रहा हो।',
      },
      {
        q: 'एक जैसे दिखने वाले अक्षर क्यों हटाएँ?',
        a: 'l, I और 1, या O और 0 जैसे अक्षर पासवर्ड बोलकर बताते या हाथ से लिखते समय आपस में मिल जाते हैं।',
      },
    ],
  },
}

export default notes
