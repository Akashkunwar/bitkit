import type { Guide } from './types'

export const photoForForm: Guide = {
  slug: 'shrink-photo-for-online-form',
  tools: ['compress'],
  updated: '2026-12-31',
  en: {
    intro:
      'Forms for exams, jobs and visas often want a photo of an exact size, such as 200 × 200 pixels and under 50 KB. You can get there in under a minute, and the photo is never uploaded until you give it to the form itself.',
    steps: [
      {
        title: 'Read what the form asks for',
        text: 'Look for three things: the width and height in pixels, the largest file size in KB, and the file type. JPG or JPEG is the usual answer.',
      },
      {
        title: 'Open your photo',
        text: 'Go to [[compress]] and choose the photo, or drop it on the page. You can add several at once.',
      },
      {
        title: 'Set the size',
        text: 'Choose **A size limit**. Pick a ready size, such as the one for bank exams or a PAN card, or type the largest file size yourself, for example `50 KB`. For exact pixels or centimetres, choose **Set a size** and type the width and height.',
      },
      {
        title: 'Choose how it fits',
        text: '**Fill and crop** gives the exact size and trims the edges, which suits a face photo. **Add borders** gives the exact size and keeps everything, which suits a signature. **Fit inside** keeps everything too, but one side may come out shorter.',
      },
      {
        title: 'Compress and check',
        text: 'Press **Compress**. The new size and the pixels show under the name. Open **Before and after** to look closely, then download it.',
      },
    ],
    tips: [
      'If the form names a smallest size too, such as 20 to 50 KB, type both. A file that is too small is turned down as well.',
      'A sharp photo with a plain background shrinks better than a busy one.',
      'Start from the original photo, not from a copy that a chat app has already made smaller.',
    ],
    questions: [
      {
        q: 'Why is my photo blurred after shrinking?',
        a: 'Very few kilobytes for many pixels leaves no room for detail. Make the width and height smaller and the photo will look sharper at the same file size.',
      },
      {
        q: 'My iPhone photo is a HEIC file. Will the form take it?',
        a: 'Most forms will not. Open the HEIC file in [[compress]] and it is saved as a JPEG.',
      },
      {
        q: 'The form wants the photo in centimetres. What do I type?',
        a: 'Choose cm as the unit and type the size with the DPI the form names. A 3.5 × 4.5 cm photo at 200 DPI becomes 276 × 354 pixels, and the DPI is written into the file.',
      },
    ],
  },
  hi: {
    intro:
      'परीक्षा, नौकरी या वीज़ा के फ़ॉर्म अक्सर एक तय आकार की फ़ोटो माँगते हैं, जैसे 200 × 200 पिक्सेल और 50 KB से कम। यह काम एक मिनट से कम में हो जाता है, और जब तक आप खुद फ़ॉर्म में न दें, फ़ोटो कहीं अपलोड नहीं होती।',
    steps: [
      {
        title: 'देखें कि फ़ॉर्म क्या माँगता है',
        text: 'तीन बातें देखें: चौड़ाई और ऊँचाई पिक्सेल में, फ़ाइल का सबसे बड़ा आकार KB में, और फ़ाइल का प्रकार। ज़्यादातर JPG या JPEG माँगा जाता है।',
      },
      {
        title: 'अपनी फ़ोटो खोलें',
        text: '[[compress]] खोलें और फ़ोटो चुनें, या उसे पेज पर छोड़ें। एक साथ कई फ़ोटो भी डाल सकते हैं।',
      },
      {
        title: 'आकार तय करें',
        text: '**तय सीमा** चुनें। तैयार आकार लें, जैसे बैंक परीक्षा या पैन कार्ड का, या सबसे बड़ी फ़ाइल का आकार खुद लिखें, जैसे `50 KB`। तय पिक्सेल या सेंटीमीटर के लिए **आकार तय करें** चुनें और चौड़ाई और ऊँचाई लिखें।',
      },
      {
        title: 'चुनें कि फ़ोटो कैसे बैठे',
        text: '**भरें और काटें** ठीक वही आकार देता है और किनारे काटता है, जो चेहरे की फ़ोटो के लिए सही है। **किनारा जोड़ें** ठीक वही आकार देता है और सब कुछ रखता है, जो हस्ताक्षर के लिए सही है। **अंदर समाएँ** भी सब कुछ रखता है, पर एक तरफ़ छोटी रह सकती है।',
      },
      {
        title: 'छोटा करें और जाँचें',
        text: '**छोटा करें** दबाएँ। नया आकार और पिक्सेल नाम के नीचे दिखेंगे। ध्यान से देखने के लिए **पहले और बाद में** खोलें, फिर डाउनलोड करें।',
      },
    ],
    tips: [
      'फ़ॉर्म सबसे छोटा आकार भी बताए, जैसे 20 से 50 KB, तो दोनों लिखें। बहुत छोटी फ़ाइल भी लौटा दी जाती है।',
      'साफ़ फ़ोटो और सादा बैकग्राउंड ज़्यादा अच्छी तरह छोटा होता है।',
      'मूल फ़ोटो से शुरू करें, चैट ऐप की छोटी की हुई कॉपी से नहीं।',
    ],
    questions: [
      {
        q: 'छोटा करने पर फ़ोटो धुंधली क्यों हो गई?',
        a: 'पिक्सेल ज़्यादा और KB बहुत कम हों तो बारीकी के लिए जगह नहीं बचती। चौड़ाई और ऊँचाई घटाएँ, उतने ही KB में फ़ोटो ज़्यादा साफ़ दिखेगी।',
      },
      {
        q: 'मेरी iPhone फ़ोटो HEIC फ़ाइल है। क्या फ़ॉर्म इसे लेगा?',
        a: 'ज़्यादातर फ़ॉर्म नहीं लेते। HEIC फ़ाइल [[compress]] में खोलें, वह JPEG में सेव होती है।',
      },
      {
        q: 'फ़ॉर्म सेंटीमीटर में आकार माँगता है। क्या लिखूँ?',
        a: 'इकाई में cm चुनें और फ़ॉर्म में बताए DPI के साथ आकार लिखें। 200 DPI पर 3.5 × 4.5 cm की फ़ोटो 276 × 354 पिक्सेल बनती है, और DPI फ़ाइल में लिख दिया जाता है।',
      },
    ],
  },
}
