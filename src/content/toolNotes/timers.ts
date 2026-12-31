import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Choose Countdown, Alarm, Stopwatch, Pomodoro, Intervals or To a date.',
      'Set the time, or press a ready one. Add another timer if you need several.',
      'Press Start. You can open other tools or reload: the time left stays in the top bar and in the tab’s title.',
      'Choose the sound and how loud it is under Sound and screen.',
    ],
    limits: [
      'Keep the tab open. A closed tab cannot make a sound.',
      'A phone may stop the page when the screen locks. For an alarm, leave the page on the screen and plug the phone in, and keep another alarm for anything that matters.',
    ],
    questions: [
      {
        q: 'Does it stay right when I switch tabs?',
        a: 'Yes. It follows the real clock, and the sound comes on time in a hidden tab too.',
      },
      {
        q: 'I heard no sound at the end. Why?',
        a: 'Check that the tab and your device are not muted, and that an iPhone is not in silent mode. After a reload, browsers allow sound only once you have pressed something on the page.',
      },
      {
        q: 'What is a Pomodoro?',
        a: '25 minutes of work, then 5 minutes of rest, with a longer break after a few rounds. You can change all of these lengths.',
      },
      {
        q: 'Where are my focus totals kept?',
        a: 'In this browser, with your tasks. They are part of a backup from Data & settings.',
      },
    ],
  },
  hi: {
    steps: [
      'काउंटडाउन, अलार्म, स्टॉपवॉच, पोमोडोरो, इंटरवल या “तारीख तक” चुनें।',
      'समय तय करें, या तैयार समय दबाएँ। कई टाइमर चाहिए तो एक और जोड़ें।',
      '“शुरू करें” दबाएँ। दूसरे टूल खोलें या पेज रीलोड करें, बचा हुआ समय ऊपर की पट्टी और टैब के नाम में दिखता रहता है।',
      '“आवाज़ और स्क्रीन” में आवाज़ और उसका स्तर चुनें।',
    ],
    limits: [
      'टैब खुला रखें। बंद टैब आवाज़ नहीं कर सकता।',
      'स्क्रीन लॉक होने पर फ़ोन पेज को रोक सकता है। अलार्म के लिए पेज को स्क्रीन पर खुला छोड़ें और फ़ोन चार्ज पर लगाएँ, और ज़रूरी काम के लिए दूसरा अलार्म भी रखें।',
    ],
    questions: [
      {
        q: 'दूसरे टैब पर जाने से समय गड़बड़ तो नहीं होता?',
        a: 'नहीं। यह असली घड़ी के साथ चलता है, और छिपे टैब में भी आवाज़ समय पर आती है।',
      },
      {
        q: 'अंत में आवाज़ नहीं आई। क्यों?',
        a: 'देखें कि टैब और डिवाइस म्यूट न हों, और iPhone साइलेंट मोड में न हो। रीलोड के बाद ब्राउज़र आवाज़ तभी चलने देता है जब आप पेज पर कुछ दबाएँ।',
      },
      {
        q: 'पोमोडोरो क्या है?',
        a: '25 मिनट काम, फिर 5 मिनट आराम, और कुछ राउंड के बाद लंबा ब्रेक। ये सब समय आप बदल सकते हैं।',
      },
      {
        q: 'फ़ोकस का कुल समय कहाँ रहता है?',
        a: 'आपके कामों के साथ इसी ब्राउज़र में। यह “डेटा और सेटिंग” के बैकअप में भी आता है।',
      },
    ],
  },
}

export default notes
