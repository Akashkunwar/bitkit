import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Choose your currency, and enter the price, the down payment, the rate and the term.',
      'Open “Tax, insurance and fees” to add what you pay with the loan.',
      'Enter extra payments for every month, once a year or one time, and see the interest and time they save.',
      'Look at the schedule by month or by year, and download it as a CSV file.',
    ],
    saves: 'The schedule as a CSV file, or copied for a spreadsheet',
    limits: [
      'One rate is used for the whole term. If yours can change, try a higher one too.',
      'A charge for paying early is not counted. Ask your bank whether there is one.',
    ],
    questions: [
      {
        q: 'Is it better to end the loan sooner or to lower the payment?',
        a: 'Ending sooner saves more interest. Lowering the payment leaves you more money each month. Choose one under “What should they do?” and compare.',
      },
      {
        q: 'When does mortgage insurance stop?',
        a: 'Here it stops once you owe 80% of the price or less. In the US you usually have to ask for that. It ends by itself when the balance is due to reach 78%.',
      },
      {
        q: 'Why is most of my payment interest at first?',
        a: 'Interest is charged on what you still owe, and that is the most at the start. So an extra payment in the first years saves the most.',
      },
      {
        q: 'Can I use this for a home loan in India?',
        a: 'Yes. Choose the rupee, and leave the tax and insurance at 0 if you pay them yourself. Extra payments are what banks call part prepayment.',
      },
    ],
  },
  hi: {
    steps: [
      'मुद्रा चुनें, और कीमत, डाउन पेमेंट, दर और समय भरें।',
      'लोन के साथ जो देना है, उसे जोड़ने के लिए “टैक्स, बीमा और शुल्क” खोलें।',
      'हर महीने, साल में एक बार या एक बार का अतिरिक्त भुगतान भरें, और देखें कितना ब्याज और समय बचता है।',
      'सूची महीने या साल के हिसाब से देखें, और CSV फ़ाइल डाउनलोड करें।',
    ],
    saves: 'सूची CSV फ़ाइल में, या स्प्रेडशीट के लिए कॉपी करके',
    limits: [
      'पूरे समय एक ही दर मानी जाती है। आपकी दर बदल सकती है, तो थोड़ी ऊँची दर भी आज़माएँ।',
      'जल्दी चुकाने पर लगने वाला शुल्क नहीं गिना गया। अपने बैंक से पूछ लें।',
    ],
    questions: [
      {
        q: 'लोन जल्दी ख़त्म करना अच्छा है या किस्त कम करना?',
        a: 'जल्दी ख़त्म करने से ज़्यादा ब्याज बचता है। किस्त कम करने से हर महीने हाथ में ज़्यादा पैसा रहता है। “इनसे क्या हो?” में दोनों चुनकर देखें।',
      },
      {
        q: 'लोन बीमा (PMI) कब बंद होता है?',
        a: 'यहाँ वह तब बंद होता है जब बाकी लोन कीमत का 80% या कम रह जाए। अमेरिका में इसके लिए आम तौर पर कहना पड़ता है। 78% पर पहुँचने के समय यह अपने आप बंद होता है।',
      },
      {
        q: 'शुरू में किस्त का ज़्यादातर हिस्सा ब्याज क्यों होता है?',
        a: 'ब्याज बाकी लोन पर लगता है, और शुरू में वही सबसे ज़्यादा होता है। इसलिए शुरू के सालों में दिया अतिरिक्त पैसा सबसे ज़्यादा बचाता है।',
      },
      {
        q: 'क्या इससे भारत के होम लोन का हिसाब लगा सकते हैं?',
        a: 'हाँ। रुपया चुनें, और टैक्स व बीमा अलग से देते हों तो 0 रहने दें। बैंक अतिरिक्त भुगतान को पार्ट प्रीपेमेंट कहते हैं।',
      },
    ],
  },
}

export default notes
