import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Choose your PDF and write the name of each person who should sign.',
      'Turn to the right page, add a box for a signature, a name or a date, and drag it into place.',
      'Save the request and send the file by email or chat.',
      'The other person opens the file on this page, signs, and sends the new file back, or on to the next person.',
    ],
    opens: 'PDF, also with a password if you know it',
    saves: 'PDF, with a record page at the end',
    limits: [
      'BitKit cannot send the file, remind anybody or tell you when it is signed. You send it and receive it yourself.',
      'Nobody checks who signs, and the file can still be changed later. This is not a certified digital signature.',
      'Up to ten people, one after the other. Each must sign the newest copy, because separate copies cannot be joined later.',
      'Do not add or take out pages between sending and signing. The request then no longer fits the file.',
    ],
    questions: [
      {
        q: 'What is on the record page?',
        a: 'The name of the document, your message, a line for each person with their signature and the time, and a fingerprint of the file you started from. The time comes from the clock of each person’s device.',
      },
      {
        q: 'Is this a legal signature?',
        a: 'For many everyday agreements a drawn signature is enough, but some papers need a certified digital signature. Ask the person who needs the document what they accept.',
      },
      {
        q: 'Do they need an account?',
        a: 'No. They open the file in a browser, on a phone or a computer. The last page of the file tells them where.',
      },
      {
        q: 'I only want to sign something myself. Is this the right tool?',
        a: 'No. Use [[pdf]] for that. It puts your signature on the page without a request or a record page.',
      },
    ],
  },
  hi: {
    steps: [
      'अपनी PDF चुनें और हर हस्ताक्षर करने वाले का नाम लिखें।',
      'सही पेज पर जाएँ, हस्ताक्षर, नाम या तारीख़ का बॉक्स जोड़ें, और खींचकर जगह पर रखें।',
      'अनुरोध सहेजें और फ़ाइल ईमेल या चैट से भेजें।',
      'दूसरा व्यक्ति इसी पेज पर फ़ाइल खोलकर हस्ताक्षर करता है, और नई फ़ाइल आपको लौटाता है या अगले व्यक्ति को भेजता है।',
    ],
    opens: 'PDF, पासवर्ड पता हो तो पासवर्ड वाली भी',
    saves: 'PDF, जिसके आख़िर में रिकॉर्ड पेज होता है',
    limits: [
      'BitKit फ़ाइल नहीं भेज सकता, याद नहीं दिला सकता, और हस्ताक्षर होने पर बता नहीं सकता। भेजना और वापस लेना आपको खुद करना है।',
      'हस्ताक्षर करने वाले की पहचान कोई नहीं जाँचता, और फ़ाइल बाद में बदली जा सकती है। यह प्रमाणित डिजिटल हस्ताक्षर नहीं है।',
      'दस लोगों तक, एक के बाद एक। हर कोई सबसे नई कॉपी पर हस्ताक्षर करे, क्योंकि अलग कॉपियाँ बाद में जोड़ी नहीं जा सकतीं।',
      'भेजने और हस्ताक्षर के बीच पेज न जोड़ें और न हटाएँ। फिर अनुरोध फ़ाइल से मेल नहीं खाता।',
    ],
    questions: [
      {
        q: 'रिकॉर्ड पेज पर क्या होता है?',
        a: 'दस्तावेज़ का नाम, आपका संदेश, हर व्यक्ति की लाइन जिसमें हस्ताक्षर और समय होता है, और उस फ़ाइल की पहचान जिससे आपने शुरुआत की। समय हर व्यक्ति के डिवाइस की घड़ी से आता है।',
      },
      {
        q: 'क्या यह क़ानूनी हस्ताक्षर है?',
        a: 'रोज़ के कई समझौतों के लिए हाथ से बनाया हस्ताक्षर काफ़ी है, पर कुछ काग़ज़ों को प्रमाणित डिजिटल हस्ताक्षर चाहिए। जिसे दस्तावेज़ चाहिए, उससे पूछें कि क्या मान्य है।',
      },
      {
        q: 'क्या उन्हें अकाउंट चाहिए?',
        a: 'नहीं। वे फ़ाइल फ़ोन या कंप्यूटर के ब्राउज़र में खोलते हैं। कहाँ खोलनी है, यह फ़ाइल के आख़िरी पेज पर लिखा है।',
      },
      {
        q: 'मुझे सिर्फ़ खुद हस्ताक्षर करने हैं। क्या यह सही टूल है?',
        a: 'नहीं। उसके लिए [[pdf]] इस्तेमाल करें। वह बिना अनुरोध और बिना रिकॉर्ड पेज के आपका हस्ताक्षर पेज पर लगा देता है।',
      },
    ],
  },
}

export default notes
