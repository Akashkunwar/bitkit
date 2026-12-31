import type { Guide } from './types'

export const photoLocation: Guide = {
  slug: 'remove-location-from-photos',
  tools: ['strip', 'exif'],
  updated: '2026-12-23',
  en: {
    intro:
      'A phone photo can carry the exact place it was taken, the time and the phone model, all hidden inside the file. If you post a photo of something you are selling, that place may be your home.',
    steps: [
      {
        title: 'See what is inside',
        text: 'Open [[exif]] and choose the photo. It lists the hidden tags and says plainly whether a location was found.',
      },
      {
        title: 'Make a clean copy',
        text: 'Open [[strip]], choose the photo, and download the copy. JPEG, PNG and WebP photos are cleaned without lowering their quality.',
      },
      {
        title: 'Check the copy',
        text: 'Open the clean copy in [[exif]] once more. It should find no location.',
      },
      {
        title: 'Share the copy, not the original',
        text: 'Keep the original for yourself. The date and place in it are useful for your own album.',
      },
    ],
    tips: [
      'Look at the picture as well. A street sign, a number plate or a school badge gives a place away too. Cover it with Redact in [[markup]].',
      'You can stop the camera from saving places in your phone’s settings, under location access for the camera.',
      'Sending a photo as a file or document in a chat app usually keeps the tags.',
    ],
    questions: [
      {
        q: 'Do social networks remove the location themselves?',
        a: 'Many do for the copy other people see, but they still receive the full file from you. Cleaning it first means they never get it.',
      },
      {
        q: 'Does this remove a watermark or an AI mark?',
        a: 'No. It removes information stored beside the picture. Marks that are part of the picture itself stay.',
      },
      {
        q: 'Which photo formats work?',
        a: 'JPEG, PNG, WebP, HEIC, AVIF and TIFF can be checked. JPEG, PNG and WebP are cleaned in place, and other formats are saved as a new PNG.',
      },
    ],
  },
  hi: {
    intro:
      'फ़ोन की फ़ोटो के अंदर छिपी हुई जानकारी हो सकती है: वह ठीक किस जगह खींची गई, कब, और किस फ़ोन से। अगर आप बेचने वाली किसी चीज़ की फ़ोटो डालते हैं, तो वह जगह आपका घर हो सकती है।',
    steps: [
      {
        title: 'देखें कि अंदर क्या है',
        text: '[[exif]] खोलें और फ़ोटो चुनें। यह छिपे टैग दिखाता है और साफ़ बताता है कि लोकेशन मिली या नहीं।',
      },
      {
        title: 'साफ़ कॉपी बनाएँ',
        text: '[[strip]] खोलें, फ़ोटो चुनें और कॉपी डाउनलोड करें। JPEG, PNG और WebP फ़ोटो की क्वालिटी इसमें नहीं घटती।',
      },
      {
        title: 'कॉपी जाँचें',
        text: 'साफ़ कॉपी को एक बार फिर [[exif]] में खोलें। अब लोकेशन नहीं मिलनी चाहिए।',
      },
      {
        title: 'कॉपी शेयर करें, मूल फ़ोटो नहीं',
        text: 'मूल फ़ोटो अपने पास रखें। उसकी तारीख़ और जगह आपके अपने एल्बम के काम की है।',
      },
    ],
    tips: [
      'तस्वीर को भी ध्यान से देखें। सड़क का बोर्ड, गाड़ी का नंबर या स्कूल का बैज भी जगह बता देता है। उसे [[markup]] में “छिपाएँ” से ढकें।',
      'कैमरा जगह सेव न करे, इसके लिए फ़ोन की सेटिंग में कैमरे की लोकेशन अनुमति बंद करें।',
      'चैट ऐप में फ़ोटो को फ़ाइल या दस्तावेज़ की तरह भेजने पर टैग अक्सर बने रहते हैं।',
    ],
    questions: [
      {
        q: 'क्या सोशल साइटें लोकेशन खुद हटा देती हैं?',
        a: 'कई साइटें दूसरों को दिखने वाली कॉपी से हटाती हैं, लेकिन आपसे पूरी फ़ाइल उन्हें मिल ही जाती है। पहले साफ़ करने पर वह उन तक पहुँचती ही नहीं।',
      },
      {
        q: 'क्या इससे वॉटरमार्क या AI का निशान हटता है?',
        a: 'नहीं। यह तस्वीर के साथ रखी जानकारी हटाता है। जो निशान तस्वीर का ही हिस्सा हैं, वे रहते हैं।',
      },
      {
        q: 'कौन से फ़ॉर्मैट चलते हैं?',
        a: 'JPEG, PNG, WebP, HEIC, AVIF और TIFF जाँचे जा सकते हैं। JPEG, PNG और WebP वैसे ही साफ़ होते हैं, बाकी नई PNG के रूप में सेव होते हैं।',
      },
    ],
  },
}
