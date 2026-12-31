import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Type or paste your text. Words, characters, sentences and reading time follow as you write.',
      'See how much of each limit it uses, and which ones it goes over. Pin the sites you use, so they stay at the top.',
      'Choose Repeated words to see the words and phrases that come up most.',
    ],
    limits: ['Sites change their limits now and then. If a post is refused, trust the site.'],
    questions: [
      {
        q: 'Why does X show a different count?',
        a: 'On X every link counts as 23 characters, and many symbols and letters outside English count as two. The count here follows those rules.',
      },
      {
        q: 'Does an emoji count as one character?',
        a: 'Not everywhere. Each site counts in its own way, and each row here follows its own site.',
      },
      {
        q: 'How are words counted?',
        a: 'As a word processor counts them: whatever stands between two spaces is one word, so “well-known” and a web address are one each. Chinese, Japanese and Thai have no spaces, so there your browser finds the words.',
      },
      {
        q: 'Which limits are included?',
        a: 'Social posts and profiles, messages such as SMS, search titles and descriptions, and app store texts.',
      },
    ],
  },
  hi: {
    steps: [
      'अपना टेक्स्ट लिखें या पेस्ट करें। शब्द, अक्षर, वाक्य और पढ़ने का समय साथ-साथ दिखता है।',
      'देखें कि हर सीमा कितनी भरी और कौन सी पार हुई। जो साइटें आप इस्तेमाल करते हैं उन्हें पिन करें, ताकि वे ऊपर रहें।',
      '“दोहराए शब्द” चुनें और देखें कि कौन से शब्द और वाक्यांश सबसे ज़्यादा आए।',
    ],
    limits: ['साइटें कभी-कभी सीमा बदल देती हैं। पोस्ट न लगे, तो साइट की बात मानें।'],
    questions: [
      {
        q: 'X पर अलग गिनती क्यों दिखती है?',
        a: 'X पर हर लिंक 23 अक्षर गिना जाता है, और अंग्रेज़ी से बाहर के कई अक्षर और चिह्न दो गिने जाते हैं। यहाँ गिनती उन्हीं नियमों से होती है।',
      },
      {
        q: 'क्या इमोजी एक अक्षर गिना जाता है?',
        a: 'हर जगह नहीं। हर साइट अपने तरीके से गिनती है, और यहाँ हर पंक्ति अपनी साइट के नियम पर चलती है।',
      },
      {
        q: 'शब्द कैसे गिने जाते हैं?',
        a: 'जैसे वर्ड प्रोसेसर गिनता है: दो स्पेस के बीच जो भी है वह एक शब्द है, इसलिए “well-known” और एक वेब पता एक-एक गिने जाते हैं। चीनी, जापानी और थाई में स्पेस नहीं होता, इसलिए वहाँ शब्द आपका ब्राउज़र पहचानता है।',
      },
      {
        q: 'कौन-कौन सी सीमाएँ हैं?',
        a: 'सोशल पोस्ट और प्रोफ़ाइल, SMS जैसे संदेश, खोज के शीर्षक और विवरण, और ऐप स्टोर के टेक्स्ट।',
      },
    ],
  },
}

export default notes
