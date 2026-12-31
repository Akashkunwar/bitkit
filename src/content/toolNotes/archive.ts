import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Choose “Make an archive” or “Open an archive”.',
      'Drop files or whole folders to pack, or drop the archive you want to open.',
      'To lock a new ZIP, type a password. Then download it.',
      'In an opened archive, look at a file with the eye button, save it with the arrow, or save everything at once.',
    ],
    opens: 'ZIP (also locked), RAR, 7z, TAR, TAR.GZ, TAR.BZ2, TAR.XZ, GZ, ISO and CAB',
    saves: 'ZIP, ZIP with a password, and TAR.GZ',
    limits: [
      'A RAR or 7z file with a password cannot be opened here, and neither can an archive split into parts.',
      'It cannot make RAR or 7z files.',
      'The names of the files inside a locked ZIP can be seen without the password. Only what is in them is hidden.',
      'Very large archives need as much free memory as the files inside. A computer manages more than a phone.',
    ],
    questions: [
      {
        q: 'I forgot the password of my ZIP. Can BitKit open it?',
        a: 'No. A strong lock cannot be opened without the password, and BitKit does not guess passwords.',
      },
      {
        q: 'Why does Windows not open the locked ZIP I made?',
        a: 'Windows only knows the old, weak kind of lock. Open the file with 7-Zip or WinRAR, or here. If the other person can only use Windows, choose “Weak, for Windows”, but not for private papers.',
      },
      {
        q: 'My ZIP is hardly smaller than the files. Why?',
        a: 'Photos, videos, PDFs and Office files are already packed tightly. To make them smaller, use [[compress]] for pictures or [[shrink]] for PDFs.',
      },
      {
        q: 'How do I turn a RAR into a ZIP?',
        a: 'Open the RAR here and press “Save as a plain ZIP”. The folders inside stay as they are.',
      },
    ],
  },
  hi: {
    steps: [
      '“आर्काइव बनाएँ” या “आर्काइव खोलें” चुनें।',
      'पैक करने के लिए फ़ाइलें या पूरे फ़ोल्डर डालें, या वह आर्काइव डालें जिसे खोलना है।',
      'नई ZIP को लॉक करना हो तो पासवर्ड लिखें। फिर डाउनलोड करें।',
      'खुले आर्काइव में आँख वाले बटन से फ़ाइल देखें, तीर वाले से सेव करें, या सब एक साथ सेव करें।',
    ],
    opens: 'ZIP (लॉक वाली भी), RAR, 7z, TAR, TAR.GZ, TAR.BZ2, TAR.XZ, GZ, ISO और CAB',
    saves: 'ZIP, पासवर्ड वाली ZIP और TAR.GZ',
    limits: [
      'पासवर्ड वाली RAR या 7z यहाँ नहीं खुलती, और कई टुकड़ों में बँटा आर्काइव भी नहीं।',
      'यह RAR या 7z नहीं बनाता।',
      'लॉक की हुई ZIP में फ़ाइलों के नाम बिना पासवर्ड के भी दिखते हैं। सिर्फ़ उनके अंदर की चीज़ छिपी रहती है।',
      'बहुत बड़े आर्काइव को उतनी ही खाली मेमोरी चाहिए जितनी अंदर की फ़ाइलें हैं। कंप्यूटर फ़ोन से ज़्यादा संभाल लेता है।',
    ],
    questions: [
      {
        q: 'मैं अपनी ZIP का पासवर्ड भूल गया। क्या BitKit उसे खोल देगा?',
        a: 'नहीं। मज़बूत लॉक बिना पासवर्ड के नहीं खुलता, और BitKit पासवर्ड का अंदाज़ा नहीं लगाता।',
      },
      {
        q: 'मेरी बनाई लॉक वाली ZIP Windows में क्यों नहीं खुलती?',
        a: 'Windows सिर्फ़ पुराना, कमज़ोर लॉक जानता है। फ़ाइल को 7-Zip या WinRAR से, या यहीं खोलें। सामने वाले के पास सिर्फ़ Windows हो तो “कमज़ोर, Windows के लिए” चुनें, पर निजी काग़ज़ों के लिए नहीं।',
      },
      {
        q: 'ZIP फ़ाइलों से ज़्यादा छोटी क्यों नहीं हुई?',
        a: 'फ़ोटो, वीडियो, PDF और Office की फ़ाइलें पहले से कसकर पैक होती हैं। उन्हें छोटा करने के लिए तस्वीरों पर [[compress]] या PDF पर [[shrink]] इस्तेमाल करें।',
      },
      {
        q: 'RAR को ZIP कैसे बनाऊँ?',
        a: 'RAR को यहाँ खोलें और “सादी ZIP में सेव करें” दबाएँ। अंदर के फ़ोल्डर वैसे ही रहते हैं।',
      },
    ],
  },
}

export default notes
