import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Choose a fixed deposit, a recurring deposit, PPF, EPF or Sukanya Samriddhi.',
      'Enter what you put in, the interest rate and the time.',
      'Read the amount at the end, and open “Year by year” to see how it grows.',
    ],
    saves: 'The yearly table as a CSV file, or copied for a spreadsheet',
    limits: [
      'Rates change. The page shows when the official ones were last checked, and you can type a newer one.',
      'Tax on the interest is not taken off.',
      'It assumes that every deposit is on time and that you do not take money out early.',
    ],
    questions: [
      {
        q: 'Why does my bank show a few rupees more or less for an FD?',
        a: 'Most banks add interest every three months, as this page does, but they round in different ways and count the last days differently.',
      },
      {
        q: 'What is the best day to pay into PPF?',
        a: 'By the 5th of the month. Interest counts the lowest balance between the 5th and the end of the month. For one deposit a year, pay by 5 April.',
      },
      {
        q: 'Does all of my employer’s 12% go to EPF?',
        a: 'Often not. If you are in the pension scheme, 8.33% of pay up to ₹25,000 a month goes there, and only the rest is added to your PF.',
      },
      {
        q: 'How long do I pay into a Sukanya Samriddhi account?',
        a: 'For 15 years. The account then keeps earning interest until 21 years after it was opened.',
      },
    ],
  },
  hi: {
    steps: [
      'एफ़डी, आरडी, PPF, EPF या सुकन्या समृद्धि चुनें।',
      'जमा की रकम, ब्याज दर और समय भरें।',
      'अंत की रकम देखें, और हर साल की बढ़त देखने के लिए “साल-दर-साल” खोलें।',
    ],
    saves: 'साल-दर-साल सूची CSV फ़ाइल में, या स्प्रेडशीट के लिए कॉपी करके',
    limits: [
      'दरें बदलती हैं। पेज बताता है कि सरकारी दर कब जाँची गई थी, और आप नई दर लिख सकते हैं।',
      'ब्याज पर लगने वाला टैक्स घटाया नहीं गया है।',
      'माना गया है कि हर किस्त समय पर जमा होगी और पैसा बीच में नहीं निकाला जाएगा।',
    ],
    questions: [
      {
        q: 'एफ़डी पर मेरा बैंक कुछ रुपये कम या ज़्यादा क्यों दिखाता है?',
        a: 'ज़्यादातर बैंक इस पेज की तरह हर तीन महीने में ब्याज जोड़ते हैं, पर राउंड करने और आखिरी दिनों को गिनने का तरीका अलग हो सकता है।',
      },
      {
        q: 'PPF में पैसा किस तारीख़ को जमा करना अच्छा है?',
        a: 'महीने की 5 तारीख़ तक। ब्याज 5 तारीख़ से महीने के अंत तक की सबसे कम रकम पर मिलता है। साल में एक ही बार जमा करते हैं, तो 5 अप्रैल तक करें।',
      },
      {
        q: 'क्या कंपनी का पूरा 12% EPF में जाता है?',
        a: 'अक्सर नहीं। पेंशन योजना में हों, तो महीने के ₹25,000 तक के वेतन का 8.33% वहाँ जाता है, और बाकी ही आपके PF में जुड़ता है।',
      },
      {
        q: 'सुकन्या समृद्धि खाते में कितने साल पैसा जमा करना होता है?',
        a: '15 साल। इसके बाद भी खाता खुलने के 21 साल तक ब्याज मिलता रहता है।',
      },
    ],
  },
}

export default notes
