import type { Language } from './i18n'

/**
 * Pages for one exact job, such as /compress-image-to-50kb. Each opens an
 * ordinary tool with the right settings already chosen, under the name people
 * search for.
 *
 * To add one: write an entry here, and its text in src/content/jobs, or in
 * src/content/jobHelp.ts and jobHelpHi.ts. The route, sitemap, static page, share image and links from the
 * tool all follow from that. `mode` is what the tool would read from ?mode=
 * (useQueryMode); `preset` goes to useToolPreset or useToolSettings.
 */
export type JobPage = {
  path: string
  /** Catalogue id of the tool that does the job. */
  toolId: string
  title: string
  /** One sentence under the title, also used as the search description. */
  blurb: string
  mode?: string
  preset?: Record<string, unknown>
  hi: { title: string; blurb: string }
}

export const JOB_PAGES: JobPage[] = [
  // --- Pictures to a size ---
  {
    path: '/compress-image-to-20kb',
    toolId: 'compress',
    title: 'Compress image to 20 KB',
    blurb: 'Make a signature or a small photo fit a 20 KB limit, as many exam and job forms ask.',
    preset: { maxBytes: '20kb' },
    hi: {
      title: 'तस्वीर को 20 KB में बदलें',
      blurb: 'हस्ताक्षर या छोटी फ़ोटो को 20 KB की सीमा में लाएँ, जैसा कई परीक्षा और नौकरी के फ़ॉर्म माँगते हैं।',
    },
  },
  {
    path: '/compress-image-to-50kb',
    toolId: 'compress',
    title: 'Compress image to 50 KB',
    blurb: 'Bring a photo under 50 KB for an online form, and keep it as sharp as that size allows.',
    preset: { maxBytes: '50kb' },
    hi: {
      title: 'तस्वीर को 50 KB में बदलें',
      blurb: 'ऑनलाइन फ़ॉर्म के लिए फ़ोटो को 50 KB से कम करें, जितनी साफ़ इस आकार में रह सके।',
    },
  },
  {
    path: '/compress-image-to-100kb',
    toolId: 'compress',
    title: 'Compress image to 100 KB',
    blurb: 'Get a photo or an ID scan under 100 KB, one at a time or a whole batch.',
    preset: { maxBytes: '100kb' },
    hi: {
      title: 'तस्वीर को 100 KB में बदलें',
      blurb: 'फ़ोटो या पहचान पत्र के स्कैन को 100 KB से कम करें, एक-एक करके या सब एक साथ।',
    },
  },
  {
    path: '/compress-image-to-200kb',
    toolId: 'compress',
    title: 'Compress image to 200 KB',
    blurb: 'Get a photo, certificate or marksheet scan under 200 KB with the small print still readable.',
    preset: { maxBytes: '200kb' },
    hi: {
      title: 'तस्वीर को 200 KB में बदलें',
      blurb: 'फ़ोटो, प्रमाणपत्र या अंकपत्र के स्कैन को 200 KB से कम करें, छोटे अक्षर पढ़ने लायक रखते हुए।',
    },
  },

  // --- Picture formats ---
  {
    path: '/heic-to-jpg',
    toolId: 'image-convert',
    title: 'HEIC to JPG',
    blurb: 'Turn iPhone HEIC photos into JPG files that open on any phone, computer or website.',
    preset: { format: 'jpeg' },
    hi: {
      title: 'HEIC से JPG',
      blurb: 'iPhone की HEIC फ़ोटो को JPG में बदलें, जो हर फ़ोन, कंप्यूटर और वेबसाइट पर खुलती है।',
    },
  },
  {
    path: '/png-to-jpg',
    toolId: 'image-convert',
    title: 'PNG to JPG',
    blurb: 'Change PNG pictures and screenshots to JPG, usually a much smaller file for photos.',
    preset: { format: 'jpeg' },
    hi: {
      title: 'PNG से JPG',
      blurb: 'PNG तस्वीरों और स्क्रीनशॉट को JPG में बदलें। फ़ोटो की फ़ाइल आम तौर पर काफ़ी छोटी हो जाती है।',
    },
  },
  {
    path: '/jpg-to-png',
    toolId: 'image-convert',
    title: 'JPG to PNG',
    blurb: 'Save JPG pictures as PNG, so further edits and saves lose no more quality.',
    preset: { format: 'png' },
    hi: {
      title: 'JPG से PNG',
      blurb: 'JPG तस्वीरों को PNG में सेव करें, ताकि आगे बदलाव करने पर क्वालिटी और न घटे।',
    },
  },
  {
    path: '/webp-to-jpg',
    toolId: 'image-convert',
    title: 'WebP to JPG',
    blurb: 'Turn WebP pictures saved from websites into JPG files that any app can open.',
    preset: { format: 'jpeg' },
    hi: {
      title: 'WebP से JPG',
      blurb: 'वेबसाइट से सेव की गई WebP तस्वीरों को JPG में बदलें, जो हर ऐप में खुलती है।',
    },
  },
  {
    path: '/webp-to-png',
    toolId: 'image-convert',
    title: 'WebP to PNG',
    blurb: 'Change WebP pictures to PNG and keep their see-through background.',
    preset: { format: 'png' },
    hi: {
      title: 'WebP से PNG',
      blurb: 'WebP तस्वीरों को PNG में बदलें और पारदर्शी पृष्ठभूमि बनाए रखें।',
    },
  },
  {
    path: '/jpg-to-webp',
    toolId: 'image-convert',
    title: 'JPG to WebP',
    blurb: 'Turn JPG photos into WebP, a smaller format that makes web pages load faster.',
    preset: { format: 'webp' },
    hi: {
      title: 'JPG से WebP',
      blurb: 'JPG फ़ोटो को WebP में बदलें। यह छोटा फ़ॉर्मैट है, जिससे वेब पेज जल्दी खुलते हैं।',
    },
  },
  {
    path: '/jpg-to-pdf',
    toolId: 'image-pdf',
    title: 'JPG to PDF',
    blurb: 'Put JPG photos or scans into one PDF, in the order you choose.',
    hi: {
      title: 'JPG से PDF',
      blurb: 'JPG फ़ोटो या स्कैन को अपनी पसंद के क्रम में एक PDF में डालें।',
    },
  },

  // --- PDF size ---
  {
    path: '/compress-pdf-to-100kb',
    toolId: 'shrink',
    title: 'Compress PDF to 100 KB',
    blurb: 'Get a one or two page PDF under 100 KB for a strict upload form.',
    preset: { limit: '100kb' },
    hi: {
      title: 'PDF को 100 KB में बदलें',
      blurb: 'एक-दो पेज की PDF को सख़्त सीमा वाले फ़ॉर्म के लिए 100 KB से कम करें।',
    },
  },
  {
    path: '/compress-pdf-to-200kb',
    toolId: 'shrink',
    title: 'Compress PDF to 200 KB',
    blurb: 'Bring a scanned certificate or a short document under a 200 KB limit.',
    preset: { limit: '200kb' },
    hi: {
      title: 'PDF को 200 KB में बदलें',
      blurb: 'स्कैन किए प्रमाणपत्र या छोटे दस्तावेज़ को 200 KB की सीमा में लाएँ।',
    },
  },
  {
    path: '/compress-pdf-to-500kb',
    toolId: 'shrink',
    title: 'Compress PDF to 500 KB',
    blurb: 'Get a scanned application of a few pages under 500 KB.',
    preset: { limit: '500kb' },
    hi: {
      title: 'PDF को 500 KB में बदलें',
      blurb: 'कुछ पेज के स्कैन किए आवेदन को 500 KB से कम करें।',
    },
  },
  {
    path: '/compress-pdf-to-1mb',
    toolId: 'shrink',
    title: 'Compress PDF to 1 MB',
    blurb: 'Make a scan or a report small enough for a 1 MB upload or an email.',
    preset: { limit: '1mb' },
    hi: {
      title: 'PDF को 1 MB में बदलें',
      blurb: 'स्कैन या रिपोर्ट को 1 MB के अपलोड या ईमेल लायक छोटा करें।',
    },
  },

  // --- PDF pages ---
  {
    path: '/merge-pdf',
    toolId: 'pages',
    title: 'Merge PDF',
    blurb: 'Join PDFs and photos into one file, in the order you want.',
    mode: 'merge',
    hi: { title: 'PDF जोड़ें', blurb: 'PDF और फ़ोटो को अपने मनचाहे क्रम में एक फ़ाइल बनाएँ।' },
  },
  {
    path: '/split-pdf',
    toolId: 'pages',
    title: 'Split PDF',
    blurb: 'Cut a PDF into several files: each page, page ranges, file size or bookmarks.',
    mode: 'split',
    hi: { title: 'PDF बाँटें', blurb: 'एक PDF की कई फ़ाइलें बनाएँ: हर पेज, चुने हुए पेज, आकार या बुकमार्क से।' },
  },
  {
    path: '/extract-pdf-pages',
    toolId: 'pages',
    title: 'Extract pages from PDF',
    blurb: 'Take the pages you need out of a long PDF and save them as a new one.',
    mode: 'extract',
    hi: { title: 'PDF से पेज निकालें', blurb: 'लंबी PDF से ज़रूरी पेज निकालें और उन्हें नई PDF में सेव करें।' },
  },
  {
    path: '/delete-pdf-pages',
    toolId: 'pages',
    title: 'Delete pages from PDF',
    blurb: 'Remove blank, repeated or unwanted pages from a PDF and keep the rest in order.',
    mode: 'delete',
    hi: { title: 'PDF से पेज हटाएँ', blurb: 'PDF से खाली, दोहराए गए या बेकार पेज हटाएँ और बाकी का क्रम बनाए रखें।' },
  },
  {
    path: '/rotate-pdf',
    toolId: 'pages',
    title: 'Rotate PDF',
    blurb: 'Turn sideways or upside down pages the right way and save the PDF that way.',
    mode: 'rotate',
    hi: { title: 'PDF घुमाएँ', blurb: 'टेढ़े या उल्टे पेज सीधे करें और PDF को वैसे ही सेव करें।' },
  },
  {
    path: '/crop-pdf',
    toolId: 'pages',
    title: 'Crop PDF',
    blurb: 'Pull a frame over the page, or trim empty margins for you.',
    mode: 'crop',
    hi: { title: 'PDF काटें', blurb: 'पेज पर फ़्रेम खींचें, या खाली हाशिये अपने आप काटें।' },
  },

  // --- PDF to and from other formats ---
  {
    path: '/pdf-to-jpg',
    toolId: 'pdf-images',
    title: 'PDF to JPG',
    blurb: 'Save every page of a PDF as a JPG picture, or only the pages you pick.',
    preset: { format: 'jpeg' },
    hi: {
      title: 'PDF से JPG',
      blurb: 'PDF के हर पेज को JPG तस्वीर में सेव करें, या सिर्फ़ चुने हुए पेज।',
    },
  },
  {
    path: '/pdf-to-png',
    toolId: 'pdf-images',
    title: 'PDF to PNG',
    blurb: 'Save PDF pages as PNG pictures, with crisp text and lines for slides and documents.',
    preset: { format: 'png' },
    hi: {
      title: 'PDF से PNG',
      blurb: 'PDF के पेज PNG तस्वीरों में सेव करें, स्लाइड और दस्तावेज़ के लिए साफ़ अक्षर और रेखाओं के साथ।',
    },
  },
  {
    path: '/pdf-to-word',
    toolId: 'pdf-text',
    title: 'PDF to Word',
    blurb: 'Get the text of a PDF as a Word file you can edit, with headings and lists rebuilt.',
    hi: {
      title: 'PDF से Word',
      blurb: 'PDF का टेक्स्ट Word फ़ाइल में पाएँ, जिसे बदला जा सके। शीर्षक और सूचियाँ फिर से बनती हैं।',
    },
  },
  {
    path: '/word-to-pdf',
    toolId: 'office',
    title: 'Word to PDF',
    blurb: 'Turn a DOCX file into a PDF, as clean text or with the look of the original.',
    hi: {
      title: 'Word से PDF',
      blurb: 'DOCX फ़ाइल को PDF में बदलें, साफ़ टेक्स्ट के रूप में या मूल फ़ाइल जैसी।',
    },
  },
  {
    path: '/excel-to-pdf',
    toolId: 'office',
    title: 'Excel to PDF',
    blurb: 'Turn the tables in an XLSX or CSV file into a PDF you can print or send.',
    hi: {
      title: 'Excel से PDF',
      blurb: 'XLSX या CSV फ़ाइल की तालिकाओं को PDF में बदलें, जिसे प्रिंट कर सकें या भेज सकें।',
    },
  },

  // --- Marks and passwords ---
  {
    path: '/watermark-pdf',
    toolId: 'stamp',
    title: 'Add a watermark to PDF',
    blurb: 'Put words such as DRAFT or your name across the pages of a PDF.',
    preset: { watermark: true, numbers: false },
    hi: {
      title: 'PDF पर वॉटरमार्क लगाएँ',
      blurb: 'PDF के पेजों पर DRAFT या अपना नाम जैसे शब्द लिखें।',
    },
  },
  {
    path: '/add-page-numbers-to-pdf',
    toolId: 'stamp',
    title: 'Add page numbers to PDF',
    blurb: 'Number the pages of a PDF, in the corner and style you choose.',
    preset: { watermark: false, numbers: true },
    hi: {
      title: 'PDF में पेज नंबर डालें',
      blurb: 'PDF के पेजों पर नंबर डालें, अपनी पसंद के कोने और अंदाज़ में।',
    },
  },
  {
    path: '/protect-pdf',
    toolId: 'pdflock',
    title: 'Add a password to PDF',
    blurb: 'Lock a PDF with a password, so only people who know it can open the file.',
    mode: 'protect',
    hi: {
      title: 'PDF पर पासवर्ड लगाएँ',
      blurb: 'PDF को पासवर्ड से बंद करें, ताकि फ़ाइल वही खोल सके जिसे पासवर्ड पता हो।',
    },
  },
  {
    path: '/unlock-pdf',
    toolId: 'pdflock',
    title: 'Remove a password from PDF',
    blurb: 'Save a copy of a PDF without its password, when you know the password.',
    mode: 'remove',
    hi: {
      title: 'PDF से पासवर्ड हटाएँ',
      blurb: 'अगर आपको पासवर्ड पता है, तो PDF की बिना पासवर्ड वाली कॉपी सेव करें।',
    },
  },

  // --- Calculators by name ---
  {
    path: '/emi-calculator',
    toolId: 'finance',
    title: 'EMI calculator',
    blurb: 'Find the monthly EMI, total interest and yearly schedule of a home, car or personal loan.',
    mode: 'emi',
    hi: {
      title: 'EMI कैलकुलेटर',
      blurb: 'होम, कार या पर्सनल लोन की मासिक EMI, कुल ब्याज और हर साल का हिसाब निकालें।',
    },
  },
  {
    path: '/sip-calculator',
    toolId: 'finance',
    title: 'SIP calculator',
    blurb: 'See what a monthly SIP could grow to, next to what you put in.',
    mode: 'sip',
    hi: { title: 'SIP कैलकुलेटर', blurb: 'देखें कि हर महीने की SIP कितनी हो सकती है, और आपने कितना लगाया।' },
  },
  {
    path: '/xirr-calculator',
    toolId: 'finance',
    title: 'XIRR calculator',
    blurb: 'Find the yearly return on money you put in and took out on different dates.',
    mode: 'xirr',
    hi: {
      title: 'XIRR कैलकुलेटर',
      blurb: 'अलग-अलग तारीख़ों पर लगाए और निकाले पैसे का सालाना रिटर्न निकालें।',
    },
  },
  {
    path: '/gst-calculator',
    toolId: 'convert',
    title: 'GST calculator',
    blurb: 'Add GST to a price or take it out, with CGST, SGST and IGST shown.',
    mode: 'gst',
    hi: {
      title: 'GST कैलकुलेटर',
      blurb: 'कीमत में GST जोड़ें या अलग करें, CGST, SGST और IGST के साथ।',
    },
  },
  {
    path: '/percentage-calculator',
    toolId: 'convert',
    title: 'Percentage calculator',
    blurb: 'Work out a percentage of a number, what percent one number is of another, or a rise or fall.',
    mode: 'percent',
    hi: {
      title: 'प्रतिशत कैलकुलेटर',
      blurb: 'किसी संख्या का प्रतिशत, एक संख्या दूसरी का कितना प्रतिशत है, या कितनी बढ़ी या घटी, यह निकालें।',
    },
  },
  {
    path: '/bmi-calculator',
    toolId: 'health',
    title: 'BMI calculator',
    blurb: 'Find your BMI from height and weight, with the healthy range for your height.',
    mode: 'bmi',
    hi: { title: 'BMI कैलकुलेटर', blurb: 'कद और वज़न से BMI निकालें, और अपने कद के लिए सही वज़न देखें।' },
  },
  {
    path: '/compound-interest-calculator',
    toolId: 'finance',
    title: 'Compound interest calculator',
    blurb: 'Work out what a deposit is worth at the end, with interest added yearly, quarterly, monthly or daily.',
    mode: 'compound',
    hi: {
      title: 'चक्रवृद्धि ब्याज कैलकुलेटर',
      blurb: 'देखें कि जमा रकम अंत में कितनी होगी, जब ब्याज सालाना, तिमाही, मासिक या रोज़ जुड़े।',
    },
  },

  {
    path: '/in-hand-salary-calculator',
    toolId: 'salary',
    title: 'In-hand salary calculator',
    blurb:
      'Turn a CTC in India into the pay that reaches your bank each month, after PF, professional tax and income tax.',
    mode: 'inhand',
    hi: {
      title: 'इन-हैंड सैलरी कैलकुलेटर',
      blurb: 'CTC में से PF, प्रोफ़ेशनल टैक्स और आयकर के बाद हर महीने बैंक में कितना आएगा, यह निकालें।',
    },
  },
  {
    path: '/gratuity-calculator',
    toolId: 'salary',
    title: 'Gratuity calculator',
    blurb: 'Find the gratuity due when you leave a job in India, from your last basic pay and years of service.',
    mode: 'gratuity',
    hi: {
      title: 'ग्रेच्युटी कैलकुलेटर',
      blurb: 'आख़िरी मूल वेतन और नौकरी के सालों से निकालें कि नौकरी छोड़ने पर कितनी ग्रेच्युटी मिलेगी।',
    },
  },
  {
    path: '/nps-calculator',
    toolId: 'retirement',
    title: 'NPS calculator',
    blurb: 'See what an NPS account could be worth at 60, how much you can take out, and the monthly pension.',
    mode: 'nps',
    hi: {
      title: 'NPS कैलकुलेटर',
      blurb: 'देखें कि 60 की उम्र पर NPS में कितना होगा, कितना निकाल सकते हैं और महीने की पेंशन कितनी बनेगी।',
    },
  },

  // --- Developer jobs ---
  {
    path: '/chmod-calculator',
    toolId: 'codes',
    title: 'Chmod calculator',
    blurb: 'Turn file permissions such as 755 into rwxr-xr-x, and back.',
    mode: 'chmod',
    hi: { title: 'chmod कैलकुलेटर', blurb: '755 जैसी फ़ाइल अनुमति को rwxr-xr-x में बदलें, और वापस भी।' },
  },
  {
    path: '/http-status-codes',
    toolId: 'codes',
    title: 'HTTP status codes',
    blurb: 'Look up a code such as 404, 301 or 503, and learn what each group means.',
    mode: 'http',
    hi: {
      title: 'HTTP स्टेटस कोड',
      blurb: '404, 301 या 503 जैसे कोड का नाम देखें, और जानें कि हर समूह का मतलब क्या है।',
    },
  },
  {
    path: '/url-parser',
    toolId: 'codes',
    title: 'URL parser',
    blurb: 'Split a web address into its host, path and query values, decoded and one per line.',
    mode: 'url',
    hi: { title: 'URL पार्सर', blurb: 'वेब पते को होस्ट, पाथ और क्वेरी में बाँटें, हर मान अलग पंक्ति में।' },
  },
  {
    path: '/json-to-typescript',
    toolId: 'codes',
    title: 'JSON to TypeScript',
    blurb: 'Paste JSON and get a TypeScript type for it, nested objects included.',
    mode: 'types',
    hi: {
      title: 'JSON से TypeScript',
      blurb: 'JSON पेस्ट करें और उसका TypeScript टाइप पाएँ, अंदर के ऑब्जेक्ट के साथ।',
    },
  },
  {
    path: '/sql-formatter',
    toolId: 'codeformat',
    title: 'SQL formatter',
    blurb: 'Lay out a messy SQL query so that it can be read, for the common databases.',
    hi: { title: 'SQL फ़ॉर्मैटर', blurb: 'उलझी हुई SQL क्वेरी को पढ़ने लायक बनाएँ, सभी आम डेटाबेस के लिए।' },
  },
  {
    path: '/user-agent-parser',
    toolId: 'reference',
    title: 'User agent parser',
    blurb: 'Read the browser, system and device out of a user agent line, yours or a pasted one.',
    mode: 'ua',
    hi: {
      title: 'यूज़र एजेंट पार्सर',
      blurb: 'यूज़र एजेंट की पंक्ति से ब्राउज़र, सिस्टम और डिवाइस पहचानें, अपनी या पेस्ट की हुई।',
    },
  },
  {
    path: '/jwt-decoder',
    toolId: 'encode',
    title: 'JWT decoder',
    blurb: 'Read the header, payload and dates in a JSON Web Token without sending it anywhere.',
    mode: 'jwt',
    hi: { title: 'JWT डिकोडर', blurb: 'JSON Web Token का हेडर, पेलोड और तारीख़ें पढ़ें, उसे कहीं भेजे बिना।' },
  },
  {
    path: '/unix-timestamp-converter',
    toolId: 'convert',
    title: 'Unix timestamp converter',
    blurb: 'Turn an epoch time into a date in any time zone, or a date into a timestamp.',
    mode: 'time',
    hi: {
      title: 'Unix टाइमस्टैम्प कन्वर्टर',
      blurb: 'Unix समय को किसी भी समय क्षेत्र की तारीख़ में बदलें, या तारीख़ को टाइमस्टैम्प में।',
    },
  },
]

/** A job page's name and sentence in one language. */
export function jobText(language: Language, job: JobPage): { title: string; blurb: string } {
  return language === 'hi' ? job.hi : job
}

const BY_PATH = new Map(JOB_PAGES.map((job) => [job.path, job]))

/** The job page at an address, without its language prefix. Capitals do not matter, as in the router. */
export function jobForPath(pathname: string): JobPage | undefined {
  return BY_PATH.get(pathname.replace(/(?!^)\/+$/, '').toLowerCase())
}

/** The other exact jobs the same tool has a page for. */
export function jobsForTool(toolId: string): JobPage[] {
  return JOB_PAGES.filter((job) => job.toolId === toolId)
}
