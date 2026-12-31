import type { BothLanguages } from '.'

/**
 * Calculators people look for by name. Each gives its formula and one example
 * worked through; src/test/calculatorPages.test.ts does the same sums with the
 * tool's own code and compares.
 */
const pages: BothLanguages = {
  '/emi-calculator': {
    en: {
      about:
        'An EMI is the same amount paid every month until a loan is gone. Part of it is interest on what you still owe, and the rest pays the loan back. At first most of it is interest, and later most of it is repayment. This works for home, car, personal and education loans with a fixed yearly rate.',
      steps: [
        'Type the loan amount, or move the slider.',
        'Set the yearly interest rate and the time, in years or in months. Add the processing fee if there is one.',
        'Read the EMI, the total interest and the total payment. Open the schedule to see each year.',
      ],
      formula: {
        sum: ['EMI = P × r × (1 + r)ⁿ ÷ ((1 + r)ⁿ − 1)'],
        letters: [
          'P is the amount you borrow.',
          'r is the interest for one month: the yearly rate ÷ 12 ÷ 100.',
          'n is the number of months.',
        ],
        example: [
          'You borrow ₹10,00,000 at 8.5% a year for 20 years.',
          'r = 8.5 ÷ 12 ÷ 100 = 0.0070833, and n = 20 × 12 = 240 months.',
          '(1 + r)ⁿ = 5.4412, so the EMI = 10,00,000 × 0.0070833 × 5.4412 ÷ 4.4412 = ₹8,678.',
          'Over 240 months you pay ₹20,82,776. Of that, ₹10,82,776 is interest.',
        ],
      },
      questions: [
        {
          q: 'How can I make the EMI smaller?',
          a: 'Borrow less, find a lower rate, or take more years. More years cost more in all: the same loan over 30 years has a smaller EMI but far more interest.',
        },
        {
          q: 'Is a flat rate the same thing?',
          a: 'No. A flat rate charges interest on the full loan the whole time, even on what you have already paid back. A 10% flat rate costs about as much as 17 to 18% worked out this way, so ask which one you are being quoted.',
        },
        {
          q: 'Why does my bank show a few rupees more?',
          a: 'Banks often round the EMI up, and may add a processing fee, insurance or interest for the days before the first payment.',
        },
      ],
    },
    hi: {
      about:
        'EMI वह बराबर रकम है जो लोन ख़त्म होने तक हर महीने देनी होती है। इसका एक हिस्सा बाकी लोन पर ब्याज होता है, और बाकी हिस्से से लोन चुकता है। शुरू में ज़्यादातर ब्याज जाता है, बाद में ज़्यादातर मूलधन। तय सालाना दर वाले होम, कार, पर्सनल और एजुकेशन लोन पर यह काम करता है।',
      steps: [
        'लोन की रकम लिखें, या स्लाइडर खिसकाएँ।',
        'सालाना ब्याज दर और समय भरें, साल या महीनों में। प्रोसेसिंग फ़ीस हो तो वह भी जोड़ें।',
        'EMI, कुल ब्याज और कुल भुगतान देखें। हर साल का हिसाब देखने के लिए नीचे की सूची खोलें।',
      ],
      formula: {
        sum: ['EMI = P × r × (1 + r)ⁿ ÷ ((1 + r)ⁿ − 1)'],
        letters: ['P यानी लोन की रकम।', 'r यानी एक महीने का ब्याज: सालाना दर ÷ 12 ÷ 100।', 'n यानी कुल महीने।'],
        example: [
          'आपने ₹10,00,000 का लोन 8.5% सालाना दर पर 20 साल के लिए लिया।',
          'r = 8.5 ÷ 12 ÷ 100 = 0.0070833, और n = 20 × 12 = 240 महीने।',
          '(1 + r)ⁿ = 5.4412, इसलिए EMI = 10,00,000 × 0.0070833 × 5.4412 ÷ 4.4412 = ₹8,678।',
          '240 महीनों में आप ₹20,82,776 देंगे। इसमें ₹10,82,776 ब्याज है।',
        ],
      },
      questions: [
        {
          q: 'EMI कम कैसे करूँ?',
          a: 'कम लोन लें, कम दर ढूँढें, या साल बढ़ाएँ। साल बढ़ाने पर कुल ख़र्च बढ़ता है: वही लोन 30 साल में लें तो EMI घटेगी, पर ब्याज कहीं ज़्यादा जाएगा।',
        },
        {
          q: 'क्या फ़्लैट रेट भी यही है?',
          a: 'नहीं। फ़्लैट रेट में पूरे समय पूरे लोन पर ब्याज लगता है, चुकाए हुए हिस्से पर भी। 10% फ़्लैट रेट यहाँ के हिसाब से करीब 17 से 18% पड़ता है, इसलिए पूछ लें कि कौन-सी दर बताई जा रही है।',
        },
        {
          q: 'बैंक की EMI कुछ रुपये ज़्यादा क्यों है?',
          a: 'बैंक अक्सर EMI को ऊपर राउंड करते हैं, और प्रोसेसिंग फ़ीस, बीमा या पहली किस्त से पहले के दिनों का ब्याज जोड़ सकते हैं।',
        },
      ],
    },
  },

  '/sip-calculator': {
    en: {
      about:
        'A SIP puts the same amount into a mutual fund every month. This page shows what the payments could grow to if the fund earned the same return every month, which no real fund does. Use it to compare amounts and years, not as a promise.',
      steps: [
        'Type what you want to invest each month, and by how much you will raise it every year.',
        'Set the return you expect in a year, and for how many years.',
        'Compare what you put in with the estimated value. Try a lower return too, to see a weaker case.',
      ],
      formula: {
        sum: ['Value = M × ((1 + i)ⁿ − 1) ÷ i × (1 + i)'],
        letters: [
          'M is the amount invested each month.',
          'i is the return for one month: the yearly return ÷ 12 ÷ 100.',
          'n is the number of months.',
          'The last (1 + i) is there because each payment goes in at the start of its month.',
        ],
        example: [
          'You invest ₹10,000 a month for 10 years, and expect 12% a year.',
          'i = 12 ÷ 12 ÷ 100 = 0.01, and n = 10 × 12 = 120 months.',
          '(1.01)¹²⁰ = 3.3004, so the value = 10,000 × 2.3004 ÷ 0.01 × 1.01 = ₹23,23,391.',
          'You put in ₹12,00,000, so the estimated gain is ₹11,23,391.',
        ],
      },
      questions: [
        {
          q: 'Why does another site show a different value?',
          a: 'Some sites turn 12% a year into 0.949% a month, so that it compounds to exactly 12%. The SIP above then comes to ₹22,40,359. This page starts with 12 ÷ 12 = 1% a month, and you can switch to the other way under the return. Some sites also count each payment from the end of the month.',
        },
        {
          q: 'What return should I expect?',
          a: 'Nobody knows. Look at how the fund did over many years, good and bad, and then plan with a lower number.',
        },
        {
          q: 'Are fees and tax taken off?',
          a: 'No. Fund costs, exit load and tax on gains would make the real amount smaller.',
        },
      ],
    },
    hi: {
      about:
        'SIP में हर महीने एक बराबर रकम म्यूचुअल फ़ंड में जाती है। यह पेज दिखाता है कि अगर फ़ंड हर महीने एक जैसा रिटर्न दे, तो पैसा कितना हो सकता है। असली फ़ंड ऐसा नहीं करते। इससे रकम और सालों की तुलना करें, इसे वादा न मानें।',
      steps: [
        'हर महीने कितना लगाना है और हर साल उसे कितना बढ़ाएँगे, वह लिखें।',
        'साल में कितने रिटर्न की उम्मीद है और कितने साल तक, यह भरें।',
        'लगाई गई रकम और अनुमानित रकम की तुलना करें। कम रिटर्न डालकर कमज़ोर हालत भी देख लें।',
      ],
      formula: {
        sum: ['कुल रकम = M × ((1 + i)ⁿ − 1) ÷ i × (1 + i)'],
        letters: [
          'M यानी हर महीने लगाई रकम।',
          'i यानी एक महीने का रिटर्न: सालाना रिटर्न ÷ 12 ÷ 100।',
          'n यानी कुल महीने।',
          'आख़िर का (1 + i) इसलिए है कि हर किस्त महीने की शुरुआत में जाती है।',
        ],
        example: [
          'आप 10 साल तक हर महीने ₹10,000 लगाते हैं, और 12% सालाना रिटर्न मानते हैं।',
          'i = 12 ÷ 12 ÷ 100 = 0.01, और n = 10 × 12 = 120 महीने।',
          '(1.01)¹²⁰ = 3.3004, इसलिए कुल रकम = 10,000 × 2.3004 ÷ 0.01 × 1.01 = ₹23,23,391।',
          'आपने ₹12,00,000 लगाए, यानी अनुमानित फ़ायदा ₹11,23,391 है।',
        ],
      },
      questions: [
        {
          q: 'दूसरी साइट पर रकम अलग क्यों है?',
          a: 'कुछ साइटें 12% सालाना को 0.949% महीना मानती हैं, ताकि साल में ठीक 12% बने। तब ऊपर वाली SIP ₹22,40,359 होती है। यह पेज शुरू में 12 ÷ 12 = 1% महीना लेता है, और रिटर्न के नीचे आप दूसरा तरीका चुन सकते हैं। कुछ साइटें किस्त को महीने के अंत से गिनती हैं।',
        },
        {
          q: 'कितना रिटर्न मानूँ?',
          a: 'यह कोई नहीं जानता। देखें कि कई अच्छे-बुरे सालों में फ़ंड कैसा रहा, फिर उससे कम मानकर योजना बनाएँ।',
        },
        {
          q: 'क्या इसमें फ़ीस और टैक्स कटे हैं?',
          a: 'नहीं। फ़ंड का ख़र्च, एग्ज़िट लोड और फ़ायदे पर टैक्स से असली रकम कम होगी।',
        },
      ],
    },
  },

  '/xirr-calculator': {
    en: {
      about:
        'XIRR is the yearly return on money that went in and came out on different days: fund purchases, a SIP with gaps, shares, a property. Add each amount with its date and what it is all worth now. The answer is the one yearly rate that explains all of them together.',
      steps: [
        'Add a row for every amount: its date, whether you put it in or got it back, and how much. You can also add a monthly SIP in one go, or paste rows from a sheet.',
        'As the last row, add what it is all worth today, as “Got back”.',
        'Read the XIRR, and compare it with the yearly rate of another investment.',
      ],
      formula: {
        sum: ['Sum of amount ÷ (1 + r)^(days ÷ 365) = 0'],
        letters: [
          'r is the XIRR, the number that is being looked for.',
          'Amounts put in count as minus, amounts got back as plus.',
          'days is counted from the first date to the date of that amount.',
        ],
        example: [
          'You put in ₹1,00,000 on 1 January 2025 and ₹50,000 on 1 July 2025. On 1 January 2026 it is all worth ₹1,65,000.',
          'At 12.05% a year, the first amount grows for 365 days to ₹1,12,049, and the second for 184 days to ₹52,951.',
          'Together that is ₹1,65,000, so the XIRR is 12.05%.',
        ],
      },
      questions: [
        {
          q: 'What is the difference between XIRR and CAGR?',
          a: 'CAGR fits one amount at the start and one at the end. XIRR fits any number of amounts on any dates. For a single investment both give the same answer.',
        },
        {
          q: 'I gained 10%, so why is the XIRR 12%?',
          a: 'Because part of the money was invested for less time. In the example, ₹50,000 had only half a year to grow, so the money grew faster than the plain 10% suggests.',
        },
        {
          q: 'Does it match Excel?',
          a: 'Yes, it is the same sum as XIRR in Excel and Google Sheets. Where a sheet gives an error because its first guess was too far off, this page still looks through the whole range.',
        },
      ],
    },
    hi: {
      about:
        'XIRR उस पैसे का सालाना रिटर्न है जो अलग-अलग दिनों पर लगा और निकला: फ़ंड की ख़रीद, बीच में रुकी SIP, शेयर, ज़मीन-मकान। हर रकम तारीख़ के साथ जोड़ें और बताएँ कि आज सब की कीमत क्या है। जवाब वह एक सालाना दर है जो सब पर एक साथ बैठती है।',
      steps: [
        'हर रकम की एक पंक्ति जोड़ें: तारीख़, लगाई या वापस मिली, और कितनी। हर महीने की SIP एक साथ जोड़ सकते हैं, या शीट से पंक्तियाँ चिपका सकते हैं।',
        'आख़िरी पंक्ति में आज की कुल कीमत “मिला” के रूप में लिखें।',
        'XIRR देखें, और किसी दूसरे निवेश की सालाना दर से मिलाएँ।',
      ],
      formula: {
        sum: ['सभी रकम ÷ (1 + r)^(दिन ÷ 365) का जोड़ = 0'],
        letters: [
          'r यानी XIRR, वही संख्या जो निकालनी है।',
          'लगाई गई रकम माइनस में और वापस मिली रकम प्लस में गिनी जाती है।',
          'दिन पहली तारीख़ से उस रकम की तारीख़ तक गिने जाते हैं।',
        ],
        example: [
          'आपने 1 जनवरी 2025 को ₹1,00,000 और 1 जुलाई 2025 को ₹50,000 लगाए। 1 जनवरी 2026 को सब की कीमत ₹1,65,000 है।',
          '12.05% सालाना पर पहली रकम 365 दिन में ₹1,12,049 और दूसरी 184 दिन में ₹52,951 हो जाती है।',
          'दोनों मिलाकर ₹1,65,000, यानी XIRR 12.05% है।',
        ],
      },
      questions: [
        {
          q: 'XIRR और CAGR में क्या फ़र्क है?',
          a: 'CAGR तब चलता है जब शुरू में एक रकम और अंत में एक रकम हो। XIRR में किसी भी तारीख़ पर कितनी भी रकमें हो सकती हैं। एक ही निवेश हो तो दोनों का जवाब एक होता है।',
        },
        {
          q: 'फ़ायदा 10% हुआ, तो XIRR 12% क्यों है?',
          a: 'क्योंकि कुछ पैसा कम समय के लिए लगा था। उदाहरण में ₹50,000 को बढ़ने के लिए सिर्फ़ आधा साल मिला, इसलिए पैसा सीधे 10% से तेज़ बढ़ा।',
        },
        {
          q: 'क्या यह Excel से मेल खाता है?',
          a: 'हाँ, Excel और Google Sheets का XIRR भी यही हिसाब करता है। जहाँ शीट पहला अंदाज़ा दूर होने से ग़लती दिखाती है, वहाँ भी यह पेज पूरा दायरा देखकर जवाब ढूँढता है।',
        },
      ],
    },
  },

  '/in-hand-salary-calculator': {
    en: {
      about:
        'CTC is what you cost the company in a year. Part of it never reaches your bank: the employer’s PF, money set aside for gratuity, sometimes insurance. PF, professional tax and income tax then come off what is left. This page shows each step, by month and by year.',
      steps: [
        'Type the CTC from your offer letter, and the share that is basic pay. Half is common.',
        'Say how PF is worked out, and add a yearly bonus if the CTC has one.',
        'Choose the tax regime. For the old one, add your rent and savings too.',
      ],
      formula: {
        sum: [
          'Pay before cuts = CTC − employer’s PF − gratuity − insurance',
          'In hand = pay before cuts − your PF − professional tax − income tax',
        ],
        letters: [
          'PF is 12% of basic pay, from you and again from your employer. Many employers count only the first ₹25,000 of a month.',
          'Gratuity set aside in a year is basic pay × 15 ÷ 26 ÷ 12, or 4.81% of basic pay.',
        ],
        example: [
          'A CTC of ₹12,00,000 with half of it as basic pay: ₹6,00,000.',
          'The employer’s PF is ₹36,000 and gratuity ₹28,846, so pay before cuts is ₹11,35,154.',
          'Your own PF is ₹36,000 and professional tax ₹2,400. Income tax in the new regime is zero, because taxable income is under ₹12,00,000.',
          'That leaves ₹10,96,754 in the year, or ₹91,396 a month.',
        ],
      },
      questions: [
        {
          q: 'Why is my in-hand pay so much less than CTC ÷ 12?',
          a: 'CTC also counts money you get later or never see as cash: the employer’s PF, gratuity, insurance and a yearly bonus. Then PF and tax come off the rest.',
        },
        {
          q: 'My offer letter says something else about PF. Which is right?',
          a: 'Your letter. Some employers pay PF on the whole basic pay, others only up to the wage limit of ₹25,000 a month. Choose the one in your letter or payslip.',
        },
        {
          q: 'Is the first payslip the same?',
          a: 'Often not. A part month, a joining bonus, or tax worked out before you gave your savings proof can change it.',
        },
      ],
    },
    hi: {
      about:
        'CTC यानी साल में कंपनी का आप पर कुल ख़र्च। इसका एक हिस्सा बैंक में नहीं आता: कंपनी का PF, ग्रेच्युटी के लिए रखा पैसा, कभी बीमा। फिर बची रकम में से PF, प्रोफ़ेशनल टैक्स और आयकर कटते हैं। यह पेज हर कदम महीने और साल के हिसाब से दिखाता है।',
      steps: [
        'ऑफ़र लेटर वाली CTC लिखें, और उसमें मूल वेतन कितना है। अक्सर आधा होता है।',
        'बताएँ कि PF कैसे गिना जाता है, और CTC में साल का बोनस हो तो जोड़ें।',
        'टैक्स व्यवस्था चुनें। पुरानी के लिए किराया और बचत भी भरें।',
      ],
      formula: {
        sum: [
          'कटौती से पहले वेतन = CTC − कंपनी का PF − ग्रेच्युटी − बीमा',
          'हाथ में = कटौती से पहले वेतन − आपका PF − प्रोफ़ेशनल टैक्स − आयकर',
        ],
        letters: [
          'PF मूल वेतन का 12% होता है, आपका अलग और कंपनी का अलग। कई कंपनियाँ महीने के पहले ₹25,000 पर ही गिनती हैं।',
          'साल में ग्रेच्युटी के लिए मूल वेतन × 15 ÷ 26 ÷ 12 रखा जाता है, यानी मूल वेतन का 4.81%।',
        ],
        example: [
          '₹12,00,000 की CTC, जिसमें आधा मूल वेतन है: ₹6,00,000।',
          'कंपनी का PF ₹36,000 और ग्रेच्युटी ₹28,846, इसलिए कटौती से पहले वेतन ₹11,35,154 है।',
          'आपका PF ₹36,000 और प्रोफ़ेशनल टैक्स ₹2,400। नई व्यवस्था में आयकर शून्य है, क्योंकि कर योग्य आय ₹12,00,000 से कम है।',
          'साल में ₹10,96,754 बचते हैं, यानी महीने में ₹91,396।',
        ],
      },
      questions: [
        {
          q: 'हाथ में आने वाला वेतन CTC ÷ 12 से इतना कम क्यों है?',
          a: 'CTC में वह पैसा भी गिना जाता है जो बाद में मिलता है या नकद नहीं मिलता: कंपनी का PF, ग्रेच्युटी, बीमा और साल का बोनस। फिर बाकी में से PF और टैक्स कटते हैं।',
        },
        {
          q: 'मेरे ऑफ़र लेटर में PF अलग लिखा है। सही कौन सा है?',
          a: 'आपका लेटर। कुछ कंपनियाँ पूरे मूल वेतन पर PF देती हैं, और कुछ ₹25,000 महीने की सीमा तक ही। जो लेटर या सैलरी स्लिप में हो, वही चुनें।',
        },
        {
          q: 'क्या पहली सैलरी स्लिप भी ऐसी ही होगी?',
          a: 'अक्सर नहीं। अधूरा महीना, जॉइनिंग बोनस, या बचत के काग़ज़ देने से पहले निकाला गया टैक्स उसे बदल सकता है।',
        },
      ],
    },
  },

  '/gratuity-calculator': {
    en: {
      about:
        'Gratuity is a sum an employer in India pays when you leave after long service. The law gives fifteen days of your last wages for every year. It applies to employers with ten or more people. Most people need five years of service; for a fixed-term contract one year is enough.',
      steps: [
        'Type your last basic pay with dearness allowance, for one month.',
        'Add your whole monthly pay, so the page can check the half-of-pay rule of the labour codes.',
        'Enter the years and months you worked, and the kind of job.',
      ],
      formula: {
        sum: ['Gratuity = monthly wages × 15 ÷ 26 × years'],
        letters: [
          'Monthly wages are basic pay and dearness allowance, or half of the whole pay if that is more.',
          '26 is the number of working days the law counts in a month.',
          'More than six months over a full year count as one more year.',
        ],
        example: [
          'Your last basic pay is ₹40,000 a month, and you leave after 7 years.',
          '40,000 × 15 ÷ 26 × 7 = ₹1,61,538.',
          'After 7 years and 8 months, 8 years count, and it is ₹1,84,615.',
        ],
      },
      questions: [
        {
          q: 'Do I get gratuity after 4 years and 8 months?',
          a: 'The law says five years. Some courts have accepted 4 years and 240 days of work, but an employer may not. Ask before you fix your last day.',
        },
        {
          q: 'Is gratuity taxed?',
          a: 'In a private job up to ₹20,00,000 over your whole working life is free of tax. For government staff all of it is.',
        },
        {
          q: 'What changed in November 2025?',
          a: 'Since 21 November 2025 the labour codes apply. Wages have to be at least half of the whole pay, and people on fixed-term contracts get gratuity after one year.',
        },
      ],
    },
    hi: {
      about:
        'ग्रेच्युटी वह रकम है जो भारत में लंबी नौकरी के बाद छोड़ने पर कंपनी देती है। क़ानून हर साल के लिए आख़िरी वेतन के पंद्रह दिन देता है। यह दस या ज़्यादा लोगों वाली कंपनियों पर लागू है। ज़्यादातर लोगों को पाँच साल की नौकरी चाहिए; तय समय वाले अनुबंध में एक साल काफ़ी है।',
      steps: [
        'महंगाई भत्ते के साथ एक महीने का आख़िरी मूल वेतन लिखें।',
        'महीने का पूरा वेतन भी भरें, ताकि श्रम क़ानून का आधे वेतन वाला नियम जाँचा जा सके।',
        'कितने साल और महीने काम किया और नौकरी किस तरह की थी, यह बताएँ।',
      ],
      formula: {
        sum: ['ग्रेच्युटी = महीने का वेतन × 15 ÷ 26 × साल'],
        letters: [
          'महीने का वेतन यानी मूल वेतन और महंगाई भत्ता, या पूरे वेतन का आधा, अगर वह ज़्यादा हो।',
          '26 यानी महीने के काम के दिन, जितने क़ानून गिनता है।',
          'पूरे साल के ऊपर छह महीने से ज़्यादा हों तो एक और साल गिना जाता है।',
        ],
        example: [
          'आपका आख़िरी मूल वेतन ₹40,000 महीना है, और आप 7 साल बाद नौकरी छोड़ते हैं।',
          '40,000 × 15 ÷ 26 × 7 = ₹1,61,538।',
          '7 साल 8 महीने बाद 8 साल गिने जाते हैं, और रकम ₹1,84,615 होती है।',
        ],
      },
      questions: [
        {
          q: 'क्या 4 साल 8 महीने बाद ग्रेच्युटी मिलती है?',
          a: 'क़ानून पाँच साल कहता है। कुछ अदालतों ने 4 साल और 240 दिन के काम को माना है, पर कंपनी शायद न माने। आख़िरी दिन तय करने से पहले पूछ लें।',
        },
        {
          q: 'क्या ग्रेच्युटी पर टैक्स लगता है?',
          a: 'निजी नौकरी में पूरे कामकाजी जीवन में ₹20,00,000 तक पर टैक्स नहीं लगता। सरकारी कर्मचारियों की पूरी रकम टैक्स से मुक्त है।',
        },
        {
          q: 'नवंबर 2025 में क्या बदला?',
          a: '21 नवंबर 2025 से नए श्रम क़ानून लागू हैं। वेतन पूरे वेतन का कम से कम आधा माना जाता है, और तय समय के अनुबंध वालों को एक साल बाद ग्रेच्युटी मिलती है।',
        },
      ],
    },
  },

  '/nps-calculator': {
    en: {
      about:
        'NPS is a pension account in India. You and your employer pay in while you work. At 60 or later you take part of the money out, and the rest buys a pension for life. This page uses the exit rules of December 2025, and every rate can be changed.',
      steps: [
        'Enter your age, what goes in each month, and what is in the account now.',
        'Set the return you expect. It depends on the funds you chose, so treat it as a guess.',
        'Say if you have a government job, and move the slider for the part that buys the pension.',
      ],
      formula: {
        sum: ['Pension a month = money at 60 × pension share × pension rate ÷ 12'],
        letters: [
          'The money at 60 is every payment grown at the yearly return.',
          'The pension share is at least 20% when there is more than ₹8,00,000, or 40% in a government job with more than ₹10,00,000.',
          'The pension rate is what an insurer pays in a year for the money you hand over.',
        ],
        example: [
          'You are 30 and ₹5,000 goes in each month until 60, at 9% a year. That is ₹18,00,000 paid in.',
          'The account grows to ₹85,71,903.',
          'With 40% for the pension, ₹51,43,142 can be taken out and ₹34,28,761 buys the pension.',
          'At a pension rate of 6% that pays ₹17,144 a month. If prices rise 6% a year, it buys what ₹2,985 buys today.',
        ],
      },
      questions: [
        {
          q: 'How much can I take out at 60?',
          a: 'Up to ₹8,00,000 in the account: all of it. Up to ₹12,00,000: ₹6,00,000. Above that: 80%, or 60% if you had a government job.',
        },
        {
          q: 'Is the money I take out free of tax?',
          a: 'Up to 60% of the account is. The rules now let most people take 80%, but the tax law does not say that the extra 20% is free, so plan for tax on it. The pension is taxed as income.',
        },
        {
          q: 'Which pension rate should I use?',
          a: 'Insurers change their rates often. Around 6% is a careful start. Look at the current offers before you decide, and whether the money goes back to your family in the end.',
        },
      ],
    },
    hi: {
      about:
        'NPS भारत का पेंशन खाता है। नौकरी के दौरान आप और कंपनी इसमें पैसा डालते हैं। 60 की उम्र पर या उसके बाद कुछ पैसा निकालते हैं और बाकी से उम्र भर की पेंशन मिलती है। यह पेज दिसंबर 2025 के निकासी नियम लेता है, और हर दर बदली जा सकती है।',
      steps: [
        'अपनी उम्र, हर महीने की जमा और खाते में अभी की रकम भरें।',
        'जिस रिटर्न की उम्मीद है, वह भरें। यह चुने हुए फ़ंड पर निर्भर है, इसलिए इसे अनुमान ही मानें।',
        'बताएँ कि नौकरी सरकारी है या नहीं, और स्लाइडर से तय करें कि कितने हिस्से से पेंशन ख़रीदनी है।',
      ],
      formula: {
        sum: ['महीने की पेंशन = 60 पर रकम × पेंशन का हिस्सा × पेंशन की दर ÷ 12'],
        letters: [
          '60 पर रकम यानी हर जमा, सालाना रिटर्न से बढ़ी हुई।',
          '₹8,00,000 से ज़्यादा हो तो पेंशन का हिस्सा कम से कम 20% होता है, और सरकारी नौकरी में ₹10,00,000 से ज़्यादा पर 40%।',
          'पेंशन की दर यानी दी गई रकम पर बीमा कंपनी साल में कितना देती है।',
        ],
        example: [
          'आप 30 साल के हैं और 60 तक हर महीने ₹5,000 जमा होते हैं, 9% सालाना पर। कुल जमा ₹18,00,000।',
          'खाता बढ़कर ₹85,71,903 हो जाता है।',
          '40% पेंशन के लिए रखें, तो ₹51,43,142 निकाल सकते हैं और ₹34,28,761 से पेंशन मिलती है।',
          '6% की पेंशन दर पर यह ₹17,144 महीना है। महँगाई 6% सालाना रहे, तो यह आज के ₹2,985 के बराबर है।',
        ],
      },
      questions: [
        {
          q: '60 पर कितना निकाल सकते हैं?',
          a: 'खाते में ₹8,00,000 तक हों तो सब। ₹12,00,000 तक हों तो ₹6,00,000। इससे ज़्यादा हों तो 80%, या सरकारी नौकरी रही हो तो 60%।',
        },
        {
          q: 'क्या निकाली रकम पर टैक्स नहीं लगता?',
          a: 'खाते के 60% तक पर नहीं लगता। नियम अब ज़्यादातर लोगों को 80% निकालने देते हैं, पर टैक्स क़ानून यह नहीं कहता कि बाकी 20% भी मुक्त है, इसलिए उस पर टैक्स मानकर चलें। पेंशन पर आय की तरह टैक्स लगता है।',
        },
        {
          q: 'पेंशन की कौन सी दर लूँ?',
          a: 'बीमा कंपनियाँ दरें अक्सर बदलती हैं। लगभग 6% से शुरू करना ठीक है। तय करने से पहले अभी की दरें देखें, और यह भी कि अंत में पैसा परिवार को मिलेगा या नहीं।',
        },
      ],
    },
  },

  '/gst-calculator': {
    en: {
      about:
        'Add GST to a price, or find how much GST is already inside one. You also get the lines a bill needs: CGST and SGST for a sale inside one state, or IGST for a sale to another state. Every line is rounded to the paisa, and the lines always add up to the total.',
      steps: [
        'Choose Add GST, or Take GST out if the price already has it.',
        'Type the price. Commas are fine, as in 1,00,000.',
        'Press a rate or type your own, and say whether buyer and seller are in the same state.',
      ],
      formula: {
        sum: ['GST to add = price × rate ÷ 100', 'GST inside a price = price × rate ÷ (100 + rate)'],
        letters: [
          'In the same state, CGST and SGST are half of the GST each.',
          'Between two states, all of it is IGST.',
        ],
        example: [
          'Adding: a ₹1,000 item at 18% has 1,000 × 18 ÷ 100 = ₹180 of GST. That is ₹90 CGST and ₹90 SGST, and the bill is ₹1,180.',
          'Taking out: a price of ₹1,180 with 18% inside has 1,180 × 18 ÷ 118 = ₹180 of GST, so the item itself is ₹1,000.',
        ],
      },
      questions: [
        {
          q: 'Why can I not just take 18% off the final price?',
          a: 'The 18% was added to the smaller price before tax. 18% of ₹1,180 is ₹212.40, which is too much. Dividing by 118 instead of 100 gives the right ₹180.',
        },
        {
          q: 'Which rate applies to my goods?',
          a: 'Since September 2025 most goods and services are at 5% or 18%, some at 40%, and gold jewellery at 3%. Many basics have none. Check the rate for your HSN or SAC code on the government’s GST site.',
        },
        {
          q: 'Does it work for VAT or sales tax in other countries?',
          a: 'The sums are the same. Type your own rate, choose Different states, and read the IGST line as your tax. The amounts still show the rupee sign.',
        },
        { q: 'Can I make a bill with it?', a: 'Use [[invoice]] for that. This page only works out the numbers.' },
      ],
    },
    hi: {
      about:
        'कीमत में GST जोड़ें, या देखें कि कीमत में पहले से कितना GST है। बिल के लिए ज़रूरी पंक्तियाँ भी मिलती हैं: एक ही राज्य की बिक्री पर CGST और SGST, दूसरे राज्य की बिक्री पर IGST। हर पंक्ति पैसे तक राउंड होती है, और सबका जोड़ हमेशा कुल रकम के बराबर रहता है।',
      steps: [
        '«GST जोड़ें» चुनें, या कीमत में GST पहले से हो तो «GST अलग करें»।',
        'कीमत लिखें। कॉमा चलेगा, जैसे 1,00,000।',
        'दर का बटन दबाएँ या अपनी दर लिखें, और बताएँ कि ख़रीदार और विक्रेता एक ही राज्य में हैं या नहीं।',
      ],
      formula: {
        sum: ['जोड़ने वाला GST = कीमत × दर ÷ 100', 'कीमत के अंदर का GST = कीमत × दर ÷ (100 + दर)'],
        letters: [
          'एक ही राज्य में CGST और SGST, दोनों GST के आधे-आधे होते हैं।',
          'दो राज्यों के बीच पूरा GST, IGST होता है।',
        ],
        example: [
          'जोड़ना: ₹1,000 की चीज़ पर 18% से GST = 1,000 × 18 ÷ 100 = ₹180। यानी ₹90 CGST और ₹90 SGST, और बिल ₹1,180 का।',
          'अलग करना: ₹1,180 में 18% GST शामिल है, तो GST = 1,180 × 18 ÷ 118 = ₹180, और चीज़ की अपनी कीमत ₹1,000।',
        ],
      },
      questions: [
        {
          q: 'आख़िरी कीमत से सीधे 18% क्यों नहीं घटा सकते?',
          a: '18% टैक्स से पहले वाली छोटी कीमत पर लगा था। ₹1,180 का 18% ₹212.40 होता है, जो ज़्यादा है। 100 की जगह 118 से भाग देने पर सही ₹180 आता है।',
        },
        {
          q: 'मेरे सामान पर कौन-सी दर लगेगी?',
          a: 'सितंबर 2025 से ज़्यादातर चीज़ों और सेवाओं पर 5% या 18%, कुछ पर 40%, और सोने के गहनों पर 3% है। कई ज़रूरी चीज़ों पर कुछ नहीं। अपने HSN या SAC कोड की दर सरकार की GST साइट पर देख लें।',
        },
        {
          q: 'क्या यह दूसरे देशों के VAT या सेल्स टैक्स पर चलेगा?',
          a: 'हिसाब वही है। अपनी दर लिखें, «अलग राज्यों में» चुनें और IGST वाली पंक्ति को अपना टैक्स मानें। रकम के आगे निशान रुपये का ही रहेगा।',
        },
        { q: 'क्या इससे बिल बना सकता हूँ?', a: 'उसके लिए [[invoice]] खोलें। यह पेज सिर्फ़ हिसाब करता है।' },
      ],
    },
  },

  '/percentage-calculator': {
    en: {
      about:
        'Three questions come up again and again: what is 18% of 1,000, what percent is 180 of 1,000, and by how many percent did a price go up or down. Each has its own boxes here, and the answer changes as you type. The page also splits a bill with a tip.',
      steps: [
        'Find the question you have: Percent of, What percent, or Change.',
        'Type the two numbers.',
        'Press the answer to copy it.',
      ],
      formula: {
        sum: [
          'Percent of = percent ÷ 100 × amount',
          'What percent = part ÷ whole × 100',
          'Change = (new − old) ÷ old × 100',
        ],
        example: [
          '18% of 1,000 is 18 ÷ 100 × 1,000 = 180.',
          '180 out of 1,000 is 180 ÷ 1,000 × 100 = 18%.',
          'From 80 to 100 is (100 − 80) ÷ 80 × 100 = 25% more. Back from 100 to 80 is only 20% less, because the start is larger.',
        ],
      },
      questions: [
        {
          q: 'How do I turn marks into a percentage?',
          a: 'Use What percent. Type your marks as the part and the full marks as the whole: 432 of 500 is 86.4%.',
        },
        {
          q: 'What is the difference between percent and percentage points?',
          a: 'If a rate goes from 5% to 6%, it rose by one percentage point. As a share of the old rate, it rose by 20%.',
        },
        {
          q: 'How do I take a discount off a price?',
          a: 'Work out the percent of the price and subtract it. For two discounts one after the other, use the Discount part of [[finance]].',
        },
      ],
    },
    hi: {
      about:
        'तीन सवाल बार-बार आते हैं: 1,000 का 18% कितना है, 1,000 में से 180 कितने प्रतिशत है, और कीमत कितने प्रतिशत बढ़ी या घटी। यहाँ तीनों के अपने खाने हैं, और लिखते ही जवाब बदलता है। टिप के साथ बिल भी बाँट सकते हैं।',
      steps: [
        'अपना सवाल चुनें: किसी राशि का प्रतिशत, कितने प्रतिशत, या बदलाव।',
        'दोनों संख्याएँ लिखें।',
        'जवाब दबाकर उसे कॉपी करें।',
      ],
      formula: {
        sum: [
          'राशि का प्रतिशत = प्रतिशत ÷ 100 × राशि',
          'कितने प्रतिशत = हिस्सा ÷ कुल × 100',
          'बदलाव = (नया − पुराना) ÷ पुराना × 100',
        ],
        example: [
          '1,000 का 18% = 18 ÷ 100 × 1,000 = 180।',
          '1,000 में 180 = 180 ÷ 1,000 × 100 = 18%।',
          '80 से 100 = (100 − 80) ÷ 80 × 100 = 25% ज़्यादा। 100 से वापस 80 सिर्फ़ 20% कम है, क्योंकि शुरू की संख्या बड़ी है।',
        ],
      },
      questions: [
        {
          q: 'नंबरों को प्रतिशत में कैसे बदलूँ?',
          a: '«कितने प्रतिशत» में अपने नंबर को हिस्सा और पूर्णांक को कुल लिखें: 500 में 432 यानी 86.4%।',
        },
        {
          q: 'प्रतिशत और प्रतिशत अंक में क्या फ़र्क है?',
          a: 'दर 5% से 6% हो जाए, तो वह एक प्रतिशत अंक बढ़ी। पुरानी दर के हिसाब से वह 20% बढ़ी।',
        },
        {
          q: 'कीमत से छूट कैसे घटाऊँ?',
          a: 'कीमत का उतना प्रतिशत निकालें और घटा दें। एक के बाद एक दो छूट हों, तो [[finance]] में छूट वाला हिस्सा देखें।',
        },
      ],
    },
  },

  '/bmi-calculator': {
    en: {
      about:
        'BMI compares your weight with your height in one number. It is a quick first check for adults, used by doctors around the world. It cannot tell muscle from fat, so an athlete may land in a high band and still be healthy. You also see the weight range that fits your height.',
      steps: [
        'Choose cm and kg, or feet and pounds.',
        'Type your height, weight and age.',
        'Read your BMI and its band. Under the result you can switch between the international and the Asian scale.',
      ],
      formula: {
        sum: ['BMI = weight in kg ÷ (height in m × height in m)', 'BMI = weight in lb × 703 ÷ (height in inches)²'],
        example: [
          'You weigh 70 kg and are 170 cm tall, which is 1.7 m.',
          '1.7 × 1.7 = 2.89, and 70 ÷ 2.89 = 24.2.',
          'On the international scale 24.2 is healthy, because it lies between 18.5 and 25. On the Asian scale it is overweight, which starts at 23.',
        ],
      },
      questions: [
        {
          q: 'What are the bands?',
          a: 'International: under 18.5 underweight, 18.5 to 25 healthy, 25 to 30 overweight, 30 and above obese. Asian: overweight from 23 and obese from 27.5.',
        },
        {
          q: 'Which scale should I use in India?',
          a: 'The Asian one. People of South Asian descent tend to get diabetes and heart disease at a lower BMI. It is chosen by itself when your browser is set to a country in the region.',
        },
        {
          q: 'Can I use it for a child?',
          a: 'The number is worked out, but no band is shown before the age of 20. A child’s BMI has to be read on a growth chart for age and sex, so ask a doctor or nurse.',
        },
        {
          q: 'Is my weight saved or sent?',
          a: 'It is never sent. It is kept in this browser only if you tick Remember my details.',
        },
      ],
    },
    hi: {
      about:
        'BMI आपके वज़न की तुलना कद से करता है और एक संख्या देता है। यह वयस्कों के लिए पहली जाँच है, जिसे दुनिया भर के डॉक्टर इस्तेमाल करते हैं। यह मांसपेशी और चर्बी में फ़र्क नहीं करता, इसलिए खिलाड़ी का BMI ज़्यादा आ सकता है और वह फिर भी स्वस्थ हो। आपके कद के हिसाब से सही वज़न भी दिखता है।',
      steps: [
        'सेमी और किलो चुनें, या फ़ुट और पाउंड।',
        'कद, वज़न और उम्र लिखें।',
        'BMI और उसका दर्जा देखें। नतीजे के नीचे अंतरराष्ट्रीय और एशियाई पैमाना बदल सकते हैं।',
      ],
      formula: {
        sum: ['BMI = वज़न (किलो) ÷ (कद मीटर में × कद मीटर में)', 'BMI = वज़न (पाउंड) × 703 ÷ (कद इंच में)²'],
        example: [
          'आपका वज़न 70 किलो और कद 170 सेमी है, यानी 1.7 मीटर।',
          '1.7 × 1.7 = 2.89, और 70 ÷ 2.89 = 24.2।',
          'अंतरराष्ट्रीय पैमाने पर 24.2 ठीक है, क्योंकि यह 18.5 और 25 के बीच है। एशियाई पैमाने पर यह ज़्यादा वज़न है, जो 23 से शुरू होता है।',
        ],
      },
      questions: [
        {
          q: 'दर्जे कौन-से हैं?',
          a: 'अंतरराष्ट्रीय: 18.5 से कम यानी कम वज़न, 18.5 से 25 ठीक, 25 से 30 ज़्यादा वज़न, 30 या ऊपर मोटापा। एशियाई: 23 से ज़्यादा वज़न और 27.5 से मोटापा।',
        },
        {
          q: 'भारत में कौन-सा पैमाना लूँ?',
          a: 'एशियाई। दक्षिण एशियाई मूल के लोगों में डायबिटीज़ और दिल की बीमारी कम BMI पर ही होने लगती है। ब्राउज़र इस इलाके के किसी देश पर सेट हो, तो यह अपने आप चुना जाता है।',
        },
        {
          q: 'क्या बच्चे के लिए चलेगा?',
          a: 'संख्या निकलती है, पर 20 साल से पहले कोई दर्जा नहीं दिखता। बच्चे का BMI उम्र और लिंग के ग्रोथ चार्ट पर पढ़ना होता है, इसलिए डॉक्टर या नर्स से पूछें।',
        },
        {
          q: 'क्या मेरा वज़न सेव होता या भेजा जाता है?',
          a: 'भेजा कभी नहीं जाता। इस ब्राउज़र में तभी रहता है जब आप «मेरी जानकारी याद रखें» चुनें।',
        },
      ],
    },
  },

  '/compound-interest-calculator': {
    en: {
      about:
        'With compound interest you also earn interest on the interest already added. The more often it is added, the more you get. Use this for a fixed deposit or any savings with a fixed rate, and compare it with simple interest on the same amount.',
      steps: [
        'Type the amount and the yearly rate.',
        'Set the years, and choose how often interest is added. Most banks in India add it to a fixed deposit every quarter.',
        'Read the maturity value and the interest earned.',
      ],
      formula: {
        sum: ['A = P × (1 + r ÷ n)^(n × t)'],
        letters: [
          'A is the amount at the end, and P is the amount you start with.',
          'r is the yearly rate ÷ 100.',
          'n is how many times a year interest is added: 1, 2, 4, 12 or 365.',
          't is the number of years.',
        ],
        example: [
          'You put ₹1,00,000 in a deposit at 7% for 5 years, with interest added every quarter.',
          'r ÷ n = 0.07 ÷ 4 = 0.0175, and n × t = 4 × 5 = 20.',
          '1.0175²⁰ = 1.41478, so A = ₹1,41,478 and the interest is ₹41,478.',
          'Added once a year, the same deposit gives ₹1,40,255. Simple interest would give ₹1,35,000.',
        ],
      },
      questions: [
        {
          q: 'How long until my money doubles?',
          a: 'Divide 72 by the yearly rate for a close guess. At 7% it takes a little over 10 years.',
        },
        {
          q: 'Is tax taken off?',
          a: 'No. In most countries interest is taxed, and a bank may hold some of it back.',
        },
      ],
    },
    hi: {
      about:
        'चक्रवृद्धि ब्याज में पहले से जुड़े ब्याज पर भी ब्याज मिलता है। ब्याज जितनी जल्दी-जल्दी जुड़े, उतना ज़्यादा मिलता है। इसे फ़िक्स्ड डिपॉज़िट या तय दर वाली किसी भी बचत के लिए इस्तेमाल करें, और उसी रकम के साधारण ब्याज से तुलना करें।',
      steps: [
        'रकम और सालाना दर लिखें।',
        'साल भरें, और चुनें कि ब्याज कितनी बार जुड़ता है। भारत के ज़्यादातर बैंक फ़िक्स्ड डिपॉज़िट में हर तिमाही जोड़ते हैं।',
        'मैच्योरिटी की रकम और मिला हुआ ब्याज देखें।',
      ],
      formula: {
        sum: ['A = P × (1 + r ÷ n)^(n × t)'],
        letters: [
          'A यानी अंत की रकम, और P यानी शुरू की रकम।',
          'r यानी सालाना दर ÷ 100।',
          'n यानी साल में कितनी बार ब्याज जुड़ता है: 1, 2, 4, 12 या 365।',
          't यानी साल।',
        ],
        example: [
          'आपने ₹1,00,000 की एफ़डी 7% पर 5 साल के लिए कराई, और ब्याज हर तिमाही जुड़ता है।',
          'r ÷ n = 0.07 ÷ 4 = 0.0175, और n × t = 4 × 5 = 20।',
          '1.0175²⁰ = 1.41478, इसलिए A = ₹1,41,478 और ब्याज ₹41,478।',
          'साल में एक बार जुड़े तो ₹1,40,255 मिलते हैं। साधारण ब्याज से ₹1,35,000 मिलते।',
        ],
      },
      questions: [
        {
          q: 'पैसा दोगुना होने में कितना समय लगेगा?',
          a: 'मोटे अंदाज़े के लिए 72 को सालाना दर से भाग दें। 7% पर 10 साल से थोड़ा ज़्यादा लगता है।',
        },
        {
          q: 'क्या इसमें टैक्स कटा है?',
          a: 'नहीं। ज़्यादातर देशों में ब्याज पर टैक्स लगता है, और बैंक उसका कुछ हिस्सा पहले ही काट सकता है।',
        },
      ],
    },
  },
}

export default pages
