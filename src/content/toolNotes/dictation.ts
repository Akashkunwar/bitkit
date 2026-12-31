import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Choose the language you will speak.',
      'Press the microphone and allow it when the browser asks. Then talk.',
      'Press Stop when you are done. Tidy the text, then copy it, save it or send it to another tool.',
    ],
    saves: 'a text file',
    limits: [
      'It depends on your browser. Chrome, Edge and Safari have it, and Firefox does not.',
      'Most browsers need a connection for it.',
    ],
    questions: [
      {
        q: 'Is my voice sent anywhere?',
        a: 'In most browsers, yes. The browser sends the sound to its maker, such as Google for Chrome, to turn it into words. BitKit gets only the words. The [privacy page](/privacy) explains it.',
      },
      {
        q: 'Can I turn speech into text without sending it?',
        a: 'Yes. Record yourself, then open the recording in [[transcribe]]. Its model runs on your own device after one download.',
      },
      {
        q: 'Does it stop when I pause?',
        a: 'No. Browsers stop listening after a short silence, so BitKit starts again by itself and keeps the text so far, until you press Stop.',
      },
    ],
  },
  hi: {
    steps: [
      'जिस भाषा में बोलेंगे, उसे चुनें।',
      'माइक का बटन दबाएँ और ब्राउज़र पूछे तो अनुमति दें। फिर बोलें।',
      'बोल चुकें तो बंद करें। टेक्स्ट सुधारें, फिर कॉपी करें, सेव करें या दूसरे टूल में भेजें।',
    ],
    saves: 'टेक्स्ट फ़ाइल',
    limits: [
      'यह आपके ब्राउज़र पर निर्भर है। Chrome, Edge और Safari में यह है, Firefox में नहीं।',
      'ज़्यादातर ब्राउज़रों में इसके लिए इंटरनेट चाहिए।',
    ],
    questions: [
      {
        q: 'क्या मेरी आवाज़ कहीं भेजी जाती है?',
        a: 'ज़्यादातर ब्राउज़रों में हाँ। ब्राउज़र आवाज़ को शब्दों में बदलने के लिए उसे अपनी कंपनी को भेजता है, जैसे Chrome में Google को। BitKit को सिर्फ़ शब्द मिलते हैं। [निजता पेज](/privacy) पर पूरा ब्योरा है।',
      },
      {
        q: 'क्या आवाज़ कहीं भेजे बिना टेक्स्ट बन सकता है?',
        a: 'हाँ। पहले अपनी आवाज़ रिकॉर्ड करें, फिर उसे [[transcribe]] में खोलें। उसका मॉडल एक बार डाउनलोड होकर आपके अपने डिवाइस पर चलता है।',
      },
      {
        q: 'रुकने पर क्या यह बंद हो जाता है?',
        a: 'नहीं। थोड़ी चुप्पी के बाद ब्राउज़र सुनना बंद कर देते हैं, इसलिए BitKit खुद दोबारा शुरू करता है और अब तक का टेक्स्ट रखता है, जब तक आप बंद न करें।',
      },
    ],
  },
}

export default notes
