import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop a video or an audio file.',
      'Set where the clip starts and ends, and a picture size or a target such as `16mb`.',
      'Export, and keep the tab open until it is done.',
    ],
    opens: 'Any video or sound your browser can play, such as MP4, WebM, MOV on Safari, MP3 and WAV',
    saves: 'MP4 or WebM video, M4A or WebM sound, GIF, and PNG for a single frame',
    limits: [
      'It works in real time. A two-minute clip takes about two minutes.',
      'Your browser decides whether the video is saved as MP4 or WebM.',
    ],
    questions: [
      {
        q: 'How do I get a video under the limit of a chat app?',
        a: 'Type a size a little below the limit, choose 720p or 480p, and cut away what you do not need. A shorter clip looks better at the same size.',
      },
      {
        q: 'My video does not open. Why?',
        a: 'Your browser cannot play that kind of file. Try another browser. Safari plays most iPhone videos.',
      },
      {
        q: 'How can I turn a video into an MP3?',
        a: 'Use [[audioconvert]]. It takes the sound out of a video and saves it as MP3 much faster than real time.',
      },
    ],
  },
  hi: {
    steps: [
      'वीडियो या ऑडियो फ़ाइल डालें।',
      'तय करें कि क्लिप कहाँ से कहाँ तक हो, और तस्वीर का आकार या `16mb` जैसा लक्ष्य।',
      'एक्सपोर्ट करें, और पूरा होने तक टैब खुला रखें।',
    ],
    opens: 'हर वह वीडियो या आवाज़ जो आपका ब्राउज़र चला सके, जैसे MP4, WebM, Safari पर MOV, MP3 और WAV',
    saves: 'MP4 या WebM वीडियो, M4A या WebM आवाज़, GIF, और एक फ़्रेम के लिए PNG',
    limits: [
      'यह असली समय में चलता है। दो मिनट की क्लिप में लगभग दो मिनट लगते हैं।',
      'वीडियो MP4 में सेव होगा या WebM में, यह आपका ब्राउज़र तय करता है।',
    ],
    questions: [
      {
        q: 'चैट ऐप की सीमा में वीडियो कैसे लाऊँ?',
        a: 'सीमा से थोड़ा कम आकार लिखें, 720p या 480p चुनें, और जो ज़रूरी नहीं उसे काट दें। उतने ही आकार में छोटी क्लिप ज़्यादा साफ़ दिखती है।',
      },
      {
        q: 'मेरा वीडियो नहीं खुलता। क्यों?',
        a: 'आपका ब्राउज़र उस तरह की फ़ाइल नहीं चला सकता। दूसरा ब्राउज़र आज़माएँ। Safari ज़्यादातर iPhone वीडियो चला लेता है।',
      },
      {
        q: 'वीडियो को MP3 कैसे बनाऊँ?',
        a: '[[audioconvert]] इस्तेमाल करें। वह वीडियो से आवाज़ निकालकर MP3 में सेव करता है, और असली समय से कहीं तेज़।',
      },
    ],
  },
}

export default notes
