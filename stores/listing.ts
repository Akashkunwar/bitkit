/**
 * The words on the store pages, in both languages. src/test/stores.test.ts
 * holds them to the lengths the stores allow, and `npm run stores` writes them
 * out as text files to paste.
 */
export type Listing = {
  title: string
  short: string
  full: string
  /** Large words on the picture at the top of the Play page. */
  banner: string
  /** One line above each picture, by the name of the file in public/screenshots. */
  captions: Record<'phone-home' | 'phone-photo' | 'phone-pdf' | 'computer-home' | 'computer-pdf', string>
}

/** Google Play's limits. Microsoft allows more for each. */
export const LIMITS = { title: 30, short: 80, full: 4000 }

export const LISTINGS: Record<'en' | 'hi', Listing> = {
  en: {
    title: 'BitKit: private file tools',
    short: 'Tools for PDFs, photos and numbers. Your files never leave your device.',
    full: `BitKit is a free set of small tools and games. You open a file, change it and save the result. It is never uploaded, because there is no server to upload it to.

PDF
- Join, split, sign, lock and fill in forms
- Make a PDF from photos, and pictures from a PDF
- Ask others to sign, with a record page at the end

Photos
- Resize to an exact size in KB for forms and exams
- Make a passport photo, crop, and remove the background
- Hide private parts and take out the location

Every day
- Loan, SIP, tax, age, BMI and unit calculators
- QR codes, invoices, notes, timers and strong passwords
- Trim and convert sound and video, and record

For developers
- JSON, regular expressions, encoding, hashes and test data

Games
- More than 60, from Sudoku to Solitaire, without ads

No account. No ads. No trackers. In English and Hindi.

Most tools work without a connection after you have opened them once. A few, such as removing a background, download a model from another site first. The app asks before it does that, and your photo stays with you. Every connection is listed on the privacy page.

The code is open for anyone to read: https://github.com/Akashkunwar/bitkit`,
    banner: 'Your files stay with you',
    captions: {
      'phone-home': 'Every tool in one place',
      'phone-photo': 'Make a photo fit the form',
      'phone-pdf': 'Sign and sort PDF pages',
      'computer-home': 'Every tool in one place',
      'computer-pdf': 'Sign and sort PDF pages',
    },
  },
  hi: {
    title: 'BitKit: निजी फ़ाइल टूल',
    short: 'PDF, फ़ोटो और हिसाब के टूल। आपकी फ़ाइलें आपके डिवाइस पर ही रहती हैं।',
    full: `BitKit छोटे-छोटे टूल और गेम का मुफ़्त संग्रह है। फ़ाइल खोलें, बदलें और सहेज लें। फ़ाइल कभी अपलोड नहीं होती, क्योंकि अपलोड के लिए कोई सर्वर है ही नहीं।

PDF
- जोड़ें, बाँटें, हस्ताक्षर करें, पासवर्ड लगाएँ और फ़ॉर्म भरें
- फ़ोटो से PDF और PDF से तस्वीरें बनाएँ
- दूसरों से हस्ताक्षर मँगाएँ, आख़िर में रिकॉर्ड पेज के साथ

फ़ोटो
- फ़ॉर्म और परीक्षा के लिए ठीक KB में आकार बदलें
- पासपोर्ट फ़ोटो बनाएँ, काटें और बैकग्राउंड हटाएँ
- निजी हिस्से छिपाएँ और जगह की जानकारी हटाएँ

रोज़ के काम
- लोन, SIP, टैक्स, उम्र, BMI और इकाई के कैलकुलेटर
- QR कोड, बिल, नोट, टाइमर और मज़बूत पासवर्ड
- आवाज़ और वीडियो काटें, बदलें और रिकॉर्ड करें

डेवलपर के लिए
- JSON, रेगुलर एक्सप्रेशन, एन्कोडिंग, हैश और टेस्ट डेटा

गेम
- सुडोकू से सॉलिटेयर तक 60 से ज़्यादा, बिना विज्ञापन

न अकाउंट, न विज्ञापन, न ट्रैकर। हिंदी और अंग्रेज़ी में।

ज़्यादातर टूल एक बार खोलने के बाद बिना इंटरनेट भी चलते हैं। कुछ टूल, जैसे बैकग्राउंड हटाना, पहले दूसरी साइट से एक मॉडल डाउनलोड करते हैं। ऐप पहले पूछता है, और आपकी फ़ोटो आपके पास ही रहती है। हर कनेक्शन निजता पेज पर लिखा है।

कोड कोई भी पढ़ सकता है: https://github.com/Akashkunwar/bitkit`,
    banner: 'आपकी फ़ाइलें आपके पास',
    captions: {
      'phone-home': 'सारे टूल एक जगह',
      'phone-photo': 'फ़ोटो को फ़ॉर्म के लायक बनाएँ',
      'phone-pdf': 'PDF पर हस्ताक्षर करें, पेज जमाएँ',
      'computer-home': 'सारे टूल एक जगह',
      'computer-pdf': 'PDF पर हस्ताक्षर करें, पेज जमाएँ',
    },
  },
}
