import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Pick a quantity, such as Weight, or search for a unit by name.',
      'Type the amount and choose the unit you have.',
      'Read the answer. The table below shows the same amount in every other unit.',
    ],
    limits: ['Currencies are not included, because rates change all the time. Use [[exchange]] for money.'],
    questions: [
      {
        q: 'Which land units are included?',
        a: 'Acre, hectare, square metre, square foot, square yard (gaj), cent and guntha. The bigha is left out, because its size differs from state to state.',
      },
      {
        q: 'Which gallon is meant?',
        a: 'Both are there. A US gallon is about 3.785 litres and an imperial gallon about 4.546 litres.',
      },
      {
        q: 'How exact is it?',
        a: 'It uses the official factors, such as exactly 2.54 cm for an inch. You choose how many digits are shown.',
      },
    ],
  },
  hi: {
    steps: [
      'मात्रा चुनें, जैसे वज़न, या इकाई का नाम खोजें।',
      'संख्या लिखें और अपनी इकाई चुनें।',
      'जवाब पढ़ें। नीचे की तालिका वही मात्रा बाकी हर इकाई में दिखाती है।',
    ],
    limits: ['मुद्राएँ इसमें नहीं हैं, क्योंकि दरें हर समय बदलती हैं। पैसों के लिए [[exchange]] इस्तेमाल करें।'],
    questions: [
      {
        q: 'ज़मीन की कौन सी इकाइयाँ हैं?',
        a: 'एकड़, हेक्टेयर, वर्ग मीटर, वर्ग फ़ुट, वर्ग गज (गज), सेंट और गुंठा। बीघा नहीं है, क्योंकि उसका नाप हर राज्य में अलग होता है।',
      },
      {
        q: 'कौन सा गैलन लिया गया है?',
        a: 'दोनों हैं। अमेरिकी गैलन लगभग 3.785 लीटर और ब्रिटिश गैलन लगभग 4.546 लीटर होता है।',
      },
      {
        q: 'यह कितना सटीक है?',
        a: 'इसमें आधिकारिक मान लगते हैं, जैसे एक इंच ठीक 2.54 सेमी। कितने अंक दिखें, यह आप चुनते हैं।',
      },
    ],
  },
}

export default notes
