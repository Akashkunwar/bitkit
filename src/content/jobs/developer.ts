import type { BothLanguages } from '.'

/** Developer jobs that are one choice among many inside a larger tool. */
const pages: BothLanguages = {
  '/chmod-calculator': {
    en: {
      about:
        'File permissions on Linux and macOS are written in two ways: as a number such as 755, or as letters such as rwxr-xr-x. Type either one and read both. Each digit stands for one group of people: the owner, the group, and everyone else.',
      steps: [
        'Type a number such as 644, or nine letters such as rw-r--r--.',
        'Read the four-digit number and the letters in the result.',
        'Use the number in your command: `chmod 644 notes.txt`.',
      ],
      questions: [
        {
          q: 'How do I work out a digit by hand?',
          a: 'Add up what is allowed: read is 4, write is 2 and run is 1. Read and write is 6, read and run is 5, all three is 7, and nothing is 0.',
        },
        {
          q: 'Which numbers are used most?',
          a: '644 for ordinary files, 600 for private files such as SSH keys, and 755 for folders and programs. A folder needs run, or nobody can open it.',
        },
        {
          q: 'Is 777 a bad idea?',
          a: 'Nearly always. It lets every user on the machine change the file. If a program cannot write somewhere, change the owner with chown instead.',
        },
        {
          q: 'What is the extra digit in 0755?',
          a: 'It holds the setuid, setgid and sticky bits. 0 means none of them. When one is on, its letter stands in place of an x: 4755 is rwsr-xr-x.',
        },
      ],
    },
    hi: {
      about:
        'Linux और macOS पर फ़ाइल की अनुमति दो तरह से लिखी जाती है: 755 जैसी संख्या में, या rwxr-xr-x जैसे अक्षरों में। कोई भी एक लिखें और दोनों देखें। हर अंक लोगों के एक समूह का है: मालिक, ग्रुप, और बाकी सब।',
      steps: [
        '644 जैसी संख्या लिखें, या rw-r--r-- जैसे नौ अक्षर।',
        'नतीजे में चार अंकों वाली संख्या और अक्षर देखें।',
        'संख्या को अपने कमांड में डालें: `chmod 644 notes.txt`।',
      ],
      questions: [
        {
          q: 'एक अंक ख़ुद कैसे निकालूँ?',
          a: 'जिसकी अनुमति है उसे जोड़ें: पढ़ना 4, लिखना 2, चलाना 1। पढ़ना और लिखना 6, पढ़ना और चलाना 5, तीनों 7, और कुछ नहीं तो 0।',
        },
        {
          q: 'कौन-सी संख्याएँ सबसे ज़्यादा काम आती हैं?',
          a: 'आम फ़ाइलों के लिए 644, SSH कुंजी जैसी निजी फ़ाइलों के लिए 600, और फ़ोल्डर व प्रोग्राम के लिए 755। फ़ोल्डर को चलाने की अनुमति चाहिए, वरना उसे कोई खोल नहीं सकता।',
        },
        {
          q: 'क्या 777 ग़लत है?',
          a: 'लगभग हमेशा। इससे मशीन का हर यूज़र फ़ाइल बदल सकता है। कोई प्रोग्राम कहीं लिख न पाए, तो इसकी जगह chown से मालिक बदलें।',
        },
        {
          q: '0755 में पहला अंक क्या है?',
          a: 'उसमें setuid, setgid और sticky बिट होते हैं। 0 यानी इनमें से कोई नहीं। कोई बिट चालू हो, तो x की जगह उसका अक्षर आता है: 4755 यानी rwsr-xr-x।',
        },
      ],
    },
  },

  '/http-status-codes': {
    en: {
      about:
        'A server answers every request with a three-digit number that says how it went. Type a code, such as 404 or 502, to see its official name. The first digit alone tells you most of the story, and the notes below explain the codes that people mix up.',
      steps: [
        'Type the code you saw, such as 503.',
        'Read its name in the result.',
        'Look at the first digit: 4 means the request was at fault, and 5 means the server was.',
      ],
      questions: [
        {
          q: 'What do the five groups mean?',
          a: '1xx: wait, more is coming. 2xx: it worked. 3xx: look at another address. 4xx: something is wrong with the request. 5xx: the server failed.',
        },
        {
          q: 'Should I use 301 or 302?',
          a: '301 when a page has moved for good, so browsers and search engines remember the new address. 302 when it is only for now. 308 and 307 mean the same two things, but also keep the method, so a POST stays a POST.',
        },
        {
          q: 'What is the difference between 401 and 403?',
          a: '401 means the server does not know who you are, so sign in. 403 means it knows, or does not care, and still says no.',
        },
        {
          q: 'What do 502, 503 and 504 tell me?',
          a: 'In 502 a server in the middle got a broken answer from the one behind it. In 503 the server is overloaded or down for work. In 504 the one behind did not answer in time.',
        },
        {
          q: 'Is 404 or 410 better for a page I deleted?',
          a: '410 says it is gone for good, and search engines may drop it a little sooner. 404 is fine too.',
        },
      ],
    },
    hi: {
      about:
        'सर्वर हर अनुरोध का जवाब तीन अंकों की एक संख्या से देता है, जो बताती है कि काम हुआ या नहीं। 404 या 502 जैसा कोई कोड लिखें और उसका आधिकारिक नाम देखें। सिर्फ़ पहला अंक ही काफ़ी कुछ बता देता है, और नीचे वे कोड समझाए गए हैं जिनमें लोग उलझते हैं।',
      steps: [
        'जो कोड दिखा उसे लिखें, जैसे 503।',
        'नतीजे में उसका नाम पढ़ें।',
        'पहला अंक देखें: 4 यानी गड़बड़ अनुरोध में है, और 5 यानी सर्वर में।',
      ],
      questions: [
        {
          q: 'पाँच समूहों का मतलब क्या है?',
          a: '1xx: रुकें, अभी और आ रहा है। 2xx: काम हो गया। 3xx: किसी दूसरे पते पर देखें। 4xx: अनुरोध में कुछ ग़लत है। 5xx: सर्वर से नहीं हुआ।',
        },
        {
          q: '301 लगाऊँ या 302?',
          a: 'पेज हमेशा के लिए हटा हो तो 301, ताकि ब्राउज़र और सर्च इंजन नया पता याद रखें। सिर्फ़ अभी के लिए हो तो 302। 308 और 307 का मतलब यही है, पर वे तरीका भी नहीं बदलते, यानी POST, POST ही रहता है।',
        },
        {
          q: '401 और 403 में क्या फ़र्क है?',
          a: '401 यानी सर्वर नहीं जानता कि आप कौन हैं, इसलिए साइन इन करें। 403 यानी पहचान से फ़र्क नहीं पड़ता, अनुमति नहीं है।',
        },
        {
          q: '502, 503 और 504 क्या बताते हैं?',
          a: '502 में बीच के सर्वर को पीछे वाले से ख़राब जवाब मिला। 503 में सर्वर पर बोझ ज़्यादा है या वह मरम्मत के लिए बंद है। 504 में पीछे वाले ने समय पर जवाब नहीं दिया।',
        },
        {
          q: 'हटाए हुए पेज के लिए 404 ठीक है या 410?',
          a: '410 कहता है कि पेज हमेशा के लिए गया, और सर्च इंजन उसे शायद थोड़ा जल्दी हटाएँ। 404 भी ठीक है।',
        },
      ],
    },
  },

  '/url-parser': {
    en: {
      about:
        'Paste a long web address and see what it is made of: the protocol, the host with its port, the path, and each query value on a line of its own. Values are decoded, so %20 is shown as a space. The address is only read, and nobody opens it.',
      steps: [
        'Paste the full address, with https:// in front.',
        'Read the parts on the right. Every value after the ? has its own line.',
        'Copy the list if you want to compare two links.',
      ],
      questions: [
        {
          q: 'What are the parts of a URL called?',
          a: 'In https://example.com/shop?size=2#reviews, https is the protocol, example.com the host, /shop the path, size=2 the query and #reviews the hash.',
        },
        {
          q: 'Which parts can I take out before I share a link?',
          a: 'Names such as utm_source, fbclid and gclid only tell a site where you came from. The page nearly always opens without them.',
        },
        {
          q: 'Does the server see the part after the #?',
          a: 'No. The browser keeps it and uses it to jump to a place on the page. Everything before it is sent.',
        },
        {
          q: 'How do I encode a value for a link?',
          a: 'Use the URL part of [[encode]]. It turns a space into %20 and does the same for other signs that have a meaning in a link.',
        },
      ],
    },
    hi: {
      about:
        'कोई लंबा वेब पता पेस्ट करें और देखें कि उसमें क्या-क्या है: प्रोटोकॉल, पोर्ट के साथ होस्ट, पाथ, और हर क्वेरी अपनी अलग पंक्ति में। मान पढ़ने लायक बना दिए जाते हैं, इसलिए %20 की जगह स्पेस दिखता है। पता सिर्फ़ पढ़ा जाता है, उसे खोला नहीं जाता।',
      steps: [
        'पूरा पता पेस्ट करें, आगे https:// के साथ।',
        'नतीजे में हिस्से पढ़ें। ? के बाद का हर मान अपनी पंक्ति में है।',
        'दो लिंक की तुलना करनी हो, तो सूची कॉपी कर लें।',
      ],
      questions: [
        {
          q: 'URL के हिस्सों के नाम क्या हैं?',
          a: 'https://example.com/shop?size=2#reviews में https प्रोटोकॉल है, example.com होस्ट, /shop पाथ, size=2 क्वेरी और #reviews हैश।',
        },
        {
          q: 'लिंक शेयर करने से पहले क्या हटा सकता हूँ?',
          a: 'utm_source, fbclid और gclid जैसे नाम साइट को सिर्फ़ यह बताते हैं कि आप कहाँ से आए। इनके बिना भी पेज लगभग हमेशा खुलता है।',
        },
        {
          q: 'क्या # के बाद का हिस्सा सर्वर को दिखता है?',
          a: 'नहीं। ब्राउज़र उसे अपने पास रखता है और पेज की सही जगह पर पहुँचाता है। उससे पहले का सब कुछ भेजा जाता है।',
        },
        {
          q: 'लिंक के लिए किसी मान को एनकोड कैसे करूँ?',
          a: '[[encode]] में URL वाला हिस्सा खोलें। वह स्पेस को %20 बनाता है, और लिंक में ख़ास मतलब रखने वाले बाकी निशानों को भी बदलता है।',
        },
      ],
    },
  },

  '/json-to-typescript': {
    en: {
      about:
        'Paste a piece of JSON, for example an answer from an API, and get a TypeScript type that describes it. Nested objects and lists are followed all the way down. The type is written from this one sample, so check it against what the API may also send.',
      steps: [
        'Paste valid JSON. If it is broken, [[json]] shows the line with the mistake.',
        'Read the type on the right. It changes as you type.',
        'Copy it into your code and give it a better name than Root.',
      ],
      questions: [
        {
          q: 'What about fields that are sometimes missing?',
          a: 'In a list, a field that some items lack gets a ? by itself. Elsewhere one sample cannot show it, so add the ? yourself, as in nickname?: string.',
        },
        {
          q: 'Why is a field typed as null?',
          a: 'Because it was null in your sample. Write what it can hold as well, such as string | null.',
        },
        {
          q: 'Does the type check the data when my program runs?',
          a: 'No. Types are gone once the code is built. To check real answers use a schema, which [[jsonkit]] can write from a sample.',
        },
      ],
    },
    hi: {
      about:
        'JSON का टुकड़ा पेस्ट करें, जैसे किसी API का जवाब, और उसके लिए TypeScript टाइप पाएँ। एक के अंदर एक रखे ऑब्जेक्ट और सूचियाँ भी पूरी पढ़ी जाती हैं। टाइप इसी एक नमूने से बनता है, इसलिए देख लें कि API और क्या भेज सकती है।',
      steps: [
        'सही JSON पेस्ट करें। उसमें गलती हो, तो [[json]] वह पंक्ति दिखाता है।',
        'नतीजे में टाइप पढ़ें। लिखते ही वह बदलता है।',
        'उसे अपने कोड में कॉपी करें और Root की जगह अच्छा नाम दें।',
      ],
      questions: [
        {
          q: 'जो फ़ील्ड कभी-कभी नहीं आते, उनका क्या?',
          a: 'सूची में जो फ़ील्ड कुछ चीज़ों में न हो, उस पर ? अपने आप लगता है। बाकी जगह एक नमूने से पता नहीं चलता, इसलिए ख़ुद ? लगाएँ, जैसे nickname?: string।',
        },
        {
          q: 'किसी फ़ील्ड का टाइप null क्यों है?',
          a: 'क्योंकि आपके नमूने में वह null था। उसमें और क्या आ सकता है वह भी लिखें, जैसे string | null।',
        },
        {
          q: 'क्या प्रोग्राम चलते समय यह टाइप डेटा जाँचता है?',
          a: 'नहीं। कोड बनने के बाद टाइप नहीं रहते। असली जवाब जाँचने के लिए स्कीमा लें, जिसे [[jsonkit]] नमूने से बना सकता है।',
        },
      ],
    },
  },

  '/sql-formatter': {
    en: {
      about:
        'Paste a query that sits on one long line and get it laid out, with each clause on its own line and the columns indented. It knows the dialects of the common databases. Only the layout changes: your query is never run and no database is contacted.',
      steps: [
        'Paste your SQL, or drop a .sql file.',
        'Choose your database if the query uses its own kind of quotes or comments.',
        'Press Format, then copy or download the result.',
      ],
      questions: [
        {
          q: 'Can formatting change what my query does?',
          a: 'It is not meant to: only spaces and line breaks move. Text inside quotes stays as you wrote it.',
        },
        {
          q: 'It asks me to choose a database. Why?',
          a: 'Databases read some quotes and comments in different ways. When a query could mean two things, the page asks and does not guess.',
        },
        {
          q: 'Can I make a query shorter again?',
          a: 'Yes. Press Minify. That helps when a query has to fit in a config file or a log.',
        },
        {
          q: 'Can it write SQL from my spreadsheet?',
          a: 'That is another tool: [[sqlgen]] turns CSV or JSON into INSERT and CREATE TABLE statements.',
        },
      ],
    },
    hi: {
      about:
        'एक ही लंबी पंक्ति में लिखी क्वेरी पेस्ट करें और उसे साफ़ जमी हुई पाएँ, हर हिस्सा अपनी पंक्ति में और कॉलम थोड़ा अंदर। यह आम डेटाबेस की बोलियाँ समझता है। बदलती सिर्फ़ सजावट है: क्वेरी चलाई नहीं जाती और किसी डेटाबेस से संपर्क नहीं होता।',
      steps: [
        'अपना SQL पेस्ट करें, या .sql फ़ाइल डालें।',
        'क्वेरी में किसी ख़ास डेटाबेस के कोट या कमेंट हों, तो अपना डेटाबेस चुनें।',
        '«सँवारें» दबाएँ, फिर नतीजा कॉपी या डाउनलोड करें।',
      ],
      questions: [
        {
          q: 'क्या इससे क्वेरी का काम बदल सकता है?',
          a: 'ऐसा नहीं होना चाहिए: सिर्फ़ स्पेस और पंक्तियाँ बदलती हैं। कोट के अंदर का टेक्स्ट वैसा ही रहता है।',
        },
        {
          q: 'यह डेटाबेस चुनने को क्यों कहता है?',
          a: 'कुछ कोट और कमेंट को अलग-अलग डेटाबेस अलग तरह से पढ़ते हैं। जब दो मतलब निकल सकते हों, तो यह पेज अंदाज़ा नहीं लगाता, पूछता है।',
        },
        {
          q: 'क्या क्वेरी को फिर से छोटा कर सकता हूँ?',
          a: 'हाँ। «छोटा करें» दबाएँ। जब क्वेरी को कॉन्फ़िग फ़ाइल या लॉग में रखना हो, तब यह काम आता है।',
        },
        {
          q: 'क्या यह मेरी स्प्रेडशीट से SQL बना सकता है?',
          a: 'उसके लिए दूसरा टूल है: [[sqlgen]] CSV या JSON से INSERT और CREATE TABLE बनाता है।',
        },
      ],
    },
  },

  '/user-agent-parser': {
    en: {
      about:
        'Every browser introduces itself with a line of text called the user agent. This page reads such a line and names the browser, its engine, the operating system and the kind of device. It starts with your own, and you can paste one from a server log or a bug report.',
      steps: [
        'Read what your own browser says about itself.',
        'Paste another line in the box to read that one.',
        'Press Use this browser to go back to your own.',
      ],
      questions: [
        {
          q: 'Why does every browser say Mozilla?',
          a: 'History. In the 1990s sites sent better pages to Mozilla browsers, so the others began to use the name too, and it stayed.',
        },
        {
          q: 'Why does Windows 11 show up as Windows 10?',
          a: 'Browsers have stopped updating that part of the line, so both say Windows NT 10.0. The line alone cannot tell them apart.',
        },
        {
          q: 'Can I trust it?',
          a: 'Only as a hint. Anyone can change the line, and many iPads say they are a Mac. To know if a feature works, test for the feature.',
        },
      ],
    },
    hi: {
      about:
        'हर ब्राउज़र अपना परिचय एक पंक्ति में देता है, जिसे यूज़र एजेंट कहते हैं। यह पेज ऐसी पंक्ति पढ़कर ब्राउज़र, उसका इंजन, ऑपरेटिंग सिस्टम और डिवाइस का प्रकार बताता है। शुरुआत आपके अपने ब्राउज़र से होती है, और सर्वर लॉग या बग रिपोर्ट से कोई और पंक्ति भी पेस्ट कर सकते हैं।',
      steps: [
        'देखें कि आपका ब्राउज़र अपने बारे में क्या कहता है।',
        'कोई और पंक्ति पढ़नी हो, तो उसे बॉक्स में पेस्ट करें।',
        'अपनी पंक्ति वापस लाने के लिए «Use this browser» दबाएँ।',
      ],
      questions: [
        {
          q: 'हर ब्राउज़र Mozilla क्यों लिखता है?',
          a: 'यह पुरानी बात है। 1990 के दशक में साइटें Mozilla ब्राउज़र को बेहतर पेज भेजती थीं, इसलिए बाकी ने भी यह नाम लिखना शुरू किया, और वह रह गया।',
        },
        {
          q: 'Windows 11, Windows 10 क्यों दिखता है?',
          a: 'ब्राउज़रों ने पंक्ति का वह हिस्सा बदलना बंद कर दिया है, इसलिए दोनों Windows NT 10.0 लिखते हैं। सिर्फ़ इस पंक्ति से फ़र्क पता नहीं चलता।',
        },
        {
          q: 'क्या इस पर भरोसा करूँ?',
          a: 'सिर्फ़ इशारे की तरह। यह पंक्ति कोई भी बदल सकता है, और कई iPad ख़ुद को Mac बताते हैं। कोई सुविधा चलती है या नहीं, यह जानने के लिए उसी सुविधा को जाँचें।',
        },
      ],
    },
  },

  '/jwt-decoder': {
    en: {
      about:
        'A JWT is a sign-in token made of three parts with dots between them. Paste one to read its header and its payload, with the times for issued and expires written as dates. The token stays on your device, which matters, because whoever holds a live token can sign in with it.',
      steps: [
        'Paste the token. It usually starts with eyJ.',
        'Read the header, the payload and the dates.',
        'To check the signature of an HS256 token, type its secret and press Verify.',
      ],
      questions: [
        {
          q: 'Is a JWT encrypted?',
          a: 'Usually not. The first two parts are only Base64, so anyone can read them. Never put a password in one.',
        },
        {
          q: 'It decodes, so is it valid?',
          a: 'Decoding proves nothing. A token is only valid if its signature is right and it has not expired. Your server has to check both.',
        },
        {
          q: 'What do iat, nbf and exp mean?',
          a: 'Issued at, not before and expires. They are Unix times in seconds, and are shown here as dates in UTC.',
        },
      ],
    },
    hi: {
      about:
        'JWT साइन इन का टोकन है, जिसके तीन हिस्से बिंदु से जुड़े होते हैं। एक पेस्ट करें और उसका हेडर और पेलोड पढ़ें। कब बना और कब ख़त्म होगा, ये समय तारीख़ में दिखते हैं। टोकन आपके डिवाइस पर ही रहता है, और यह ज़रूरी है, क्योंकि चालू टोकन जिसके पास हो वह उससे साइन इन कर सकता है।',
      steps: [
        'टोकन पेस्ट करें। वह आम तौर पर eyJ से शुरू होता है।',
        'हेडर, पेलोड और तारीख़ें पढ़ें।',
        'HS256 टोकन के दस्तख़त जाँचने हों, तो उसका सीक्रेट लिखें और Verify दबाएँ।',
      ],
      questions: [
        {
          q: 'क्या JWT एन्क्रिप्टेड होता है?',
          a: 'आम तौर पर नहीं। पहले दो हिस्से सिर्फ़ Base64 होते हैं, इसलिए उन्हें कोई भी पढ़ सकता है। उसमें पासवर्ड कभी न रखें।',
        },
        {
          q: 'टोकन खुल गया, तो क्या वह सही है?',
          a: 'खुलने से कुछ साबित नहीं होता। टोकन तभी सही है जब उसके दस्तख़त ठीक हों और समय न बीता हो। ये दोनों आपके सर्वर को जाँचने होते हैं।',
        },
        {
          q: 'iat, nbf और exp का मतलब क्या है?',
          a: 'कब बना, कब से चलेगा, और कब ख़त्म होगा। ये सेकंड में Unix समय हैं, और यहाँ UTC की तारीख़ में दिखते हैं।',
        },
      ],
    },
  },

  '/unix-timestamp-converter': {
    en: {
      about:
        'Computers often store a moment as the number of seconds since 1 January 1970 in UTC. Paste such a number to see the date in your own time zone and in others, or type a date to get the number. With the box empty, the page shows the time now, second by second.',
      steps: [
        'Paste a timestamp such as 1710000000, or type a date such as 2026-03-09T12:00:00Z.',
        'Choose your time zone, and compare it with the others in the list.',
        'Press any value to copy it.',
      ],
      questions: [
        {
          q: 'Is my number in seconds or milliseconds?',
          a: 'Count the digits. For dates in our time, 10 digits are seconds and 13 are milliseconds. The page tells the two apart by itself.',
        },
        {
          q: 'Which time zone does a timestamp have?',
          a: 'None. The number is the same everywhere on Earth. Only the date you read from it depends on the zone.',
        },
        {
          q: 'What is the year 2038 problem?',
          a: 'Old systems keep the number in 32 bits, and that runs out on 19 January 2038. Newer systems use 64 bits.',
        },
      ],
    },
    hi: {
      about:
        'कंप्यूटर अक्सर किसी पल को 1 जनवरी 1970 (UTC) से बीते सेकंड की संख्या में रखते हैं। ऐसी संख्या पेस्ट करें और अपने और दूसरे समय क्षेत्रों में तारीख़ देखें, या तारीख़ लिखकर संख्या पाएँ। बॉक्स खाली हो, तो अभी का समय दिखता है, हर सेकंड बदलता हुआ।',
      steps: [
        '1710000000 जैसा टाइमस्टैम्प पेस्ट करें, या 2026-03-09T12:00:00Z जैसी तारीख़ लिखें।',
        'अपना समय क्षेत्र चुनें, और सूची के बाकी क्षेत्रों से मिलाएँ।',
        'किसी भी मान को दबाकर कॉपी करें।',
      ],
      questions: [
        {
          q: 'मेरी संख्या सेकंड में है या मिलीसेकंड में?',
          a: 'अंक गिनें। आजकल की तारीख़ों के लिए 10 अंक यानी सेकंड और 13 अंक यानी मिलीसेकंड। यह पेज दोनों में फ़र्क ख़ुद कर लेता है।',
        },
        {
          q: 'टाइमस्टैम्प किस समय क्षेत्र का होता है?',
          a: 'किसी का नहीं। यह संख्या पूरी दुनिया में एक ही होती है। सिर्फ़ उससे पढ़ी गई तारीख़ क्षेत्र पर निर्भर है।',
        },
        {
          q: '2038 की समस्या क्या है?',
          a: 'पुराने सिस्टम यह संख्या 32 बिट में रखते हैं, जो 19 जनवरी 2038 को भर जाएगी। नए सिस्टम 64 बिट इस्तेमाल करते हैं।',
        },
      ],
    },
  },
}

export default pages
