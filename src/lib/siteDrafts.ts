import { dateLocale } from './numberStyle'

/**
 * Privacy and terms drafts for somebody else's website. Every sentence comes
 * from an answer: nothing is claimed about a site that its owner has not said.
 * What is still unknown appears in [square brackets] and in `toDo`.
 */
export type DraftLanguage = 'en' | 'hi'

export type Collected =
  'contact' | 'newsletter' | 'accounts' | 'orders' | 'posts' | 'analytics' | 'ads' | 'embeds' | 'logs'

export const COLLECTED: readonly Collected[] = [
  'contact',
  'newsletter',
  'accounts',
  'orders',
  'posts',
  'analytics',
  'ads',
  'embeds',
  'logs',
]

export type Offer = 'information' | 'shop' | 'tool' | 'posts' | 'accounts'

export const OFFERS: readonly Offer[] = ['information', 'shop', 'tool', 'posts', 'accounts']

export type SiteAnswers = {
  name: string
  site: string
  email: string
  country: string
}

export type PrivacyAnswers = SiteAnswers & {
  /** What the site takes in, each with the owner's own words for the details. */
  collects: Partial<Record<Collected, string>>
  /** The owner has said outright that the site collects nothing. */
  nothing: boolean
  cookies: '' | 'none' | 'needed' | 'more'
  shares: '' | 'no' | 'services' | 'sells'
  services: string
  keeps: string
}

export type TermsAnswers = SiteAnswers & {
  offers: Offer[]
  reuse: '' | 'no' | 'personal' | 'credit'
}

/** Two answers that cannot both be true. The draft leaves the doubtful one out. */
export type Conflict = 'shares' | 'cookies'

export type Draft = {
  /** Null until the question the whole draft depends on is answered. */
  text: string | null
  /** The bracketed gaps, in order. */
  toDo: string[]
  conflicts: Conflict[]
}

export const emptySite: SiteAnswers = { name: '', site: '', email: '', country: '' }

export const emptyPrivacy: Omit<PrivacyAnswers, keyof SiteAnswers> = {
  collects: {},
  nothing: false,
  cookies: '',
  shares: '',
  services: '',
  keeps: '',
}

export const emptyTerms: Omit<TermsAnswers, keyof SiteAnswers> = { offers: [], reuse: '' }

/** Another company takes part in these, so "shared with no one" cannot be right. */
const OUTSIDE: readonly Collected[] = ['orders', 'analytics', 'ads', 'embeds', 'logs']

/** What these load may set cookies of its own, whatever the site itself does. */
const OWN_COOKIES: readonly Collected[] = ['analytics', 'ads', 'embeds']

const NOT_SAID: Draft = { text: null, toDo: [], conflicts: [] }

function writer(language: DraftLanguage) {
  const toDo: string[] = []
  const say = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return {
    toDo,
    say,
    /** The owner's words, or a bracketed note about what belongs there. */
    fill: (value: string, en: string, hi: string) => {
      const text = value.trim()
      if (text) return text
      const gap = say(en, hi)
      toDo.push(gap)
      return `[${gap}]`
    },
  }
}

export function draftDate(date: Date, language: DraftLanguage): string {
  return date.toLocaleDateString(dateLocale(language), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

const asSentence = (text: string) => text.replace(/[\s.।]+$/, '')

export function privacyDraft(answers: PrivacyAnswers, language: DraftLanguage, today: Date): Draft {
  const listed = COLLECTED.filter((key) => answers.collects[key] !== undefined)
  if (!listed.length && !answers.nothing) return NOT_SAID
  const { say, fill, toDo } = writer(language)
  const conflicts: Conflict[] = []
  const name = fill(answers.name, 'your name or business', 'आपका या आपके कारोबार का नाम')
  const detail = (key: Collected) => asSentence(answers.collects[key] ?? '')
  const site = answers.site.trim() ? ` (${answers.site.trim()})` : ''
  const out: string[] = [
    say(`Privacy note for ${name}`, `${name} की निजता सूचना`),
    say(`Last updated: ${draftDate(today, language)}`, `आख़िरी बदलाव: ${draftDate(today, language)}`),
    say(
      `This note explains what ${name} does with information about the people who visit this site${site}.`,
      `यह सूचना बताती है कि इस साइट${site} पर आने वाले लोगों की जानकारी के साथ ${name} क्या करता है।`,
    ),
  ]
  const country = answers.country.trim()
  if (country) out.push(say(`${name} is based in ${country}.`, `${name} ${country} में है।`))

  out.push(say('What we collect', 'हम क्या लेते हैं'))
  if (!listed.length) {
    out.push(
      say(
        'We do not collect personal information through this site. It has no forms, accounts, visitor statistics, adverts, server logs or content embedded from other sites.',
        'हम इस साइट से कोई निजी जानकारी नहीं लेते। इस पर कोई फ़ॉर्म, खाता, विज़िटर के आँकड़े, विज्ञापन, सर्वर लॉग या दूसरी साइटों से जोड़ी गई सामग्री नहीं है।',
      ),
    )
  }
  const lines: Record<Collected, () => string> = {
    contact: () => {
      const what = fill(
        detail('contact'),
        'what the form asks for, such as name, email address and message',
        'फ़ॉर्म में क्या पूछा जाता है, जैसे नाम, ईमेल और संदेश',
      )
      return say(
        `Contact form. When you write to us, we receive ${what}. We use it to reply to you.`,
        `संपर्क फ़ॉर्म। जब आप हमें लिखते हैं, हमें यह मिलता है: ${what}। हम इसका इस्तेमाल आपको जवाब देने के लिए करते हैं।`,
      )
    },
    newsletter: () => {
      const stop = fill(
        detail('newsletter'),
        'how to stop it, such as the unsubscribe link in each email',
        'इसे कैसे बंद करें, जैसे हर ईमेल में दिया अनसब्सक्राइब लिंक',
      )
      return say(
        `Newsletter. If you sign up, we keep your email address so we can send it. To stop it: ${stop}.`,
        `न्यूज़लेटर। अगर आप साइन अप करते हैं, तो इसे भेजने के लिए हम आपका ईमेल पता रखते हैं। इसे बंद करने के लिए: ${stop}।`,
      )
    },
    accounts: () => {
      const what = fill(
        detail('accounts'),
        'what you ask for at sign-up, such as name and email address',
        'साइन अप पर क्या पूछते हैं, जैसे नाम और ईमेल पता',
      )
      return say(
        `Accounts. If you create an account, we keep ${what}. We use it to run your account.`,
        `खाते। अगर आप खाता बनाते हैं, तो हम यह रखते हैं: ${what}। हम इसका इस्तेमाल आपका खाता चलाने के लिए करते हैं।`,
      )
    },
    orders: () => {
      const who = fill(
        detail('orders'),
        'who takes the payment, such as your payment company',
        'भुगतान कौन लेता है, जैसे आपकी पेमेंट कंपनी',
      )
      return say(
        `Orders. When you buy something, we receive the details needed to complete your order. Payment is taken by ${who}.`,
        `ऑर्डर। जब आप कुछ ख़रीदते हैं, हमें ऑर्डर पूरा करने के लिए ज़रूरी जानकारी मिलती है। भुगतान यह लेता है: ${who}।`,
      )
    },
    posts: () => {
      const what = fill(
        detail('posts'),
        'what people can post, such as comments, reviews or photos',
        'लोग क्या डाल सकते हैं, जैसे टिप्पणी, समीक्षा या फ़ोटो',
      )
      return say(
        `What you post. We keep what you add to the site (${what}), and other visitors may see it.`,
        `आप जो डालते हैं। आप साइट पर जो जोड़ते हैं (${what}), उसे हम रखते हैं और दूसरे लोग उसे देख सकते हैं।`,
      )
    },
    analytics: () => {
      const who = fill(detail('analytics'), 'the name of the statistics service', 'आँकड़ों की सेवा का नाम')
      return say(
        `Visitor statistics. We use ${who} to see how the site is used. It may record your IP address, your browser and the pages you open.`,
        `विज़िटर के आँकड़े। साइट कैसे इस्तेमाल होती है यह देखने के लिए हम ${who} का इस्तेमाल करते हैं। यह आपका IP पता, ब्राउज़र और खोले गए पेज दर्ज कर सकता है।`,
      )
    },
    ads: () => {
      const who = fill(detail('ads'), 'the name of the advertising service', 'विज्ञापन सेवा का नाम')
      return say(
        `Adverts. We show adverts through ${who}, which may use cookies or similar tools to choose and count them.`,
        `विज्ञापन। हम ${who} के ज़रिए विज्ञापन दिखाते हैं, जो उन्हें चुनने और गिनने के लिए कुकी या ऐसे ही तरीक़े इस्तेमाल कर सकता है।`,
      )
    },
    embeds: () => {
      const what = fill(
        detail('embeds'),
        'what is embedded and from where, such as videos or maps',
        'क्या और कहाँ से जोड़ा गया है, जैसे वीडियो या नक़्शे',
      )
      return say(
        `Content from other sites. Some pages include ${what}. Those sites may collect information about you when the page opens.`,
        `दूसरी साइटों की सामग्री। कुछ पेजों पर यह है: ${what}। पेज खुलने पर वे साइटें आपकी जानकारी ले सकती हैं।`,
      )
    },
    logs: () => {
      const who = fill(detail('logs'), 'the name of your hosting company', 'आपकी होस्टिंग कंपनी का नाम')
      return say(
        `Server logs. Our hosting company (${who}) records visits to the site, which can include your IP address, your browser and the time.`,
        `सर्वर लॉग। हमारी होस्टिंग कंपनी (${who}) साइट पर आने वालों का रिकॉर्ड रखती है, जिसमें आपका IP पता, ब्राउज़र और समय हो सकता है।`,
      )
    },
  }
  for (const key of listed) out.push(lines[key]())

  out.push(say('Cookies', 'कुकी'))
  const others = listed.some((key) => OWN_COOKIES.includes(key))
    ? say(
        ' The services from other companies named above may set their own.',
        ' ऊपर बताई गई दूसरी कंपनियों की सेवाएँ अपनी कुकी रख सकती हैं।',
      )
    : ''
  const saysMore = answers.cookies === 'more'
  // "Cookies for statistics or adverts" makes no sense in a note that mentions neither.
  if (saysMore && !listed.includes('analytics') && !listed.includes('ads')) conflicts.push('cookies')
  if (answers.cookies === 'none') {
    out.push(
      (others
        ? say('This site does not set cookies of its own.', 'यह साइट अपनी कोई कुकी नहीं रखती।')
        : say('This site does not set cookies.', 'यह साइट कुकी नहीं रखती।')) + others,
    )
  } else if (answers.cookies === 'needed') {
    out.push(
      say(
        'This site sets only the cookies it needs to work.',
        'यह साइट सिर्फ़ वही कुकी रखती है जो इसके चलने के लिए ज़रूरी हैं।',
      ) + others,
    )
  } else if (saysMore && !conflicts.length) {
    out.push(
      say(
        'This site sets the cookies it needs to work, and others for statistics or adverts.',
        'यह साइट चलने के लिए ज़रूरी कुकी रखती है, और आँकड़ों या विज्ञापनों के लिए दूसरी कुकी भी।',
      ),
    )
  } else out.push(fill('', 'whether the site sets cookies, and what for', 'साइट कुकी रखती है या नहीं, और किसलिए'))

  const sharedAnyway = answers.shares === 'no' && listed.some((key) => OUTSIDE.includes(key))
  if (sharedAnyway) conflicts.push('shares')
  if (listed.length) {
    out.push(say('Who else receives it', 'यह और किसे मिलती है'))
    if (answers.shares === 'no' && !sharedAnyway) {
      out.push(say('We do not pass your information to anyone else.', 'हम आपकी जानकारी किसी और को नहीं देते।'))
    } else if (answers.shares === 'services') {
      const who = fill(asSentence(answers.services), 'the names of those companies', 'उन कंपनियों के नाम')
      out.push(
        say(
          `We share it with companies that help us run the site: ${who}.`,
          `हम इसे साइट चलाने में मदद करने वाली कंपनियों को देते हैं: ${who}।`,
        ),
      )
    } else if (answers.shares === 'sells') {
      const who = fill(
        asSentence(answers.services),
        'who buys or receives it, and how to opt out',
        'इसे कौन ख़रीदता या पाता है, और मना कैसे करें',
      )
      out.push(
        say(
          `We sell or trade some of this information: ${who}.`,
          `हम इसमें से कुछ जानकारी बेचते या बदले में देते हैं: ${who}।`,
        ),
      )
    } else out.push(fill('', 'who else receives this information', 'यह जानकारी और किसे मिलती है'))

    out.push(say('How long we keep it', 'हम इसे कब तक रखते हैं'))
    const keeps = fill(
      asSentence(answers.keeps),
      'how long you keep each kind of information',
      'हर तरह की जानकारी कब तक रखते हैं',
    )
    out.push(`${keeps}${say('.', '।')}`)
  }

  const email = fill(answers.email, 'your contact address', 'आपका संपर्क पता')
  out.push(say('Your questions and requests', 'आपके सवाल और अनुरोध'))
  out.push(
    listed.length
      ? say(
          `To see, correct or delete information we hold about you, or to ask about this note, write to ${email}.`,
          `हमारे पास मौजूद अपनी जानकारी देखने, सुधारने या मिटवाने के लिए, या इस सूचना के बारे में पूछने के लिए, यहाँ लिखें: ${email}।`,
        )
      : say(
          `If you have a question about this note, write to ${email}.`,
          `इस सूचना के बारे में सवाल हो तो यहाँ लिखें: ${email}।`,
        ),
  )
  return { text: out.join('\n\n'), toDo, conflicts }
}

export function termsDraft(answers: TermsAnswers, language: DraftLanguage, today: Date): Draft {
  if (!answers.offers.length) return NOT_SAID
  const { say, fill, toDo } = writer(language)
  const name = fill(answers.name, 'your name or business', 'आपका या आपके कारोबार का नाम')
  const site = answers.site.trim() ? ` (${answers.site.trim()})` : ''
  const out: string[] = [
    say(`Terms of use for ${name}`, `${name} के उपयोग की शर्तें`),
    say(`Last updated: ${draftDate(today, language)}`, `आख़िरी बदलाव: ${draftDate(today, language)}`),
    say(
      `These terms cover your use of this site${site}, which is run by ${name}. If you do not agree with them, please do not use the site.`,
      `ये शर्तें इस साइट${site} के उपयोग पर लागू हैं, जिसे ${name} चलाता है। अगर आप इनसे सहमत नहीं हैं, तो कृपया साइट का उपयोग न करें।`,
    ),
  ]
  const lines: Record<Offer, () => string> = {
    information: () =>
      say(
        'Information. The pages here are for general information. They are not advice about your own situation.',
        'जानकारी। यहाँ के पेज आम जानकारी के लिए हैं। ये आपकी अपनी स्थिति के लिए सलाह नहीं हैं।',
      ),
    shop: () => {
      const rules = fill(
        '',
        'your prices, delivery, cancellation and refund rules, or a link to them',
        'आपकी क़ीमत, डिलीवरी, रद्द करने और रिफ़ंड के नियम, या उनका लिंक',
      )
      return say(`Buying from us. ${rules}`, `हमसे ख़रीदना। ${rules}`)
    },
    tool: () =>
      say(
        'Tools. The tools on this site are provided as they are. Check any result that matters before you rely on it.',
        'टूल। इस साइट के टूल जैसे हैं वैसे ही दिए गए हैं। जो नतीजा ज़रूरी हो, उस पर भरोसा करने से पहले उसे जाँच लें।',
      ),
    posts: () => {
      const rights = fill(
        '',
        'who owns what visitors post, and how you may use it',
        'लोग जो डालते हैं वह किसका है, और आप उसका कैसे इस्तेमाल कर सकते हैं',
      )
      return say(
        `What you post. Post only what you have the right to share, and nothing unlawful or abusive. We may remove posts that break these terms. ${rights}`,
        `आप जो डालते हैं। वही डालें जिसे बाँटने का आपको हक़ है, और कुछ भी ग़ैरक़ानूनी या अपमानजनक नहीं। इन शर्तों को तोड़ने वाली पोस्ट हम हटा सकते हैं। ${rights}`,
      )
    },
    accounts: () => {
      const closing = fill(
        '',
        'when you may close an account, and how a visitor can close theirs',
        'आप खाता कब बंद कर सकते हैं, और कोई अपना खाता कैसे बंद करे',
      )
      return say(
        `Accounts. Keep your password to yourself, and tell us if someone else uses your account. ${closing}`,
        `खाते। अपना पासवर्ड किसी को न दें, और कोई और आपका खाता इस्तेमाल करे तो हमें बताएँ। ${closing}`,
      )
    },
  }
  for (const key of OFFERS.filter((offer) => answers.offers.includes(offer))) out.push(lines[key]())

  const reuse: Record<Exclude<TermsAnswers['reuse'], ''>, string> = {
    no: say(
      'Our content. Please ask before you copy text or images from this site.',
      'हमारी सामग्री। इस साइट से टेक्स्ट या तस्वीरें कॉपी करने से पहले कृपया पूछें।',
    ),
    personal: say(
      'Our content. You may copy text and images from this site for your own personal use. Ask before you publish them anywhere else.',
      'हमारी सामग्री। आप इस साइट के टेक्स्ट और तस्वीरें अपने निजी इस्तेमाल के लिए कॉपी कर सकते हैं। कहीं और छापने से पहले पूछें।',
    ),
    credit: say(
      `Our content. You may reuse text and images from this site if you credit ${name}.`,
      `हमारी सामग्री। ${name} का नाम देकर आप इस साइट के टेक्स्ट और तस्वीरें इस्तेमाल कर सकते हैं।`,
    ),
  }
  out.push(
    answers.reuse
      ? reuse[answers.reuse]
      : say('Our content. ', 'हमारी सामग्री। ') +
          fill('', 'what visitors may copy from the site', 'लोग साइट से क्या कॉपी कर सकते हैं'),
  )
  const country = fill(answers.country, 'the country or state whose law applies', 'जिस देश या राज्य का क़ानून लागू है')
  out.push(
    say(
      `Law. These terms follow the law of ${country}.`,
      `क़ानून। ये शर्तें इस जगह के क़ानून के अनुसार हैं: ${country}।`,
    ),
  )
  const email = fill(answers.email, 'your contact address', 'आपका संपर्क पता')
  out.push(say(`Questions about these terms: ${email}`, `इन शर्तों के बारे में सवाल: ${email}`))
  return { text: out.join('\n\n'), toDo, conflicts: [] }
}
