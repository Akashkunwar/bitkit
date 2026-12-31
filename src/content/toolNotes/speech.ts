import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Paste a text, or open a PDF, a Word document or an EPUB book and pick a page or a chapter.',
      'Pick the natural voice or a voice from your device, and set the speed.',
      'Press Read aloud and follow the marked words, or make a sound file without listening first.',
    ],
    opens: 'text you type or paste, PDF, Word (.docx), EPUB, PowerPoint and text files',
    saves: 'MP3, M4A, WAV and more, from the natural voice',
    limits: [
      'The natural voice is a one-time download of about 30 MB. It reads English, Hindi, French and Spanish.',
      'A scanned PDF holds pictures of pages. Put it through [[ocr]] first.',
      'Books with copy protection open only in the app they were bought from.',
    ],
    questions: [
      {
        q: 'Is the text sent anywhere?',
        a: 'Not with the natural voice or a voice on your device. Voices marked “online” send the text to the company that makes them, so BitKit asks before it uses one. The [privacy page](/privacy) explains it.',
      },
      {
        q: 'Can I stop in a book and carry on later?',
        a: 'Yes. Open the same file again on this device, and it goes to the page or chapter and the word where you stopped.',
      },
      {
        q: 'How long does it take to make an MP3?',
        a: 'It depends on your device. The page shows how many parts are done and about how long is left, and you can stop it at any time.',
      },
      {
        q: 'Why do I see few voices?',
        a: 'Device voices come from your phone or computer. You can add more in its settings, under speech or accessibility.',
      },
    ],
  },
  hi: {
    steps: [
      'टेक्स्ट चिपकाएँ, या PDF, Word या EPUB किताब खोलें और पेज या अध्याय चुनें।',
      'प्राकृतिक आवाज़ या डिवाइस की आवाज़ चुनें, और गति तय करें।',
      '“पढ़कर सुनाएँ” दबाएँ और निशान वाले शब्दों के साथ पढ़ें, या सुने बिना ही आवाज़ की फ़ाइल बनाएँ।',
    ],
    opens: 'लिखा या चिपकाया टेक्स्ट, PDF, Word (.docx), EPUB, PowerPoint और टेक्स्ट फ़ाइलें',
    saves: 'प्राकृतिक आवाज़ से MP3, M4A, WAV और दूसरे फ़ॉर्मैट',
    limits: [
      'प्राकृतिक आवाज़ एक बार लगभग 30 MB डाउनलोड होती है। वह अंग्रेज़ी, हिंदी, फ़्रेंच और स्पैनिश पढ़ती है।',
      'स्कैन की हुई PDF में पेजों की तस्वीरें होती हैं। पहले उसे [[ocr]] से टेक्स्ट में बदलें।',
      'कॉपी से बचाव वाली किताबें सिर्फ़ उसी ऐप में खुलती हैं जहाँ से वे खरीदी गईं।',
    ],
    questions: [
      {
        q: 'क्या टेक्स्ट कहीं भेजा जाता है?',
        a: 'प्राकृतिक आवाज़ या डिवाइस की आवाज़ में नहीं। “ऑनलाइन” लिखी आवाज़ें टेक्स्ट अपनी कंपनी को भेजती हैं, इसलिए BitKit पहले आपसे पूछता है। [निजता पेज](/privacy) पर पूरा ब्योरा है।',
      },
      {
        q: 'क्या किताब बीच में रोककर बाद में आगे सुन सकते हैं?',
        a: 'हाँ। इसी डिवाइस पर वही फ़ाइल दोबारा खोलें, तो वह उसी पेज या अध्याय और उसी शब्द पर पहुँच जाती है जहाँ आप रुके थे।',
      },
      {
        q: 'MP3 बनने में कितना समय लगता है?',
        a: 'यह आपके डिवाइस पर निर्भर है। पेज दिखाता है कि कितने हिस्से बन गए और लगभग कितना समय बाकी है, और आप इसे कभी भी रोक सकते हैं।',
      },
      {
        q: 'आवाज़ें कम क्यों दिखती हैं?',
        a: 'डिवाइस की आवाज़ें आपके फ़ोन या कंप्यूटर से आती हैं। उसकी सेटिंग में बोली या सुलभता वाले हिस्से से और जोड़ सकते हैं।',
      },
    ],
  },
}

export default notes
