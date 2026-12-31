import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop your pictures and PDFs, paste them, or scan paper with the camera.',
      'Drag them into order and turn any that lie on their side.',
      'Choose the page size, margin and quality, then create the PDF.',
    ],
    opens: 'JPG, PNG, WebP, GIF, BMP, AVIF, HEIC and PDF',
    saves: 'PDF',
    limits: [
      'Photos and scans become pages that are pictures, so the words on them cannot be searched. Pages from a PDF keep their text.',
      'Hundreds of large photos can be too much for a phone. Make two PDFs and join them with [[pages]].',
    ],
    questions: [
      {
        q: 'How do I keep the whole photo on the page?',
        a: 'Choose **Fit**. Fill covers the page and cuts the edges, and Stretch changes the shape of the picture.',
      },
      {
        q: 'My photos came in sideways. What now?',
        a: 'Photos from a phone are straightened for you. If one is still wrong, use the arrows on it.',
      },
      {
        q: 'The PDF is too big to send. What can I do?',
        a: 'Choose the Smaller quality and make it again, or run the finished file through [[shrink]].',
      },
    ],
  },
  hi: {
    steps: [
      'तस्वीरें और PDF डालें, पेस्ट करें, या कैमरे से काग़ज़ स्कैन करें।',
      'खींचकर क्रम लगाएँ और जो तिरछी हों उन्हें घुमाएँ।',
      'पेज का आकार, हाशिया और क्वालिटी चुनें, फिर PDF बनाएँ।',
    ],
    opens: 'JPG, PNG, WebP, GIF, BMP, AVIF, HEIC और PDF',
    saves: 'PDF',
    limits: [
      'फ़ोटो और स्कैन के पेज तस्वीरें होते हैं, इसलिए उन पर लिखे शब्द खोजे नहीं जा सकते। PDF से आए पेजों का टेक्स्ट बना रहता है।',
      'सैकड़ों बड़ी फ़ोटो फ़ोन के लिए ज़्यादा हो सकती हैं। दो PDF बनाएँ और [[pages]] से जोड़ लें।',
    ],
    questions: [
      {
        q: 'पूरी फ़ोटो पेज पर कैसे रखूँ?',
        a: '**पूरी दिखे** चुनें। “जगह भरे” पेज भरता है और किनारे काटता है, और “खींचकर” तस्वीर का आकार बदल देता है।',
      },
      {
        q: 'मेरी फ़ोटो तिरछी आईं। अब क्या करूँ?',
        a: 'फ़ोन की फ़ोटो अपने आप सीधी हो जाती हैं। फिर भी कोई गलत हो, तो उस पर बने तीर से घुमाएँ।',
      },
      {
        q: 'PDF भेजने के लिए बड़ी है। क्या करूँ?',
        a: '“छोटी” क्वालिटी चुनकर फिर से बनाएँ, या तैयार फ़ाइल को [[shrink]] से छोटा करें।',
      },
    ],
  },
}

export default notes
