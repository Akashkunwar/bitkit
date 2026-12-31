import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Choose Base64, URL, HTML, JWT, Hash or AES.',
      'Paste your text, or drop a file for Base64 or a hash.',
      'Press the button for the job and copy the result.',
    ],
    opens: 'Text, and any file for Base64 and hashes',
    saves: 'Text, or the decoded file',
    limits: [
      'Base64 is not a lock. Anyone can turn it back. Use AES with a password to keep text private.',
      'Files for a hash can be up to 256 MB.',
    ],
    questions: [
      {
        q: 'Can I turn a hash back into the text?',
        a: 'No. A hash works in one direction only. That is why it is used to check files and passwords.',
      },
      {
        q: 'Is my JWT checked?',
        a: 'Reading a token shows what is inside but does not prove it is real. To check a signature made with a shared secret, enter the secret.',
      },
      {
        q: 'Should I still use MD5?',
        a: 'Only to compare files with an old list. It can be fooled on purpose. Use SHA-256 for anything about safety.',
      },
    ],
  },
  hi: {
    steps: [
      'Base64, URL, HTML, JWT, Hash या AES चुनें।',
      'टेक्स्ट चिपकाएँ, या Base64 और हैश के लिए फ़ाइल डालें।',
      'काम वाला बटन दबाएँ और नतीजा कॉपी करें।',
    ],
    opens: 'टेक्स्ट, और Base64 व हैश के लिए कोई भी फ़ाइल',
    saves: 'टेक्स्ट, या डिकोड की हुई फ़ाइल',
    limits: [
      'Base64 ताला नहीं है। उसे कोई भी वापस बदल सकता है। टेक्स्ट निजी रखना हो तो पासवर्ड के साथ AES इस्तेमाल करें।',
      'हैश के लिए फ़ाइल 256 MB तक की हो सकती है।',
    ],
    questions: [
      {
        q: 'क्या हैश से टेक्स्ट वापस मिल सकता है?',
        a: 'नहीं। हैश सिर्फ़ एक दिशा में चलता है। इसीलिए उससे फ़ाइलें और पासवर्ड जाँचे जाते हैं।',
      },
      {
        q: 'क्या मेरा JWT जाँचा जाता है?',
        a: 'टोकन पढ़ने से उसके अंदर की बातें दिखती हैं, पर यह साबित नहीं होता कि वह असली है। साझा सीक्रेट से बने हस्ताक्षर को जाँचने के लिए सीक्रेट लिखें।',
      },
      {
        q: 'क्या MD5 अब भी इस्तेमाल करूँ?',
        a: 'सिर्फ़ फ़ाइलों को किसी पुरानी सूची से मिलाने के लिए। उसे जानबूझकर धोखा दिया जा सकता है। सुरक्षा की हर बात के लिए SHA-256 लें।',
      },
    ],
  },
}

export default notes
