import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop a PDF, or several to get them back in one ZIP.',
      'Choose the largest size allowed, such as 200 KB, or leave it at **No limit**.',
      'Shrink it, compare a page before and after, and save.',
    ],
    opens: 'PDF, also with a password if you know it',
    saves: 'PDF',
    limits: [
      'The pictures inside the PDF get smaller, and text stays text. Only **Pages as pictures** gives up the text, for scans that must get smaller still.',
      'A PDF that holds only text is already small. If it cannot get smaller, you get your own file back.',
    ],
    questions: [
      {
        q: 'How small can it get?',
        a: 'Scans often shrink to a quarter or less. If your limit cannot be reached, the page names the file and still offers the smallest version.',
      },
      {
        q: 'Which quality should I choose?',
        a: 'Reading suits most papers. Use Print if people will zoom in or print it, and Screen when only the size matters.',
      },
      {
        q: 'Can I get the original back from the small file?',
        a: 'No. Keep the original until you are sure.',
      },
    ],
  },
  hi: {
    steps: [
      'एक PDF डालें, या कई डालें और सब एक ZIP में पाएँ।',
      'चुनें कि फ़ाइल ज़्यादा से ज़्यादा कितनी बड़ी हो, जैसे 200 KB, या **कोई सीमा नहीं** रहने दें।',
      'छोटा करें, एक पेज पहले और बाद में देखकर मिलाएँ, और सेव करें।',
    ],
    opens: 'PDF, पासवर्ड पता हो तो पासवर्ड वाली भी',
    saves: 'PDF',
    limits: [
      'PDF के अंदर की तस्वीरें छोटी होती हैं, और टेक्स्ट टेक्स्ट ही रहता है। सिर्फ़ **पेज तस्वीर बनें** में टेक्स्ट नहीं रहता। वह उन स्कैन के लिए है जिन्हें और छोटा करना हो।',
      'जिस PDF में सिर्फ़ टेक्स्ट हो वह पहले से छोटी होती है। वह और छोटी न हो सके, तो आपको अपनी ही फ़ाइल वापस मिलती है।',
    ],
    questions: [
      {
        q: 'फ़ाइल कितनी छोटी हो सकती है?',
        a: 'स्कैन अक्सर एक चौथाई या उससे भी कम रह जाते हैं। आपकी सीमा न मिले, तो पेज उस फ़ाइल का नाम बताता है और फिर भी सबसे छोटी कॉपी देता है।',
      },
      {
        q: 'कौन सी क्वालिटी चुनूँ?',
        a: 'ज़्यादातर काग़ज़ों के लिए “पढ़ना” ठीक है। छापना या ज़ूम करना हो तो “प्रिंट”, और सिर्फ़ आकार मायने रखे तो “स्क्रीन” चुनें।',
      },
      {
        q: 'क्या छोटी फ़ाइल से मूल फ़ाइल वापस मिल सकती है?',
        a: 'नहीं। पक्का होने तक मूल फ़ाइल रखें।',
      },
    ],
  },
}

export default notes
