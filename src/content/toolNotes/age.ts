import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Set the first date, such as a birthday.',
      'Leave the second date as today, or pick another one.',
      'Read the answer, or copy the summary.',
    ],
    limits: ['It counts from date to date. The time of birth is not used.'],
    questions: [
      {
        q: 'How do I find my age on a certain date, such as an exam cut-off?',
        a: 'Set your birthday first and the cut-off date second. The answer is your age on that day in years, months and days.',
      },
      {
        q: 'Is the last day counted?',
        a: 'No. From Monday to Tuesday is one day. Add one if you need to count both ends.',
      },
      {
        q: 'What about people born on 29 February?',
        a: 'The gap in days is always exact. In other years the birthday falls next to the end of February, and rules differ on which day counts.',
      },
    ],
  },
  hi: {
    steps: [
      'पहली तारीख़ डालें, जैसे जन्मदिन।',
      'दूसरी तारीख़ आज की रहने दें, या कोई और चुनें।',
      'जवाब पढ़ें, या सारांश कॉपी करें।',
    ],
    limits: ['गिनती तारीख़ से तारीख़ तक होती है। जन्म का समय नहीं जोड़ा जाता।'],
    questions: [
      {
        q: 'किसी तय तारीख़ पर अपनी उम्र कैसे जानूँ, जैसे परीक्षा की कट-ऑफ़?',
        a: 'पहले जन्मदिन और दूसरी जगह कट-ऑफ़ की तारीख़ डालें। जवाब में उस दिन की उम्र साल, महीने और दिन में मिलेगी।',
      },
      {
        q: 'क्या आख़िरी दिन गिना जाता है?',
        a: 'नहीं। सोमवार से मंगलवार तक एक दिन होता है। दोनों सिरे गिनने हों तो एक जोड़ लें।',
      },
      {
        q: '29 फ़रवरी को जन्मे लोगों का क्या?',
        a: 'दिनों की गिनती हमेशा सही रहती है। बाकी सालों में जन्मदिन फ़रवरी के आख़िर के पास पड़ता है, और कौन सा दिन माना जाए इसके नियम अलग-अलग हैं।',
      },
    ],
  },
}

export default notes
