/**
 * What the Roadmap page lists. docs/ROADMAP.md holds the rules behind it.
 *
 * When something here is built, move it to src/content/changes.ts. Lines may
 * link a tool with [[id]] (see RichText).
 */
import type { Copy } from '../lib/outsideConnections'

export type Idea = { title: Copy; text: Copy }

export type RoadmapGroup = { id: 'next' | 'later' | 'never'; title: Copy; intro: Copy; ideas: Idea[] }

export const ROADMAP_UPDATED = '2026-12-30'

export const ROADMAP: RoadmapGroup[] = [
  {
    id: 'next',
    title: { en: 'Next', hi: 'सबसे पहले' },
    intro: {
      en: 'What we want to work on first. Mostly making the tools you already use better.',
      hi: 'जिन पर हम पहले काम करना चाहते हैं। ज़्यादातर उन टूल को बेहतर बनाना जो आप पहले से इस्तेमाल करते हैं।',
    },
    ideas: [
      {
        title: { en: 'Smaller PDFs that keep their text', hi: 'छोटी PDF, जिसमें टेक्स्ट बना रहे' },
        text: {
          en: '[[shrink]] turns pages into pictures. It should shrink only the pictures inside, so words can still be searched and copied.',
          hi: '[[shrink]] पेजों को तस्वीर बना देता है। उसे सिर्फ़ अंदर की तस्वीरें छोटी करनी चाहिए, ताकि शब्द खोजे और कॉपी किए जा सकें।',
        },
      },
      {
        title: { en: 'More passport and exam photo sizes', hi: 'पासपोर्ट और परीक्षा फ़ोटो के और आकार' },
        text: {
          en: '[[passport]] makes one size, 2 × 2 inches. It should offer 35 × 45 mm and other sizes, and let you move the face into place.',
          hi: '[[passport]] एक ही आकार बनाता है, 2 × 2 इंच। उसमें 35 × 45 मिमी और दूसरे आकार होने चाहिए, और चेहरे को सही जगह रखने की सुविधा भी।',
        },
      },
      {
        title: { en: 'More of BitKit in Hindi', hi: 'BitKit का और हिस्सा हिंदी में' },
        text: {
          en: 'Menus, names and many tools are in Hindi. Some tools still have English buttons. After that, more languages.',
          hi: 'मेन्यू, नाम और कई टूल हिंदी में हैं। कुछ टूल के बटन अब भी अंग्रेज़ी में हैं। उसके बाद और भाषाएँ।',
        },
      },
      {
        title: { en: 'Chess, Ludo and other board games', hi: 'शतरंज, लूडो और दूसरे बोर्ड गेम' },
        text: {
          en: 'The games people ask for most and cannot find here, for two players on one device or against the computer.',
          hi: 'वे गेम जिन्हें लोग सबसे ज़्यादा ढूँढते हैं और यहाँ नहीं पाते, एक डिवाइस पर दो लोगों के लिए या कंप्यूटर के ख़िलाफ़।',
        },
      },
    ],
  },
  {
    id: 'later',
    title: { en: 'Later', hi: 'बाद में' },
    intro: {
      en: 'Good ideas that need more time, or a decision first. Your votes help most here.',
      hi: 'अच्छे विचार जिनमें ज़्यादा समय लगेगा, या पहले फ़ैसला करना है। यहाँ आपके वोट सबसे ज़्यादा काम आते हैं।',
    },
    ideas: [
      {
        title: { en: 'The extension in browser stores', hi: 'ब्राउज़र स्टोर में एक्सटेंशन' },
        text: {
          en: '“Send to BitKit” opens a picture from any web page here. Today you have to install it by hand.',
          hi: '“Send to BitKit” किसी भी वेब पेज की तस्वीर यहाँ खोलता है। अभी उसे खुद इंस्टॉल करना पड़ता है।',
        },
      },
      {
        title: { en: 'BitKit in the app stores', hi: 'ऐप स्टोर में BitKit' },
        text: {
          en: 'You can already add BitKit to your home screen from the browser. A store page would make it easier to find.',
          hi: 'आप ब्राउज़र से BitKit को अभी भी होम स्क्रीन पर जोड़ सकते हैं। स्टोर में होने से उसे ढूँढना आसान होगा।',
        },
      },
    ],
  },
  {
    id: 'never',
    title: { en: 'What we will not add', hi: 'जो हम नहीं जोड़ेंगे' },
    intro: {
      en: 'Some things would make BitKit something else.',
      hi: 'कुछ चीज़ें BitKit को कुछ और ही बना देंगी।',
    },
    ideas: [
      {
        title: { en: 'Accounts, ads and trackers', hi: 'अकाउंट, विज्ञापन और ट्रैकर' },
        text: {
          en: 'No sign-up, no advertising and no counting of what you do.',
          hi: 'न साइन-अप, न विज्ञापन, और न यह गिनना कि आप क्या करते हैं।',
        },
      },
      {
        title: { en: 'Tools that need your files on a server', hi: 'ऐसे टूल जिन्हें आपकी फ़ाइलें सर्वर पर चाहिए' },
        text: {
          en: 'If a job cannot be done in the browser, we would rather not offer it.',
          hi: 'जो काम ब्राउज़र में नहीं हो सकता, उसे न देना ही बेहतर है।',
        },
      },
      {
        title: { en: 'Breaking passwords or removing AI marks', hi: 'पासवर्ड तोड़ना या AI के निशान हटाना' },
        text: {
          en: '[[pdflock]] removes a password only if you know it. BitKit does not remove marks that show a picture was made by AI, or promise to fool AI detectors.',
          hi: '[[pdflock]] पासवर्ड तभी हटाता है जब वह आपको पता हो। BitKit वे निशान नहीं हटाता जो बताते हैं कि तस्वीर AI ने बनाई, और AI पहचानने वाले टूल को चकमा देने का वादा नहीं करता।',
        },
      },
      {
        title: { en: 'A new tool for every small option', hi: 'हर छोटे विकल्प के लिए नया टूल' },
        text: {
          en: 'When an idea fits inside a tool we already have, it goes there. A shorter list is easier to use.',
          hi: 'जो विचार किसी मौजूदा टूल में समा सकता है, वह वहीं जाता है। छोटी सूची इस्तेमाल करना आसान है।',
        },
      },
    ],
  },
]
