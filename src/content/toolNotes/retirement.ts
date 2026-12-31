import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Choose “How much you need” for the whole plan, or “NPS pension” for an NPS account.',
      'Fill in your age, your monthly spending and what you put aside. Rates for prices and returns are under the fold.',
      'Read what is needed and how long your plan lasts. Then try a lower return, to see a harder case.',
    ],
    saves: 'The plan for every year as a CSV file, or copied for a spreadsheet',
    limits: [
      'It is a plan with the same return every year. Real returns go up and down, and a bad start after you stop working hurts most.',
      'Tax on what you take out is not counted, except for the note on NPS.',
      'The NPS part is for leaving at 60 or later. Leaving earlier has other rules.',
    ],
    questions: [
      {
        q: 'How is the amount I need worked out?',
        a: 'Your spending is raised with prices until the day you stop working. Then the page adds up every month after that, taking into account that the money not yet spent still grows.',
      },
      {
        q: 'Which return should I use?',
        a: 'Nobody knows the future, so stay careful. Many people plan with a few points above the rise in prices before they stop, and less than that after.',
      },
      {
        q: 'What do I count as my monthly investment?',
        a: 'Everything meant for later: PF from you and your employer, NPS, funds. For one account on its own see [[savings]], and for a SIP or a goal see [[finance]].',
      },
      {
        q: 'How much of my NPS can I take out?',
        a: 'Everything up to ₹8,00,000. Above that 80%, or 60% after a government job, and the rest buys a pension. Up to ₹12,00,000 you may also take ₹6,00,000 and have the rest paid out over at least six years.',
      },
    ],
  },
  hi: {
    steps: [
      'पूरी योजना के लिए “कितना चाहिए”, या NPS खाते के लिए “NPS पेंशन” चुनें।',
      'अपनी उम्र, महीने का ख़र्च और बचत भरें। महँगाई और रिटर्न की दरें नीचे खुलने वाले हिस्से में हैं।',
      'देखें कि कितना चाहिए और आपकी योजना कब तक चलती है। फिर कम रिटर्न डालकर मुश्किल हालत भी देखें।',
    ],
    saves: 'हर साल की योजना CSV फ़ाइल में, या स्प्रेडशीट के लिए कॉपी',
    limits: [
      'यह योजना हर साल एक जैसा रिटर्न मानती है। असली रिटर्न ऊपर-नीचे होता है, और काम छोड़ने के ठीक बाद का बुरा समय सबसे ज़्यादा नुकसान करता है।',
      'निकाले गए पैसे पर टैक्स नहीं गिना गया है, बस NPS में उसकी बात लिखी है।',
      'NPS वाला हिस्सा 60 या उसके बाद निकलने के लिए है। इससे पहले निकलने के नियम अलग हैं।',
    ],
    questions: [
      {
        q: 'कितना पैसा चाहिए, यह कैसे निकलता है?',
        a: 'आपका ख़र्च काम छोड़ने के दिन तक महँगाई के साथ बढ़ाया जाता है। फिर उसके बाद का हर महीना जोड़ा जाता है, यह मानते हुए कि जो पैसा अभी ख़र्च नहीं हुआ, वह बढ़ता रहता है।',
      },
      {
        q: 'कौन सा रिटर्न मानूँ?',
        a: 'आगे क्या होगा, कोई नहीं जानता, इसलिए सावधानी रखें। कई लोग काम छोड़ने से पहले महँगाई से कुछ अंक ज़्यादा और उसके बाद उससे कम मानकर चलते हैं।',
      },
      {
        q: 'हर महीने के निवेश में क्या-क्या गिनूँ?',
        a: 'जो भी बाद के लिए है: आपका और कंपनी का PF, NPS, फ़ंड। सिर्फ़ एक खाते के लिए [[savings]] देखें, और SIP या लक्ष्य के लिए [[finance]]।',
      },
      {
        q: 'NPS में से कितना निकाल सकते हैं?',
        a: '₹8,00,000 तक हों तो सब। इससे ज़्यादा हों तो 80%, या सरकारी नौकरी के बाद 60%, और बाकी से पेंशन मिलती है। ₹12,00,000 तक हों तो ₹6,00,000 लेकर बाकी कम से कम छह साल में थोड़ा-थोड़ा भी ले सकते हैं।',
      },
    ],
  },
}

export default notes
