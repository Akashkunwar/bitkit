import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Choose what the code holds, such as a link, a UPI payment, Wi-Fi or a contact, and fill it in. For a whole list, choose “Many at once”.',
      'Pick a ready design, or your own colours, shapes and logo. Save the look as a template to use it again.',
      'Download it and test it with a phone before you print it.',
    ],
    opens: 'Pictures and the camera, to read a code. CSV, Excel and text files, to make many',
    saves: 'PNG and SVG, a ZIP of many, and a PDF sheet to print',
    limits: [
      'Up to 500 codes at once.',
      'The less it holds, the easier it scans. A short link works far better than a long text.',
      'Keep a light border around the code and a dark code on a light background.',
    ],
    questions: [
      {
        q: 'Do the codes expire?',
        a: 'No. Everything is inside the picture itself, so it works for as long as the link or number in it does.',
      },
      {
        q: 'Can I change the link later?',
        a: 'No. A printed code always holds the same text. Point it at an address you control if the target may change.',
      },
      {
        q: 'Can I see how often it was scanned?',
        a: 'Not here. Counting needs a server that every scan passes through, and BitKit has none.',
      },
      {
        q: 'Does a UPI code cost anything or need sign-up?',
        a: 'No. It holds your UPI ID, name and amount as plain text, the way payment apps write it. The money goes straight to your bank through the app of the person who pays.',
      },
      {
        q: 'Is my Wi-Fi password safe?',
        a: 'It is not sent to us, but anyone who scans the code can read it. Hang it only where guests may see it.',
      },
    ],
  },
  hi: {
    steps: [
      'चुनें कि कोड में क्या हो, जैसे लिंक, UPI पेमेंट, वाई-फ़ाई या संपर्क, और भरें। पूरी सूची के लिए “एक साथ कई” चुनें।',
      'तैयार डिज़ाइन चुनें, या अपने रंग, आकार और लोगो। दोबारा काम आए तो इसे टेम्पलेट बनाकर सहेजें।',
      'डाउनलोड करें और छापने से पहले फ़ोन से जाँचें।',
    ],
    opens: 'कोड पढ़ने के लिए तस्वीर या कैमरा। एक साथ कई बनाने के लिए CSV, Excel या टेक्स्ट फ़ाइल',
    saves: 'PNG और SVG, कई कोड की ZIP, और छापने के लिए PDF',
    limits: [
      'एक बार में 500 तक कोड।',
      'जितना कम लिखा हो, उतनी आसानी से स्कैन होता है। लंबे टेक्स्ट से छोटा लिंक कहीं बेहतर चलता है।',
      'कोड के चारों तरफ़ हल्का किनारा रखें, और हल्के बैकग्राउंड पर गहरा कोड।',
    ],
    questions: [
      {
        q: 'क्या कोड की समय-सीमा होती है?',
        a: 'नहीं। सब कुछ तस्वीर के अंदर ही है, इसलिए जब तक उसमें लिखा लिंक या नंबर चलता है, कोड भी चलता है।',
      },
      {
        q: 'क्या बाद में लिंक बदल सकता हूँ?',
        a: 'नहीं। छपे हुए कोड में हमेशा वही टेक्स्ट रहता है। पता बदल सकता हो, तो कोड में ऐसा पता रखें जो आपके हाथ में हो।',
      },
      {
        q: 'क्या पता चल सकता है कि कितनी बार स्कैन हुआ?',
        a: 'यहाँ नहीं। गिनने के लिए ऐसा सर्वर चाहिए जिससे हर स्कैन गुज़रे, और BitKit के पास सर्वर नहीं है।',
      },
      {
        q: 'क्या UPI कोड के लिए पैसे या साइन-अप लगता है?',
        a: 'नहीं। इसमें आपकी UPI ID, नाम और रकम सादे टेक्स्ट में होती है, जैसे पेमेंट ऐप लिखते हैं। पैसा देने वाले के ऐप से सीधे आपके बैंक में जाता है।',
      },
      {
        q: 'क्या मेरा वाई-फ़ाई पासवर्ड सुरक्षित है?',
        a: 'वह हमें नहीं भेजा जाता, पर कोड स्कैन करने वाला उसे पढ़ सकता है। इसे वहीं लगाएँ जहाँ मेहमान देख सकें।',
      },
    ],
  },
}

export default notes
