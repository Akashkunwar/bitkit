import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop one or more Word, PowerPoint, Excel, OpenDocument, EPUB, e-mail, Markdown, HTML or text files.',
      'Press a file to see its preview. Choose its look, the page and the direction.',
      'Save it as PDF, or as Word, Markdown or text. Several files come in a ZIP.',
    ],
    opens: '.docx, .pptx, .xlsx, .odt, .ods, .odp, .epub, .eml, .csv, .tsv, .md, .html, .rtf and .txt',
    saves: 'PDF, Word (.docx), Markdown and plain text',
    limits: [
      'Clean text keeps words, headings, lists, tables, pictures, links and footnotes, but not fonts, colours or columns.',
      'Slides keep their text, pictures, shapes and tables. Animations, shadows and diagrams are lost, and charts are drawn in a simpler style.',
      'A spreadsheet becomes tables. Its charts, colours and merged cells are left out.',
      'Files with a password cannot be opened. Take the password off first.',
      'Old .doc, .ppt and .xls files cannot be opened. Save them in the newer format first.',
    ],
    questions: [
      {
        q: 'I need the PDF to look exactly like my Word file.',
        a: 'Choose Like the original. It draws the pages as Word lays them out, as closely as a browser can. A font that is not on your device is replaced by a similar one.',
      },
      {
        q: 'My sheet has many columns.',
        a: 'The page turns sideways and the letters get smaller until the table fits. If they become too small to read, choose More columns on next pages.',
      },
      {
        q: 'Does it work with Hindi and other scripts?',
        a: 'Yes. When the built-in PDF fonts lack a letter, the page is drawn with your browser’s fonts. The text can still be selected, and the file is a little larger.',
      },
      {
        q: 'Do I need Microsoft Office?',
        a: 'No. The file is read by BitKit in your browser.',
      },
    ],
  },
  hi: {
    steps: [
      'एक या ज़्यादा Word, PowerPoint, Excel, OpenDocument, EPUB, ई-मेल, Markdown, HTML या टेक्स्ट फ़ाइलें डालें।',
      'झलक देखने के लिए फ़ाइल दबाएँ। उसका रूप, पन्ना और दिशा चुनें।',
      'उसे PDF, या Word, Markdown या टेक्स्ट में सेव करें। कई फ़ाइलें एक ZIP में मिलती हैं।',
    ],
    opens: '.docx, .pptx, .xlsx, .odt, .ods, .odp, .epub, .eml, .csv, .tsv, .md, .html, .rtf और .txt',
    saves: 'PDF, Word (.docx), Markdown और सादा टेक्स्ट',
    limits: [
      'साफ़ टेक्स्ट में शब्द, शीर्षक, सूचियाँ, टेबल, तस्वीरें, लिंक और फ़ुटनोट रहते हैं, पर फ़ॉन्ट, रंग और कॉलम नहीं।',
      'स्लाइड में टेक्स्ट, तस्वीरें, आकृतियाँ और टेबल रहती हैं। ऐनिमेशन, परछाईं और डायग्राम नहीं आते, और चार्ट सादे रूप में बनते हैं।',
      'स्प्रेडशीट से टेबल बनती हैं। उसके चार्ट, रंग और जोड़े हुए खाने छूट जाते हैं।',
      'पासवर्ड वाली फ़ाइलें नहीं खुलतीं। पहले पासवर्ड हटाएँ।',
      'पुरानी .doc, .ppt और .xls फ़ाइलें नहीं खुलतीं। पहले उन्हें नए फ़ॉर्मैट में सेव करें।',
    ],
    questions: [
      {
        q: 'मुझे ऐसी PDF चाहिए जो बिल्कुल Word फ़ाइल जैसी दिखे।',
        a: '“मूल जैसी” चुनें। वह पेज को वैसा बनाता है जैसा Word दिखाता है, जितना ब्राउज़र में हो सके। जो फ़ॉन्ट आपके डिवाइस पर नहीं है, उसकी जगह मिलता-जुलता फ़ॉन्ट आता है।',
      },
      {
        q: 'मेरी शीट में बहुत सारे कॉलम हैं।',
        a: 'पन्ना आड़ा हो जाता है और अक्षर तब तक छोटे होते हैं जब तक टेबल उसमें न आ जाए। अगर वे पढ़ने में बहुत छोटे हों, तो “बाकी कॉलम अगले पन्नों पर” चुनें।',
      },
      {
        q: 'क्या यह हिंदी और दूसरी लिपियों में चलता है?',
        a: 'हाँ। PDF के अपने फ़ॉन्ट में कोई अक्षर न हो, तो पेज आपके ब्राउज़र के फ़ॉन्ट से बनता है। टेक्स्ट फिर भी चुना जा सकता है, बस फ़ाइल थोड़ी बड़ी होती है।',
      },
      {
        q: 'क्या Microsoft Office चाहिए?',
        a: 'नहीं। फ़ाइल को BitKit आपके ब्राउज़र में ही पढ़ता है।',
      },
    ],
  },
}

export default notes
