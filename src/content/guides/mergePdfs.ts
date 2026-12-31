import type { Guide } from './types'

export const mergePdfs: Guide = {
  slug: 'merge-pdfs-without-uploading',
  tools: ['pages', 'image-pdf', 'pdf'],
  updated: '2026-12-23',
  en: {
    intro:
      'Bank statements, mark sheets and contracts are the last files you want on a stranger’s server. This joins them into one PDF inside your browser, so they are never uploaded.',
    steps: [
      {
        title: 'Add the files',
        text: 'Open [[pages]] and drop every PDF you want to join. Photos can go in too, as JPG or PNG.',
      },
      {
        title: 'Put them in order',
        text: 'The files are joined from top to bottom. Use the arrows beside each name to move one up or down, and the cross to take one out. You can also drag single pages, and untick the ones you do not need.',
      },
      {
        title: 'Merge',
        text: 'Press the Merge button, choose a name, and save. Text stays text, so the new file can still be searched and copied from.',
      },
      {
        title: 'Check the result',
        text: 'Open the saved file and look at the first and last page of each part.',
      },
    ],
    tips: [
      'Do you need only part of a file? Type its pages next to the name, such as 1-3, 5.',
      'To write on a page or black something out, open the new file in [[pdf]].',
      'If the result is too big to send, run it through [[shrink]].',
    ],
    questions: [
      {
        q: 'Can I join PDFs that have a password?',
        a: 'Yes, if you know the password. The page asks for it, and one password opens every file it fits. The joined PDF has no password; add one with [[pdflock]].',
      },
      {
        q: 'How can I be sure nothing is uploaded?',
        a: 'Open the page once, turn off your Wi-Fi or mobile data, and merge. It still works.',
      },
      {
        q: 'Is there a limit on the number of files?',
        a: 'BitKit sets none. Your device’s memory is the limit, so very large scans may be too much for a phone.',
      },
    ],
  },
  hi: {
    intro:
      'बैंक स्टेटमेंट, मार्कशीट या अनुबंध किसी अनजान सर्वर पर भेजने वाली चीज़ें नहीं हैं। यहाँ वे आपके ब्राउज़र के अंदर ही एक PDF में जुड़ते हैं और कभी अपलोड नहीं होते।',
    steps: [
      {
        title: 'फ़ाइलें डालें',
        text: '[[pages]] खोलें और जोड़ने वाली सारी PDF पेज पर छोड़ें। JPG या PNG फ़ोटो भी डाल सकते हैं।',
      },
      {
        title: 'क्रम लगाएँ',
        text: 'फ़ाइलें ऊपर से नीचे के क्रम में जुड़ती हैं। नाम के पास वाले तीर से फ़ाइल ऊपर या नीचे करें, और क्रॉस से उसे निकाल दें। अलग-अलग पेज खींच भी सकते हैं, और जो नहीं चाहिए उनका निशान हटा सकते हैं।',
      },
      {
        title: 'जोड़ें',
        text: 'जोड़ने वाला बटन दबाएँ, नाम चुनें और सेव करें। टेक्स्ट टेक्स्ट ही रहता है, इसलिए नई फ़ाइल में खोज और कॉपी चलती है।',
      },
      {
        title: 'नतीजा देखें',
        text: 'सेव की हुई फ़ाइल खोलें और हर हिस्से का पहला और आख़िरी पेज देख लें।',
      },
    ],
    tips: [
      'किसी फ़ाइल का सिर्फ़ एक हिस्सा चाहिए? नाम के पास उसके पेज लिखें, जैसे 1-3, 5।',
      'किसी पेज पर लिखना हो या कुछ काला करना हो, तो नई फ़ाइल [[pdf]] में खोलें।',
      'नतीजा भेजने के लिए बड़ा हो, तो उसे [[shrink]] से छोटा करें।',
    ],
    questions: [
      {
        q: 'क्या पासवर्ड वाली PDF जुड़ सकती हैं?',
        a: 'हाँ, अगर आपको पासवर्ड पता है। पेज आपसे पूछेगा, और एक ही पासवर्ड जिन फ़ाइलों पर चले, सब खुल जाएँगी। जुड़ी हुई PDF पर पासवर्ड नहीं रहता; [[pdflock]] से लगा लें।',
      },
      {
        q: 'कैसे पता चले कि कुछ अपलोड नहीं हो रहा?',
        a: 'पेज एक बार खोलें, वाई-फ़ाई या मोबाइल डेटा बंद करें, और फिर जोड़ें। काम तब भी होगा।',
      },
      {
        q: 'क्या फ़ाइलों की संख्या की कोई सीमा है?',
        a: 'BitKit ने कोई सीमा नहीं रखी। सीमा आपके डिवाइस की मेमरी है, इसलिए बहुत बड़े स्कैन फ़ोन के लिए ज़्यादा हो सकते हैं।',
      },
    ],
  },
}
