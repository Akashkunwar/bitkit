import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Choose what to work out: pay converter, in-hand from CTC, gratuity, freelance rate or electricity cost.',
      'Fill in the amounts. For a CTC, the parts are in your offer letter; what you do not know can stay as it is.',
      'Read the result. “How the CTC becomes your pay” shows every step by month and by year.',
    ],
    saves: 'The CTC table as a CSV file, or copied for a spreadsheet',
    limits: [
      'In-hand pay and gratuity follow the rules of India, for tax year 2026-27, for one job and no other income.',
      'ESI, for pay up to the limit of that scheme, is not worked out by itself. Put it under “Other cuts each month”.',
      'The electricity rates are an example. Copy the ones on your own bill.',
    ],
    questions: [
      {
        q: 'What is taken off a CTC before it reaches me?',
        a: 'First what never was cash: the employer’s PF, gratuity, and insurance if the company pays it. Then your own PF, professional tax and income tax. See [[incometax]] for the tax with all deductions.',
      },
      {
        q: 'Why is PF worked out on more than my basic pay?',
        a: 'Since 21 November 2025, wages have to be at least half of the whole pay. If your basic pay is less than that, half of the pay counts.',
      },
      {
        q: 'When do I get gratuity?',
        a: 'After five years with the same employer, or after one year on a fixed-term contract. After a death or a disablement there is no waiting time.',
      },
      {
        q: 'How is the freelance rate found?',
        a: 'Your take-home goal, the tax on it and your costs are added up, then divided by the hours a client really pays for. Holidays, sick days and unpaid office work are left out of those hours.',
      },
    ],
  },
  hi: {
    steps: [
      'चुनें कि क्या निकालना है: वेतन बदलना, CTC से हाथ में, ग्रेच्युटी, फ़्रीलांस दर या बिजली का ख़र्च।',
      'रकमें भरें। CTC के हिस्से ऑफ़र लेटर में होते हैं; जो पता न हो, उसे वैसा ही रहने दें।',
      'नतीजा देखें। “CTC से आपका वेतन कैसे बनता है” में हर कदम महीने और साल के हिसाब से दिखता है।',
    ],
    saves: 'CTC की तालिका CSV फ़ाइल में, या स्प्रेडशीट के लिए कॉपी',
    limits: [
      'हाथ में आने वाला वेतन और ग्रेच्युटी भारत के नियमों से निकलते हैं, टैक्स वर्ष 2026-27 के लिए, एक नौकरी और बिना दूसरी आय के।',
      'ESI, जो उस योजना की सीमा तक के वेतन पर लगता है, अपने आप नहीं गिना जाता। उसे “हर महीने की बाकी कटौती” में लिखें।',
      'बिजली की दरें एक उदाहरण हैं। अपने बिल की दरें भरें।',
    ],
    questions: [
      {
        q: 'CTC में से मेरे पास आने से पहले क्या कटता है?',
        a: 'पहले वह जो नकद था ही नहीं: कंपनी का PF, ग्रेच्युटी, और बीमा अगर कंपनी देती है। फिर आपका PF, प्रोफ़ेशनल टैक्स और आयकर। सभी कटौतियों के साथ टैक्स देखने के लिए [[incometax]] खोलें।',
      },
      {
        q: 'PF मेरे मूल वेतन से ज़्यादा रकम पर क्यों गिना गया?',
        a: '21 नवंबर 2025 से पूरे वेतन का कम से कम आधा हिस्सा गिना जाता है। मूल वेतन उससे कम हो, तो वेतन का आधा लिया जाता है।',
      },
      {
        q: 'ग्रेच्युटी कब मिलती है?',
        a: 'एक ही कंपनी में पाँच साल बाद, या तय समय के अनुबंध में एक साल बाद। मृत्यु या विकलांगता होने पर कोई इंतज़ार नहीं।',
      },
      {
        q: 'फ़्रीलांस दर कैसे निकलती है?',
        a: 'जितना आप घर ले जाना चाहते हैं, उस पर टैक्स और आपके ख़र्च जोड़े जाते हैं, फिर उन घंटों से भाग दिया जाता है जिनका पैसा ग्राहक सच में देता है। छुट्टियाँ, बीमारी के दिन और बिना पैसे का काम उन घंटों में नहीं गिने जाते।',
      },
    ],
  },
}

export default notes
