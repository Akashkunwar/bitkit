import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Open a GIF. It is made again after every change, and the picture you see is the file you will get.',
      'Set the size, the crop, the speed, the direction and the first and last frame.',
      'If the file is still too large, choose Smaller or Smallest, or a smaller width.',
      'Download the new GIF.',
    ],
    opens: 'GIF files, moving or still',
    saves: 'GIF, up to 2000 pixels on a side',
    limits: [
      'At high speed some frames are left out, because browsers do not show a frame for less than two hundredths of a second.',
    ],
    questions: [
      {
        q: 'What makes a GIF smaller?',
        a: 'Width helps most: half the width is often about a third of the size. Fewer frames and fewer colours come next.',
      },
      {
        q: 'How do I make a GIF from photos, or save its frames?',
        a: 'Use [[gif]]. For a GIF from a video, use [[media]].',
      },
      {
        q: 'Do the colours change?',
        a: 'Not with Best picture at the original size. A new size blends neighbouring dots, and Smaller and Smallest use fewer colours.',
      },
    ],
  },
  hi: {
    steps: [
      'GIF खोलें। हर बदलाव के बाद वह फिर से बनता है, और जो दिखता है वही फ़ाइल मिलती है।',
      'आकार, क्रॉप, गति, दिशा और पहला व आखिरी फ़्रेम चुनें।',
      'फ़ाइल फिर भी बड़ी हो तो “छोटा” या “सबसे छोटा” चुनें, या चौड़ाई घटाएँ।',
      'नया GIF डाउनलोड करें।',
    ],
    opens: 'GIF फ़ाइलें, चलती हुई या रुकी हुई',
    saves: 'GIF, हर तरफ़ 2000 पिक्सेल तक',
    limits: [
      'बहुत तेज़ गति पर कुछ फ़्रेम छूट जाते हैं, क्योंकि ब्राउज़र किसी फ़्रेम को सेकंड के दो सौवें हिस्से से कम समय नहीं दिखाते।',
    ],
    questions: [
      {
        q: 'GIF किससे सबसे ज़्यादा छोटा होता है?',
        a: 'चौड़ाई से: आधी चौड़ाई पर फ़ाइल अक्सर लगभग एक तिहाई रह जाती है। उसके बाद कम फ़्रेम और कम रंग।',
      },
      {
        q: 'फ़ोटो से GIF कैसे बनाऊँ, या उसके फ़्रेम कैसे सहेजूँ?',
        a: '[[gif]] इस्तेमाल करें। वीडियो से GIF बनाने के लिए [[media]] लें।',
      },
      {
        q: 'क्या रंग बदलते हैं?',
        a: '“सबसे साफ़” और मूल आकार पर नहीं। नए आकार में पास के बिंदु मिलते हैं, और “छोटा” व “सबसे छोटा” में रंग कम होते हैं।',
      },
    ],
  },
}

export default notes
