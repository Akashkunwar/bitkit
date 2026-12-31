import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop a PDF and pick a page from the list.',
      'Choose a tool, such as Edit words, Text, Sign or Redact, and work on the page. Select moves and resizes what you added.',
      'Drag pages into order (on a phone, hold one first), turn, delete or add pages, then download the new file.',
    ],
    opens: 'PDF, also with a password if you know it',
    saves: 'PDF',
    limits: [
      'Edit words changes one line at a time, and words do not move on to the next line. Letters the file’s own font does not have are written in a similar one. Text in scans, drawings and form fields cannot be changed.',
      'If the owner has limited changes, you need the owner password to save an edited copy.',
      'A page with a black box becomes a picture. Everything you added is in it, and your links and comments still open, but links that came with that page are gone.',
    ],
    questions: [
      {
        q: 'What is the difference between Whiteout and Redact?',
        a: 'Whiteout only covers. The words stay in the file and can be copied. Redact really removes them: the page is saved as a picture with the black box in it.',
      },
      {
        q: 'Is a drawn signature legally valid?',
        a: 'Often for everyday agreements, but not for everything. It is a picture of your signature, not a certified digital one. Ask the person who needs the document.',
      },
      {
        q: 'Can I fill in a form?',
        a: 'If the form has boxes you can click, [[forms]] is easier. Otherwise use Text here and type on top of the lines.',
      },
      {
        q: 'Can I add pages, links and comments?',
        a: 'Yes. Add pages, under the list of pages, puts in a blank page, pictures, or all or some pages of another PDF. With Link, drag over the words, then type an address or pick a page. With Comment, press the page and write a note that readers can open.',
      },
      {
        q: 'Can it find what to black out for me?',
        a: 'Yes, in text. Choose Redact and search for words, emails, phone, card, PAN and Aadhaar numbers, then black out all of them at once. Look through the pages after that, because words in scans and pictures are not found.',
      },
    ],
  },
  hi: {
    steps: [
      'PDF डालें और सूची से पेज चुनें।',
      'शब्द बदलें, टेक्स्ट, हस्ताक्षर या काला बॉक्स जैसा टूल चुनें और पेज पर काम करें। “चुनें” से जोड़ी हुई चीज़ें खिसकती हैं और उनका आकार बदलता है।',
      'पेज खींचकर क्रम बदलें (फ़ोन पर पहले थोड़ी देर दबाए रखें), घुमाएँ, हटाएँ या नए जोड़ें, फिर नई फ़ाइल डाउनलोड करें।',
    ],
    opens: 'PDF, पासवर्ड पता हो तो पासवर्ड वाली भी',
    saves: 'PDF',
    limits: [
      '“शब्द बदलें” एक बार में एक लाइन बदलता है, और शब्द अपने आप अगली लाइन में नहीं जाते। जो अक्षर फ़ाइल के फ़ॉन्ट में नहीं हैं, वे मिलते-जुलते फ़ॉन्ट में लिखे जाते हैं। स्कैन, चित्र और फ़ॉर्म के खानों का टेक्स्ट नहीं बदलता।',
      'मालिक ने बदलाव पर रोक लगाई हो, तो बदली हुई कॉपी सेव करने के लिए मालिक का पासवर्ड चाहिए।',
      'काले बॉक्स वाला पेज तस्वीर बन जाता है। आपकी जोड़ी हुई हर चीज़ उसमें रहती है और आपके लिंक व टिप्पणियाँ खुलती हैं, पर उस पेज के पुराने लिंक नहीं रहते।',
    ],
    questions: [
      {
        q: 'सफ़ेद बॉक्स और काला बॉक्स में क्या फ़र्क है?',
        a: 'सफ़ेद बॉक्स सिर्फ़ ढकता है। शब्द फ़ाइल में रहते हैं और कॉपी हो सकते हैं। काला बॉक्स उन्हें सच में हटाता है: पेज काले बॉक्स के साथ तस्वीर बनकर सेव होता है।',
      },
      {
        q: 'क्या बनाया हुआ हस्ताक्षर क़ानूनी है?',
        a: 'रोज़मर्रा के समझौतों में अक्सर हाँ, पर हर जगह नहीं। यह आपके हस्ताक्षर की तस्वीर है, प्रमाणित डिजिटल हस्ताक्षर नहीं। जिसे दस्तावेज़ देना है, उससे पूछ लें।',
      },
      {
        q: 'क्या मैं फ़ॉर्म भर सकता हूँ?',
        a: 'फ़ॉर्म में क्लिक होने वाले खाने हों, तो [[forms]] आसान है। न हों, तो यहाँ “टेक्स्ट” से लाइनों के ऊपर लिखें।',
      },
      {
        q: 'क्या मैं पेज, लिंक और टिप्पणियाँ जोड़ सकता हूँ?',
        a: 'हाँ। पेजों की सूची के नीचे “पेज जोड़ें” से ख़ाली पेज, तस्वीरें, या दूसरे PDF के सारे या कुछ पेज जुड़ते हैं। “लिंक” से शब्दों पर खींचें, फिर पता लिखें या पेज चुनें। “टिप्पणी” से पेज पर दबाएँ और ऐसा नोट लिखें जिसे पढ़ने वाले खोल सकते हैं।',
      },
      {
        q: 'क्या यह ख़ुद ढूँढ सकता है कि क्या काला करना है?',
        a: 'हाँ, टेक्स्ट में। काला बॉक्स चुनें और शब्द, ईमेल, फ़ोन, कार्ड, पैन और आधार नंबर ढूँढें, फिर सब एक साथ काले करें। उसके बाद पेज देख लें, क्योंकि स्कैन और तस्वीरों के शब्द नहीं मिलते।',
      },
    ],
  },
}

export default notes
