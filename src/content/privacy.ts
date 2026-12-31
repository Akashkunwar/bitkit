/**
 * The words of the Privacy page. The list of outside connections is in
 * src/lib/outsideConnections.ts.
 *
 * Every sentence here has to be true of the code. src/test/privacyPage.test.ts
 * compares PERMISSIONS with what each tool asks the browser for, so a tool that
 * starts using the camera cannot be left out.
 */
import type { Copy } from '../lib/outsideConnections'
import { SOURCE_URL } from './site'

/** Change this whenever the words here or the list of outside connections change. */
export const PRIVACY_UPDATED = '2026-12-31'

export type Permission = {
  id:
    'camera' | 'microphone' | 'screen' | 'motion' | 'folder' | 'eyedropper' | 'clipboard' | 'storage' | 'notifications'
  title: Copy
  /** Catalogue ids of every tool that asks. */
  tools: string[]
  /** Where else it is asked for, when that is not a tool. */
  also?: Copy
  note: Copy
}

/** Everything a tool asks the browser to allow, and which tools ask. */
export const PERMISSIONS: Permission[] = [
  {
    id: 'camera',
    title: { en: 'Camera', hi: 'कैमरा' },
    tools: [
      'record',
      'qr',
      'barcode',
      'totp',
      'sensors',
      'cutout',
      'ocr',
      'image-pdf',
      'passport',
      'tictactoe',
      'draughts',
      'five',
      'connect',
      'reversi',
      'boxes',
    ],
    also: {
      en: 'On a phone, “Take photo” in any tool that opens pictures. That opens the camera app of your phone.',
      hi: 'फ़ोन पर, तस्वीर खोलने वाले किसी भी टूल में “फ़ोटो लें”। इससे आपके फ़ोन का कैमरा ऐप खुलता है।',
    },
    note: {
      en: 'The picture stays in the tab. It is kept only if you save it.',
      hi: 'तस्वीर इसी टैब में रहती है। वह तभी बचती है जब आप उसे सेव करें।',
    },
  },
  {
    id: 'microphone',
    title: { en: 'Microphone', hi: 'माइक्रोफ़ोन' },
    tools: ['record', 'soundmeter', 'sensors', 'dictation'],
    note: {
      en: 'BitKit never sends the sound anywhere. With [[dictation]], your browser itself may send it to the company that makes the browser.',
      hi: 'BitKit आवाज़ कहीं नहीं भेजता। [[dictation]] में आपका ब्राउज़र खुद उसे अपनी कंपनी को भेज सकता है।',
    },
  },
  {
    id: 'screen',
    title: { en: 'Screen', hi: 'स्क्रीन' },
    tools: ['record'],
    note: {
      en: 'You pick the tab, window or screen each time in a box your browser shows.',
      hi: 'हर बार ब्राउज़र के दिखाए बॉक्स में आप खुद चुनते हैं कि कौन सा टैब, विंडो या स्क्रीन दिखानी है।',
    },
  },
  {
    id: 'motion',
    title: { en: 'Tilt of the device', hi: 'डिवाइस का झुकाव' },
    tools: ['bound'],
    note: {
      en: 'Only if you choose to steer by tilting. The angle moves the player and is not kept.',
      hi: 'सिर्फ़ जब आप झुकाकर चलाना चुनें। कोण से खिलाड़ी चलता है और वह कहीं सेव नहीं होता।',
    },
  },
  {
    id: 'folder',
    title: { en: 'A folder you choose', hi: 'आपका चुना फ़ोल्डर' },
    tools: ['archive', 'clipboard', 'compress', 'image-convert', 'strip', 'rotate-flip', 'filters', 'rename'],
    note: {
      en: 'A tool can read or write only in the folder you pick, after your browser asks you.',
      hi: 'टूल सिर्फ़ आपके चुने फ़ोल्डर में पढ़ या लिख सकता है, और ब्राउज़र पहले आपसे पूछता है।',
    },
  },
  {
    id: 'eyedropper',
    title: { en: 'A colour from the screen', hi: 'स्क्रीन से रंग' },
    tools: ['picker', 'contrast', 'colorkey'],
    note: {
      en: 'The browser gives BitKit the one colour you click, and no picture of the screen.',
      hi: 'ब्राउज़र BitKit को सिर्फ़ वह एक रंग देता है जिस पर आप क्लिक करते हैं, स्क्रीन की तस्वीर नहीं।',
    },
  },
  {
    id: 'clipboard',
    title: { en: 'What you copied', hi: 'जो आपने कॉपी किया' },
    tools: [],
    also: {
      en: 'The Paste button on the home page, the search commands that say they read your clipboard, and on a phone “Paste” in any tool that opens pictures.',
      hi: 'होम पेज का पेस्ट बटन, खोज के वे काम जो बताते हैं कि क्लिपबोर्ड पढ़ेंगे, और फ़ोन पर तस्वीर खोलने वाले किसी भी टूल में “पेस्ट करें”।',
    },
    note: {
      en: 'Read only when you paste or press Paste, and only while this tab is in front.',
      hi: 'सिर्फ़ तब पढ़ा जाता है जब आप पेस्ट करें या पेस्ट बटन दबाएँ, और यह टैब सामने हो।',
    },
  },
  {
    id: 'storage',
    title: { en: 'Storage that is not cleared', hi: 'ऐसा स्टोरेज जो अपने आप न मिटे' },
    tools: ['settings', 'notes', 'totp', 'todo', 'kanban', 'habits', 'timers'],
    note: {
      en: 'The first time you save a note, a list or a 2FA key, the browser is asked to keep it when space runs low.',
      hi: 'जब आप पहली बार कोई नोट, सूची या 2FA कुंजी सेव करते हैं, तब ब्राउज़र से कहा जाता है कि जगह कम होने पर भी उसे न मिटाए।',
    },
  },
  {
    id: 'notifications',
    title: { en: 'Messages from the browser', hi: 'ब्राउज़र की सूचनाएँ' },
    tools: ['timers'],
    note: {
      en: 'Only if you turn them on in the timer settings. Your own browser shows them when a timer ends. Nothing is sent through a server.',
      hi: 'सिर्फ़ जब आप टाइमर की सेटिंग में इन्हें चालू करें। टाइमर पूरा होने पर आपका अपना ब्राउज़र इन्हें दिखाता है। किसी सर्वर से कुछ नहीं आता-जाता।',
    },
  },
]

export const NEVER_ASKED: Copy = {
  en: 'BitKit never asks for your location, your contacts, Bluetooth or USB devices.',
  hi: 'BitKit कभी आपकी लोकेशन, कॉन्टैक्ट, ब्लूटूथ या USB डिवाइस की अनुमति नहीं माँगता।',
}

/** Three steps anyone can follow to see that files stay on the device. */
export const CHECK_STEPS: Copy[] = [
  {
    en: 'Open a tool, such as [[compress]] or [[pages]], and wait until it is ready.',
    hi: 'कोई टूल खोलें, जैसे [[compress]] या [[pages]], और उसके तैयार होने तक रुकें।',
  },
  {
    en: 'Turn off Wi-Fi and mobile data. Flight mode does both.',
    hi: 'Wi-Fi और मोबाइल डेटा बंद करें। फ़्लाइट मोड से दोनों बंद हो जाते हैं।',
  },
  {
    en: 'Open a file, use the tool and save the result. It works, because the work is done on your device. To be thorough, close the tab before you go back online.',
    hi: 'फ़ाइल खोलें, टूल चलाएँ और नतीजा सेव करें। यह चलता है, क्योंकि काम आपके डिवाइस पर ही होता है। पूरी तसल्ली के लिए, इंटरनेट चालू करने से पहले टैब बंद कर दें।',
  },
]

export const CHECK_NOTE: Copy = {
  en: 'The engines listed below, such as the one that cuts out a background, have to be downloaded once before this works for their tools. Speech to text usually needs a connection, because the browser does that work.',
  hi: 'नीचे लिखे इंजन, जैसे बैकग्राउंड हटाने वाला, पहले एक बार डाउनलोड होने चाहिए, तभी उनके टूल में यह चलेगा। बोली से टेक्स्ट को अक्सर इंटरनेट चाहिए, क्योंकि वह काम ब्राउज़र करता है।',
}

export const COUNT_NOTE: Copy = {
  en: 'Your browser keeps this count, from the moment this page was opened or reloaded. Files that make up BitKit itself are not in it. It cannot see what the code playground, the HTML preview or your browser’s own speech service load, or a link you open.',
  hi: 'यह गिनती आपका ब्राउज़र रखता है, पेज खुलने या रीलोड होने के समय से। BitKit की अपनी फ़ाइलें इसमें नहीं हैं। कोड प्लेग्राउंड, HTML प्रीव्यू या ब्राउज़र की अपनी बोली सेवा जो लोड करे, और जो लिंक आप खोलें, वे इसमें नहीं दिखते।',
}

export const EXPERT_NOTE: Copy = {
  en: `If you know your way around a browser, open its developer tools with F12, choose Network, and watch while you use a tool. The [source code](${SOURCE_URL}) is open too.`,
  hi: `ब्राउज़र की अच्छी जानकारी हो, तो F12 से डेवलपर टूल खोलें, Network चुनें, और टूल चलाते हुए देखें। [सोर्स कोड](${SOURCE_URL}) भी खुला है।`,
}

/** Who hosts the site, and what that company sees. */
export const HOSTING: Copy[] = [
  {
    en: 'This site is kept on the servers of Cloudflare, a hosting company. Like any host, it sees normal web requests: your IP address, your browser version, the time, and which page or app file was asked for. The address of a page can show which tool you opened, but never what you did in it.',
    hi: 'यह साइट Cloudflare नाम की होस्टिंग कंपनी के सर्वर पर रखी है। हर होस्ट की तरह उसे वेब के सामान्य अनुरोध दिखते हैं: आपका IP पता, ब्राउज़र का संस्करण, समय, और कौन सा पेज या ऐप की फ़ाइल माँगी गई। पेज के पते से यह दिख सकता है कि आपने कौन सा टूल खोला, पर यह कभी नहीं कि उसमें क्या किया।',
  },
  {
    en: 'BitKit adds no log, counter or cookie of its own. How long Cloudflare keeps its records is set out in the [privacy policy of Cloudflare](https://www.cloudflare.com/privacypolicy/). If you use a copy of BitKit at another address, ask whoever runs that copy.',
    hi: 'BitKit अपनी तरफ़ से कोई लॉग, गिनती या कुकी नहीं जोड़ता। Cloudflare अपने रिकॉर्ड कितने समय रखता है, यह [Cloudflare की निजता नीति](https://www.cloudflare.com/privacypolicy/) में लिखा है। अगर आप किसी और पते पर BitKit की कॉपी इस्तेमाल करते हैं, तो उसे चलाने वाले से पूछें।',
  },
]

export const CONTACT: Copy[] = [
  {
    en: `BitKit is open source, and its [code and its issues](${SOURCE_URL}/issues) are on GitHub. Ask a question about privacy there, or with “Report a problem” at the foot of this page. What you send on GitHub is public, so leave out anything private.`,
    hi: `BitKit ओपन सोर्स है, और इसका [कोड और सवाल-जवाब](${SOURCE_URL}/issues) GitHub पर हैं। निजता से जुड़ा सवाल वहाँ पूछें, या इस पेज के नीचे “गड़बड़ी बताएँ” से। GitHub पर भेजी बात सब देख सकते हैं, इसलिए कोई निजी बात न लिखें।`,
  },
  {
    en: `Found a security hole? Please do not describe it in public. The [security page](${SOURCE_URL}/security/policy) says how to report it.`,
    hi: `सुरक्षा में कोई कमी मिली? कृपया उसे सबके सामने न लिखें। [सुरक्षा पेज](${SOURCE_URL}/security/policy) बताता है कि उसकी ख़बर कैसे दें।`,
  },
  {
    en: 'Because nothing you make reaches us, we have no data about you to show, correct or delete. Everything is in your browser: [[settings]] can save it to a file or delete it.',
    hi: 'आप जो बनाते हैं वह हम तक नहीं आता, इसलिए हमारे पास आपका कोई डेटा नहीं है जिसे हम दिखाएँ, सुधारें या मिटाएँ। सब कुछ आपके ब्राउज़र में है: [[settings]] से उसे फ़ाइल में सेव कर सकते हैं या मिटा सकते हैं।',
  },
]
