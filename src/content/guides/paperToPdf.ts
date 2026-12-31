import type { Guide } from './types'

export const paperToPdf: Guide = {
  slug: 'turn-phone-photos-of-paper-into-pdf',
  tools: ['image-pdf', 'ocr', 'shrink'],
  updated: '2026-12-23',
  en: {
    intro:
      'No scanner at home? Take a photo of each page with your phone and put them into one PDF, in the right order and the right way up.',
    steps: [
      {
        title: 'Take clear photos',
        text: 'Lay the paper flat near a window. Hold the phone straight above it, fill the frame with the page, and keep your shadow off it. Take one photo for each page.',
      },
      {
        title: 'Add them all at once',
        text: 'Open [[image-pdf]] on the same phone and choose every photo. JPG, PNG, WebP and HEIC all work. Or press **Scan paper with the camera** there: it finds the edges of the sheet and makes it flat.',
      },
      {
        title: 'Order and rotate',
        text: 'Drag the pages into order, or sort them by name or date. Use the arrows on a page to turn it.',
      },
      {
        title: 'Set up the page',
        text: 'Choose A4 or Letter, a small margin, and **Fit** so that nothing is cut off. Balanced quality is right for most papers.',
      },
      {
        title: 'Save the PDF',
        text: 'Give it a name and download it. Read the smallest print once before you send it.',
      },
    ],
    tips: [
      'Too big to send? [[shrink]] brings scans down a lot, and grayscale saves even more.',
      'If the edges show your table, crop each photo first in your phone’s gallery.',
      'Need the words as text? Open the photos or the PDF in [[ocr]].',
    ],
    questions: [
      {
        q: 'Will the text in the PDF be searchable?',
        a: 'Not yet, because the pages are pictures. Open the PDF in [[ocr]] and save it as a searchable PDF.',
      },
      {
        q: 'Do I have to install anything?',
        a: 'No. It works in the browser on your phone. You can add BitKit to your home screen to open it faster.',
      },
      {
        q: 'Is it safe for ID cards and medical papers?',
        a: 'The photos are not uploaded. The PDF is as private as the place you save it and the way you send it.',
      },
    ],
  },
  hi: {
    intro: 'घर में स्कैनर नहीं है? फ़ोन से हर पेज की फ़ोटो लें और उन्हें सही क्रम में, सीधा करके, एक PDF बना लें।',
    steps: [
      {
        title: 'साफ़ फ़ोटो लें',
        text: 'काग़ज़ को खिड़की के पास सपाट रखें। फ़ोन ठीक ऊपर सीधा पकड़ें, पेज से पूरा फ़्रेम भरें और अपनी परछाईं न पड़ने दें। हर पेज की एक फ़ोटो लें।',
      },
      {
        title: 'सब एक साथ डालें',
        text: 'उसी फ़ोन पर [[image-pdf]] खोलें और सारी फ़ोटो चुनें। JPG, PNG, WebP और HEIC सब चलते हैं। या वहीं **कैमरे से काग़ज़ स्कैन करें** दबाएँ: वह काग़ज़ के किनारे ढूँढकर उसे सीधा कर देता है।',
      },
      {
        title: 'क्रम लगाएँ और घुमाएँ',
        text: 'पेज खींचकर क्रम में लगाएँ, या नाम या तारीख़ से छाँटें। पेज पर बने तीर से उसे घुमाएँ।',
      },
      {
        title: 'पेज तय करें',
        text: 'A4 या Letter, छोटा हाशिया और **पूरी दिखे** चुनें ताकि कुछ कटे नहीं। ज़्यादातर काग़ज़ों के लिए “संतुलित” क्वालिटी ठीक है।',
      },
      {
        title: 'PDF सेव करें',
        text: 'नाम दें और डाउनलोड करें। भेजने से पहले सबसे छोटे अक्षर एक बार पढ़कर देख लें।',
      },
    ],
    tips: [
      'भेजने के लिए बड़ी है? [[shrink]] स्कैन को काफ़ी छोटा करता है, और grayscale से और बचत होती है।',
      'किनारों पर मेज़ दिखे, तो पहले फ़ोन की गैलरी में हर फ़ोटो काट लें।',
      'शब्द टेक्स्ट के रूप में चाहिए? फ़ोटो या PDF को [[ocr]] में खोलें।',
    ],
    questions: [
      {
        q: 'क्या PDF के टेक्स्ट में खोज चलेगी?',
        a: 'अभी नहीं, क्योंकि पेज तस्वीरें हैं। PDF को [[ocr]] में खोलें और खोजी जा सकने वाली PDF सेव करें।',
      },
      {
        q: 'क्या कुछ इंस्टॉल करना होगा?',
        a: 'नहीं। यह फ़ोन के ब्राउज़र में ही चलता है। जल्दी खोलने के लिए BitKit को होम स्क्रीन पर जोड़ सकते हैं।',
      },
      {
        q: 'क्या यह पहचान पत्र और मेडिकल काग़ज़ों के लिए सुरक्षित है?',
        a: 'फ़ोटो अपलोड नहीं होतीं। PDF उतनी ही निजी है जितनी वह जगह जहाँ आप उसे रखते हैं और वह तरीका जिससे भेजते हैं।',
      },
    ],
  },
}
