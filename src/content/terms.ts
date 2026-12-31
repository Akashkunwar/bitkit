/** The words of the Terms page. Tools link to a section by its id, such as /terms#money. */
import type { Copy } from '../lib/outsideConnections'
import { SOURCE_URL } from './site'

/** Change this whenever the wording below changes. */
export const TERMS_UPDATED = '2026-12-23'

export type TermsSection = { id: string; title: Copy; body: Copy[]; list?: Copy[] }

export const TERMS_SECTIONS: TermsSection[] = [
  {
    id: 'what',
    title: { en: 'What BitKit is', hi: 'BitKit क्या है' },
    body: [
      {
        en: 'BitKit is a free website of small tools and games that run in your browser. You do not need an account. By using it, you accept these terms. If you do not accept them, please do not use the site.',
        hi: 'BitKit छोटे टूल और गेम की मुफ़्त वेबसाइट है, जो आपके ब्राउज़र में चलती है। अकाउंट की ज़रूरत नहीं है। इसे इस्तेमाल करने का मतलब है कि आप इन शर्तों को मानते हैं। न मानते हों तो कृपया साइट इस्तेमाल न करें।',
      },
      {
        en: `The code is open source under the [MIT licence](${SOURCE_URL}/blob/main/LICENSE). Anyone may copy, change and host it. These terms are about using this site, not about copies run by other people.`,
        hi: `कोड [MIT लाइसेंस](${SOURCE_URL}/blob/main/LICENSE) के तहत ओपन सोर्स है। कोई भी इसे कॉपी कर सकता है, बदल सकता है और चला सकता है। ये शर्तें इस साइट के इस्तेमाल की हैं, दूसरों की चलाई कॉपियों की नहीं।`,
      },
    ],
  },
  {
    id: 'yours',
    title: { en: 'Your files stay yours', hi: 'आपकी फ़ाइलें आपकी ही हैं' },
    body: [
      {
        en: 'We do not receive the files you open, so we claim no rights over them or over what you make. You are responsible for having the right to use the files, pictures, names and text you work with.',
        hi: 'आप जो फ़ाइलें खोलते हैं वे हम तक नहीं आतीं, इसलिए उन पर या आपके बनाए काम पर हमारा कोई हक़ नहीं है। जिन फ़ाइलों, तस्वीरों, नामों और टेक्स्ट पर आप काम करते हैं, उन्हें इस्तेमाल करने का हक़ होना आपकी ज़िम्मेदारी है।',
      },
      {
        en: 'Notes, settings and saved items are kept in your browser. The browser can clear them, and we have no copy to give back. Keep your own backup of anything you need: [[settings]] can save your notes and settings as one file.',
        hi: 'नोट, सेटिंग और सेव की हुई चीज़ें आपके ब्राउज़र में रहती हैं। ब्राउज़र उन्हें मिटा सकता है, और लौटाने के लिए हमारे पास कोई कॉपी नहीं होती। ज़रूरी चीज़ों का अपना बैकअप रखें: [[settings]] से आपके नोट और सेटिंग एक फ़ाइल में सेव हो जाते हैं।',
      },
    ],
  },
  {
    id: 'estimates',
    title: { en: 'Results are estimates, not advice', hi: 'नतीजे अनुमान हैं, सलाह नहीं' },
    body: [
      {
        en: 'We try to get every sum and conversion right, but mistakes happen, and rules differ from place to place and change. Check anything important with the original source or with someone qualified before you act on it.',
        hi: 'हम हर हिसाब और बदलाव सही रखने की कोशिश करते हैं, पर गलती हो सकती है, और नियम हर जगह अलग होते हैं और बदलते रहते हैं। किसी भी ज़रूरी बात पर अमल करने से पहले उसे मूल स्रोत या किसी जानकार से जाँच लें।',
      },
    ],
  },
  {
    id: 'money',
    title: { en: 'Money and tax', hi: 'पैसा और टैक्स' },
    body: [
      {
        en: 'Loan, investment, tax, GST, salary and business results use the numbers and rates on the screen. Your bank, employer or tax office may work them out differently. BitKit does not give financial, investment or tax advice.',
        hi: 'लोन, निवेश, टैक्स, GST, सैलरी और कारोबार के नतीजे स्क्रीन पर दिख रहे अंकों और दरों से निकलते हैं। आपका बैंक, कंपनी या टैक्स विभाग अलग तरीके से हिसाब कर सकता है। BitKit वित्तीय, निवेश या टैक्स की सलाह नहीं देता।',
      },
    ],
  },
  {
    id: 'health',
    title: { en: 'Health', hi: 'सेहत' },
    body: [
      {
        en: 'Health results come from general formulas. They do not know your body, your medicines or your history, and they are not a diagnosis or medical advice. Talk to a doctor before you change what you eat, how you train or what you take.',
        hi: 'सेहत के नतीजे आम फ़ॉर्मूलों से आते हैं। उन्हें आपके शरीर, दवाओं या पुरानी बीमारियों का पता नहीं है, और वे न जाँच हैं न डॉक्टरी सलाह। खाना, कसरत या दवा बदलने से पहले डॉक्टर से बात करें।',
      },
      {
        en: '**Never use the blood alcohol estimate to decide whether to drive.** It can be wrong by a lot. If you have been drinking, do not drive. Do not use the period calculator as birth control.',
        hi: '**गाड़ी चलानी है या नहीं, यह खून में अल्कोहल के अनुमान से कभी तय न करें।** यह बहुत गलत हो सकता है। शराब पी है तो गाड़ी न चलाएँ। पीरियड कैलकुलेटर को गर्भनिरोध के लिए इस्तेमाल न करें।',
      },
    ],
  },
  {
    id: 'documents',
    title: { en: 'Letters, agreements and invoices', hi: 'पत्र, समझौते और इनवॉइस' },
    body: [
      {
        en: 'Templates are a starting point. They are not legal advice, and they may not have what the law where you live asks for. Have someone who knows that law read an agreement, a policy or a tax invoice before you sign or send it.',
        hi: 'टेम्पलेट बस एक शुरुआत हैं। ये क़ानूनी सलाह नहीं हैं, और हो सकता है इनमें वह सब न हो जो आपके यहाँ का क़ानून माँगता है। समझौता, नीति या टैक्स इनवॉइस पर दस्तख़त करने या भेजने से पहले उसे क़ानून जानने वाले किसी व्यक्ति को दिखा लें।',
      },
    ],
  },
  {
    id: 'fair',
    title: { en: 'Fair use', hi: 'सही इस्तेमाल' },
    body: [{ en: 'Please do not use BitKit to:', hi: 'कृपया BitKit का इस्तेमाल इन कामों के लिए न करें:' }],
    list: [
      { en: 'break the law where you live', hi: 'अपने यहाँ का क़ानून तोड़ना' },
      {
        en: 'open, change or unlock a file you have no right to open',
        hi: 'ऐसी फ़ाइल खोलना, बदलना या उसका लॉक हटाना जिसे खोलने का आपको हक़ नहीं',
      },
      {
        en: 'forge a document or signature, or pretend to be someone else',
        hi: 'नकली दस्तावेज़ या दस्तख़त बनाना, या कोई और होने का दिखावा करना',
      },
      {
        en: 'attack the site, or try to stop other people using it',
        hi: 'साइट पर हमला करना, या दूसरों को इसे इस्तेमाल करने से रोकना',
      },
    ],
  },
  {
    id: 'others',
    title: { en: 'Other companies', hi: 'दूसरी कंपनियाँ' },
    body: [
      {
        en: 'A few tools connect to other companies, and links lead to other sites. Those companies have their own terms and privacy rules. The [privacy page](/privacy#outside-connections) lists them.',
        hi: 'कुछ टूल दूसरी कंपनियों से जुड़ते हैं, और लिंक दूसरी साइटों पर ले जाते हैं। उन कंपनियों की अपनी शर्तें और निजता के नियम हैं। [निजता पेज](/privacy#outside-connections) पर उनकी सूची है।',
      },
      {
        en: 'Product and company names on this site belong to their owners. Using a name here does not mean that its owner has approved BitKit.',
        hi: 'इस साइट पर लिखे प्रोडक्ट और कंपनियों के नाम उनके मालिकों के हैं। यहाँ नाम आने का यह मतलब नहीं कि उसके मालिक ने BitKit को मंज़ूरी दी है।',
      },
    ],
  },
  {
    id: 'liability',
    title: { en: 'No guarantee', hi: 'कोई गारंटी नहीं' },
    body: [
      {
        en: 'BitKit is free and comes as it is. We do not promise that it will always be available, free of mistakes or right for a certain purpose. Keep your original files until you have checked the result.',
        hi: 'BitKit मुफ़्त है और जैसा है वैसा ही मिलता है। हम वादा नहीं करते कि यह हमेशा चलेगा, इसमें गलती नहीं होगी या यह किसी ख़ास काम के लिए सही होगा। नतीजा जाँच लेने तक अपनी असली फ़ाइलें संभालकर रखें।',
      },
      {
        en: 'As far as the law allows, the people who make BitKit are not liable for loss or damage that comes from using it, or from not being able to use it. Nothing here takes away rights that the law gives you and that cannot be given up.',
        hi: 'जहाँ तक क़ानून इजाज़त देता है, BitKit बनाने वाले इसके इस्तेमाल से, या इस्तेमाल न कर पाने से हुए नुकसान के ज़िम्मेदार नहीं हैं। क़ानून के दिए जो हक़ छोड़े नहीं जा सकते, यहाँ लिखी कोई बात उन्हें कम नहीं करती।',
      },
    ],
  },
  {
    id: 'changes',
    title: { en: 'Changes', hi: 'बदलाव' },
    body: [
      {
        en: `When these terms change, the date at the top changes too. Every earlier version can be read in the [source code](${SOURCE_URL}) history.`,
        hi: `शर्तें बदलने पर ऊपर की तारीख़ भी बदलती है। हर पुराना रूप [सोर्स कोड](${SOURCE_URL}) के इतिहास में पढ़ा जा सकता है।`,
      },
    ],
  },
]
