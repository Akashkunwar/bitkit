import {
  Calculator,
  CalendarRange,
  Cog,
  FolderLock,
  Handshake,
  Image as ImageIcon,
  Palette,
  Braces,
  Clapperboard,
  MessageCircle,
  FileText,
  Gamepad2,
  Sheet,
  TestTubes,
  Type,
} from 'lucide-react'
import type { CategoryMeta, ToolCategory } from './types'

/** For BitKit's own pages. They have a colour and a name like the rest, but no shelf and no page of their own. */
const SITE: CategoryMeta = {
  icon: Cog,
  color: 'var(--cat-site)',
  path: '/settings',
  page: {
    heading: 'BitKit',
    title: 'BitKit',
    description: 'Settings and pipelines.',
    hi: { heading: 'BitKit', title: 'BitKit', description: 'सेटिंग और पाइपलाइन।' },
  },
  top: ['settings', 'pipelines'],
}

/**
 * Every category, in the order it is shown everywhere: what most people come
 * for first, and games last.
 *
 * `path` is the category's own page. scripts/tool-paths.mjs reads it from here
 * for the sitemap, so keep it on its own line. If you rename one, add the old
 * address and the old name to moved.ts. What a category is called on screen, and
 * its one-line description, are in lib/i18n.ts.
 */
export const CATEGORY_META: Record<ToolCategory, CategoryMeta> = {
  Document: {
    icon: FileText,
    color: 'var(--cat-document)',
    path: '/pdf-tools',
    page: {
      heading: 'PDF and document tools',
      title: 'PDF tools: merge, compress, convert and edit',
      description:
        'Merge, split, compress, sign and convert PDFs, read text from a scan, and lock or unlock a file. Free, with no account.',
      hi: {
        heading: 'PDF और दस्तावेज़ के उपकरण',
        title: 'PDF उपकरण: जोड़ें, छोटा करें, बदलें और संपादित करें',
        description:
          'PDF जोड़ें, अलग करें, छोटा करें, बदलें, स्कैन से टेक्स्ट निकालें, और पासवर्ड लगाएँ या हटाएँ। मुफ़्त, बिना खाते के।',
      },
    },
    top: ['pages', 'shrink', 'image-pdf', 'pdf', 'pdf-images', 'ocr', 'pdf-text', 'office', 'forms'],
  },
  Image: {
    icon: ImageIcon,
    color: 'var(--cat-image)',
    path: '/image-tools',
    page: {
      heading: 'Image tools',
      title: 'Image tools: compress, resize, convert and edit',
      description:
        'Compress a photo to a size in KB, resize, crop, convert, remove a background, or make a passport photo sheet. Free, with no account.',
      hi: {
        heading: 'तस्वीरों के उपकरण',
        title: 'तस्वीर उपकरण: छोटा करें, आकार बदलें और संपादित करें',
        description:
          'फ़ोटो को तय KB में छोटा करें, आकार या फ़ॉर्मैट बदलें, पीछे का हिस्सा हटाएँ या पासपोर्ट फ़ोटो बनाएँ। मुफ़्त, बिना खाते के।',
      },
    },
    top: ['compress', 'image-convert', 'cutout', 'finish', 'passport', 'markup', 'rotate-flip', 'collage'],
  },
  Calculators: {
    icon: Calculator,
    color: 'var(--cat-calculators)',
    path: '/calculators',
    page: {
      heading: 'Calculators and converters',
      title: 'Calculators: loan, percentage, units, GST and BMI',
      description:
        'Work out a loan, a percentage, GST, a grade average or your BMI, and convert units and currencies. Free, with no account.',
      hi: {
        heading: 'कैलकुलेटर और कनवर्टर',
        title: 'कैलकुलेटर: लोन, प्रतिशत, इकाई, GST और BMI',
        description:
          'लोन की किस्त, प्रतिशत, GST, ग्रेड का औसत या BMI निकालें, और इकाई या मुद्रा बदलें। मुफ़्त, बिना खाते के।',
      },
    },
    top: ['calculator', 'units', 'finance', 'convert', 'exchange', 'health', 'random'],
  },
  Business: {
    icon: Handshake,
    color: 'var(--cat-business)',
    path: '/business-tools',
    page: {
      heading: 'Business tools and QR codes',
      title: 'Business tools: invoices, letters, QR and barcodes',
      description:
        'Make a GST invoice, a receipt, a salary slip, a letter, a QR code or barcodes, and work out rates and margins. Free, with no account.',
      hi: {
        heading: 'बिज़नेस के उपकरण और QR कोड',
        title: 'बिज़नेस उपकरण: बिल, पत्र, QR कोड और बारकोड',
        description:
          'GST बिल, रसीद, वेतन पर्ची, पत्र, QR कोड या बारकोड बनाएँ, और रेट व मुनाफ़ा निकालें। मुफ़्त, बिना खाते के।',
      },
    },
    top: ['invoice', 'qr', 'bizdocs', 'letters', 'stationery', 'barcode', 'links', 'salary'],
  },
  Time: {
    icon: CalendarRange,
    color: 'var(--cat-time)',
    path: '/date-and-time-tools',
    page: {
      heading: 'Date and time tools',
      title: 'Date and time tools: age, days, timers and clocks',
      description:
        'Work out an age or the days between two dates, find a deadline, set a timer and plan a call across time zones. Free, with no account.',
      hi: {
        heading: 'तारीख़ और समय के उपकरण',
        title: 'तारीख़ और समय: उम्र, दिन, टाइमर और घड़ी',
        description:
          'उम्र या दो तारीख़ों के बीच के दिन निकालें, टाइमर लगाएँ और अलग समय वाले देशों में मीटिंग तय करें। मुफ़्त, बिना खाते के।',
      },
    },
    top: ['age', 'timers', 'deadline', 'dates', 'meet', 'live'],
  },
  Files: {
    icon: FolderLock,
    color: 'var(--cat-files)',
    path: '/file-and-security-tools',
    page: {
      heading: 'File and security tools',
      title: 'File and security tools: ZIP, passwords and locks',
      description:
        'Open or make a ZIP, rename many files, lock a file with a password, make a strong password and get login codes. Free, with no account.',
      hi: {
        heading: 'फ़ाइल और सुरक्षा के उपकरण',
        title: 'फ़ाइल और सुरक्षा: ZIP, पासवर्ड और ताला',
        description:
          'ZIP खोलें या बनाएँ, कई फ़ाइलों के नाम बदलें, फ़ाइल पर पासवर्ड लगाएँ और मज़बूत पासवर्ड बनाएँ। मुफ़्त, बिना खाते के।',
      },
    },
    top: ['password', 'archive', 'encryptfile', 'totp', 'rename', 'filecheck', 'checksum'],
  },
  Writing: {
    icon: Type,
    color: 'var(--cat-writing)',
    path: '/writing-tools',
    page: {
      heading: 'Writing tools and notes',
      title: 'Writing tools: word counter, clean text and notes',
      description:
        'Count words, change case, tidy lines, check how easy a text is to read, listen to it, and keep notes in this browser. Free, with no account.',
      hi: {
        heading: 'लिखने के उपकरण और नोट्स',
        title: 'लिखने के उपकरण: शब्द गिनें, टेक्स्ट साफ़ करें, नोट्स',
        description:
          'शब्द गिनें, टेक्स्ट साफ़ करें, देखें कि वह पढ़ने में कितना आसान है, उसे सुनें और इसी ब्राउज़र में नोट्स रखें। मुफ़्त, बिना खाते के।',
      },
    },
    top: ['counter', 'text', 'notes', 'speech', 'typing', 'readability', 'emoji', 'cite'],
  },
  Media: {
    icon: Clapperboard,
    color: 'var(--cat-media)',
    path: '/audio-video-tools',
    page: {
      heading: 'Audio and video tools',
      title: 'Audio and video tools: trim, record and convert',
      description:
        'Trim a video, edit or convert audio, record the screen or your voice, fix subtitles, and save frames. Free, with no account.',
      hi: {
        heading: 'ऑडियो और वीडियो के उपकरण',
        title: 'ऑडियो और वीडियो उपकरण: काटें, रिकॉर्ड करें और बदलें',
        description:
          'वीडियो काटें, ऑडियो संपादित करें या बदलें, स्क्रीन या आवाज़ रिकॉर्ड करें और सबटाइटल ठीक करें। मुफ़्त, बिना खाते के।',
      },
    },
    top: ['media', 'record', 'audio', 'audioconvert', 'videotransform', 'captions'],
  },
  Data: {
    icon: Sheet,
    color: 'var(--cat-data)',
    path: '/data-tools',
    page: {
      heading: 'Spreadsheet and data tools',
      title: 'Data tools: CSV, Excel, charts and lists',
      description:
        'Open and edit a CSV or Excel file, draw a chart, split a sheet, check what a file holds, and compare two lists. Free, with no account.',
      hi: {
        heading: 'स्प्रेडशीट और डेटा के उपकरण',
        title: 'डेटा उपकरण: CSV, Excel, चार्ट और सूचियाँ',
        description:
          'CSV या Excel खोलें और बदलें, चार्ट बनाएँ, शीट को हिस्सों में बाँटें और दो सूचियाँ मिलाएँ। मुफ़्त, बिना खाते के।',
      },
    },
    top: ['table', 'chart', 'csvkit', 'lists', 'sheetsplit', 'profile'],
  },
  Design: {
    icon: Palette,
    color: 'var(--cat-design)',
    path: '/design-tools',
    page: {
      heading: 'Design and colour tools',
      title: 'Design tools: colour, gradients, SVG and diagrams',
      description:
        'Pick a colour from a picture, check contrast, build a gradient or a palette, draw a diagram, and preview a font. Free, with no account.',
      hi: {
        heading: 'डिज़ाइन और रंग के उपकरण',
        title: 'डिज़ाइन उपकरण: रंग, ग्रेडिएंट, SVG और डायग्राम',
        description:
          'तस्वीर से रंग चुनें, कंट्रास्ट जाँचें, ग्रेडिएंट या पैलेट बनाएँ, डायग्राम खींचें और फ़ॉन्ट देखें। मुफ़्त, बिना खाते के।',
      },
    },
    top: ['picker', 'contrast', 'gradient', 'palette', 'diagram', 'fontview'],
  },
  Social: {
    icon: MessageCircle,
    color: 'var(--cat-social)',
    path: '/social-media-tools',
    page: {
      heading: 'Social media tools',
      title: 'Social media tools: images, posts and mockups',
      description:
        'Make a post or a thumbnail, size a picture for each network, split a long thread, and make a chat mockup or a tier list. Free, with no account.',
      hi: {
        heading: 'सोशल मीडिया के उपकरण',
        title: 'सोशल मीडिया उपकरण: तस्वीर, पोस्ट और मॉकअप',
        description:
          'पोस्ट या थंबनेल बनाएँ, तस्वीर को हर नेटवर्क के आकार में लाएँ, और चैट मॉकअप या टियर लिस्ट बनाएँ। मुफ़्त, बिना खाते के।',
      },
    },
    top: ['socialimg', 'socialfit', 'postfmt', 'mockup', 'tier'],
  },
  Developer: {
    icon: Braces,
    color: 'var(--cat-developer)',
    path: '/developer-tools',
    page: {
      heading: 'Developer tools',
      title: 'Developer tools: JSON, regex, Base64, JWT and diff',
      description:
        'Format JSON, test a regex, decode a JWT or Base64, compare two texts, read a cron line, and turn curl into code. Free, with no account.',
      hi: {
        heading: 'डेवलपर के उपकरण',
        title: 'डेवलपर उपकरण: JSON, regex, Base64, JWT और diff',
        description:
          'JSON सँवारें, regex जाँचें, JWT या Base64 खोलें, दो टेक्स्ट मिलाएँ और curl को कोड में बदलें। मुफ़्त, बिना खाते के।',
      },
    },
    top: ['json', 'diff', 'encode', 'regex', 'config', 'cron'],
  },
  Explore: {
    icon: TestTubes,
    color: 'var(--cat-explore)',
    path: '/test-and-explore',
    page: {
      heading: 'Device tests and simulations',
      title: 'Test your keyboard, screen and camera, and explore',
      description:
        'Test a keyboard, screen, camera, microphone or speakers, measure noise, and play with simulations and physics. Free, with no account.',
      hi: {
        heading: 'डिवाइस की जाँच और सिमुलेशन',
        title: 'कीबोर्ड, स्क्रीन और कैमरा जाँचें, और प्रयोग करें',
        description:
          'कीबोर्ड, स्क्रीन, कैमरा, माइक या स्पीकर जाँचें, शोर नापें, और सिमुलेशन व भौतिकी के मॉडल चलाएँ। मुफ़्त, बिना खाते के।',
      },
    },
    top: ['diagnose', 'sensors', 'soundmeter', 'sims', 'physics', 'aim', 'sort'],
  },
  Games: {
    icon: Gamepad2,
    color: 'var(--cat-games)',
    path: '/games',
    page: {
      heading: 'Games',
      title: 'Free games: puzzles, cards, board and arcade',
      description:
        'Sudoku, solitaire, checkers, word games, arcade games and games for two people. Play free on a phone or a computer, with no account.',
      hi: {
        heading: 'गेम',
        title: 'मुफ़्त गेम: पहेली, ताश, बोर्ड और आर्केड',
        description:
          'सुडोकू, सॉलिटेयर, चेकर्स, शब्दों के खेल, आर्केड और दो लोगों के खेल। फ़ोन या कंप्यूटर पर मुफ़्त खेलें, बिना खाते के।',
      },
    },
    top: ['sudoku', 'klondike', 'slide', 'mines', 'snake', 'guess'],
  },
  Site: SITE,
}

/** Display order for navigation and the home page. */
export const CATEGORIES = (Object.keys(CATEGORY_META) as ToolCategory[]).filter((category) => category !== 'Site')

/** What most people come for, for a visitor with no history of their own yet. */
export const POPULAR: string[] = [
  'pages',
  'compress',
  'shrink',
  'image-pdf',
  'cutout',
  'passport',
  'qr',
  'finance',
  'invoice',
]
