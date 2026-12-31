import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Type a whole sum, such as `200 + 18%` or `sin 30`, or press the keys.',
      'Watch the answer change as you type.',
      'Press = to keep it in the history, and tap an old answer to use it again.',
    ],
    limits: [
      'Sums of whole numbers and fractions are exact. Roots, sines and logs are right to about 15 digits. For GST, use [[convert]].',
      'The history holds the last 60 sums, in this browser only.',
    ],
    questions: [
      {
        q: 'What does 200 + 18% give?',
        a: '236. After plus or minus, a percentage is taken from the number before it, as on a shop calculator.',
      },
      {
        q: 'Why is sin 30 not 0.5?',
        a: 'The calculator starts in degrees, where it is 0.5. If you see −0.988, it has been switched to radians. Press RAD to go back.',
      },
      {
        q: 'Can I use my keyboard?',
        a: 'Yes. Type numbers, + − * /, brackets and names such as sqrt, and press Enter for the answer.',
      },
    ],
  },
  hi: {
    steps: [
      'पूरा हिसाब लिखें, जैसे `200 + 18%` या `sin 30`, या बटन दबाएँ।',
      'लिखते-लिखते जवाब बदलता दिखता है।',
      'इतिहास में रखने के लिए = दबाएँ, और पुराना जवाब फिर इस्तेमाल करने के लिए उस पर टैप करें।',
    ],
    limits: [
      'पूरी संख्याओं और भिन्नों का हिसाब बिल्कुल सही रहता है। वर्गमूल, साइन और लॉग लगभग 15 अंकों तक सही होते हैं। GST के लिए [[convert]] इस्तेमाल करें।',
      'इतिहास में पिछले 60 हिसाब रहते हैं, सिर्फ़ इसी ब्राउज़र में।',
    ],
    questions: [
      {
        q: '200 + 18% का जवाब क्या है?',
        a: '236। जोड़ या घटाव के बाद प्रतिशत पहले वाली संख्या का लिया जाता है, जैसे दुकान के कैलकुलेटर में।',
      },
      {
        q: 'sin 30 का जवाब 0.5 क्यों नहीं आया?',
        a: 'कैलकुलेटर डिग्री से शुरू होता है, जिसमें जवाब 0.5 है। अगर −0.988 दिखे, तो वह रेडियन पर है। वापस आने के लिए RAD दबाएँ।',
      },
      {
        q: 'क्या कीबोर्ड से लिख सकता हूँ?',
        a: 'हाँ। संख्याएँ, + − * /, कोष्ठक और sqrt जैसे नाम लिखें, और जवाब के लिए Enter दबाएँ।',
      },
    ],
  },
}

export default notes
