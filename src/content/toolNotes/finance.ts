import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Choose what to work out: a loan, two or three loans side by side, a SIP or a goal, compound interest, growth or a discount.',
      'Pick your currency and fill in the amount, the yearly rate and the time. A loan can be in years or in months.',
      'Read the result, and copy or download the year-by-year schedule if you want it in a spreadsheet.',
    ],
    limits: [
      'Results are estimates. Banks round differently and may add fees, insurance or tax.',
      'Returns on investments are your own guess. Fund costs, exit load and tax are not taken off.',
    ],
    questions: [
      {
        q: 'How is the EMI worked out?',
        a: 'With the usual formula for a loan with equal monthly payments and a fixed rate: interest is charged each month on what is still owed. Your bank may be a few rupees off, because it rounds, counts the days before the first payment, or adds a fee.',
      },
      {
        q: 'Will my SIP really grow like this?',
        a: 'Nobody can promise that. The page assumes the same return every year, but real returns go up and down and can be negative.',
      },
      {
        q: 'Why do two SIP calculators give two values?',
        a: 'One takes a twelfth of the yearly return each month, which comes to a little more than that return after a year. The other takes the monthly rate that comes to exactly the yearly return. You can choose either under the return, and see both side by side.',
      },
      {
        q: 'What is the effective rate of a loan?',
        a: 'The yearly rate you really pay once the processing fee is counted. With a flat rate it is much higher than the rate you are told, because interest is charged on the full loan even after you have paid part of it back.',
      },
      {
        q: 'Where did the income tax calculator go?',
        a: 'It has a page of its own now: [[incometax]]. For extra payments on a home loan use [[mortgage]], and for bank deposits and PPF use [[savings]].',
      },
    ],
  },
  hi: {
    steps: [
      'चुनें कि क्या निकालना है: लोन, दो या तीन लोन की तुलना, SIP या लक्ष्य, चक्रवृद्धि ब्याज, बढ़त या छूट।',
      'मुद्रा चुनें और राशि, सालाना दर और समय भरें। लोन का समय साल या महीनों में लिख सकते हैं।',
      'नतीजा पढ़ें, और स्प्रेडशीट में चाहिए तो साल-दर-साल सूची कॉपी या डाउनलोड करें।',
    ],
    limits: [
      'नतीजे अनुमान हैं। बैंक अलग तरह से राउंड करते हैं और फ़ीस, बीमा या टैक्स जोड़ सकते हैं।',
      'निवेश का रिटर्न आपका अपना अनुमान है। फ़ंड का ख़र्च, एग्ज़िट लोड और टैक्स घटाए नहीं गए हैं।',
    ],
    questions: [
      {
        q: 'EMI कैसे निकलती है?',
        a: 'बराबर मासिक किस्त और तय ब्याज वाले लोन के आम सूत्र से: हर महीने बची हुई रकम पर ब्याज लगता है। बैंक की EMI कुछ रुपये अलग हो सकती है, क्योंकि वह राउंड करता है, पहली किस्त से पहले के दिन गिनता है या फ़ीस जोड़ता है।',
      },
      {
        q: 'क्या मेरी SIP सच में इतनी बढ़ेगी?',
        a: 'इसका वादा कोई नहीं कर सकता। पेज हर साल एक जैसा रिटर्न मानता है, पर असली रिटर्न ऊपर-नीचे होता है और घाटा भी हो सकता है।',
      },
      {
        q: 'दो SIP कैलकुलेटर दो रकम क्यों दिखाते हैं?',
        a: 'एक हर महीने सालाना रिटर्न का बारहवाँ हिस्सा लेता है, जो साल भर में उस रिटर्न से थोड़ा ज़्यादा हो जाता है। दूसरा ऐसी मासिक दर लेता है जिससे साल में ठीक उतना ही रिटर्न बने। रिटर्न के नीचे आप कोई भी चुन सकते हैं, और दोनों की रकम साथ में देख सकते हैं।',
      },
      {
        q: 'लोन की असली दर क्या होती है?',
        a: 'प्रोसेसिंग फ़ीस गिनने के बाद जो सालाना दर सच में पड़ती है। फ़्लैट रेट में यह बताई गई दर से कहीं ज़्यादा होती है, क्योंकि कुछ लोन चुकाने के बाद भी पूरी रकम पर ब्याज लगता रहता है।',
      },
      {
        q: 'आयकर कैलकुलेटर कहाँ गया?',
        a: 'अब उसका अपना पेज है: [[incometax]]। होम लोन में अतिरिक्त भुगतान के लिए [[mortgage]], और बैंक जमा व PPF के लिए [[savings]] खोलें।',
      },
    ],
  },
}

export default notes
