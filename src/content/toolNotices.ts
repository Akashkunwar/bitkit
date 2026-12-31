import type { Copy } from '../lib/outsideConnections'

/**
 * Short lines ToolLayout shows with certain tools.
 *
 * OUTSIDE_NOTICES: tools that can reach another site, so nobody has to read the
 * privacy page to learn it. `connection` is the entry in
 * src/lib/outsideConnections.ts that explains it. When a tool gains or loses an
 * outside address, change both; a test compares them.
 */
export const OUTSIDE_NOTICES: Record<string, { connection: string; text: Copy }> = {
  cutout: {
    connection: 'cutout',
    text: {
      en: 'Your photo is never uploaded. The first time, this tool asks to download its cutout model from another site.',
      hi: 'आपकी फ़ोटो कभी अपलोड नहीं होती। पहली बार यह टूल बैकग्राउंड हटाने वाला मॉडल दूसरी साइट से डाउनलोड करने की अनुमति माँगता है।',
    },
  },
  speech: {
    connection: 'online-voices',
    text: {
      en: 'Your text stays on this device, unless you pick a voice marked “online” and say yes. The natural voice asks before its first download from another site.',
      hi: 'आपका टेक्स्ट इसी डिवाइस पर रहता है, जब तक आप “ऑनलाइन” लिखी आवाज़ चुनकर हाँ न कहें। प्राकृतिक आवाज़ दूसरी साइट से पहले डाउनलोड से पहले पूछती है।',
    },
  },
  dictation: {
    connection: 'dictation',
    text: {
      en: 'Your browser turns speech into words, and may send the sound to the company that makes it, such as Google for Chrome. BitKit gets only the words.',
      hi: 'बोली को शब्दों में आपका ब्राउज़र बदलता है, और वह आवाज़ अपनी कंपनी को भेज सकता है, जैसे Chrome में Google को। BitKit को सिर्फ़ शब्द मिलते हैं।',
    },
  },
  vocals: {
    connection: 'vocals',
    text: {
      en: 'Your song is never uploaded. The trained model asks to be downloaded from another site the first time.',
      hi: 'आपका गाना कभी अपलोड नहीं होता। सीखा हुआ मॉडल पहली बार दूसरी साइट से डाउनलोड की अनुमति माँगता है।',
    },
  },
  transcribe: {
    connection: 'transcribe',
    text: {
      en: 'Your recording is never uploaded. The first time, this tool asks to download its listening engine from another site.',
      hi: 'आपकी रिकॉर्डिंग कभी अपलोड नहीं होती। पहली बार यह टूल सुनने वाला इंजन दूसरी साइट से डाउनलोड करने की अनुमति माँगता है।',
    },
  },
  exchange: {
    connection: 'exchange-rate',
    text: {
      en: 'Your amount stays on this device. Only “Fetch the latest rate” contacts another site, and it sends just the two currency codes.',
      hi: 'आपकी राशि इसी डिवाइस पर रहती है। सिर्फ़ “ताज़ा दर लाएँ” दूसरी साइट से जुड़ता है, और उसे केवल दोनों मुद्राओं के कोड भेजता है।',
    },
  },
  playground: {
    connection: 'playground',
    text: {
      en: 'Code you run here can connect to any address written in it, so run only code you trust. “Look at HTML safely” blocks other sites until you press “Load remote images”.',
      hi: 'यहाँ चलाया गया कोड उसमें लिखे किसी भी पते से जुड़ सकता है, इसलिए भरोसे का कोड ही चलाएँ। “HTML सुरक्षित देखें” दूसरी साइटों को तब तक रोकता है जब तक आप “बाहर की तस्वीरें लोड करें” न दबाएँ।',
    },
  },
}

type Disclaimer = { section: 'money' | 'health' | 'documents'; text: Copy }

const MONEY: Disclaimer = {
  section: 'money',
  text: {
    en: 'Results are estimates, not financial or tax advice. Check anything important with your bank or a tax adviser.',
    hi: 'नतीजे अनुमान हैं, वित्तीय या टैक्स सलाह नहीं। ज़रूरी बात अपने बैंक या टैक्स सलाहकार से जाँच लें।',
  },
}

const PAPERS: Disclaimer = {
  section: 'documents',
  text: {
    en: 'Templates are a starting point, not legal advice. Have someone who knows the law read anything important before you sign or send it.',
    hi: 'टेम्पलेट बस शुरुआत हैं, क़ानूनी सलाह नहीं। ज़रूरी दस्तावेज़ पर दस्तख़त करने या भेजने से पहले उसे क़ानून के किसी जानकार को दिखा लें।',
  },
}

const INVOICES: Disclaimer = {
  section: 'documents',
  text: {
    en: 'BitKit does not know the tax rules where you live. Check what an invoice must show there before you send it.',
    hi: 'BitKit आपके यहाँ के टैक्स नियम नहीं जानता। भेजने से पहले देख लें कि आपके यहाँ बिल पर क्या होना ज़रूरी है।',
  },
}

/** Tools whose results people act on. The link opens that part of the Terms page. */
export const DISCLAIMERS: Record<string, Disclaimer> = {
  finance: MONEY,
  incometax: MONEY,
  mortgage: MONEY,
  savings: MONEY,
  retirement: MONEY,
  salary: MONEY,
  convert: MONEY,
  exchange: MONEY,
  marketing: MONEY,
  invoice: INVOICES,
  bizdocs: INVOICES,
  stationery: PAPERS,
  letters: PAPERS,
  sitecopy: PAPERS,
  health: {
    section: 'health',
    text: {
      en: 'This is not medical advice. Never use the alcohol estimate to decide whether to drive.',
      hi: 'यह डॉक्टरी सलाह नहीं है। गाड़ी चलानी है या नहीं, यह अल्कोहल के अनुमान से कभी तय न करें।',
    },
  },
  cycle: {
    section: 'health',
    text: {
      en: 'This is not medical advice. Do not use the dates as birth control.',
      hi: 'यह डॉक्टरी सलाह नहीं है। इन तारीख़ों को गर्भनिरोध के लिए इस्तेमाल न करें।',
    },
  },
}
