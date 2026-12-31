/**
 * What the What's new page lists, newest first.
 *
 * Add a line to the newest release when a visitor would notice your change, in
 * everyday words and in both languages. Start a new release when the site is
 * published. `tools` holds the ids of tools that were new; the page shows their
 * current names. A tool no release names is shown with the newest one, so a new
 * tool appears here by itself. Before starting a new release, write the ids of
 * those tools into the old one. Lines may link a tool with [[id]] (see RichText).
 */
import type { Copy } from '../lib/outsideConnections'

export type Release = {
  /** The day it was published, as YYYY-MM-DD. */
  date: string
  title: Copy
  intro?: Copy
  tools?: string[]
  changes?: Copy[]
}

export const RELEASES: Release[] = [
  {
    date: '2026-12-23',
    title: { en: 'Repairs all over, and new tools', hi: 'हर जगह सुधार, और नए टूल' },
    intro: {
      en: 'A long list of repairs. These are the changes you are most likely to notice.',
      hi: 'सुधारों की लंबी सूची। ये वे बदलाव हैं जो आपको सबसे पहले दिखेंगे।',
    },
    tools: ['audioconvert', 'cycle'],
    changes: [
      {
        en: '[[image-pdf]] scans paper with your camera and makes the page flat, and takes PDFs next to photos. [[pdfview]] lets you copy words, follow links, zoom with two fingers, print, and read on dark pages. [[compare]] shows changed words, and an added page no longer upsets the rest.',
        hi: '[[image-pdf]] अब कैमरे से काग़ज़ स्कैन करके पेज सीधा करता है, और फ़ोटो के साथ PDF भी लेता है। [[pdfview]] में शब्द कॉपी करें, लिंक खोलें, दो उँगलियों से ज़ूम करें, छापें और गहरे पेज पर पढ़ें। [[compare]] बदले हुए शब्द दिखाता है, और जोड़ा गया पेज बाकी पेजों को नहीं बिगाड़ता।',
      },
      {
        en: '[[socialimg]] has sizes for TikTok, WhatsApp, Threads, Discord and Twitch, the 3:4 Instagram post, and any size you type. Your design is kept on your device, you can name a few, and one design can be saved at many sizes at once.',
        hi: '[[socialimg]] में अब TikTok, WhatsApp, Threads, Discord और Twitch के आकार, Instagram की 3:4 पोस्ट और आपका लिखा कोई भी आकार है। डिज़ाइन आपके डिवाइस पर रहता है, कई डिज़ाइन नाम देकर रख सकते हैं, और एक डिज़ाइन एक साथ कई आकारों में सेव होता है।',
      },
      {
        en: '[[svg]] saves an SVG at the exact size you type, as PNG, JPG, WebP or PDF, and turns a logo or drawing into real shapes. [[tailwind]] exports for Tailwind 3 and 4, CSS, SCSS and shadcn.',
        hi: '[[svg]] किसी SVG को आपके लिखे सटीक आकार में PNG, JPG, WebP या PDF बनाता है, और लोगो या चित्र को असली आकृतियों में बदलता है। [[tailwind]] अब Tailwind 3 और 4, CSS, SCSS और shadcn के लिए कोड देता है।',
      },
      {
        en: '[[gif]] also makes moving WebP and PNG files, opens a GIF or WebP with all its frames, and can fade, play backwards or there and back, and put words on frames. GIFs come out much smaller.',
        hi: '[[gif]] अब चलती WebP और PNG भी बनाता है, GIF या WebP के सारे फ़्रेम खोलता है, तस्वीरें धीरे-धीरे बदलता है, उल्टा या आना-जाना चलाता है और फ़्रेम पर शब्द लिखता है। GIF फ़ाइलें अब काफ़ी छोटी बनती हैं।',
      },
      {
        en: 'Money tools have grown. [[incometax]] has a page of its own with two years to choose from. [[mortgage]] has a month-by-month schedule and extra payments, and [[savings]] covers bank deposits and Sukanya Samriddhi. [[finance]] puts loans side by side and plans a SIP that grows, a withdrawal or a goal.',
        hi: 'पैसों के टूल बड़े हो गए हैं। [[incometax]] का अब अपना पेज है, दो सालों के विकल्प के साथ। [[mortgage]] में हर महीने की सूची और अतिरिक्त भुगतान हैं, और [[savings]] में बैंक जमा और सुकन्या समृद्धि भी है। [[finance]] में लोन की तुलना, बढ़ती SIP, हर महीने निकासी और लक्ष्य का हिसाब है।',
      },
      {
        en: '[[retirement]] is new: how much money life after work takes, how long your plan lasts, and what NPS pays out. [[salary]] turns a CTC into in-hand pay and works out gratuity. [[finance]] finds the XIRR of amounts on any date, and lets you choose how a yearly return is counted for a SIP. [[incometax]] takes deductions section by section and shows the tax in each slab.',
        hi: '[[retirement]] नया है: काम छोड़ने के बाद कितना पैसा चाहिए, आपकी योजना कब तक चलेगी और NPS से कितना मिलेगा। [[salary]] CTC से हाथ में आने वाला वेतन और ग्रेच्युटी निकालता है। [[finance]] किसी भी तारीख़ की रकमों का XIRR निकालता है, और SIP में सालाना रिटर्न कैसे गिना जाए यह आप चुन सकते हैं। [[incometax]] में कटौती धारा के हिसाब से भरें और हर स्लैब का टैक्स देखें।',
      },
      {
        en: '[[exchange]] can fetch today’s rate when you press a button, and only then. [[convert]] reads almost any date you paste and says how it read it.',
        hi: '[[exchange]] बटन दबाने पर, और सिर्फ़ तभी, आज की दर लाता है। [[convert]] लगभग हर तरह से लिखी तारीख़ पढ़ता है और बताता है कि उसे कैसे पढ़ा।',
      },
      {
        en: '[[gifedit]] is new: trim, crop, resize, speed up or reverse a GIF, and make the file smaller. You see the finished GIF after every change.',
        hi: '[[gifedit]] नया है: GIF को काटें, आकार और गति बदलें, उल्टा चलाएँ और फ़ाइल छोटी करें। हर बदलाव के बाद तैयार GIF दिखता है।',
      },
      {
        en: '[[mockup]] brings chats, posts, calls and stories onto one page. Chats have photos, times, ticks, dates and a dark look, and pictures come out sharp. Each one carries a small mock-up mark.',
        hi: '[[mockup]] में चैट, पोस्ट, कॉल और स्टोरी अब एक ही पेज पर हैं। चैट में फ़ोटो, समय, टिक, तारीख और गहरा रूप है, और तस्वीरें साफ़ बनती हैं। हर तस्वीर पर छोटा “नमूना” निशान रहता है।',
      },
      {
        en: '[[sitepreview]] shows your colours and fonts on a small website, and says where they are hard to read. [[contrast]] checks a whole palette at once.',
        hi: '[[sitepreview]] आपके रंग और फ़ॉन्ट एक छोटी वेबसाइट पर दिखाता है, और बताता है कि कहाँ पढ़ना मुश्किल है। [[contrast]] पूरा पैलेट एक साथ जाँचता है।',
      },
      {
        en: '[[appicons]] now makes the favicon too, from a picture, an SVG, letters or an emoji, and shows it in a browser tab and on phones. Design tools remember your settings and can share a design as a link.',
        hi: '[[appicons]] अब फ़ेविकॉन भी बनाता है, तस्वीर, SVG, अक्षर या इमोजी से, और उसे ब्राउज़र टैब और फ़ोन पर दिखाता है। डिज़ाइन के टूल आपकी सेटिंग याद रखते हैं और लिंक से शेयर होते हैं।',
      },
      {
        en: '[[notes]] has checklists you can tick, tags, earlier versions of a note, and a place where deleted notes wait for 30 days. On a phone a note opens on a screen of its own. Importing adds to your notes instead of replacing them.',
        hi: '[[notes]] में अब निशान लगाने वाली चेकलिस्ट, टैग, नोट के पुराने रूप, और मिटाए गए नोट के लिए 30 दिन की जगह है। फ़ोन पर नोट अपनी अलग स्क्रीन पर खुलता है। फ़ाइल लाने पर नोट जुड़ते हैं, बदलते नहीं।',
      },
      {
        en: '[[live]] can be a world clock: add the cities you need and see the time there, how far ahead or behind it is, and whether it is day or night.',
        hi: '[[live]] अब विश्व घड़ी भी है: अपने शहर जोड़ें और देखें कि वहाँ कितने बजे हैं, समय कितना आगे या पीछे है, और दिन है या रात।',
      },
      {
        en: '[[ocr]] reads scanned PDFs and many pictures in one go, in Hindi, English and 14 more languages. It turns and straightens the pages, and saves a PDF you can search.',
        hi: '[[ocr]] अब स्कैन की PDF और कई तस्वीरें एक साथ पढ़ता है, हिंदी, अंग्रेज़ी और 14 दूसरी भाषाओं में। यह पेज सीधे करता है और खोजी जा सकने वाली PDF सेव करता है।',
      },
      {
        en: '[[forms]] lets you fill a form on its own pages, says which answers do not fit, and fills one copy for each line of a sheet. It can also make a form out of a scan or a blank page.',
        hi: '[[forms]] में फ़ॉर्म उसी के पेज पर भरें। यह बताता है कि कौन सा जवाब नहीं बैठता, और शीट की हर लाइन से एक कॉपी भरता है। स्कैन या ख़ाली पेज से नया फ़ॉर्म भी बनता है।',
      },
      {
        en: '[[pages]] shows every page as a small picture. Tick, drag and turn pages across files, join photos with PDFs, split by size or bookmarks, and crop with a frame. [[shrink]] now keeps the text and makes only the pictures smaller.',
        hi: '[[pages]] में हर पेज छोटी तस्वीर की तरह दिखता है। पेजों पर निशान लगाएँ, उन्हें खींचें और घुमाएँ, फ़ोटो को PDF के साथ जोड़ें, आकार या बुकमार्क से बाँटें, और फ़्रेम से काटें। [[shrink]] अब टेक्स्ट बनाए रखता है और सिर्फ़ तस्वीरें छोटी करता है।',
      },
      {
        en: '[[office]] turns slides into real pages, can keep the look of a Word file, and brings pictures, links and footnotes along. Sheets keep their dates and currency, and wide ones turn sideways. It also opens OpenDocument, EPUB and e-mail files, and shows many files before it converts them.',
        hi: '[[office]] अब स्लाइड को असली पन्नों में बदलता है, Word फ़ाइल का रूप बनाए रख सकता है, और तस्वीरें, लिंक और फ़ुटनोट भी लाता है। शीट में तारीख और रकम सही दिखती हैं, और चौड़ी शीट आड़े पन्ने पर आती है। यह OpenDocument, EPUB और ई-मेल फ़ाइलें भी खोलता है, और बदलने से पहले हर फ़ाइल की झलक दिखाता है।',
      },
      {
        en: 'EMI, SIP, GST, percentage, BMI and compound interest each have a page of their own, with the formula and a worked example. GST now shows CGST, SGST and IGST. Developers get pages for [chmod](/chmod-calculator), [HTTP codes](/http-status-codes), [SQL](/sql-formatter) and more.',
        hi: 'EMI, SIP, GST, प्रतिशत, BMI और चक्रवृद्धि ब्याज, सबका अब अपना पेज है, सूत्र और हल किए उदाहरण के साथ। GST में अब CGST, SGST और IGST अलग दिखते हैं। डेवलपर के लिए [chmod](/chmod-calculator), [HTTP कोड](/http-status-codes), [SQL](/sql-formatter) और दूसरे पेज हैं।',
      },
      {
        en: 'Every game has tips, and answers to common questions under the board. How to play shows the tips too.',
        hi: 'हर गेम में अब सुझाव हैं, और बोर्ड के नीचे आम सवालों के जवाब। वही सुझाव “कैसे खेलें” में भी दिखते हैं।',
      },
      {
        en: 'The home page is much shorter, every category has a page of its own, and games are sorted by kind. Paste something on the home page and it offers the tools that can read it.',
        hi: 'होम पेज अब काफ़ी छोटा है, हर श्रेणी का अपना पेज है, और गेम प्रकार के हिसाब से छाँटे गए हैं। होम पेज पर कुछ पेस्ट करें, तो उसे पढ़ने वाले उपकरण सामने आ जाते हैं।',
      },
      {
        en: 'Search is the same everywhere now. It reads Hindi, and Hindi typed in English letters, it forgives small spelling mistakes, and it tells you when BitKit cannot do something, such as turning a PDF into Excel.',
        hi: 'खोज अब हर जगह एक जैसी है। यह हिंदी समझती है, अंग्रेज़ी अक्षरों में लिखी हिंदी भी, छोटी-मोटी वर्तनी की गलतियाँ सँभाल लेती है, और जो काम BitKit नहीं कर सकता वह साफ़ बताती है, जैसे PDF को Excel में बदलना।',
      },
      {
        en: 'The search answers sums, conversions and colours, such as 15% of 480 or 10 ft in m. Type compress pdf to 200kb and the tool opens with 200 KB filled in. For things that need a server, such as translation, it says why and shows the nearest tools.',
        hi: 'खोज अब हिसाब, इकाई और रंग का जवाब सीधे देती है, जैसे 15% of 480 या 10 ft in m। compress pdf to 200kb लिखें, तो उपकरण 200 KB भरकर खुलता है। जिन कामों के लिए सर्वर चाहिए, जैसे अनुवाद, उनकी वजह बताती है और सबसे नज़दीकी उपकरण दिखाती है।',
      },
      {
        en: 'Pinned tools can be put in order, sorted into folders, given short names, opened with the keys 1 to 9 and shared as a list with one link.',
        hi: 'पिन किए उपकरण अब क्रम में लगाए जा सकते हैं, फ़ोल्डरों में बाँटे जा सकते हैं, उन्हें छोटे नाम दिए जा सकते हैं, 1 से 9 की कुंजियों से खोले जा सकते हैं और एक लिंक से पूरी सूची शेयर हो सकती है।',
      },
      {
        en: 'Tools now have the names people search for. Case converter, Clean & extract text, Code formatter and Lorem ipsum took over from Text tools, Text lab and Glyphs. Old links and pins still open the right page.',
        hi: 'टूल के नाम अब वही हैं जो लोग खोजते हैं। Text tools, Text lab और Glyphs की जगह अब केस कन्वर्टर, टेक्स्ट साफ़ करना, कोड फ़ॉर्मैटर और लोरेम इप्सम हैं। पुराने लिंक और पिन सही पेज खोलते हैं।',
      },
      {
        en: '[[finish]] does the whole job for one photo: crop with handles or exact pixels, colours, 18 filters, text, borders and a circle, and the preview shows what will be saved.',
        hi: '[[finish]] में एक फ़ोटो का पूरा काम हो जाता है: कोनों से या सटीक पिक्सेल में क्रॉप, रंग, 18 फ़िल्टर, टेक्स्ट, बॉर्डर और गोल आकार। झलक में वही दिखता है जो सेव होगा।',
      },
      {
        en: 'Data & settings has a gear at the top of every page. There you can hide categories you do not use, or switch on Work mode to hide the games. The menu has a box to filter it.',
        hi: 'डेटा और सेटिंग के लिए अब हर पेज पर ऊपर गियर का बटन है। वहाँ से वे श्रेणियाँ छिपाएँ जो काम की नहीं, या “काम का मोड” चालू करके सारे गेम छिपाएँ। मेन्यू में छाँटने का बॉक्स भी है।',
      },
      {
        en: 'There are new categories for business, date and time, and files and security. If you switch on Recent results, what you make is kept for a day.',
        hi: 'व्यवसाय, तारीख़ और समय, और फ़ाइल और सुरक्षा के लिए नई श्रेणियाँ हैं। “हाल के नतीजे” चालू करें, तो आपका बनाया सब कुछ एक दिन तक मिलता है।',
      },
      {
        en: 'The home page has six short lists to start from, such as exam forms, a small shop or teaching. Drop a photo there and it asks what you want to do with it.',
        hi: 'होम पेज पर अब छह छोटी सूचियाँ हैं, जैसे परीक्षा के फ़ॉर्म, छोटी दुकान या पढ़ाना। वहाँ कोई फ़ोटो डालें, तो वह पूछता है कि उसका क्या करना है।',
      },
      {
        en: '[[transcribe]] turns a recording or a video into text and subtitles on your own device.',
        hi: '[[transcribe]] रिकॉर्डिंग या वीडियो को आपके अपने डिवाइस पर ही टेक्स्ट और सबटाइटल में बदलता है।',
      },
      {
        en: '[[speech]] opens PDF, Word and EPUB files, remembers where you stopped, and makes an MP3 without playing it first. [[dictation]] has its own page and keeps going when you pause.',
        hi: '[[speech]] अब PDF, Word और EPUB फ़ाइलें खोलता है, याद रखता है कि आप कहाँ रुके थे, और सुने बिना ही MP3 बना देता है। [[dictation]] का अब अपना पेज है, और वह रुकने पर भी चलता रहता है।',
      },
      {
        en: '[[audiojoin]] trims each clip, evens out how loud they are and saves MP3 too. [[beat]] has time signatures, accents and a flash on each beat.',
        hi: '[[audiojoin]] अब हर क्लिप काटता है, सबकी आवाज़ बराबर करता है और MP3 में भी सेव करता है। [[beat]] में ताल के प्रकार, पहली ताल पर ज़ोर और हर ताल पर चमक है।',
      },
      {
        en: '[[audio]] removes background noise, matches podcast loudness, works on one selected part, zooms in, and saves MP3 and more.',
        hi: '[[audio]] अब पीछे का शोर हटाता है, आवाज़ पॉडकास्ट के स्तर पर लाता है, सिर्फ़ चुने हिस्से पर काम करता है, ज़ूम करता है, और MP3 में भी सेव करता है।',
      },
      {
        en: '[[captions]] is now a full subtitle editor with your video beside it.',
        hi: '[[captions]] अब पूरा सबटाइटल एडिटर है, जिसमें वीडियो साथ में दिखता है।',
      },
      {
        en: '[[pdf]] has a real redact tool. A page with a black box is saved as a picture, so the words under the box are gone.',
        hi: '[[pdf]] में अब असली रिडैक्ट टूल है। काले बॉक्स वाला पेज तस्वीर बनकर सेव होता है, इसलिए बॉक्स के नीचे के शब्द सच में हट जाते हैं।',
      },
      {
        en: '[[pdf]] can change the words in a PDF, find private numbers and black them all out, and keep your signature if you want. You can now move and resize what you add, undo every step, and zoom. It also adds pages from other files, links and comments, and pages can be put in order by touch.',
        hi: '[[pdf]] अब PDF के शब्द बदल सकता है, निजी नंबर ढूँढकर सब एक साथ काले कर सकता है, और आप चाहें तो आपका हस्ताक्षर रख सकता है। जोड़ी हुई चीज़ें खिसकाई और छोटी-बड़ी की जा सकती हैं, हर कदम वापस लिया जा सकता है, और ज़ूम भी है। दूसरी फ़ाइलों के पेज, लिंक और टिप्पणियाँ भी जुड़ती हैं, और पेजों का क्रम उँगली से बदलता है।',
      },
      {
        en: 'PDFs made from Word files, Markdown and plain text now keep Hindi, Greek, Russian and other scripts.',
        hi: 'Word, Markdown और सादे टेक्स्ट से बनी PDF में अब हिंदी, ग्रीक, रूसी और दूसरी लिपियाँ सही आती हैं।',
      },
      {
        en: 'A PDF with a password opens inside every PDF tool now: type the password where you are. Bookmarks, form fields and the title stay when you join or change files, and watermarks, page numbers and form answers can be in Hindi and other scripts.',
        hi: 'पासवर्ड वाली PDF अब हर PDF टूल में वहीं खुलती है, बस पासवर्ड लिखें। फ़ाइलें जोड़ने या बदलने पर बुकमार्क, फ़ॉर्म के ख़ाने और शीर्षक बने रहते हैं, और वॉटरमार्क, पेज नंबर और फ़ॉर्म के जवाब हिंदी और दूसरी लिपियों में हो सकते हैं।',
      },
      {
        en: '[[pdfsign]] signs a PDF with a certificate file and shows whether a signed PDF was changed. Also new for PDFs: [[pdfflatten]], [[pdfcolours]], [[pdfclean]], [[pdfbookmarks]], [[pdfrepair]] and [[pdfa]].',
        hi: '[[pdfsign]] सर्टिफ़िकेट फ़ाइल से PDF पर हस्ताक्षर करता है और बताता है कि हस्ताक्षर वाली PDF बदली गई या नहीं। PDF के लिए और भी नए टूल: [[pdfflatten]], [[pdfcolours]], [[pdfclean]], [[pdfbookmarks]], [[pdfrepair]] और [[pdfa]]।',
      },
      {
        en: '[[compress]] makes PNG files much smaller, shows before and after side by side, and has ready sizes for bank, SSC, UPSC, NEET and PAN card photos and signatures. It resizes in percent or centimetres, adds borders, and saves a batch as one ZIP. When a picture cannot get smaller, you keep the original.',
        hi: '[[compress]] PNG को बहुत छोटा करता है, पहले और बाद की तस्वीर साथ दिखाता है, और बैंक, SSC, UPSC, NEET और पैन कार्ड की फ़ोटो और हस्ताक्षर के तैयार आकार देता है। प्रतिशत या सेंटीमीटर में आकार बदलता है, किनारा जोड़ता है और सब कुछ एक ZIP में देता है। तस्वीर और छोटी न हो सके तो मूल ही रहती है।',
      },
      {
        en: '[[cutout]] can cut out objects and products, not only people.',
        hi: '[[cutout]] अब सिर्फ़ लोगों को नहीं, चीज़ों और प्रोडक्ट को भी काटता है।',
      },
      {
        en: '[[strip]] cleans many photos at once, says which ones held a location, and leaves HEIC and AVIF pictures untouched too. You can keep the copyright and caption. [[exif]] now shows captions, rights, Content Credentials and whether the file says AI was used.',
        hi: '[[strip]] एक साथ कई फ़ोटो साफ़ करता है, बताता है कि किनमें लोकेशन थी, और HEIC और AVIF की तस्वीर भी नहीं बदलता। आप कॉपीराइट और कैप्शन रख सकते हैं। [[exif]] अब कैप्शन, अधिकार, Content Credentials और यह भी दिखाता है कि फ़ाइल AI के इस्तेमाल की बात कहती है या नहीं।',
      },
      {
        en: 'Blur and Pixelate in [[markup]] now really hide what is under them, and there is a solid Redact box for text.',
        hi: '[[markup]] में “धुंधला” और “पिक्सेल” अब नीचे की चीज़ सच में छिपाते हैं, और टेक्स्ट के लिए पूरा काला बॉक्स है।',
      },
      {
        en: '[[json]] keeps long numbers exactly as they are written.',
        hi: '[[json]] लंबी संख्याओं को ठीक वैसा ही रखता है जैसा वे लिखी हैं।',
      },
      {
        en: '[[health]] brings eight calculators together, and shows no BMI label for children and teenagers.',
        hi: '[[health]] में अब आठ कैलकुलेटर एक साथ हैं, और बच्चों व किशोरों के BMI पर कोई लेबल नहीं लगता।',
      },
      {
        en: '[[cite]] follows the official APA, MLA and Chicago rules.',
        hi: '[[cite]] अब APA, MLA और Chicago के आधिकारिक नियमों पर चलता है।',
      },
      {
        en: 'Notes open in two tabs no longer overwrite each other.',
        hi: 'दो टैब में खुले नोट अब एक-दूसरे को नहीं मिटाते।',
      },
      {
        en: '[[ocr]] and [[diagram]] no longer contact any other site. Each engine that has to be downloaded now asks on its own.',
        hi: '[[ocr]] और [[diagram]] अब किसी दूसरी साइट से नहीं जुड़ते। डाउनलोड होने वाला हर इंजन अब अलग से पूछता है।',
      },
      {
        en: 'Every game has badges to earn and a top ten with names for a shared phone, and most can be played with a game controller. Games ask before a board you are playing is thrown away, and [[bench]] and [[play]] stop when you leave the page.',
        hi: 'हर गेम में अब बैज हैं और एक ही फ़ोन पर खेलने वालों के लिए नामों वाला टॉप टेन, और ज़्यादातर गेम कंट्रोलर से भी खेले जा सकते हैं। चल रहा खेल मिटाने से पहले गेम पूछते हैं, और पेज छोड़ने पर [[bench]] और [[play]] रुक जाते हैं।',
      },
      {
        en: 'If the page reloads, many tools offer back the text you had typed, and many games let you carry on where you stopped.',
        hi: 'पेज फिर से लोड हो जाए, तो कई टूल आपका लिखा टेक्स्ट लौटाने का विकल्प देते हैं, और कई गेम वहीं से आगे खेले जा सकते हैं जहाँ आपने छोड़ा था।',
      },
      {
        en: '[[settings]] can put a password on a backup, get every tool ready for a trip without internet, forget which tools you opened, and really clear everything.',
        hi: '[[settings]] में अब बैकअप पर पासवर्ड लग सकता है, सफ़र से पहले सारे टूल बिना इंटरनेट के लिए तैयार हो सकते हैं, खोले हुए टूल की सूची मिट सकती है, और सब कुछ सच में साफ़ हो सकता है।',
      },
      {
        en: 'Sounds, videos, Office files and ZIP files can go from one tool to the next with Send to, and from your phone’s share menu to BitKit.',
        hi: 'आवाज़, वीडियो, Office और ZIP फ़ाइलें अब “यहाँ भेजें” से एक टूल से दूसरे टूल में जा सकती हैं, और फ़ोन के शेयर मेन्यू से BitKit में भी।',
      },
      {
        en: 'A new version waits until you press Reload, so work in progress is not lost.',
        hi: 'नया संस्करण अब तब तक रुकता है जब तक आप रीलोड न दबाएँ, इसलिए चल रहा काम नहीं खोता।',
      },
      {
        en: 'Pages open at the top on a phone, and the language can be changed from the menu.',
        hi: 'फ़ोन पर पेज अब ऊपर से खुलते हैं, और भाषा मेन्यू से बदली जा सकती है।',
      },
      {
        en: '[[pipelines]] run by themselves now: join, number and shrink PDFs, or get photos ready for a form, in one go. Six are ready to use, and you can send your own to someone else. A step never receives a file from other work any more.',
        hi: '[[pipelines]] अब अपने आप चलती हैं: PDF जोड़ना, नंबर देना और छोटी करना, या फ़ॉर्म के लिए फ़ोटो तैयार करना, सब एक बार में। छह तैयार मिलती हैं, और अपनी पाइपलाइन किसी को भेजी जा सकती है। अब किसी चरण में दूसरे काम की फ़ाइल नहीं पहुँचती।',
      },
      {
        en: '[[totp]] can lock your accounts with a passphrase, so nobody else at the computer can see your codes.',
        hi: '[[totp]] में अब खातों पर पासफ़्रेज़ लग सकता है, ताकि कंप्यूटर इस्तेमाल करने वाला कोई और आपके कोड न देख सके।',
      },
      {
        en: '[[totp]] adds accounts from a QR code, a picture of one or an otpauth link, also many at once from Google Authenticator, and makes codes of eight digits, sixty seconds or SHA-256.',
        hi: '[[totp]] में अब QR कोड, उसकी तस्वीर या otpauth लिंक से खाते जुड़ते हैं, Google Authenticator से कई एक साथ भी, और आठ अंकों, साठ सेकंड या SHA-256 वाले कोड भी बनते हैं।',
      },
      {
        en: '[[deadline]] knows the public holidays of ten countries, and working weeks with some Saturdays off, such as the second and fourth. It reads your own days off however you write them, and tells you when it cannot.',
        hi: '[[deadline]] अब दस देशों की छुट्टियाँ जानता है, और वे हफ़्ते भी जिनमें कुछ शनिवार बंद रहते हैं, जैसे दूसरा और चौथा। आपकी अपनी छुट्टियाँ किसी भी तरह लिखी हों, पढ़ लेता है, और न पढ़ पाए तो बता देता है।',
      },
      {
        en: '[[signrequest]] marks where other people sign a PDF. You send the file yourself, each person signs in their browser, and a record page is added at the end.',
        hi: '[[signrequest]] से PDF पर बताएँ कि किसे कहाँ हस्ताक्षर करने हैं। फ़ाइल आप खुद भेजते हैं, हर व्यक्ति अपने ब्राउज़र में हस्ताक्षर करता है, और आख़िर में रिकॉर्ड पेज जुड़ता है।',
      },
      {
        en: 'Ten calculators can be put on [your own website](/embed), with a link back to BitKit.',
        hi: 'दस कैलकुलेटर [आपकी अपनी वेबसाइट](/embed) पर लगाए जा सकते हैं, BitKit के लिंक के साथ।',
      },
      {
        en: 'The [privacy page](/privacy) shows how to check that files stay with you, and counts the requests this visit has made to other sites.',
        hi: '[निजता पेज](/privacy) बताता है कि फ़ाइलें आपके पास रहती हैं, यह खुद कैसे जाँचें, और गिनता है कि इस बार दूसरी साइटों से कितनी बार संपर्क हुआ।',
      },
      {
        en: 'The JSON, CSV, encoding, hash and PDF jobs also run on the command line, from the source code.',
        hi: 'JSON, CSV, एन्कोडिंग, हैश और PDF के काम अब सोर्स कोड से कमांड लाइन पर भी चलते हैं।',
      },
      {
        en: 'There are new pages to read: [guides](/guides), [about](/about), [terms](/terms), [licences](/licences) and the [roadmap](/roadmap).',
        hi: 'पढ़ने के लिए नए पेज हैं: [गाइड](/guides), [परिचय](/about), [शर्तें](/terms), [लाइसेंस](/licences) और [आगे की योजना](/roadmap)।',
      },
      {
        en: 'Remove and Clear now come with Undo. Image tools can copy the picture straight to a chat or a document, and [[image-convert]], [[strip]], [[rotate-flip]] and [[filters]] can do a whole folder at once.',
        hi: 'हटाने और साफ़ करने के बाद अब “पहले जैसा करें” मिलता है। तस्वीर वाले टूल तस्वीर को सीधे चैट या दस्तावेज़ के लिए कॉपी करते हैं, और [[image-convert]], [[strip]], [[rotate-flip]] और [[filters]] पूरा फ़ोल्डर एक साथ कर सकते हैं।',
      },
      {
        en: 'Developer and text tools have a Share button that makes a link with your text in it. On phones there is a bar at the bottom for home, search, pinned and recent tools.',
        hi: 'डेवलपर और टेक्स्ट टूल में शेयर बटन है, जो आपके टेक्स्ट वाला लिंक बनाता है। फ़ोन पर नीचे एक पट्टी है, जिसमें होम, खोज, पिन किए और हाल के टूल हैं।',
      },
      {
        en: '[[qr]] makes UPI payment codes, turns a list or a CSV file into as many as 500 codes at once, and keeps your colours, shapes and logo as a template.',
        hi: '[[qr]] अब UPI पेमेंट के कोड बनाता है, सूची या CSV फ़ाइल से एक साथ 500 तक कोड बनाता है, और आपके रंग, आकार और लोगो टेम्पलेट में सहेजता है।',
      },
      {
        en: '[[meet]] knows many more cities, keeps each person’s own working hours, suggests the fairest time, and sends the plan as a link or a calendar file.',
        hi: '[[meet]] में अब बहुत सारे शहर हैं और हर व्यक्ति के काम के घंटे अलग रख सकते हैं। यह सबके लिए सबसे ठीक समय सुझाता है, और योजना लिंक या कैलेंडर फ़ाइल से भेजी जा सकती है।',
      },
      {
        en: '[[links]] adds the country code to a WhatsApp number for you, and tells you when a number is too short.',
        hi: '[[links]] अब WhatsApp नंबर में देश का कोड ख़ुद जोड़ता है, और नंबर छोटा हो तो बताता है।',
      },
    ],
  },
  {
    date: '2026-12-01',
    title: { en: '43 new tools', hi: '43 नए टूल' },
    intro: {
      en: 'Mostly for developers, pictures and sound. Ten older tools also gained new tabs, among them [[regex]], [[password]] and [[pdf-text]].',
      hi: 'ज़्यादातर डेवलपर, तस्वीरों और आवाज़ के लिए। दस पुराने टूल में भी नए टैब जुड़े, जैसे [[regex]], [[password]] और [[pdf-text]]।',
    },
    // prettier-ignore
    tools: [
      'appicons', 'audio', 'audiojoin', 'bizdocs', 'codeimage', 'colorkey', 'csvkit', 'devicemock', 'encryptfile',
      'extract', 'filecheck', 'filters', 'fontview', 'gif', 'git', 'jsonkit', 'keys', 'layout', 'marketing', 'mdkit',
      'mock', 'network', 'palette', 'pdfinspect', 'pdflock', 'pdfpages', 'pdfview', 'placeholder', 'playground',
      'postfmt', 'profile', 'reference', 'request', 'salary', 'sheets', 'socialfit', 'socialimg', 'spectrum', 'sqlgen',
      'svgtools', 'textpdf', 'videoframes', 'videotransform',
    ],
  },
  {
    date: '2026-11-25',
    title: { en: 'More games and everyday tools', hi: 'और गेम, और रोज़ के टूल' },
    intro: {
      en: 'Several games were also corrected so that they follow their own rules.',
      hi: 'कई गेम भी सुधारे गए, ताकि वे अपने नियमों पर चलें।',
    },
    // prettier-ignore
    tools: [
      'beat', 'bench', 'blob', 'bound', 'cite', 'codes', 'dates', 'fuse', 'glyphs', 'haul', 'ink', 'letters', 'lists',
      'live', 'numbers', 'physics', 'pit', 'show', 'turf', 'workshop', 'wyrm',
    ],
  },
  {
    date: '2026-11-24',
    title: { en: 'Arcade and board games, and file helpers', hi: 'आर्केड और बोर्ड गेम, और फ़ाइल के सहायक' },
    // prettier-ignore
    tools: [
      'asteroids', 'blackjack', 'blast', 'blocks', 'boxes', 'brawl', 'breakout', 'captions', 'catch', 'climb',
      'connect', 'cycles', 'draughts', 'exchange', 'fifteen', 'figures', 'five', 'flap', 'guess', 'hangman', 'hex',
      'higher', 'hopper', 'imagediff', 'invaders', 'jsonquery', 'klondike', 'lander', 'ledge', 'lights', 'master',
      'maze', 'memory', 'mines', 'missile', 'mole', 'muncher', 'pegs', 'picture', 'pins', 'pong', 'push', 'raid',
      'rally', 'rename', 'repeat', 'reversi', 'ring', 'runner', 'seo', 'sheetsplit', 'ships', 'slide', 'snake',
      'squadron', 'stack', 'stationery', 'strip', 'sudoku', 'tanks', 'textlab', 'tictactoe', 'totp', 'towers', 'yacht',
    ],
  },
  {
    date: '2026-11-23',
    title: { en: 'Pictures, social posts and practice', hi: 'तस्वीरें, सोशल पोस्ट और अभ्यास' },
    intro: {
      en: 'You can also choose a name for each file you download, and give a QR code its own colours and shape.',
      hi: 'डाउनलोड होने वाली हर फ़ाइल का नाम भी चुन सकते हैं, और QR कोड को अपने रंग और आकार दे सकते हैं।',
    },
    // prettier-ignore
    tools: [
      'aim', 'cipher', 'clock', 'codetype', 'compare', 'craft', 'css', 'diagnose', 'docgap', 'har', 'imagefx',
      'imagelab', 'markup', 'mix', 'mockup', 'month', 'pairs', 'paper', 'party', 'play', 'playroom', 'sample',
      'sensors', 'shapes', 'sims', 'sitecopy', 'social', 'sort', 'tier', 'tree', 'typing', 'weeks',
    ],
  },
  {
    date: '2026-09-28',
    title: { en: 'A new look', hi: 'नया रूप' },
    intro: {
      en: 'A sidebar, a search box that opens with Ctrl K or ⌘K, and five colour themes.',
      hi: 'साइडबार, Ctrl K या ⌘K से खुलने वाली खोज, और पाँच रंग थीम।',
    },
    // prettier-ignore
    tools: [
      'barcode', 'calculator', 'collage', 'doc-image', 'finance', 'frame', 'image-convert', 'pdf-images',
      'rotate-flip', 'speech', 'units',
    ],
  },
  {
    date: '2026-09-10',
    title: { en: 'Documents', hi: 'दस्तावेज़' },
    tools: ['office', 'pdf-text', 'stamp', 'archive'],
  },
  {
    date: '2026-08-15',
    title: { en: 'BitKit opens', hi: 'BitKit की शुरुआत' },
    intro: {
      en: 'The first 61 tools, with undo, backups, menus in Hindi and a way to run several tools in a row.',
      hi: 'पहले 61 टूल, साथ में अनडू, बैकअप, हिंदी मेन्यू और कई टूल एक के बाद एक चलाने का तरीका।',
    },
    // prettier-ignore
    tools: [
      'age', 'ascii', 'base', 'boxdraw', 'carousel', 'chart', 'checksum', 'clipboard', 'compress', 'config', 'contrast',
      'convert', 'counter', 'cron', 'cutout', 'deadline', 'diagram', 'diff', 'emoji', 'encode', 'exif', 'favicon',
      'finish', 'forms', 'gradient', 'health', 'image-pdf', 'invoice', 'json', 'links', 'markdown', 'mdtable', 'media',
      'meet', 'meme', 'noise', 'notes', 'numwords', 'ocr', 'pages', 'passport', 'password', 'pdf', 'picker', 'pipelines',
      'qr', 'random', 'readability', 'record', 'regex', 'settings', 'shrink', 'soundmeter', 'styler', 'svg', 'table',
      'tailwind', 'text', 'timers', 'trip', 'vision',
    ],
  },
]

/** The ids of the tools that arrived with a release. `known` is every tool there is now. */
export function newTools(release: Release, known: string[]): string[] {
  if (release !== RELEASES[0]) return release.tools ?? []
  const named = new Set(RELEASES.flatMap(({ tools }) => tools ?? []))
  return [...(release.tools ?? []), ...known.filter((id) => !named.has(id))]
}
