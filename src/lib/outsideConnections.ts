/**
 * Every way BitKit, or the browser on its behalf, contacts another computer.
 *
 * The privacy page is drawn from this list, and src/test/outsideConnections.test.ts
 * fails when the code names a host that is missing here. When a tool gains or
 * loses an outside address, change the entry in the same edit.
 */

import type { Language } from './i18n'
import { siteUrl } from './siteUrl'

export type Copy = Record<Language, string>

export type OutsideHost = {
  host: string
  owner: string
  /** Reached through a redirect, so the address does not appear in our code. */
  redirect?: boolean
}

export type OutsideConnection = {
  id: string
  /** Registry id of the tool. The page shows and links the tool's own title. */
  toolId?: string
  /** Name when there is no single tool, or a detail to add after the tool's title. */
  name?: Copy
  hosts: OutsideHost[]
  /** Who is contacted, when that is not a fixed address. */
  who?: Copy
  receives: Copy
  when: Copy
  note?: Copy
}

const SITE: OutsideHost = { host: new URL(siteUrl()).host, owner: 'Cloudflare' }

export type ConnectionGroup = {
  id: 'engines' | 'browser' | 'yours' | 'site'
  title: Copy
  intro: Copy
  items: OutsideConnection[]
}

export const OUTSIDE_CONNECTIONS: ConnectionGroup[] = [
  {
    id: 'engines',
    title: { en: 'Engines BitKit downloads', hi: 'इंजन जो BitKit डाउनलोड करता है' },
    intro: {
      en: 'Nothing here downloads until you press a button that allows it. Each engine asks on its own, and BitKit remembers your answer in this browser. You can take it back under “Use without a connection” in Data & settings. The code always comes from BitKit itself; only the files listed here come from elsewhere, and each one is checked before it is used. They are kept in this browser.',
      hi: 'जब तक आप अनुमति वाला बटन नहीं दबाते, यहाँ कुछ डाउनलोड नहीं होता। हर इंजन अलग से पूछता है, और BitKit आपका जवाब इस ब्राउज़र में याद रखता है। इसे आप “डेटा और सेटिंग” में “बिना इंटरनेट के इस्तेमाल” से वापस ले सकते हैं। कोड हमेशा BitKit से ही आता है; सिर्फ़ यहाँ लिखी फ़ाइलें बाहर से आती हैं, और हर एक इस्तेमाल से पहले जाँची जाती है। वे इसी ब्राउज़र में रहती हैं।',
    },
    items: [
      {
        id: 'cutout',
        toolId: 'cutout',
        // Object or product uses Hugging Face; Person uses Google.
        hosts: [
          { host: 'huggingface.co', owner: 'Hugging Face' },
          { host: 'hf.co', owner: 'Hugging Face', redirect: true },
          { host: 'storage.googleapis.com', owner: 'Google' },
        ],
        receives: {
          en: 'Your IP address, your browser version, BitKit’s web address and which file is wanted. Never the photo.',
          hi: 'आपका IP पता, ब्राउज़र का संस्करण, BitKit का वेब पता और कौन सी फ़ाइल चाहिए। फ़ोटो कभी नहीं।',
        },
        when: {
          en: 'The first time you cut out a photo after allowing the download.',
          hi: 'डाउनलोड की अनुमति के बाद, जब आप पहली बार फ़ोटो का बैकग्राउंड हटाते हैं।',
        },
      },
      {
        id: 'transcribe',
        toolId: 'transcribe',
        hosts: [
          { host: 'huggingface.co', owner: 'Hugging Face' },
          { host: 'hf.co', owner: 'Hugging Face', redirect: true },
        ],
        receives: {
          en: 'Your IP address, your browser version, BitKit’s web address and which model is wanted. Never the recording or the words in it.',
          hi: 'आपका IP पता, ब्राउज़र का संस्करण, BitKit का वेब पता और कौन सा मॉडल चाहिए। रिकॉर्डिंग या उसके शब्द कभी नहीं।',
        },
        when: {
          en: 'The first time you use each model, after allowing its download.',
          hi: 'हर मॉडल के पहले इस्तेमाल पर, जब आप उसे डाउनलोड करने की अनुमति देते हैं।',
        },
      },
      {
        id: 'natural-voice',
        toolId: 'speech',
        name: { en: 'natural voice', hi: 'प्राकृतिक आवाज़' },
        hosts: [
          { host: 'huggingface.co', owner: 'Hugging Face' },
          { host: 'hf.co', owner: 'Hugging Face', redirect: true },
          { host: 'cdn.jsdelivr.net', owner: 'jsDelivr' },
        ],
        receives: {
          en: 'Your IP address, your browser version, BitKit’s web address and which file is wanted. Never the text being read.',
          hi: 'आपका IP पता, ब्राउज़र का संस्करण, BitKit का वेब पता और कौन सी फ़ाइल चाहिए। पढ़ा जाने वाला टेक्स्ट कभी नहीं।',
        },
        when: {
          en: 'The first time you press Play after allowing the download. The first English voice also fetches a word list.',
          hi: 'डाउनलोड की अनुमति के बाद, जब आप पहली बार चलाते हैं। पहली अंग्रेज़ी आवाज़ शब्दों की एक सूची भी लाती है।',
        },
      },
      {
        id: 'vocals',
        toolId: 'vocals',
        hosts: [
          { host: 'huggingface.co', owner: 'Hugging Face' },
          { host: 'hf.co', owner: 'Hugging Face', redirect: true },
        ],
        receives: {
          en: 'Your IP address, your browser version, BitKit’s web address and which file is wanted. Never the song.',
          hi: 'आपका IP पता, ब्राउज़र का संस्करण, BitKit का वेब पता और कौन सी फ़ाइल चाहिए। गाना कभी नहीं।',
        },
        when: {
          en: 'The first time you use the trained model, after allowing its download. The quick way fetches nothing.',
          hi: 'सीखे हुए मॉडल के पहले इस्तेमाल पर, जब आप डाउनलोड की अनुमति देते हैं। जल्दी वाला तरीका कुछ नहीं लाता।',
        },
      },
    ],
  },
  {
    id: 'browser',
    title: { en: 'Speech your browser handles', hi: 'बोली जिसे आपका ब्राउज़र सँभालता है' },
    intro: {
      en: 'Your voice, or the text being read, can leave the device here. Your browser chooses where it connects, so BitKit cannot name the exact address.',
      hi: 'यहाँ आपकी आवाज़, या पढ़ा जाने वाला टेक्स्ट, डिवाइस से बाहर जा सकता है। कहाँ जुड़ना है यह आपका ब्राउज़र चुनता है, इसलिए BitKit सटीक पता नहीं बता सकता।',
    },
    items: [
      {
        id: 'dictation',
        toolId: 'dictation',
        name: { en: 'speech to text', hi: 'बोली से टेक्स्ट' },
        hosts: [],
        who: {
          en: 'The maker of your browser: for example Google for Chrome, Apple for Safari, Microsoft for Edge',
          hi: 'आपके ब्राउज़र को बनाने वाली कंपनी: जैसे Chrome के लिए Google, Safari के लिए Apple, Edge के लिए Microsoft',
        },
        receives: {
          en: 'It can receive the sound from your microphone and your IP address. BitKit gets only the words that come back, and saves no sound.',
          hi: 'उसे आपके माइक्रोफ़ोन की आवाज़ और IP पता मिल सकता है। BitKit को सिर्फ़ लौटे हुए शब्द मिलते हैं, आवाज़ सेव नहीं होती।',
        },
        when: {
          en: 'From the moment you press the microphone until you stop it. Some browsers do this work on the device instead, and the page says so when yours does.',
          hi: 'माइक्रोफ़ोन दबाने से उसे रोकने तक। कुछ ब्राउज़र यह काम डिवाइस पर ही करते हैं, और आपका ब्राउज़र ऐसा करे तो पेज बता देता है।',
        },
      },
      {
        id: 'online-voices',
        toolId: 'speech',
        name: { en: 'device voices marked “online”', hi: '“online” लिखी डिवाइस आवाज़ें' },
        hosts: [],
        who: {
          en: 'The company that provides the voice, usually the maker of your browser',
          hi: 'आवाज़ देने वाली कंपनी, जो अक्सर आपके ब्राउज़र की कंपनी होती है',
        },
        receives: {
          en: 'The text being read and your IP address.',
          hi: 'पढ़ा जाने वाला टेक्स्ट और आपका IP पता।',
        },
        when: {
          en: 'Only when such a voice is selected and you have answered yes to the question BitKit asks first. BitKit picks a voice that runs on your device whenever the language has one.',
          hi: 'सिर्फ़ जब ऐसी आवाज़ चुनी हो और आपने BitKit के पहले पूछे सवाल का जवाब हाँ में दिया हो। भाषा में डिवाइस पर चलने वाली आवाज़ हो, तो BitKit वही चुनता है।',
        },
      },
    ],
  },
  {
    id: 'yours',
    title: { en: 'Addresses in your own work and links', hi: 'आपके अपने काम और लिंक के पते' },
    intro: {
      en: 'These go only to addresses that you typed, opened or pressed.',
      hi: 'ये सिर्फ़ उन पतों पर जाते हैं जो आपने लिखे, खोले या दबाए।',
    },
    items: [
      {
        id: 'playground',
        toolId: 'playground',
        hosts: [],
        who: { en: 'Any address in the code', hi: 'कोड में लिखा कोई भी पता' },
        receives: {
          en: 'Your IP address and browser version. A script can also send whatever it was written to send, so run only code you trust. It cannot read your notes or files in BitKit.',
          hi: 'आपका IP पता और ब्राउज़र का संस्करण। स्क्रिप्ट वह सब भी भेज सकती है जिसके लिए लिखी गई है, इसलिए भरोसे का कोड ही चलाएँ। वह BitKit में आपके नोट या फ़ाइलें नहीं पढ़ सकती।',
        },
        when: {
          en: 'Each time the preview runs, which also happens while you type if auto-run is on.',
          hi: 'हर बार जब प्रीव्यू चलता है। ऑटो-रन चालू हो तो लिखते समय भी।',
        },
      },
      {
        id: 'html-preview',
        toolId: 'playground',
        name: { en: 'HTML preview', hi: 'HTML प्रीव्यू' },
        hosts: [],
        who: {
          en: 'Any address in the HTML that a picture, font or style comes from',
          hi: 'HTML में लिखा कोई भी पता जहाँ से तस्वीर, फ़ॉन्ट या स्टाइल आता है',
        },
        receives: {
          en: 'Your IP address and browser version. Scripts, video and embedded pages stay off.',
          hi: 'आपका IP पता और ब्राउज़र का संस्करण। स्क्रिप्ट, वीडियो और अंदर जोड़े गए पेज बंद रहते हैं।',
        },
        when: {
          en: 'Only after you press “Load remote images”. The page names the sites first.',
          hi: 'सिर्फ़ “बाहर की तस्वीरें लोड करें” दबाने के बाद। पेज पहले उन साइटों के नाम बताता है।',
        },
      },
      {
        id: 'links',
        name: { en: 'Links you open', hi: 'लिंक जो आप खोलते हैं' },
        hosts: [],
        who: {
          en: 'The site the link points to, such as wa.me for a WhatsApp link you made',
          hi: 'लिंक जिस साइट का है, जैसे आपके बनाए WhatsApp लिंक के लिए wa.me',
        },
        receives: {
          en: 'What any link gives: your IP address, your browser version and everything written in the link, such as a phone number or message.',
          hi: 'जो हर लिंक देता है: आपका IP पता, ब्राउज़र का संस्करण और लिंक में लिखी हर बात, जैसे फ़ोन नंबर या संदेश।',
        },
        when: { en: 'Only when you press the link.', hi: 'सिर्फ़ जब आप लिंक दबाते हैं।' },
      },
      {
        id: 'exchange-rate',
        toolId: 'exchange',
        hosts: [{ host: 'api.frankfurter.dev', owner: 'Frankfurter' }],
        receives: {
          en: 'The codes of the two currencies, such as USD and INR. Never the amount.',
          hi: 'दोनों मुद्राओं के कोड, जैसे USD और INR। राशि कभी नहीं।',
        },
        when: {
          en: 'Only when you press “Fetch the latest rate”, once for each press.',
          hi: 'सिर्फ़ जब आप “ताज़ा दर लाएँ” दबाते हैं, हर बार दबाने पर एक बार।',
        },
      },
      {
        id: 'live-games',
        name: { en: 'Board games played live on the same Wi-Fi', hi: 'एक ही Wi-Fi पर लाइव खेले गए बोर्ड गेम' },
        hosts: [],
        who: {
          en: 'Only your friend’s device, directly. No server is in between',
          hi: 'सिर्फ़ आपके दोस्त का डिवाइस, सीधे। बीच में कोई सर्वर नहीं',
        },
        receives: {
          en: 'The moves of that game and your address on the local network.',
          hi: 'उस खेल की चालें और लोकल नेटवर्क पर आपका पता।',
        },
        when: {
          en: 'After you press Play live, or open a friend’s live link, until one of you leaves the game.',
          hi: 'जब आप लाइव खेलें दबाएँ या दोस्त का लाइव लिंक खोलें, जब तक कोई खेल न छोड़े।',
        },
      },
      {
        id: 'crash-report',
        name: {
          en: 'Report a problem, Suggest a tool, and the source code',
          hi: 'गड़बड़ी बताना, टूल सुझाना, और सोर्स कोड',
        },
        hosts: [{ host: 'github.com', owner: 'GitHub' }],
        receives: {
          en: 'What any link gives. A report also carries the words you wrote for it, the name of the tool, the size of the window and your browser version, and after a crash the error message with its place in the code. An error message can quote a little of what you typed in the tool.',
          hi: 'जो हर लिंक देता है। रिपोर्ट के साथ उसके लिए लिखे आपके शब्द, टूल का नाम, खिड़की का आकार और ब्राउज़र का संस्करण भी जाते हैं, और टूल रुकने पर गड़बड़ी का संदेश और कोड में उसकी जगह। गड़बड़ी के संदेश में टूल में लिखे आपके कुछ शब्द हो सकते हैं।',
        },
        when: {
          en: 'Only when you press such a link. GitHub gets a report as its page opens; the report becomes public only if you submit the form there.',
          hi: 'सिर्फ़ जब आप ऐसा लिंक दबाते हैं। GitHub का पेज खुलते ही रिपोर्ट उसे मिल जाती है; वह सार्वजनिक तभी होती है जब आप वहाँ फ़ॉर्म भेजते हैं।',
        },
      },
      {
        id: 'extension',
        name: { en: 'The “Send to BitKit” browser extension', hi: '“Send to BitKit” ब्राउज़र एक्सटेंशन' },
        hosts: [],
        who: { en: 'The site the picture or PDF is on', hi: 'जिस साइट पर तस्वीर या PDF है' },
        receives: {
          en: 'One more request for that file, with your IP address, browser version, and the site’s own cookies if you are signed in there.',
          hi: 'उस फ़ाइल के लिए एक और अनुरोध, आपके IP पते, ब्राउज़र के संस्करण और, अगर आप वहाँ साइन इन हैं, तो उस साइट की अपनी कुकी के साथ।',
        },
        when: {
          en: 'Only if you installed the extension yourself and choose to send a picture or open a PDF. If the file is on another site, your browser asks you first.',
          hi: 'सिर्फ़ जब आपने एक्सटेंशन खुद लगाया हो और तस्वीर भेजना या PDF खोलना चुनें। फ़ाइल किसी दूसरी साइट पर हो, तो ब्राउज़र पहले आपसे पूछता है।',
        },
        note: {
          en: 'The extension keeps its settings on your computer only. A file waits in the extension until the BitKit tab has it, and is then deleted.',
          hi: 'एक्सटेंशन अपनी सेटिंग सिर्फ़ आपके कंप्यूटर पर रखता है। फ़ाइल BitKit के टैब तक पहुँचने तक एक्सटेंशन में रहती है, फिर मिटा दी जाती है।',
        },
      },
    ],
  },
  {
    id: 'site',
    title: { en: 'BitKit itself', hi: 'खुद BitKit' },
    intro: {
      en: 'A web page has to come from somewhere. Once the app is saved in your browser, most tools open without a connection.',
      hi: 'हर वेब पेज कहीं से आता है। ऐप आपके ब्राउज़र में सेव हो जाने के बाद ज़्यादातर टूल बिना इंटरनेट के खुलते हैं।',
    },
    items: [
      {
        id: 'hosting',
        name: { en: 'Loading the app', hi: 'ऐप लोड होना' },
        hosts: [SITE],
        who: {
          en: 'or, for a copy at another address, whoever hosts that copy',
          hi: 'या, किसी और पते की कॉपी के लिए, जो भी उसे चलाता है',
        },
        receives: {
          en: 'Your IP address, your browser version and the address of the page or app file being loaded. Never the files you open in a tool.',
          hi: 'आपका IP पता, ब्राउज़र का संस्करण और लोड हो रहे पेज या ऐप फ़ाइल का पता। टूल में खोली गई आपकी फ़ाइलें कभी नहीं।',
        },
        when: {
          en: 'When you open or reload BitKit, open some tools for the first time, or a new version is fetched.',
          hi: 'जब आप BitKit खोलते या रीलोड करते हैं, कुछ टूल पहली बार खोलते हैं, या नया संस्करण आता है।',
        },
        note: {
          en: 'If you installed BitKit and then cleared its data, open it once before sharing a file to it from your phone’s share menu. Until then the browser could send that shared file to the host.',
          hi: 'अगर आपने BitKit इंस्टॉल करके उसका डेटा मिटाया है, तो फ़ोन के शेयर मेन्यू से फ़ाइल भेजने से पहले उसे एक बार खोल लें। तब तक ब्राउज़र वह फ़ाइल होस्ट को भेज सकता है।',
        },
      },
      {
        id: 'embed',
        name: { en: 'BitKit calculators on other websites', hi: 'दूसरी वेबसाइटों पर BitKit के कैलकुलेटर' },
        hosts: [SITE],
        receives: {
          en: 'The same as when you load the app, and the address of the website the calculator is on. Never the numbers you type. That website cannot see them either.',
          hi: 'वही जो ऐप लोड होने पर, और उस वेबसाइट का पता जिस पर कैलकुलेटर लगा है। आपके लिखे अंक कभी नहीं। वह वेबसाइट भी उन्हें नहीं देख सकती।',
        },
        when: {
          en: 'When you open a page that shows one of our calculators.',
          hi: 'जब आप ऐसा पेज खोलते हैं जिस पर हमारा कैलकुलेटर लगा हो।',
        },
      },
    ],
  },
]

/** Every fixed outside host named on the privacy page. */
export const OUTSIDE_HOSTS: OutsideHost[] = [
  ...new Map(
    OUTSIDE_CONNECTIONS.flatMap((group) => group.items.flatMap((item) => item.hosts)).map((host) => [host.host, host]),
  ).values(),
]
