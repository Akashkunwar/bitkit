import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Choose what you want to do: merge, extract, split, delete, rotate or crop.',
      'Drop one PDF or several. Every page is shown as a small picture that you can tick, drag and turn.',
      'You can also type page numbers, such as `1-3, 5`. Then press the button and save the new file.',
    ],
    opens: 'PDF. To merge, also JPG and PNG',
    saves: 'PDF, or a ZIP when there are several files',
    limits: [
      'A PDF with a password asks for it here. The new file has no password; add one again with [[pdflock]].',
      'There is no page limit. Very large scans depend on the memory of your device.',
      'A damaged file is left out and named, and the others are still done.',
    ],
    questions: [
      {
        q: 'Does merging lower the quality?',
        a: 'No. The pages are copied as they are, so text stays text and pictures keep their quality.',
      },
      {
        q: 'What happens to bookmarks, links and forms?',
        a: 'They come along. Each merged file also gets a bookmark with its name, if you leave that ticked. To change the bookmarks, use [[pdfbookmarks]].',
      },
      {
        q: 'How do I put pages in a different order?',
        a: 'Choose Merge, also for a single file, and drag the pages. On a phone, hold a page first, or use its move button.',
      },
      {
        q: 'Are my PDFs uploaded?',
        a: 'No. They are joined and split inside your browser.',
      },
    ],
  },
  hi: {
    steps: [
      'चुनें कि क्या करना है: जोड़ना, पेज निकालना, बाँटना, पेज हटाना, घुमाना या काटना।',
      'एक या कई PDF डालें। हर पेज छोटी तस्वीर की तरह दिखता है, जिस पर निशान लगा सकते हैं, जिसे खींच और घुमा सकते हैं।',
      'पेज नंबर लिख भी सकते हैं, जैसे `1-3, 5`। फिर बटन दबाएँ और नई फ़ाइल सेव करें।',
    ],
    opens: 'PDF। जोड़ने के लिए JPG और PNG भी',
    saves: 'PDF, या कई फ़ाइलें हों तो ZIP',
    limits: [
      'पासवर्ड वाली PDF यहीं पासवर्ड पूछेगी। नई फ़ाइल पर पासवर्ड नहीं रहता; [[pdflock]] से फिर लगा लें।',
      'पेजों की कोई सीमा नहीं है। बहुत बड़े स्कैन आपके डिवाइस की मेमरी पर निर्भर हैं।',
      'ख़राब फ़ाइल छोड़ दी जाती है और उसका नाम बताया जाता है। बाकी फ़ाइलों का काम फिर भी होता है।',
    ],
    questions: [
      {
        q: 'क्या जोड़ने से क्वालिटी घटती है?',
        a: 'नहीं। पेज वैसे ही कॉपी होते हैं, इसलिए टेक्स्ट टेक्स्ट रहता है और तस्वीरों की क्वालिटी बनी रहती है।',
      },
      {
        q: 'बुकमार्क, लिंक और फ़ॉर्म का क्या होता है?',
        a: 'वे साथ आते हैं। निशान लगा रहने दें तो हर जोड़ी गई फ़ाइल के नाम का एक बुकमार्क भी बनता है। बुकमार्क बदलने के लिए [[pdfbookmarks]] खोलें।',
      },
      {
        q: 'पेजों का क्रम कैसे बदलूँ?',
        a: '“जोड़ें” चुनें, एक फ़ाइल के लिए भी, और पेज खींचें। फ़ोन पर पहले पेज को दबाकर रखें, या उसका खिसकाने वाला बटन इस्तेमाल करें।',
      },
      {
        q: 'क्या मेरी PDF अपलोड होती हैं?',
        a: 'नहीं। जोड़ना और अलग करना आपके ब्राउज़र के अंदर ही होता है।',
      },
    ],
  },
}

export default notes
