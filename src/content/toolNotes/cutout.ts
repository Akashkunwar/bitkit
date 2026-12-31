import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop a photo with one clear subject.',
      'Choose Object or product, or Person, and allow the one-time download.',
      'Move the edge until it looks right, then save the picture.',
    ],
    opens: 'JPG, PNG, WebP and HEIC photos',
    saves: 'PNG with a see-through background',
    limits: [
      'Fine hair, glass and busy backgrounds are hard. Check the edges before you use the picture.',
      'It needs a connection the first time. After that it also works offline.',
    ],
    questions: [
      {
        q: 'Is my photo sent to a server?',
        a: 'No. Only the model comes to you. The [privacy page](/privacy) lists where it is downloaded from.',
      },
      {
        q: 'How do I get a white background?',
        a: 'Convert the PNG to JPG in [[image-convert]] and choose white as the fill colour.',
      },
      {
        q: 'It cut away part of my subject. What can I do?',
        a: 'Move the edge lower to keep more. If that does not help, try the other model or a photo with a plainer background.',
      },
    ],
  },
  hi: {
    steps: [
      'ऐसी फ़ोटो डालें जिसमें एक चीज़ साफ़ दिखे।',
      'चीज़ या प्रोडक्ट, या व्यक्ति चुनें, और एक बार के डाउनलोड की अनुमति दें।',
      'किनारा ठीक दिखने तक घटाएँ-बढ़ाएँ, फिर तस्वीर सेव करें।',
    ],
    opens: 'JPG, PNG, WebP और HEIC फ़ोटो',
    saves: 'पारदर्शी बैकग्राउंड वाली PNG',
    limits: [
      'बारीक बाल, काँच और भरा हुआ बैकग्राउंड मुश्किल होते हैं। इस्तेमाल से पहले किनारे देख लें।',
      'पहली बार इंटरनेट चाहिए। उसके बाद यह ऑफ़लाइन भी चलता है।',
    ],
    questions: [
      {
        q: 'क्या मेरी फ़ोटो सर्वर पर जाती है?',
        a: 'नहीं। सिर्फ़ मॉडल आपके पास आता है। [निजता पेज](/privacy) पर लिखा है कि वह कहाँ से डाउनलोड होता है।',
      },
      {
        q: 'सफ़ेद बैकग्राउंड कैसे मिले?',
        a: 'PNG को [[image-convert]] में JPG बनाएँ और भरने का रंग सफ़ेद चुनें।',
      },
      {
        q: 'मेरी चीज़ का कुछ हिस्सा कट गया। क्या करूँ?',
        a: 'ज़्यादा हिस्सा रखने के लिए किनारा कम करें। इससे न बने, तो दूसरा मॉडल या सादे बैकग्राउंड वाली फ़ोटो आज़माएँ।',
      },
    ],
  },
}

export default notes
