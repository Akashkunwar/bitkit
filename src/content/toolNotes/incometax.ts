import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Choose the year in which you earned the money. Tax year 2026-27 is April 2026 to March 2027.',
      'Fill in your income and your age, and say whether you have a salary and whether you are a resident.',
      'Add the deductions you would claim, section by section. Most count only in the old regime; what your employer pays into NPS counts in both.',
      'Compare the two totals. The tables under them show every step, and the tax in each slab.',
    ],
    limits: [
      'It is an estimate for one person in India, not a tax return. Check with the official portal or a tax adviser before you file.',
      'Income with a special rate, such as gains on shares or property, is not included.',
      'The limits of 80C, 80CCD, 80D and home loan interest are applied for you. Those under “Other deductions”, such as donations, are not checked.',
    ],
    questions: [
      {
        q: 'What is the difference between tax year 2026-27 and AY 2026-27?',
        a: 'AY 2026-27 is for money earned from April 2025 to March 2026. Tax year 2026-27 is for money earned from April 2026 to March 2027. The new law uses the year in which you earn.',
      },
      {
        q: 'When is the new regime tax free?',
        a: 'For a resident, when the taxable income is not more than ₹12 lakh. With a salary that is ₹12.75 lakh before the standard deduction of ₹75,000.',
      },
      {
        q: 'Which deductions are left in the new regime?',
        a: 'For most people with a salary, two: the standard deduction of ₹75,000, and what the employer pays into NPS, up to 14% of basic pay. 80C, 80D and interest on the loan for your own home do not count.',
      },
      {
        q: 'What is marginal relief?',
        a: 'Just above ₹50 lakh, ₹1 crore and so on, a surcharge starts. Marginal relief makes sure that the extra tax is not more than the extra income. The same idea works just above the ₹12 lakh limit of the new regime.',
      },
      {
        q: 'Which cities count for 50% of basic pay in the house rent rule?',
        a: 'Mumbai, Delhi, Kolkata and Chennai, and from tax year 2026-27 also Bengaluru, Hyderabad, Pune and Ahmedabad. Everywhere else it is 40%.',
      },
    ],
  },
  hi: {
    steps: [
      'वह साल चुनें जिसमें कमाई हुई। टैक्स वर्ष 2026-27 यानी अप्रैल 2026 से मार्च 2027।',
      'आय और उम्र भरें, और बताएँ कि वेतन मिलता है या नहीं और आप निवासी हैं या नहीं।',
      'जो कटौती आप लेंगे, वह धारा के हिसाब से भरें। ज़्यादातर सिर्फ़ पुरानी व्यवस्था में गिनी जाती हैं; कंपनी का दिया NPS दोनों में गिना जाता है।',
      'दोनों का कुल टैक्स मिलाएँ। नीचे की सूचियों में हर चरण और हर स्लैब का टैक्स दिखता है।',
    ],
    limits: [
      'यह भारत में एक व्यक्ति के टैक्स का अनुमान है, टैक्स रिटर्न नहीं। रिटर्न भरने से पहले आधिकारिक पोर्टल या टैक्स सलाहकार से जाँच लें।',
      'ख़ास दर वाली आय, जैसे शेयर या ज़मीन बेचने का फ़ायदा, इसमें शामिल नहीं है।',
      '80C, 80CCD, 80D और होम लोन के ब्याज की सीमाएँ अपने आप लगती हैं। “बाकी कटौती” में लिखी चीज़ों, जैसे दान, की सीमा नहीं जाँची जाती।',
    ],
    questions: [
      {
        q: 'टैक्स वर्ष 2026-27 और AY 2026-27 में क्या फ़र्क है?',
        a: 'AY 2026-27 अप्रैल 2025 से मार्च 2026 की कमाई के लिए है। टैक्स वर्ष 2026-27 अप्रैल 2026 से मार्च 2027 की कमाई के लिए है। नए क़ानून में वही साल लिखा जाता है जिसमें कमाई हुई।',
      },
      {
        q: 'नई व्यवस्था में टैक्स कब नहीं लगता?',
        a: 'निवासी के लिए, जब कर योग्य आय ₹12 लाख से ज़्यादा न हो। वेतन वालों के लिए यह ₹75,000 की मानक कटौती से पहले ₹12.75 लाख है।',
      },
      {
        q: 'नई व्यवस्था में कौन सी कटौती बची है?',
        a: 'वेतन पाने वाले ज़्यादातर लोगों के लिए दो: ₹75,000 की मानक कटौती, और कंपनी का दिया NPS, मूल वेतन के 14% तक। 80C, 80D और अपने घर के लोन का ब्याज नहीं गिने जाते।',
      },
      {
        q: 'सीमांत राहत क्या है?',
        a: '₹50 लाख, ₹1 करोड़ वगैरह से ज़रा ऊपर सरचार्ज शुरू होता है। सीमांत राहत से बढ़ा हुआ टैक्स बढ़ी हुई आय से ज़्यादा नहीं होता। नई व्यवस्था की ₹12 लाख की सीमा से ज़रा ऊपर भी यही होता है।',
      },
      {
        q: 'मकान किराये में मूल वेतन का 50% किन शहरों में गिना जाता है?',
        a: 'मुंबई, दिल्ली, कोलकाता और चेन्नई में, और टैक्स वर्ष 2026-27 से बेंगलुरु, हैदराबाद, पुणे और अहमदाबाद में भी। बाकी जगह 40%।',
      },
    ],
  },
}

export default notes
