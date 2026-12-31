import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Choose a calculator, then metric or imperial units.',
      'Fill in the boxes. Your height, weight and age carry over to the others.',
      'Read the result as a rough guide.',
    ],
    limits: [
      'These are estimates for healthy adults. They do not fit pregnancy, illness, or very muscular people.',
      'Never use the alcohol estimate to decide whether you can drive.',
    ],
    questions: [
      {
        q: 'What does BMI tell me?',
        a: 'It compares your weight with your height. It cannot tell fat from muscle and says nothing about where the fat sits, so it is only a first look.',
      },
      {
        q: 'Why do Asian scales differ?',
        a: 'Health risks start at a lower BMI for many people of Asian descent, so the World Health Organization suggests lower limits. You can switch the scale under the result.',
      },
      {
        q: 'Why is there no BMI label for my child?',
        a: 'From 2 to 19 years the number has to be read on a growth chart for age and sex. Ask a doctor or nurse to do that.',
      },
      {
        q: 'Are my measurements kept?',
        a: 'They stay in this browser and are never sent anywhere.',
      },
    ],
  },
  hi: {
    steps: [
      'कैलकुलेटर चुनें, फिर मीट्रिक या इंपीरियल इकाई।',
      'खाने भरें। आपका कद, वज़न और उम्र बाकी कैलकुलेटर में भी चले जाते हैं।',
      'नतीजे को मोटा अंदाज़ा मानें।',
    ],
    limits: [
      'ये स्वस्थ वयस्कों के लिए अनुमान हैं। गर्भावस्था, बीमारी या बहुत मांसल शरीर पर ठीक नहीं बैठते।',
      'शराब वाले अनुमान से कभी तय न करें कि गाड़ी चला सकते हैं या नहीं।',
    ],
    questions: [
      {
        q: 'BMI से क्या पता चलता है?',
        a: 'यह वज़न की तुलना कद से करता है। यह चर्बी और मांसपेशी में फ़र्क नहीं कर सकता और नहीं बताता कि चर्बी कहाँ है, इसलिए यह सिर्फ़ पहली नज़र है।',
      },
      {
        q: 'एशियाई पैमाना अलग क्यों है?',
        a: 'एशियाई मूल के कई लोगों में सेहत का ख़तरा कम BMI पर ही शुरू हो जाता है, इसलिए विश्व स्वास्थ्य संगठन कम सीमाएँ सुझाता है। नतीजे के नीचे पैमाना बदल सकते हैं।',
      },
      {
        q: 'मेरे बच्चे के BMI पर कोई लेबल क्यों नहीं है?',
        a: '2 से 19 साल तक यह संख्या उम्र और लिंग के ग्रोथ चार्ट पर पढ़नी होती है। इसके लिए डॉक्टर या नर्स से पूछें।',
      },
      {
        q: 'क्या मेरे नाप सेव होते हैं?',
        a: 'वे इसी ब्राउज़र में रहते हैं और कहीं नहीं भेजे जाते।',
      },
    ],
  },
}

export default notes
