import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Play any game to the end. Its numbers are kept by themselves.',
      'Come back to this page to see them, and sort by recent, most played, time or name.',
      'Press Details on a game to see each level or mode, and its badges to see what is left to earn.',
    ],
    limits: [
      'Games are counted in this browser only. Another phone or browser starts from nothing.',
      'Clearing the numbers here cannot be undone. Badges and top ten lists stay.',
    ],
    questions: [
      {
        q: 'What counts as a game played?',
        a: 'A game that reached its end. One you left part way adds its time, and its score if that is your best.',
      },
      {
        q: 'How is the win rate worked out?',
        a: 'Games won out of all games won, lost and drawn. Games that only have a score, such as [[snake]], have no win rate.',
      },
      {
        q: 'How do we keep scores apart on a shared phone?',
        a: 'After a good result, press the medal button and put in a name or initials. Every game and level has a top ten of its own, under Top ten below the game.',
      },
      {
        q: 'How do I clear badges and names?',
        a: 'In [Data & settings](/settings#games), Clear all game scores also clears badges, top ten lists and names. A single name can be taken out in the Top ten of its game.',
      },
      {
        q: 'Why does a game show only a best result?',
        a: 'That best is from before games were counted. The other numbers appear after the next game you finish.',
      },
    ],
  },
  hi: {
    steps: [
      'कोई भी खेल पूरा खेलें। उसके आँकड़े अपने आप रखे जाते हैं।',
      'देखने के लिए इस पेज पर आएँ, और हाल के, ज़्यादा खेले, समय या नाम के क्रम में लगाएँ।',
      'हर लेवल या मोड देखने के लिए खेल पर “पूरा ब्योरा” दबाएँ, और बाकी बैज देखने के लिए उसके बैज दबाएँ।',
    ],
    limits: [
      'गिनती सिर्फ़ इसी ब्राउज़र की है। दूसरे फ़ोन या ब्राउज़र में शून्य से शुरू होती है।',
      'यहाँ मिटाए हुए आँकड़े वापस नहीं आते। बैज और टॉप टेन की सूचियाँ बनी रहती हैं।',
    ],
    questions: [
      {
        q: 'कौन सा खेल गिना जाता है?',
        a: 'जो अंत तक खेला गया। बीच में छोड़े खेल का समय जुड़ता है, और स्कोर भी, अगर वह आपका सबसे अच्छा हो।',
      },
      {
        q: 'जीत की दर कैसे निकलती है?',
        a: 'जीते, हारे और बराबर रहे सारे खेलों में से जीते हुए। जिन खेलों में सिर्फ़ स्कोर होता है, जैसे [[snake]], उनमें जीत की दर नहीं होती।',
      },
      {
        q: 'एक ही फ़ोन पर सबके स्कोर अलग कैसे रखें?',
        a: 'अच्छा नतीजा आने पर मेडल वाला बटन दबाएँ और अपना नाम या छोटा नाम लिखें। हर खेल और हर लेवल का अपना टॉप टेन है, जो खेल के नीचे “टॉप टेन” में मिलता है।',
      },
      {
        q: 'बैज और नाम कैसे मिटाएँ?',
        a: '[डेटा और सेटिंग](/settings#games) में “सारे खेलों के स्कोर मिटाएँ” बैज, टॉप टेन की सूचियाँ और नाम भी मिटाता है। कोई एक नाम उसके खेल के टॉप टेन से हटाया जा सकता है।',
      },
      {
        q: 'किसी खेल में सिर्फ़ सबसे अच्छा नतीजा क्यों दिखता है?',
        a: 'वह नतीजा गिनती शुरू होने से पहले का है। अगला खेल पूरा करने पर बाकी आँकड़े भी दिखेंगे।',
      },
    ],
  },
}

export default notes
