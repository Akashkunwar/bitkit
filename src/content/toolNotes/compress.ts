import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop one picture or many.',
      'Choose Small, Balanced or Best. For a form, switch to **A size limit** and pick a ready size, or type your own, such as `50 KB`.',
      'Compress, look at before and after, and download. Many pictures come as one ZIP.',
    ],
    opens: 'Any picture your browser can show, such as JPG, PNG, WebP, GIF and AVIF, and HEIC photos',
    saves: 'JPEG, WebP or PNG',
    limits: [
      'A photo saved as PNG stays large. Under a small limit it first loses colours, and pixels only if you say so. Choose JPEG or WebP for photos.',
      'JPEG has no see-through areas. They turn white.',
      'A moving GIF or WebP keeps only its first picture here. Use [[gifedit]] to keep it moving.',
      'The ready sizes come from official notices, and those change. Check the current notice for your exam.',
    ],
    questions: [
      {
        q: 'Why did it keep my original picture?',
        a: 'It was already well compressed, and a new copy would have been bigger. You still get it without its hidden tags.',
      },
      {
        q: 'How do I get exactly 200 × 200 pixels?',
        a: 'Choose **Set a size** and type 200 in both boxes. **Fill and crop** trims the edges, and **Add borders** keeps the whole picture.',
      },
      {
        q: 'The form says my file is too small. What now?',
        a: 'Type the smallest size too. The quality goes up first, and if that is not enough the file is filled up with empty data. The picture stays the same.',
      },
      {
        q: 'Does it change my original file?',
        a: 'No. You get a new file, and the original stays where it was.',
      },
      {
        q: 'Can I do a whole folder?',
        a: 'Yes, in browsers that let a page open a folder, such as Chrome and Edge on a computer.',
      },
    ],
  },
  hi: {
    steps: [
      'एक या कई तस्वीरें डालें।',
      '“सबसे छोटी”, “संतुलित” या “सबसे अच्छी” चुनें। फ़ॉर्म के लिए **तय सीमा** पर जाएँ और तैयार आकार चुनें, या अपना लिखें, जैसे `50 KB`।',
      'छोटा करें, पहले और बाद की तस्वीर देखें और डाउनलोड करें। कई तस्वीरें एक ZIP में मिलती हैं।',
    ],
    opens: 'हर वह तस्वीर जो आपका ब्राउज़र दिखा सकता है, जैसे JPG, PNG, WebP, GIF और AVIF, और HEIC फ़ोटो',
    saves: 'JPEG, WebP या PNG',
    limits: [
      'PNG में सेव की गई फ़ोटो बड़ी रहती है। छोटी सीमा के लिए पहले रंग घटते हैं, और पिक्सेल सिर्फ़ आपके कहने पर। फ़ोटो के लिए JPEG या WebP चुनें।',
      'JPEG में पारदर्शी हिस्से नहीं होते। वे सफ़ेद हो जाते हैं।',
      'चलती GIF या WebP की यहाँ सिर्फ़ पहली तस्वीर रहती है। उसे चलता रखने के लिए [[gifedit]] देखें।',
      'तैयार आकार आधिकारिक सूचनाओं से हैं, और वे बदलती रहती हैं। अपनी परीक्षा की ताज़ा सूचना ज़रूर देखें।',
    ],
    questions: [
      {
        q: 'मूल तस्वीर ही क्यों रखी गई?',
        a: 'वह पहले से अच्छी तरह कंप्रेस थी और नई कॉपी बड़ी बनती। फिर भी वह आपको छिपे टैग के बिना मिलती है।',
      },
      {
        q: 'ठीक 200 × 200 पिक्सेल कैसे पाऊँ?',
        a: '**आकार तय करें** चुनें और दोनों खानों में 200 लिखें। **भरें और काटें** से किनारे कटते हैं, और **किनारा जोड़ें** से पूरी तस्वीर रहती है।',
      },
      {
        q: 'फ़ॉर्म कहता है कि फ़ाइल बहुत छोटी है। अब क्या करूँ?',
        a: 'सबसे छोटा आकार भी लिखें। पहले क्वालिटी बढ़ती है, और कम पड़े तो फ़ाइल में खाली डेटा जुड़ता है। तस्वीर वैसी ही रहती है।',
      },
      {
        q: 'क्या मेरी मूल फ़ाइल बदलती है?',
        a: 'नहीं। आपको नई फ़ाइल मिलती है और मूल फ़ाइल जहाँ थी वहीं रहती है।',
      },
      {
        q: 'क्या पूरा फ़ोल्डर एक साथ हो सकता है?',
        a: 'हाँ, उन ब्राउज़रों में जो पेज को फ़ोल्डर खोलने देते हैं, जैसे कंप्यूटर पर Chrome और Edge।',
      },
    ],
  },
}

export default notes
