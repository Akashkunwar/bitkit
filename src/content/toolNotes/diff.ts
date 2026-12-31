import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Paste the old text in the first box and the new text in the second, or drop two files.',
      'Read the marked lines: what was removed and what was added.',
      'Download the list of changes if you need it.',
    ],
    opens: 'Text, Markdown and JSON files, or pasted text',
    saves: 'A unified diff, the format used by Git and patch',
    limits: [
      'It compares whole lines. A changed comma marks the full line.',
      'For two very long texts it uses a quicker method that may mark more lines than needed.',
    ],
    questions: [
      {
        q: 'Can I compare two Word files or PDFs?',
        a: 'Not directly. Take the text out first with [[office]] or [[pdf-text]]. For how two PDFs look, use [[compare]].',
      },
      {
        q: 'Why is everything marked as changed?',
        a: 'The spaces at the start of the lines or the line endings may differ. For JSON, turn on the option that tidies both sides first.',
      },
      {
        q: 'Are my texts kept?',
        a: 'They are not sent anywhere. A draft stays in this tab until you close it, so a refresh does not lose it.',
      },
    ],
  },
  hi: {
    steps: [
      'पुराना टेक्स्ट पहले खाने में और नया दूसरे में चिपकाएँ, या दो फ़ाइलें डालें।',
      'निशान वाली लाइनें पढ़ें: क्या हटा और क्या जुड़ा।',
      'ज़रूरत हो तो बदलावों की सूची डाउनलोड करें।',
    ],
    opens: 'टेक्स्ट, Markdown और JSON फ़ाइलें, या चिपकाया हुआ टेक्स्ट',
    saves: 'यूनिफ़ाइड डिफ़, वह फ़ॉर्मैट जो Git और patch इस्तेमाल करते हैं',
    limits: [
      'यह पूरी लाइनें मिलाता है। एक कॉमा बदलने पर भी पूरी लाइन पर निशान लगता है।',
      'बहुत लंबे टेक्स्ट के लिए यह तेज़ तरीका अपनाता है, जो ज़रूरत से ज़्यादा लाइनों पर निशान लगा सकता है।',
    ],
    questions: [
      {
        q: 'क्या दो Word फ़ाइलें या PDF मिला सकता हूँ?',
        a: 'सीधे नहीं। पहले [[office]] या [[pdf-text]] से टेक्स्ट निकालें। दो PDF दिखने में कैसी हैं, यह मिलाने के लिए [[compare]] है।',
      },
      {
        q: 'सब कुछ बदला हुआ क्यों दिखता है?',
        a: 'लाइन के शुरू की खाली जगह या लाइन का अंत अलग हो सकता है। JSON हो तो दोनों तरफ़ को पहले सँवारने वाला विकल्प चालू करें।',
      },
      {
        q: 'क्या मेरे टेक्स्ट रखे जाते हैं?',
        a: 'वे कहीं नहीं भेजे जाते। टैब बंद करने तक मसौदा इसी टैब में रहता है, ताकि पेज रीफ़्रेश होने पर वह न खोए।',
      },
    ],
  },
}

export default notes
