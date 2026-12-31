import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Choose the kind of barcode. Code 128 takes any text.',
      'Type the value, or turn on many at once and write one on each line.',
      'Download it as PNG or SVG, or print a sheet of labels.',
    ],
    opens: 'Pictures and the camera, to read a barcode',
    saves: 'PNG, SVG, or a ZIP for many at once',
    limits: [
      'EAN and UPC codes take a fixed number of digits. The last one, the check digit, is worked out for you.',
      'Print dark bars on a light background and leave a clear space at both ends.',
    ],
    questions: [
      {
        q: 'Can I use my own EAN number for a product in shops?',
        a: 'Shops need a number that is registered to you. You get those from GS1. A made-up number may already belong to another product.',
      },
      {
        q: 'Which type should I use for my own stock?',
        a: 'Code 128. It is short, takes letters and digits, and nearly every scanner reads it.',
      },
      {
        q: 'My scanner cannot read the print. What can I do?',
        a: 'Print it larger, turn off Fit to page, and do not stretch the picture. SVG stays sharp at any size.',
      },
    ],
  },
  hi: {
    steps: [
      'बारकोड का प्रकार चुनें। Code 128 में कोई भी टेक्स्ट चलता है।',
      'मान लिखें, या एक साथ कई वाला विकल्प चालू करके हर लाइन पर एक लिखें।',
      'PNG या SVG में डाउनलोड करें, या लेबल की शीट छापें।',
    ],
    opens: 'बारकोड पढ़ने के लिए तस्वीर या कैमरा',
    saves: 'PNG, SVG, या एक साथ कई के लिए ZIP',
    limits: [
      'EAN और UPC में अंकों की संख्या तय होती है। आख़िरी अंक, यानी जाँच अंक, अपने आप निकल आता है।',
      'हल्के बैकग्राउंड पर गहरी लाइनें छापें और दोनों सिरों पर खाली जगह छोड़ें।',
    ],
    questions: [
      {
        q: 'क्या दुकानों में बिकने वाले प्रोडक्ट पर अपना EAN नंबर लगा सकता हूँ?',
        a: 'दुकानों को ऐसा नंबर चाहिए जो आपके नाम दर्ज हो। वह GS1 से मिलता है। मनगढ़ंत नंबर किसी और प्रोडक्ट का हो सकता है।',
      },
      {
        q: 'अपने स्टॉक के लिए कौन सा प्रकार लूँ?',
        a: 'Code 128। वह छोटा होता है, अक्षर और अंक दोनों लेता है, और लगभग हर स्कैनर उसे पढ़ता है।',
      },
      {
        q: 'स्कैनर छपा हुआ कोड नहीं पढ़ता। क्या करूँ?',
        a: 'बड़ा छापें, Fit to page बंद करें, और तस्वीर को खींचें नहीं। SVG हर आकार में साफ़ रहता है।',
      },
    ],
  },
}

export default notes
