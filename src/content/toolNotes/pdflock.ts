import type { BilingualNotes } from '.'

const notes: BilingualNotes = {
  en: {
    steps: [
      'Drop a PDF. The page says whether it already has a password.',
      'Choose Protect, Change password, Remove password or Restrict only, and type the password.',
      'Download the new file and test it before you delete the old one.',
    ],
    opens: 'PDF',
    saves: 'PDF, locked with AES-256',
    limits: [
      'It does not guess or crack passwords. To remove one, you must know it.',
      'Limits such as “no printing” are a request that many apps ignore. Only an open password keeps people out.',
    ],
    questions: [
      {
        q: 'What are the open password and the owner password?',
        a: 'The open password is asked for before anything is shown. The owner password allows changing the limits on printing, copying and editing.',
      },
      {
        q: 'I forgot my password. Can you help?',
        a: 'No. Nobody can open the file without it, which is the point of the lock.',
      },
      {
        q: 'Will the other person be able to open it?',
        a: 'Yes, with the password, in any current PDF reader. Readers from before about 2010 may not support AES-256.',
      },
    ],
  },
  hi: {
    steps: [
      'PDF डालें। पेज बताता है कि उस पर पहले से पासवर्ड है या नहीं।',
      'Protect, Change password, Remove password या Restrict only चुनें और पासवर्ड लिखें।',
      'नई फ़ाइल डाउनलोड करें और पुरानी हटाने से पहले उसे जाँच लें।',
    ],
    opens: 'PDF',
    saves: 'PDF, AES-256 से बंद',
    limits: [
      'यह पासवर्ड का अंदाज़ा नहीं लगाता और उसे तोड़ता नहीं। हटाने के लिए पासवर्ड पता होना चाहिए।',
      '“छपाई मना है” जैसी रोक एक अनुरोध है जिसे कई ऐप नहीं मानते। लोगों को सिर्फ़ खोलने वाला पासवर्ड रोकता है।',
    ],
    questions: [
      {
        q: 'खोलने वाला और मालिक का पासवर्ड क्या हैं?',
        a: 'खोलने वाला पासवर्ड कुछ भी दिखाने से पहले पूछा जाता है। मालिक के पासवर्ड से छपाई, कॉपी और बदलाव की रोक बदली जा सकती है।',
      },
      {
        q: 'मैं पासवर्ड भूल गया। क्या मदद मिल सकती है?',
        a: 'नहीं। उसके बिना फ़ाइल कोई नहीं खोल सकता, और ताला इसी के लिए है।',
      },
      {
        q: 'क्या दूसरा व्यक्ति इसे खोल पाएगा?',
        a: 'हाँ, पासवर्ड से, आज के किसी भी PDF रीडर में। लगभग 2010 से पहले के रीडर में AES-256 शायद न चले।',
      },
    ],
  },
}

export default notes
