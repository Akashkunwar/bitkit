import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop your pictures, one or many.',
      'Choose the format to save as, and a smaller size if you want one.',
      'Convert, then download them one by one or as a ZIP.',
    ],
    opens: 'JPG, PNG, WebP, HEIC, AVIF, GIF, BMP, SVG and ICO, or anything else your browser can show',
    saves: 'JPG, PNG, WebP, AVIF and BMP',
    limits: [
      'Saving as AVIF works only in browsers that can write it. The page tells you when yours cannot.',
      'An animated GIF becomes one still picture.',
    ],
    questions: [
      {
        q: 'Which format should I choose?',
        a: 'JPG opens everywhere and suits photos. PNG suits drawings, logos and see-through pictures. WebP and AVIF are smaller and suit websites.',
      },
      {
        q: 'What happens to see-through areas in a JPG?',
        a: 'JPG cannot hold them, so they are filled with a colour you choose.',
      },
      {
        q: 'Is the location in my photo kept?',
        a: 'No. The picture is written again without its camera and location tags.',
      },
    ],
  },
  hi: {
    steps: [
      'एक या कई तस्वीरें डालें।',
      'जिस फ़ॉर्मैट में सेव करनी हो चुनें, और चाहें तो छोटा आकार भी।',
      'बदलें, फिर एक-एक करके या ZIP में डाउनलोड करें।',
    ],
    opens: 'JPG, PNG, WebP, HEIC, AVIF, GIF, BMP, SVG और ICO, या जो भी आपका ब्राउज़र दिखा सके',
    saves: 'JPG, PNG, WebP, AVIF और BMP',
    limits: [
      'AVIF में सेव करना सिर्फ़ उन ब्राउज़रों में होता है जो उसे लिख सकते हैं। आपका न कर सके, तो पेज बता देता है।',
      'चलने वाला GIF एक रुकी हुई तस्वीर बन जाता है।',
    ],
    questions: [
      {
        q: 'कौन सा फ़ॉर्मैट चुनूँ?',
        a: 'JPG हर जगह खुलता है और फ़ोटो के लिए ठीक है। PNG चित्र, लोगो और पारदर्शी तस्वीरों के लिए। WebP और AVIF छोटे होते हैं और वेबसाइट के लिए अच्छे हैं।',
      },
      {
        q: 'JPG में पारदर्शी हिस्सों का क्या होता है?',
        a: 'JPG उन्हें रख नहीं सकता, इसलिए वे आपके चुने रंग से भर जाते हैं।',
      },
      {
        q: 'क्या फ़ोटो की लोकेशन बनी रहती है?',
        a: 'नहीं। तस्वीर फिर से लिखी जाती है, कैमरा और लोकेशन के टैग के बिना।',
      },
    ],
  },
}

export default notes
