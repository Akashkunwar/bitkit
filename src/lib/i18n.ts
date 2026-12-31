import { createContext, useContext } from 'react'
import { splitLanguage } from './localePath'

/**
 * A deliberately small translation layer.
 *
 * Scope: the shell, home page, and every tool's title and blurb — the heading
 * you see inside a tool follows the language. Finance, invoices, GST,
 * number-to-words, and the tools added with them (exchange, authenticator,
 * strip, image compare, JSON query, hex, captions, batch rename, and the
 * archive screen) translate their controls too. Other tool controls stay
 * English, because a half-translated form reads worse than an English one.
 */

export type Language = 'en' | 'hi'

export const LANGUAGES: { code: Language; label: string; english: string }[] = [
  { code: 'en', label: 'English', english: 'English' },
  { code: 'hi', label: 'हिन्दी', english: 'Hindi' },
]

export const LANGUAGE_KEY = 'bitkit-language'

type Dict = Record<string, string>

const EN: Dict = {
  'nav.home': 'Home',
  'nav.tools': 'Tools',
  'nav.privacy': 'Privacy',
  'nav.pinned': 'Pinned',
  'nav.onDevice': 'Files never uploaded',
  'nav.openMenu': 'Open menu',
  'nav.closeMenu': 'Close menu',
  'nav.skip': 'Skip to content',

  'action.search': 'Search or run — press /',
  'action.shortcuts': 'Keyboard shortcuts',
  'action.theme': 'Theme',
  'theme.system': 'Match system',
  'action.language': 'Language',

  'home.title': 'Everyday tools. Your files are never uploaded.',
  'home.titleAccent': 'Your files are never uploaded.',
  'home.lede':
    '{tools} tools for PDFs, pictures, sums, writing, data and code, and {games} games. They all run right here in your browser, with no account.',
  'home.searchPlaceholder': 'Search tools and games',
  'home.ledeNoGames':
    '{tools} tools for PDFs, pictures, sums, writing, data and code. They all run right here in your browser, with no account.',
  'home.searchNoGames': 'Search tools',
  'home.statNoGames': '{tools} tools',
  'home.all': 'All',
  'home.pinned': 'Pinned',
  'home.recent': 'Recent',
  'home.mostUsed': 'Most used',
  'home.noMatch': 'Nothing matches “{query}”.',
  'home.footer':
    'Notes and settings are kept in this browser, and the browser can clear them, so export anything that matters.',
  'home.howItWorks': 'How this works',

  'status.offline':
    'You are offline. Most tools still work, PDF tools included. OCR, background cutout, diagrams, HEIC photos, the code formatter and the natural voice work if you have used them here before.',
  'status.updateReady': 'A new version is ready. Save your work here, then reload.',
  'status.reload': 'Reload',
  'status.later': 'Later',
  'status.install': 'Install BitKit for offline use and a spot in your dock.',
  'status.installNow': 'Install',
  'status.noThanks': 'No thanks',

  'undo.undo': 'Undo',
  'undo.dismiss': 'Dismiss',

  'category.Document': 'Document',
  'category.Image': 'Image',
  'category.Calculators': 'Calculators',
  'category.Business': 'Business & QR codes',
  'category.Time': 'Date & time',
  'category.Files': 'Files & security',
  'category.Writing': 'Writing & notes',
  'category.Media': 'Media',
  'category.Data': 'Data',
  'category.Design': 'Design',
  'category.Social': 'Social',
  'category.Developer': 'Developer',
  'category.Explore': 'Test & explore',
  'category.Games': 'Games',
  'category.Site': 'BitKit',

  // The tools in it, inside a sentence: "More data tools".
  'categoryMany.Document': 'document tools',
  'categoryMany.Image': 'image tools',
  'categoryMany.Calculators': 'calculators',
  'categoryMany.Business': 'business tools',
  'categoryMany.Time': 'date and time tools',
  'categoryMany.Files': 'file and security tools',
  'categoryMany.Writing': 'writing tools',
  'categoryMany.Media': 'audio and video tools',
  'categoryMany.Data': 'data tools',
  'categoryMany.Design': 'design tools',
  'categoryMany.Social': 'social media tools',
  'categoryMany.Developer': 'developer tools',
  'categoryMany.Explore': 'tests and experiments',
  'categoryMany.Games': 'games',
  'categoryMany.Site': 'BitKit pages',

  'nav.pin': 'Pin to sidebar',
  'nav.unpin': 'Unpin from sidebar',
  'nav.copyLink': 'Copy link to this tool',
  'nav.linkCopied': 'Link copied',
  'nav.new': 'New',
  'nav.search': 'Search tools and actions…',
  'nav.hideSidebar': 'Hide sidebar',
  'nav.showSidebar': 'Show sidebar',
  'tool.related': 'More {tools}',

  'home.badge': 'Private by design',
  'home.statTools': '{tools} tools, {games} games',
  'home.statOffline': 'Works offline',
  'home.statFree': 'Free, no sign-up',
  'home.drop': 'Drop any file to see what you can do with it',
  'home.dropHint': 'Pictures, PDFs, Word, spreadsheets, sound, video and more. You can paste here too.',
  'home.openWith': 'What to do with “{name}”',
  'home.openWithMany': 'What to do with {count} files',
  'home.clear': 'Clear',
  'home.new': 'New in BitKit',
  'home.noSuggestion': 'No tool opens this kind of file yet.',
  'home.showAll': 'Show all {count}',
  'home.showFewer': 'Show fewer',
  'notFound.title': 'This page does not exist.',
  'notFound.body': 'The link may be old, or the tool may have moved. Search at the top of the page finds every tool.',
  'notFound.home': 'Back to home',
  'tray.label': 'Files in this tab',
  'tray.clear': 'Clear tray',
  'tray.remove': 'Remove',

  'palette.placeholder': 'Search tools, or type what you want to do…',
  'palette.tools': 'Tools',
  'palette.actions': 'Actions',
  'palette.recent': 'Recent',
  'palette.empty': 'Nothing matches “{query}”.',
  'palette.navigate': 'navigate',
  'palette.open': 'open',
  'palette.close': 'close',

  'categoryBlurb.Document': 'PDF, Word, and Markdown in every direction.',
  'categoryBlurb.Image': 'Resize, convert, rotate, and edit pictures.',
  'categoryBlurb.Calculators': 'Sums, loans, percentages, units, money, and health.',
  'categoryBlurb.Business': 'Invoices, letters, pay, QR codes, and barcodes.',
  'categoryBlurb.Time': 'Ages, deadlines, timers, and clocks around the world.',
  'categoryBlurb.Files': 'ZIP files, renaming, passwords, and locked files.',
  'categoryBlurb.Writing': 'Word counts, clean text, emoji, speech, and your notes.',
  'categoryBlurb.Media': 'Trim, record, convert, and caption sound and video.',
  'categoryBlurb.Data': 'Spreadsheets, charts, and lists.',
  'categoryBlurb.Design': 'Colour, contrast, gradients, fonts, and diagrams.',
  'categoryBlurb.Social': 'Pictures sized for each network, posts, and mockups.',
  'categoryBlurb.Developer': 'Formatters, encoders, and generators.',
  'categoryBlurb.Explore': 'Check a keyboard, screen, or camera, and play with simulations.',
  'categoryBlurb.Games': 'Arcade, puzzle, card, and board games that run in the tab.',
}

const HI: Dict = {
  'nav.home': 'होम',
  'nav.tools': 'उपकरण',
  'nav.privacy': 'निजता',
  'nav.pinned': 'पिन किए गए',
  'nav.onDevice': 'फ़ाइलें अपलोड नहीं होतीं',
  'nav.openMenu': 'मेन्यू खोलें',
  'nav.closeMenu': 'मेन्यू बंद करें',
  'nav.skip': 'मुख्य सामग्री पर जाएँ',

  'action.search': 'खोजें या चलाएँ — / दबाएँ',
  'action.shortcuts': 'कीबोर्ड शॉर्टकट',
  'action.theme': 'थीम',
  'theme.system': 'सिस्टम के अनुसार',
  'action.language': 'भाषा',

  'home.title': 'रोज़मर्रा के उपकरण। आपकी फ़ाइलें कभी अपलोड नहीं होतीं।',
  'home.titleAccent': 'आपकी फ़ाइलें कभी अपलोड नहीं होतीं।',
  'home.lede':
    'PDF, तस्वीरों, हिसाब, लेखन, डेटा और कोड के लिए {tools} उपकरण, और {games} गेम। सब यहीं आपके ब्राउज़र में चलते हैं, बिना खाते के।',
  'home.searchPlaceholder': 'उपकरण और गेम खोजें',
  'home.ledeNoGames':
    'PDF, तस्वीरों, हिसाब, लेखन, डेटा और कोड के लिए {tools} उपकरण। सब यहीं आपके ब्राउज़र में चलते हैं, बिना खाते के।',
  'home.searchNoGames': 'उपकरण खोजें',
  'home.statNoGames': '{tools} उपकरण',
  'home.all': 'सभी',
  'home.pinned': 'पिन किए गए',
  'home.recent': 'हाल के',
  'home.mostUsed': 'सबसे ज़्यादा इस्तेमाल',
  'home.noMatch': '“{query}” से कुछ नहीं मिला।',
  'home.footer':
    'नोट्स और सेटिंग इसी ब्राउज़र में रहते हैं, और ब्राउज़र उन्हें मिटा सकता है, इसलिए ज़रूरी चीज़ें निर्यात कर लें।',
  'home.howItWorks': 'यह कैसे काम करता है',

  'status.offline':
    'आप ऑफ़लाइन हैं। PDF समेत ज़्यादातर उपकरण अब भी काम करते हैं। OCR, पृष्ठभूमि हटाना, डायग्राम, HEIC फ़ोटो, कोड फ़ॉर्मैटर और असली जैसी आवाज़ तभी चलेंगे जब आप उन्हें यहाँ पहले इस्तेमाल कर चुके हों।',
  'status.updateReady': 'नया संस्करण तैयार है। पहले अपना काम सहेजें, फिर दोबारा लोड करें।',
  'status.reload': 'फिर से लोड करें',
  'status.later': 'बाद में',
  'status.install': 'ऑफ़लाइन उपयोग के लिए BitKit इंस्टॉल करें।',
  'status.installNow': 'इंस्टॉल करें',
  'status.noThanks': 'रहने दें',

  'undo.undo': 'पहले जैसा करें',
  'undo.dismiss': 'बंद करें',

  'category.Document': 'दस्तावेज़',
  'category.Image': 'तस्वीर',
  'category.Calculators': 'कैलकुलेटर',
  'category.Business': 'बिज़नेस और QR कोड',
  'category.Time': 'तारीख़ और समय',
  'category.Files': 'फ़ाइलें और सुरक्षा',
  'category.Writing': 'लेखन और नोट्स',
  'category.Media': 'मीडिया',
  'category.Data': 'डेटा',
  'category.Design': 'डिज़ाइन',
  'category.Social': 'सोशल',
  'category.Developer': 'डेवलपर',
  'category.Explore': 'जाँच और प्रयोग',
  'category.Games': 'गेम',
  'category.Site': 'BitKit',

  'categoryMany.Document': 'दस्तावेज़ उपकरण',
  'categoryMany.Image': 'तस्वीर उपकरण',
  'categoryMany.Calculators': 'कैलकुलेटर',
  'categoryMany.Business': 'बिज़नेस उपकरण',
  'categoryMany.Time': 'तारीख़ और समय के उपकरण',
  'categoryMany.Files': 'फ़ाइल और सुरक्षा उपकरण',
  'categoryMany.Writing': 'लेखन उपकरण',
  'categoryMany.Media': 'ऑडियो और वीडियो उपकरण',
  'categoryMany.Data': 'डेटा उपकरण',
  'categoryMany.Design': 'डिज़ाइन उपकरण',
  'categoryMany.Social': 'सोशल मीडिया उपकरण',
  'categoryMany.Developer': 'डेवलपर उपकरण',
  'categoryMany.Explore': 'जाँच और प्रयोग',
  'categoryMany.Games': 'गेम',
  'categoryMany.Site': 'BitKit के पेज',

  'nav.pin': 'साइडबार पर पिन करें',
  'nav.unpin': 'साइडबार से हटाएँ',
  'nav.copyLink': 'इस उपकरण की लिंक कॉपी करें',
  'nav.linkCopied': 'लिंक कॉपी हो गई',
  'nav.new': 'नया',
  'nav.search': 'उपकरण और क्रियाएँ खोजें…',
  'nav.hideSidebar': 'साइडबार छिपाएँ',
  'nav.showSidebar': 'साइडबार दिखाएँ',
  'tool.related': 'और {tools}',

  'home.badge': 'निजता सबसे पहले',
  'home.statTools': '{tools} उपकरण, {games} गेम',
  'home.statOffline': 'ऑफ़लाइन भी चलता है',
  'home.statFree': 'मुफ़्त, बिना साइन-अप',
  'home.drop': 'कोई भी फ़ाइल डालें और देखें कि उससे क्या कर सकते हैं',
  'home.dropHint': 'तस्वीरें, PDF, Word, स्प्रेडशीट, ऑडियो, वीडियो और बहुत कुछ। यहाँ पेस्ट भी कर सकते हैं।',
  'home.openWith': '“{name}” के साथ क्या करें',
  'home.openWithMany': '{count} फ़ाइलों के साथ क्या करें',
  'home.clear': 'साफ़ करें',
  'home.new': 'BitKit में नया',
  'home.noSuggestion': 'इस तरह की फ़ाइल के लिए अभी कोई उपकरण नहीं है।',
  'home.showAll': 'सभी {count} दिखाएँ',
  'home.showFewer': 'कम दिखाएँ',
  'notFound.title': 'यह पेज मौजूद नहीं है।',
  'notFound.body': 'लिंक पुराना हो सकता है, या उपकरण कहीं और चला गया है। ऊपर की खोज हर उपकरण ढूँढ लेती है।',
  'notFound.home': 'होम पर वापस',
  'tray.label': 'इस टैब की फ़ाइलें',
  'tray.clear': 'ट्रे साफ़ करें',
  'tray.remove': 'हटाएँ',

  'palette.placeholder': 'उपकरण खोजें, या लिखें कि क्या करना है…',
  'palette.tools': 'उपकरण',
  'palette.actions': 'क्रियाएँ',
  'palette.recent': 'हाल के',
  'palette.empty': '“{query}” से कुछ नहीं मिला।',
  'palette.navigate': 'चुनें',
  'palette.open': 'खोलें',
  'palette.close': 'बंद करें',

  'categoryBlurb.Document': 'PDF, Word और Markdown, हर दिशा में।',
  'categoryBlurb.Image': 'तस्वीरों का आकार, फ़ॉर्मैट, घुमाव और संपादन।',
  'categoryBlurb.Calculators': 'हिसाब, लोन, प्रतिशत, इकाई, पैसा और सेहत।',
  'categoryBlurb.Business': 'बिल, पत्र, वेतन, QR कोड और बारकोड।',
  'categoryBlurb.Time': 'उम्र, समय-सीमा, टाइमर और दुनिया भर की घड़ियाँ।',
  'categoryBlurb.Files': 'ZIP, फ़ाइलों के नाम, पासवर्ड और ताला लगी फ़ाइलें।',
  'categoryBlurb.Writing': 'शब्दों की गिनती, साफ़ टेक्स्ट, इमोजी, आवाज़ और आपके नोट्स।',
  'categoryBlurb.Media': 'ऑडियो और वीडियो काटें, रिकॉर्ड करें, बदलें और सबटाइटल लगाएँ।',
  'categoryBlurb.Data': 'स्प्रेडशीट, चार्ट और सूचियाँ।',
  'categoryBlurb.Design': 'रंग, कंट्रास्ट, ग्रेडिएंट, फ़ॉन्ट और डायग्राम।',
  'categoryBlurb.Social': 'हर नेटवर्क के आकार की तस्वीरें, पोस्ट और मॉकअप।',
  'categoryBlurb.Developer': 'फ़ॉर्मैटर, एनकोडर और जनरेटर।',
  'categoryBlurb.Explore': 'कीबोर्ड, स्क्रीन या कैमरा जाँचें, और सिमुलेशन चलाकर देखें।',
  'categoryBlurb.Games': 'आर्केड, पहेली, ताश और बोर्ड गेम, इसी टैब में।',
}

const DICTS: Record<Language, Dict> = { en: EN, hi: HI }

export type Translate = (key: string, vars?: Record<string, string | number>) => string

export function makeTranslator(language: Language): Translate {
  const dict = DICTS[language] ?? EN
  return (key, vars) => {
    // Falls back to English, then to the key itself, so a missing string is
    // visible in development but never renders as blank for a user.
    const template = dict[key] ?? EN[key] ?? key
    if (!vars) return template
    return template.replace(/\{(\w+)\}/g, (_m, name: string) => String(vars[name] ?? `{${name}}`))
  }
}

/** The language to start in. A /hi address is Hindi for anyone, whatever they chose before. */
export function initialLanguage(): Language {
  const { language, path } = splitLanguage(window.location.pathname)
  if (language) return language
  // In a frame on another site, that site has chosen the language.
  if (path.startsWith('/embed/')) return 'en'
  try {
    const stored = localStorage.getItem(LANGUAGE_KEY)
    if (stored === 'en' || stored === 'hi') return stored
  } catch {
    /* private mode */
  }
  return navigator.language?.toLowerCase().startsWith('hi') ? 'hi' : 'en'
}

export const I18nContext = createContext<{ language: Language; t: Translate; setLanguage: (l: Language) => void }>({
  language: 'en',
  t: makeTranslator('en'),
  setLanguage: () => undefined,
})

export function useI18n() {
  return useContext(I18nContext)
}

/** Keys that must exist in every dictionary; a test asserts parity. */
export function dictKeys(language: Language): string[] {
  return Object.keys(DICTS[language]).sort()
}
