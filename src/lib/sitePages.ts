import { CATEGORIES, CATEGORY_META } from '../catalog/categories'

/**
 * Pages that are not tools but should be found by search engines.
 *
 * Add an entry when you add a page to App.tsx. The sitemap, the page title and
 * the static copy written at build time all read this list; the static copy
 * takes its body from PAGE_BODIES in src/prerender/render.tsx.
 */
export type SitePage = {
  path: string
  title: string
  description: string
  hi: { title: string; description: string }
}

export const SITE_PAGES: SitePage[] = [
  {
    path: '/privacy',
    title: 'Privacy: your files are never uploaded',
    description:
      'How BitKit handles your files, notes and camera: what stays in your browser, what is downloaded when you use certain tools, and what it cannot do.',
    hi: {
      title: 'निजता: आपकी फ़ाइलें कभी अपलोड नहीं होतीं',
      description:
        'BitKit आपकी फ़ाइलों, नोट्स और कैमरे के साथ क्या करता है: ब्राउज़र में क्या रहता है, कुछ उपकरण क्या डाउनलोड करते हैं, और क्या संभव नहीं है।',
    },
  },
  {
    path: '/about',
    title: 'About BitKit: free, open source browser tools',
    description:
      'Who makes BitKit, why it exists, where to read its source code and how to report a problem or suggest a tool.',
    hi: {
      title: 'BitKit के बारे में: मुफ़्त, ओपन सोर्स टूल',
      description:
        'BitKit कौन बनाता है, यह क्यों बना, इसका सोर्स कोड कहाँ पढ़ें, और गड़बड़ी कैसे बताएँ या नया टूल कैसे सुझाएँ।',
    },
  },
  {
    path: '/terms',
    title: 'Terms of use',
    description:
      'The terms for using BitKit: it is free, your files stay yours, results are estimates, and what to check before you rely on them.',
    hi: {
      title: 'इस्तेमाल की शर्तें',
      description:
        'BitKit इस्तेमाल करने की शर्तें: यह मुफ़्त है, आपकी फ़ाइलें आपकी हैं, नतीजे अनुमान हैं, और भरोसा करने से पहले क्या जाँचें।',
    },
  },
  {
    path: '/licences',
    title: 'Open source licences',
    description: 'The licences of the free software, fonts and models BitKit is built with, and who made each of them.',
    hi: {
      title: 'ओपन सोर्स लाइसेंस',
      description: 'BitKit जिन मुफ़्त सॉफ़्टवेयर, फ़ॉन्ट और मॉडल से बना है, उनके लाइसेंस और बनाने वालों के नाम।',
    },
  },
  {
    path: '/whats-new',
    title: 'What’s new in BitKit',
    description: 'A dated list of new tools and changes in BitKit, with the newest first.',
    hi: {
      title: 'BitKit में नया क्या है',
      description: 'BitKit के नए टूल और बदलावों की तारीख़ वाली सूची, सबसे नए पहले।',
    },
  },
  {
    path: '/embed',
    title: 'Free calculators for your website',
    description:
      'Put a loan, BMI, percentage, age or unit calculator on your own web page with a few lines of code. Free, without an account or trackers.',
    hi: {
      title: 'आपकी वेबसाइट के लिए मुफ़्त कैलकुलेटर',
      description:
        'थोड़े से कोड से लोन, BMI, प्रतिशत, उम्र या इकाई का कैलकुलेटर अपने वेब पेज पर लगाएँ। मुफ़्त, बिना अकाउंट और बिना ट्रैकर।',
    },
  },
  {
    path: '/roadmap',
    title: 'Roadmap: what comes next',
    description:
      'What BitKit plans to do next, what comes later, what it will not add, and how to vote for the ideas you want.',
    hi: {
      title: 'आगे की योजना: अब क्या आएगा',
      description: 'BitKit में आगे क्या आएगा, क्या बाद में, क्या कभी नहीं, और अपने पसंद के विचार के लिए वोट कैसे दें।',
    },
  },
  {
    path: '/guides',
    title: 'Guides for photos, PDFs and private files',
    description:
      'Short, plain guides for common jobs: photos for online forms, joining and shrinking PDFs, signing, passwords and hiding private details.',
    hi: {
      title: 'फ़ोटो, PDF और निजी फ़ाइलों के लिए गाइड',
      description:
        'आम कामों के लिए छोटी, आसान गाइड: फ़ॉर्म की फ़ोटो, PDF जोड़ना और छोटा करना, हस्ताक्षर, पासवर्ड और निजी जानकारी छिपाना।',
    },
  },
  {
    path: '/guides/shrink-photo-for-online-form',
    title: 'How to shrink a photo for an online form',
    description:
      'Get a photo down to the exact pixels and KB an exam, job or visa form asks for, without a blurry result.',
    hi: {
      title: 'ऑनलाइन फ़ॉर्म के लिए फ़ोटो छोटी कैसे करें',
      description:
        'परीक्षा, नौकरी या वीज़ा का फ़ॉर्म जितने पिक्सेल और KB माँगे, फ़ोटो को ठीक उतना करें, बिना धुंधली किए।',
    },
  },
  {
    path: '/guides/merge-pdfs-without-uploading',
    title: 'How to merge PDFs without uploading them',
    description:
      'Join several PDFs into one inside your browser, in the order you want, with nothing sent to a server.',
    hi: {
      title: 'बिना अपलोड किए PDF कैसे जोड़ें',
      description: 'कई PDF को अपने ब्राउज़र में ही, अपने क्रम में, एक फ़ाइल बनाएँ। कुछ भी सर्वर पर नहीं जाता।',
    },
  },
  {
    path: '/guides/make-pdf-small-enough-to-send',
    title: 'How to make a PDF small enough to send',
    description: 'Bring a large scan under an email or upload limit, and know what you give up when you do.',
    hi: {
      title: 'PDF को भेजने लायक छोटा कैसे करें',
      description: 'बड़े स्कैन को ईमेल या अपलोड की सीमा में लाएँ, और जानें कि बदले में क्या छूटता है।',
    },
  },
  {
    path: '/guides/sign-a-pdf-without-printing',
    title: 'How to sign a PDF without printing it',
    description: 'Draw your signature with a finger or a mouse, place it on the page and save a signed copy.',
    hi: {
      title: 'बिना छापे PDF पर हस्ताक्षर कैसे करें',
      description: 'उंगली या माउस से हस्ताक्षर बनाएँ, पेज पर रखें और हस्ताक्षर वाली कॉपी सेव करें।',
    },
  },
  {
    path: '/guides/remove-location-from-photos',
    title: 'How to remove the location from a photo',
    description: 'See the place, time and phone model hidden in a photo, and make a clean copy before you share it.',
    hi: {
      title: 'फ़ोटो से लोकेशन कैसे हटाएँ',
      description: 'फ़ोटो में छिपी जगह, समय और फ़ोन की जानकारी देखें, और शेयर करने से पहले साफ़ कॉपी बनाएँ।',
    },
  },
  {
    path: '/guides/hide-private-details-before-sharing',
    title: 'How to hide private details in a screenshot or PDF',
    description: 'Cover names, numbers and faces so that nobody can uncover them again, in pictures and in PDFs.',
    hi: {
      title: 'स्क्रीनशॉट या PDF में निजी जानकारी कैसे छिपाएँ',
      description: 'तस्वीर और PDF में नाम, नंबर और चेहरे ऐसे ढकें कि कोई उन्हें फिर से न देख पाए।',
    },
  },
  {
    path: '/guides/print-passport-photos-at-home',
    title: 'How to print passport photos at home',
    description: 'Take a good photo with a phone, turn it into a full sheet and print it at the right size.',
    hi: {
      title: 'घर पर पासपोर्ट फ़ोटो कैसे छापें',
      description: 'फ़ोन से अच्छी फ़ोटो लें, उसकी पूरी शीट बनाएँ और सही आकार में छापें।',
    },
  },
  {
    path: '/guides/turn-phone-photos-of-paper-into-pdf',
    title: 'How to turn photos of paper into one PDF',
    description: 'Use your phone in place of a scanner: take clear photos, put them in order and save one PDF.',
    hi: {
      title: 'काग़ज़ की फ़ोटो से एक PDF कैसे बनाएँ',
      description: 'स्कैनर की जगह फ़ोन इस्तेमाल करें: साफ़ फ़ोटो लें, क्रम में लगाएँ और एक PDF सेव करें।',
    },
  },
  {
    path: '/guides/put-a-password-on-a-pdf',
    title: 'How to put a password on a PDF',
    description: 'Lock a PDF with a strong password, send the password safely, and take it off again when you know it.',
    hi: {
      title: 'PDF पर पासवर्ड कैसे लगाएँ',
      description: 'PDF को मज़बूत पासवर्ड से बंद करें, पासवर्ड सुरक्षित तरीके से भेजें, और पता हो तो हटाएँ भी।',
    },
  },
  {
    path: '/guides/get-editable-text-out-of-a-pdf',
    title: 'How to get editable text out of a PDF',
    description: 'Find out if your PDF holds real text or a scan, then turn either one into words you can edit.',
    hi: {
      title: 'PDF से बदलने लायक टेक्स्ट कैसे निकालें',
      description: 'पता करें कि PDF में असली टेक्स्ट है या स्कैन, फिर दोनों में से शब्द निकालें जिन्हें बदला जा सके।',
    },
  },
  // One page per category. Their words live with the categories in src/catalog/categories.ts.
  ...CATEGORIES.map((category): SitePage => {
    const { path, page } = CATEGORY_META[category]
    return { path, title: page.title, description: page.description, hi: page.hi }
  }),
]

/** The guides, in the order /guides lists them. Their text is in src/content/guides. */
export const GUIDE_PAGES = SITE_PAGES.filter((page) => page.path.startsWith('/guides/'))
