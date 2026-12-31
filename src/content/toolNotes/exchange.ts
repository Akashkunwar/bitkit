import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Type the amount and choose the two currencies. Search by name, code or country, such as Nepal.',
      'Type the rate from your bank or card, or press “Fetch the latest rate”.',
      'Read the result. The arrows swap the two currencies and turn the rate round.',
    ],
    limits: [
      'The fetched rate is a reference rate, updated once a day. It is not the live market price, and not what a bank or money changer will give you.',
      'The rate for each pair is kept in this browser, with its date, until you type or fetch another.',
    ],
    questions: [
      {
        q: 'Where does the fetched rate come from?',
        a: 'From Frankfurter, a free service that gathers the reference rates of central banks. The page shows the name and the date with the rate.',
      },
      {
        q: 'What is sent when I fetch a rate?',
        a: 'Only the two currency codes, such as USD and INR. As with any website, the service also sees your IP address. Your amount is never sent, and nothing is fetched until you press the button.',
      },
      {
        q: 'Why does my bank give me less?',
        a: 'Banks, cards and money changers add their own margin, often 1 to 5 percent, and sometimes a fee. Type their rate to see what you will really get.',
      },
    ],
  },
  hi: {
    steps: [
      'राशि लिखें और दोनों मुद्राएँ चुनें। नाम, कोड या देश से खोजें, जैसे नेपाल।',
      'बैंक या कार्ड की दर लिखें, या “ताज़ा दर लाएँ” दबाएँ।',
      'नतीजा पढ़ें। तीर वाला बटन मुद्राएँ आपस में बदलता है और दर भी उलट देता है।',
    ],
    limits: [
      'लाई गई दर एक संदर्भ दर है, जो दिन में एक बार बदलती है। यह बाज़ार का इसी पल का भाव नहीं है, और न वह दर जो बैंक या मनी चेंजर देगा।',
      'हर जोड़ी की दर अपनी तारीख़ के साथ इसी ब्राउज़र में रहती है, जब तक आप दूसरी न लिखें या न लाएँ।',
    ],
    questions: [
      {
        q: 'ताज़ा दर कहाँ से आती है?',
        a: 'Frankfurter से। यह मुफ़्त सेवा केंद्रीय बैंकों की संदर्भ दरें जमा करती है। दर के साथ उसका नाम और तारीख़ दिखती है।',
      },
      {
        q: 'दर लाने पर क्या भेजा जाता है?',
        a: 'सिर्फ़ दोनों मुद्राओं के कोड, जैसे USD और INR। किसी भी वेबसाइट की तरह उस सेवा को आपका IP पता भी दिखता है। आपकी राशि कभी नहीं भेजी जाती, और बटन दबाने तक कुछ नहीं मँगाया जाता।',
      },
      {
        q: 'मेरा बैंक कम क्यों देता है?',
        a: 'बैंक, कार्ड और मनी चेंजर अपना हिस्सा जोड़ते हैं, अक्सर 1 से 5 प्रतिशत, और कभी अलग शुल्क भी। असल में कितना मिलेगा, यह देखने के लिए उनकी दर लिखें।',
      },
    ],
  },
}

export default notes
