import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop a song, or a video with music.',
      'Choose the trained model for the best result, or the quick cut for one in seconds, and start.',
      'Listen to the music and the voice, then save the one you want.',
    ],
    opens: 'MP3, M4A, FLAC, WAV, OGG and videos with sound',
    saves: 'two tracks, the voice and the music, as MP3, M4A, WAV and more',
    limits: [
      'The trained model is a one-time download of about 39 MB, and needs about 1 GB of free memory.',
      'The quick cut needs a stereo recording. It also takes out other sounds in the middle, such as the bass or the drums.',
      'No tool splits every song cleanly. Echo and choirs are the hardest.',
    ],
    questions: [
      {
        q: 'Is my song uploaded?',
        a: 'No. Both ways run on your own device. Only the model is downloaded, once.',
      },
      {
        q: 'How long does it take?',
        a: 'The quick cut takes seconds. With the trained model, a song of 4 minutes takes about a minute on a laptop and several minutes on a phone.',
      },
      {
        q: 'Which model is it?',
        a: 'Spleeter, made by the music company Deezer and free for anyone to use. Newer models sound cleaner, but their makers do not allow them here, or they are too large for a browser.',
      },
      {
        q: 'Can I publish what I make?',
        a: 'Songs belong to the people who made them. Singing along at home is fine almost everywhere, but ask the owner before you publish a version.',
      },
    ],
  },
  hi: {
    steps: [
      'कोई गाना या संगीत वाला वीडियो छोड़ें।',
      'सबसे अच्छे नतीजे के लिए सीखा हुआ मॉडल चुनें, या कुछ सेकंड में काम के लिए जल्दी वाला तरीका, और शुरू करें।',
      'संगीत और आवाज़ दोनों सुनें, फिर जो चाहिए उसे सेव करें।',
    ],
    opens: 'MP3, M4A, FLAC, WAV, OGG और आवाज़ वाले वीडियो',
    saves: 'दो ट्रैक, आवाज़ और संगीत, MP3, M4A, WAV और दूसरे फ़ॉर्मैट में',
    limits: [
      'सीखा हुआ मॉडल एक बार लगभग 39 MB डाउनलोड होता है, और उसे लगभग 1 GB खाली मेमोरी चाहिए।',
      'जल्दी वाले तरीके को स्टीरियो रिकॉर्डिंग चाहिए। वह बीच की दूसरी आवाज़ें भी निकाल देता है, जैसे बेस या ड्रम।',
      'कोई भी टूल हर गाना साफ़ अलग नहीं कर पाता। गूँज और समूह गान सबसे मुश्किल हैं।',
    ],
    questions: [
      {
        q: 'क्या मेरा गाना अपलोड होता है?',
        a: 'नहीं। दोनों तरीके आपके अपने डिवाइस पर चलते हैं। सिर्फ़ मॉडल एक बार डाउनलोड होता है।',
      },
      {
        q: 'इसमें कितना समय लगता है?',
        a: 'जल्दी वाले तरीके में कुछ सेकंड। सीखे हुए मॉडल से 4 मिनट के गाने में लैपटॉप पर लगभग एक मिनट और फ़ोन पर कई मिनट।',
      },
      {
        q: 'यह कौन सा मॉडल है?',
        a: 'Spleeter, जिसे संगीत कंपनी Deezer ने बनाया और जिसे कोई भी मुफ़्त इस्तेमाल कर सकता है। नए मॉडल ज़्यादा साफ़ अलग करते हैं, पर उनके बनाने वाले यहाँ इसकी अनुमति नहीं देते, या वे ब्राउज़र के लिए बहुत बड़े हैं।',
      },
      {
        q: 'जो बनाऊँ, क्या उसे छाप सकता हूँ?',
        a: 'गाने उन्हें बनाने वालों के होते हैं। घर पर साथ गाना लगभग हर जगह ठीक है, पर अपना रूप छापने से पहले मालिक से पूछें।',
      },
    ],
  },
}

export default notes
