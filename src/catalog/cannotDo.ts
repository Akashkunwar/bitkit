import type { Copy } from '../lib/outsideConnections'
import { words } from '../lib/searchWords'
import { root } from '../lib/toolSearch'

/**
 * Popular requests that a page in a browser cannot do on its own, with the
 * reason and the nearest tools here. Search shows these in place of a tool that
 * only happens to share a word. If BitKit learns to do one of them, take it out.
 */
export type CannotDo = {
  id: string
  /** Each is a set of words that must all be there, in any order and form. */
  asked: string[]
  /** Words that show something else is meant: "typing speed test". */
  unless?: string
  title: Copy
  why: Copy
  /** Ids of tools that do part of it, best first. */
  near: string[]
}

export const CANNOT_DO: CannotDo[] = [
  {
    id: 'translate',
    asked: ['translate', 'translation', 'anuvad', 'अनुवाद', 'ट्रांसलेट', 'english hindi', 'english to hindi'],
    unless: 'audio video voice speech recording subtitle css transform typing font number words amount',
    title: { en: 'BitKit cannot translate text', hi: 'BitKit टेक्स्ट का अनुवाद नहीं कर सकता' },
    why: {
      en: 'Good translation needs a very large language model, which runs on a company’s servers, so your text would have to be sent there. Your browser may have its own: look for “Translate” in its menu. BitKit can turn speech in other languages into English text on your device.',
      hi: 'अच्छे अनुवाद के लिए बहुत बड़ा भाषा मॉडल चाहिए, जो किसी कंपनी के सर्वर पर चलता है, यानी आपका टेक्स्ट वहाँ भेजना पड़ता। आपके ब्राउज़र के मेन्यू में “अनुवाद करें” देखें। BitKit दूसरी भाषा की रिकॉर्डिंग को आपके डिवाइस पर ही अंग्रेज़ी टेक्स्ट में बदल सकता है।',
    },
    near: ['transcribe', 'ocr', 'speech'],
  },
  {
    id: 'video-download',
    asked: [
      ...['download youtube', 'download video', 'download instagram', 'download reel', 'download facebook'],
      ...['download tiktok', 'download story', 'youtube mp3', 'youtube mp4', 'saver instagram', 'saver status'],
      ...['saver video', 'save instagram', 'save youtube', 'डाउनलोड यूट्यूब', 'डाउनलोड वीडियो'],
    ],
    unless: 'frame frames still stills',
    title: {
      en: 'BitKit cannot download videos from other sites',
      hi: 'BitKit दूसरी साइटों से वीडियो डाउनलोड नहीं कर सकता',
    },
    why: {
      en: 'Those sites do not let another web page read their videos, so a server would have to fetch them for you, and most of them forbid it. If you already have the file, BitKit can trim it, change its format or take the sound out.',
      hi: 'वे साइटें किसी दूसरे वेब पेज को अपने वीडियो पढ़ने नहीं देतीं, इसलिए यह काम किसी सर्वर को करना पड़ता, और ज़्यादातर साइटें इसकी मनाही करती हैं। फ़ाइल आपके पास है, तो BitKit उसे काट सकता है, उसका फ़ॉर्मैट बदल सकता है या उसकी आवाज़ निकाल सकता है।',
    },
    near: ['media', 'audioconvert', 'videotransform'],
  },
  {
    id: 'speed-test',
    asked: [
      'speed test',
      'internet speed',
      'wifi speed',
      'net speed',
      'broadband speed',
      'bandwidth test',
      'इंटरनेट स्पीड',
    ],
    unless: 'typing type reading read reaction click cps mouse keyboard shutter wpm game play playback',
    title: { en: 'BitKit cannot test your internet speed', hi: 'BitKit इंटरनेट की स्पीड नहीं जाँच सकता' },
    why: {
      en: 'A speed test sends large files to and from a server and times them. BitKit has no server for that. If you know your speed, the unit converter turns Mbit/s into MB/s, which tells you how long a download takes.',
      hi: 'स्पीड जाँचने के लिए किसी सर्वर से बड़ी फ़ाइलें भेजी और मँगाई जाती हैं। BitKit के पास ऐसा सर्वर नहीं है। स्पीड पता हो, तो इकाई कनवर्टर Mbit/s को MB/s में बदलता है, जिससे डाउनलोड का समय निकलता है।',
    },
    near: ['units', 'typing'],
  },
  {
    id: 'my-ip',
    asked: ['my ip', 'what ip', 'ip location', 'ip lookup', 'mera ip', 'public ip', 'find ip'],
    unless: 'subnet range cidr integer',
    title: { en: 'BitKit cannot show your IP address', hi: 'BitKit आपका IP पता नहीं दिखा सकता' },
    why: {
      en: 'A web page cannot see your public IP address. Only a server you connect to can, and it would have to tell you. BitKit has no such server and keeps no record of visitors. Your router’s settings page shows it too.',
      hi: 'वेब पेज आपका सार्वजनिक IP पता नहीं देख सकता। वह सिर्फ़ उस सर्वर को दिखता है जिससे आप जुड़ते हैं। BitKit का ऐसा कोई सर्वर नहीं है और वह आने वालों का रिकॉर्ड नहीं रखता। यह पता आपके राउटर की सेटिंग में भी दिखता है।',
    },
    near: ['network', 'diagnose'],
  },
  {
    id: 'plagiarism',
    asked: [
      'plagiarism',
      'plagiarized',
      'copied content',
      'duplicate content',
      'ai detector',
      'ai content detector',
      'साहित्यिक चोरी',
    ],
    title: { en: 'BitKit cannot check for plagiarism', hi: 'BitKit नकल (प्लेजरिज़्म) नहीं जाँच सकता' },
    why: {
      en: 'That means comparing your text with billions of web pages and papers, which only a large search service holds, and your text would have to be sent to it. If you have the other text yourself, compare the two here, and write your sources properly with Citations.',
      hi: 'इसके लिए आपके टेक्स्ट को अरबों वेब पेज और लेखों से मिलाना पड़ता है। वे सिर्फ़ बड़ी सर्च सेवाओं के पास हैं, और आपका टेक्स्ट वहाँ भेजना पड़ता। दूसरा टेक्स्ट आपके पास है, तो दोनों को यहाँ मिलाएँ, और अपने स्रोत सही ढंग से लिखें।',
    },
    near: ['diff', 'cite', 'readability'],
  },
  {
    id: 'short-link',
    asked: [
      'url shorten',
      'link shorten',
      'shorten url',
      'url shortener',
      'link shortener',
      'short url',
      'tiny url',
      'tinyurl',
      'bitly',
      'bit ly',
    ],
    title: { en: 'BitKit cannot shorten a link', hi: 'BitKit लिंक को छोटा नहीं कर सकता' },
    why: {
      en: 'A short link only works while somebody’s server keeps the list of where each one leads, and that server sees everybody who opens it. A QR code carries the whole link by itself and never stops working.',
      hi: 'छोटा लिंक तभी तक चलता है जब तक किसी का सर्वर यह सूची रखे कि कौन-सा लिंक कहाँ जाता है, और वह सर्वर हर खोलने वाले को देखता है। QR कोड में पूरा लिंक अपने आप रहता है और वह कभी बंद नहीं होता।',
    },
    near: ['qr', 'links'],
  },
  {
    id: 'grammar',
    asked: [
      'grammar',
      'grammer',
      'spell check',
      'spelling check',
      'spellcheck',
      'proofread',
      'paraphrase',
      'rewrite text',
      'व्याकरण',
    ],
    title: { en: 'BitKit cannot correct grammar', hi: 'BitKit व्याकरण नहीं सुधार सकता' },
    why: {
      en: 'Grammar checkers send what you write to their own servers. Your browser underlines spelling mistakes while you type here. Readability points out long and hard sentences without sending anything.',
      hi: 'व्याकरण जाँचने वाली सेवाएँ आपका लिखा अपने सर्वर पर भेजती हैं। यहाँ टाइप करते समय ग़लत वर्तनी के नीचे लाइन आपका ब्राउज़र खींचता है। लंबे और मुश्किल वाक्य Readability बिना कुछ भेजे बता देता है।',
    },
    near: ['readability', 'diff', 'speech'],
  },
  {
    id: 'live-facts',
    asked: [
      ...[
        'weather',
        'mausam',
        'मौसम',
        'latest news',
        'news today',
        'news live',
        'hindi news',
        'khabar',
        'live score',
        'cricket score',
        'share price',
        'stock price',
      ],
      ...['stock market', 'gold rate', 'gold price', 'silver rate', 'petrol price', 'diesel price', 'petrol rate'],
      ...['pnr', 'train status', 'flight status', 'bitcoin price', 'crypto price'],
    ],
    unless: 'newspaper template font qr mockup headline newsletter',
    title: { en: 'BitKit has no live information', hi: 'BitKit में ताज़ा जानकारी नहीं मिलती' },
    why: {
      en: 'Weather, news, scores and prices change by the minute and have to come from somebody’s server. BitKit works on your device and does not fetch them. When you know a rate or a price, the calculators do the rest.',
      hi: 'मौसम, ख़बर, स्कोर और दाम हर मिनट बदलते हैं और किसी के सर्वर से ही आते हैं। BitKit आपके डिवाइस पर चलता है और इन्हें नहीं मँगाता। रेट या दाम पता हो, तो बाकी हिसाब यहाँ के कैलकुलेटर कर देंगे।',
    },
    near: ['exchange', 'trip', 'calculator'],
  },
  {
    id: 'ai',
    asked: [
      'chatgpt',
      'chat gpt',
      'gpt',
      'ai chat',
      'ai chatbot',
      'ai image',
      'ai photo',
      'ai video',
      'ai art',
      'ai writer',
      'ai logo',
      'ai music',
      'essay writer',
      'write essay',
      'face swap',
    ],
    unless: 'mockup screen screenshot background upscale upscaler upscaling enhance conversation prompt token',
    title: { en: 'BitKit cannot chat or make things with AI', hi: 'BitKit AI से चैट या चीज़ें नहीं बना सकता' },
    why: {
      en: 'The AI models that write essays and draw pictures are too large for a browser. They run on servers that read what you type. A few smaller ones do work here on your own device: they cut out a background and turn speech into text.',
      hi: 'निबंध लिखने और तस्वीर बनाने वाले AI मॉडल ब्राउज़र के लिए बहुत बड़े हैं। वे ऐसे सर्वर पर चलते हैं जो आपका लिखा पढ़ते हैं। कुछ छोटे मॉडल यहाँ आपके ही डिवाइस पर चलते हैं: वे फ़ोटो का बैकग्राउंड हटाते हैं और आवाज़ को टेक्स्ट में बदलते हैं।',
    },
    near: ['cutout', 'transcribe', 'speech'],
  },
  {
    id: 'send',
    asked: [
      ...['send sms', 'free sms', 'temporary email', 'temp mail', 'fake email', 'disposable email', 'send email'],
      ...['send fax', 'fax', 'virtual number', 'temporary number', 'send anonymous'],
    ],
    title: {
      en: 'BitKit cannot send messages or give you an address',
      hi: 'BitKit संदेश नहीं भेज सकता और न ही नया पता दे सकता है',
    },
    why: {
      en: 'Texts, emails and faxes go through a company’s servers, which need an account and see what you send. BitKit can prepare a link that opens your own WhatsApp or mail app with the message ready, and write the letter itself.',
      hi: 'SMS, ईमेल और फ़ैक्स किसी कंपनी के सर्वर से जाते हैं, जिसे खाता चाहिए और जो आपका संदेश देखती है। BitKit ऐसा लिंक बना सकता है जो आपका अपना WhatsApp या मेल ऐप तैयार संदेश के साथ खोले, और पत्र भी लिख सकता है।',
    },
    near: ['links', 'letters'],
  },
  {
    id: 'share-files',
    asked: [
      'file sharing',
      'share file',
      'share files online',
      'send large file',
      'send big file',
      'send file',
      'transfer file',
      'file transfer',
      'cloud storage',
      'upload file',
      'file hosting',
      'image hosting',
    ],
    unless: 'pdf signature limit photo exam size under kb mb',
    title: { en: 'BitKit cannot send files to another person', hi: 'BitKit किसी और को फ़ाइल नहीं भेज सकता' },
    why: {
      en: 'Your files are never uploaded here, so there is no link to send. Make the file smaller, put several in one ZIP or lock them with a password, then send them with the app you already use.',
      hi: 'यहाँ आपकी फ़ाइलें कभी अपलोड नहीं होतीं, इसलिए भेजने के लिए कोई लिंक नहीं बनता। फ़ाइल को छोटा करें, कई फ़ाइलें एक ZIP में रखें या पासवर्ड लगाएँ, फिर उन्हें अपने रोज़ के ऐप से भेजें।',
    },
    near: ['archive', 'shrink', 'compress', 'encryptfile'],
  },
  {
    id: 'virus',
    asked: ['virus', 'antivirus', 'malware', 'वायरस'],
    title: { en: 'BitKit cannot check a file for viruses', hi: 'BitKit फ़ाइल में वायरस नहीं जाँच सकता' },
    why: {
      en: 'That needs a list of known viruses that is renewed every day. Use the protection built into your device. BitKit can work out a file’s SHA-256, so you can see that a download is exactly the one its maker published.',
      hi: 'इसके लिए जाने-पहचाने वायरस की रोज़ बदलने वाली सूची चाहिए। अपने डिवाइस की सुरक्षा का इस्तेमाल करें। BitKit फ़ाइल का SHA-256 निकाल सकता है, जिससे पता चले कि डाउनलोड वही है जो बनाने वाले ने दिया था।',
    },
    near: ['checksum', 'filecheck'],
  },
  {
    id: 'web-lookup',
    asked: [
      ...[
        'reverse image search',
        'search by image',
        'whois',
        'dns lookup',
        'dns checker',
        'domain checker',
        'domain name search',
      ],
      ...['domain availability', 'backlink', 'backlinks checker', 'website down', 'ping website', 'keyword research'],
    ],
    title: { en: 'BitKit cannot look things up on the web', hi: 'BitKit वेब पर खोजबीन नहीं कर सकता' },
    why: {
      en: 'Finding where a picture appears, who owns a domain or whether a site is up means asking servers all over the web, and a page in your browser is not allowed to. BitKit can show what is hidden inside a photo and check the tags of a page you paste.',
      hi: 'कोई तस्वीर कहाँ-कहाँ है, डोमेन किसका है या साइट चल रही है या नहीं, यह दुनिया भर के सर्वर से पूछना पड़ता है, और ब्राउज़र के पेज को इसकी इजाज़त नहीं है। BitKit फ़ोटो के अंदर छिपी जानकारी दिखा सकता है और आपके पेस्ट किए पेज के टैग जाँच सकता है।',
    },
    near: ['exif', 'seo', 'network'],
  },
  {
    id: 'vpn',
    asked: ['vpn', 'proxy', 'unblock site', 'unblock website'],
    title: { en: 'BitKit is not a VPN', hi: 'BitKit VPN नहीं है' },
    why: {
      en: 'A VPN or a proxy passes everything you open through somebody else’s server. A web page cannot do that for your device. Here the files simply never leave it, and you can lock one before you send it.',
      hi: 'VPN या प्रॉक्सी आपकी हर चीज़ किसी और के सर्वर से गुज़ारता है। वेब पेज आपके डिवाइस के लिए यह नहीं कर सकता। यहाँ फ़ाइलें डिवाइस से बाहर जाती ही नहीं, और भेजने से पहले आप उन पर ताला लगा सकते हैं।',
    },
    near: ['encryptfile', 'password'],
  },
  {
    id: 'track-phone',
    asked: [
      'track phone',
      'phone tracker',
      'find my phone',
      'number tracker',
      'mobile number location',
      'caller id',
      'trace number',
    ],
    title: { en: 'BitKit cannot find a phone or a person', hi: 'BitKit फ़ोन या व्यक्ति को नहीं ढूँढ सकता' },
    why: {
      en: 'Only the phone itself, its maker or the network knows where it is. For a phone you have lost, use Find My on an iPhone or Find Hub on Android. A website that promises to trace any number is not telling the truth.',
      hi: 'फ़ोन कहाँ है, यह सिर्फ़ फ़ोन, उसे बनाने वाली कंपनी या नेटवर्क जानता है। खोए फ़ोन के लिए iPhone में Find My या Android में Find Hub इस्तेमाल करें। जो वेबसाइट किसी भी नंबर को ढूँढने का दावा करे, वह सच नहीं बोल रही।',
    },
    near: ['exif', 'strip'],
  },
]

type Ready = { entry: CannotDo; sets: string[][]; unless: Set<string> }

const rootsOf = (text: string) => words(text).map(root)

let ready: Ready[] | undefined

/** Words that can stand beside any of these without changing what is asked. */
const MOST_WORDS = 8

/** The request a search makes that BitKit cannot answer, or null. */
export function cannotFor(query: string): CannotDo | null {
  const typed = new Set(rootsOf(query))
  if (!typed.size || typed.size > MOST_WORDS) return null
  ready ??= CANNOT_DO.map((entry) => ({
    entry,
    sets: entry.asked.map(rootsOf),
    unless: new Set(rootsOf(entry.unless ?? '')),
  }))
  const found = ready.find(
    ({ sets, unless }) =>
      sets.some((set) => set.every((word) => typed.has(word))) && ![...typed].some((word) => unless.has(word)),
  )
  return found?.entry ?? null
}
