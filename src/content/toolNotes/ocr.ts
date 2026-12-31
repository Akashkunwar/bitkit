import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop scanned PDFs, photos or screenshots. You can add several at once.',
      'Choose the language on the page and allow its one-time download.',
      'Compare the text with the picture and correct it where needed.',
      'Copy it, or save it as text, for Word, or as a PDF you can search.',
    ],
    opens: 'PDF, also with a password if you know it, and pictures such as JPG, PNG and WebP',
    saves: 'Searchable PDF, Word (.docx) and plain text',
    limits: [
      'It reads print, not handwriting.',
      'It can misread a number, most often in small or blurred print. Check amounts, dates and phone numbers.',
      'The Word file has the words, not the look of the page.',
      'Languages: English, Hindi, Marathi, Bengali, Tamil, Telugu, Gujarati, Kannada, Malayalam, Punjabi, Urdu, Nepali, French, German, Spanish and Portuguese.',
    ],
    questions: [
      {
        q: 'What is a searchable PDF?',
        a: 'The pages look the same, with the words that were read lying unseen behind the picture. You can search the file, and select and copy from it.',
      },
      {
        q: 'Can it read a page with Hindi and English together?',
        a: 'Yes. Choose Hindi and leave the box for both languages ticked.',
      },
      {
        q: 'Are my pages uploaded to be read?',
        a: 'No. The reading engine is downloaded to your browser and reads the pages there.',
      },
      {
        q: 'The result has many mistakes. How can I improve it?',
        a: 'Check that the right language is chosen. Then use a bright, sharp photo with dark text on a light page. Pages that lie sideways or lean are put straight for you.',
      },
      {
        q: 'Does it work offline?',
        a: 'Yes, once the engine and the language have been downloaded in this browser.',
      },
    ],
  },
  hi: {
    steps: [
      'स्कैन की हुई PDF, फ़ोटो या स्क्रीनशॉट डालें। एक साथ कई जोड़ सकते हैं।',
      'पेज की भाषा चुनें और उसे एक बार डाउनलोड होने की अनुमति दें।',
      'टेक्स्ट को तस्वीर से मिलाएँ और जहाँ ज़रूरत हो, सुधारें।',
      'उसे कॉपी करें, या टेक्स्ट, Word या खोजी जा सकने वाली PDF में सेव करें।',
    ],
    opens: 'PDF, पासवर्ड वाली भी अगर पासवर्ड पता हो, और JPG, PNG, WebP जैसी तस्वीरें',
    saves: 'खोजी जा सकने वाली PDF, Word (.docx) और सादा टेक्स्ट',
    limits: [
      'यह छपा हुआ टेक्स्ट पढ़ता है, हाथ की लिखावट नहीं।',
      'कोई अंक ग़लत पढ़ा जा सकता है, ख़ासकर छोटी या धुंधली छपाई में। रकम, तारीख़ और फ़ोन नंबर जाँच लें।',
      'Word फ़ाइल में शब्द आते हैं, पेज का रूप नहीं।',
      'भाषाएँ: अंग्रेज़ी, हिंदी, मराठी, बांग्ला, तमिल, तेलुगु, गुजराती, कन्नड़, मलयालम, पंजाबी, उर्दू, नेपाली, फ़्रेंच, जर्मन, स्पेनिश और पुर्तगाली।',
    ],
    questions: [
      {
        q: 'खोजी जा सकने वाली PDF क्या होती है?',
        a: 'पेज वैसे ही दिखते हैं, और पढ़े गए शब्द तस्वीर के पीछे छिपे रहते हैं। आप फ़ाइल में खोज सकते हैं, और टेक्स्ट चुनकर कॉपी कर सकते हैं।',
      },
      {
        q: 'क्या यह हिंदी और अंग्रेज़ी वाला पेज पढ़ सकता है?',
        a: 'हाँ। हिंदी चुनें और दोनों भाषाओं वाले खाने पर टिक रहने दें।',
      },
      {
        q: 'क्या पढ़ने के लिए मेरे पेज अपलोड होते हैं?',
        a: 'नहीं। इंजन आपके ब्राउज़र में डाउनलोड होता है और पेज वहीं पढ़ता है।',
      },
      {
        q: 'नतीजे में बहुत गलतियाँ हैं। कैसे सुधारूँ?',
        a: 'देखें कि सही भाषा चुनी है। फिर रोशन और साफ़ फ़ोटो लें, जिसमें हल्के पेज पर गहरे अक्षर हों। आड़े या तिरछे पेज अपने आप सीधे हो जाते हैं।',
      },
      {
        q: 'क्या यह ऑफ़लाइन चलता है?',
        a: 'हाँ, इस ब्राउज़र में इंजन और भाषा एक बार डाउनलोड हो जाने के बाद।',
      },
    ],
  },
}

export default notes
