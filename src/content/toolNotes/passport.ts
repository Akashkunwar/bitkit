import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop a portrait with a plain, light background and the face in the middle.',
      'Choose a 4 × 6 inch or A4 sheet, and the number of copies.',
      'Download the sheet and print it on paper of the same size, without borders.',
    ],
    opens: 'Any picture your browser can show, such as JPG, PNG and WebP',
    saves: 'JPG sheet at 300 dots per inch',
    limits: [
      'Every photo is 2 × 2 inches (51 × 51 mm). Some countries ask for another size, such as 35 × 45 mm.',
      'The size is right, but the background, light and expression are up to you and the office that checks them.',
    ],
    questions: [
      {
        q: 'How many photos fit on one sheet?',
        a: 'Six on 4 × 6 inches and twelve on A4.',
      },
      {
        q: 'My printed photos are too small. Why?',
        a: 'The printer made the page smaller to leave a border. Choose the sheet’s own paper size and no borders, then measure one photo. It should be 51 mm wide.',
      },
      {
        q: 'I need a digital photo, not a print.',
        a: 'Use [[compress]] and type the pixels and the file size the form asks for.',
      },
    ],
  },
  hi: {
    steps: [
      'सादे, हल्के बैकग्राउंड वाली फ़ोटो डालें, जिसमें चेहरा बीच में हो।',
      '4 × 6 इंच या A4 शीट चुनें, और कितनी कॉपियाँ चाहिए।',
      'शीट डाउनलोड करें और उसी आकार के पेपर पर बिना बॉर्डर के छापें।',
    ],
    opens: 'हर वह तस्वीर जो आपका ब्राउज़र दिखा सके, जैसे JPG, PNG और WebP',
    saves: '300 डॉट प्रति इंच की JPG शीट',
    limits: [
      'हर फ़ोटो 2 × 2 इंच (51 × 51 मिमी) की है। कुछ देश दूसरा आकार माँगते हैं, जैसे 35 × 45 मिमी।',
      'आकार सही रहता है, पर बैकग्राउंड, रोशनी और चेहरे के भाव आप पर और जाँचने वाले दफ़्तर पर हैं।',
    ],
    questions: [
      {
        q: 'एक शीट पर कितनी फ़ोटो आती हैं?',
        a: '4 × 6 इंच पर छह और A4 पर बारह।',
      },
      {
        q: 'छपी हुई फ़ोटो छोटी क्यों निकलीं?',
        a: 'प्रिंटर ने बॉर्डर छोड़ने के लिए पेज को छोटा कर दिया। शीट वाला ही पेपर और बिना बॉर्डर का विकल्प चुनें, फिर एक फ़ोटो नापें। वह 51 मिमी चौड़ी होनी चाहिए।',
      },
      {
        q: 'मुझे प्रिंट नहीं, डिजिटल फ़ोटो चाहिए।',
        a: '[[compress]] खोलें और फ़ॉर्म जितने पिक्सेल और फ़ाइल आकार माँगे, लिखें।',
      },
    ],
  },
}

export default notes
