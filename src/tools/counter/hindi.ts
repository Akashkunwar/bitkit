/** Hindi for the names in src/lib/platforms.ts. App and site names stay as they are. */
export const FIELD_HI: Record<string, string> = {
  Post: 'पोस्ट',
  Bio: 'बायो',
  Caption: 'कैप्शन',
  Headline: 'हेडलाइन',
  About: 'परिचय',
  Title: 'शीर्षक',
  Description: 'विवरण',
  'Title tag': 'पेज का शीर्षक',
  'Meta description': 'पेज का विवरण',
  Slug: 'पते का आख़िरी हिस्सा',
  Subject: 'विषय',
  Preheader: 'विषय के बाद की पंक्ति',
  'Single message': 'एक संदेश',
  'Notification body': 'सूचना का टेक्स्ट',
  Name: 'नाम',
  Subtitle: 'उपशीर्षक',
  'Short description': 'छोटा विवरण',
}

export const NOTE_HI: Record<string, string> = {
  'x-post': 'हर लिंक 23 अक्षर गिना जाता है, चाहे कितना भी लंबा हो।',
  'ig-caption': '"more" से पहले बस पहले 125 के आसपास अक्षर दिखते हैं।',
  'li-post': 'फ़ीड में क़रीब 210 अक्षर के बाद कट जाता है।',
  'yt-title': 'खोज के नतीजों में क़रीब 60 अक्षर के बाद कट जाता है।',
  'yt-desc': 'पहले 157 अक्षर बिना खोले दिखते हैं।',
  'fb-post': 'क़रीब 80 अक्षर के बाद लोग कम जुड़ते हैं।',
  'meta-title': 'असल में पिक्सेल गिने जाते हैं। 60 अक्षर सुरक्षित अंदाज़ा है।',
  'email-subject': 'फ़ोन पर अक्सर सिर्फ़ 35 अक्षर दिखते हैं।',
  sms: 'हिन्दी या इमोजी होने पर सीमा 70 रह जाती है।',
}

export const GROUP_HI = { Social: 'सोशल', Search: 'खोज', Messaging: 'संदेश', Store: 'ऐप स्टोर' } as const
