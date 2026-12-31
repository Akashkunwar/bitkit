import type { StarterSetId } from './starterSets'

/** Tool id, then what it does for this job, in English and in Hindi. In the order the job needs them. */
export type StarterTool = [tool: string, en: string, hi: string]

export const STARTER_TOOLS: Record<StarterSetId, StarterTool[]> = {
  job: [
    ['stationery', 'Fill in a resume and print it.', 'रिज़्यूमे भरें और प्रिंट करें।'],
    ['readability', 'Check that a cover letter reads easily.', 'देखें कि कवर लेटर पढ़ने में आसान है या नहीं।'],
    ['passport', 'Get a sheet of passport photos ready to print.', 'पासपोर्ट फ़ोटो की शीट प्रिंट के लिए बनाएँ।'],
    ['compress', 'Bring a photo under the size the form allows.', 'फ़ोटो को फ़ॉर्म की तय सीमा से छोटा करें।'],
    ['image-pdf', 'Put photos of your certificates into one PDF.', 'प्रमाणपत्रों की फ़ोटो एक PDF में रखें।'],
    ['pages', 'Join your resume and certificates into one file.', 'रिज़्यूमे और प्रमाणपत्र एक फ़ाइल में जोड़ें।'],
    ['shrink', 'Make the PDF small enough to upload.', 'PDF को अपलोड करने लायक छोटा करें।'],
    ['pdf', 'Sign an offer letter without printing it.', 'ऑफ़र लेटर पर बिना प्रिंट किए हस्ताक्षर करें।'],
  ],
  exam: [
    [
      'compress',
      'Bring your photo and signature to the exact KB asked for.',
      'फ़ोटो और हस्ताक्षर को माँगे गए KB में लाएँ।',
    ],
    ['finish', 'Crop a photo of your signature.', 'हस्ताक्षर की फ़ोटो काटें।'],
    ['image-convert', 'Change a photo to JPG when the form refuses it.', 'फ़ॉर्म फ़ोटो न ले, तो उसे JPG में बदलें।'],
    ['image-pdf', 'Turn photos of your documents into one PDF.', 'दस्तावेज़ों की फ़ोटो से एक PDF बनाएँ।'],
    ['shrink', 'Get a scanned PDF under the upload limit.', 'स्कैन की हुई PDF को अपलोड की सीमा में लाएँ।'],
    ['forms', 'Fill in a PDF form without printing it.', 'PDF फ़ॉर्म बिना प्रिंट किए भरें।'],
    ['age', 'Work out your exact age on the cut-off date.', 'तय तारीख़ पर अपनी सही उम्र निकालें।'],
    ['pdflock', 'Take the password off a PDF you can open.', 'जो PDF आप खोल सकते हैं, उसका पासवर्ड हटाएँ।'],
  ],
  shop: [
    ['invoice', 'Make a GST bill and save it as a PDF.', 'GST बिल बनाएँ और PDF में सेव करें।'],
    ['bizdocs', 'Write a receipt, a quote or a purchase order.', 'रसीद, कोटेशन या खरीद ऑर्डर बनाएँ।'],
    ['convert', 'Add GST to a price, or take it out.', 'दाम में GST जोड़ें या निकालें।'],
    ['barcode', 'Print barcodes for your stock.', 'सामान के लिए बारकोड छापें।'],
    ['qr', 'Make a QR code for your link or your Wi-Fi.', 'अपने लिंक या Wi-Fi का QR कोड बनाएँ।'],
    ['links', 'Make a link that opens a WhatsApp chat with you.', 'ऐसा लिंक बनाएँ जो आपकी WhatsApp चैट खोले।'],
    ['cutout', 'Take the background off a product photo.', 'सामान की फ़ोटो से पीछे का हिस्सा हटाएँ।'],
    ['numwords', 'Write a cheque amount in words.', 'चेक की रकम शब्दों में लिखें।'],
  ],
  teacher: [
    ['random', 'Pick a name, or split a class into teams.', 'कोई एक नाम चुनें, या कक्षा को टीमों में बाँटें।'],
    ['timers', 'Show a countdown for a test.', 'टेस्ट के लिए उलटी गिनती दिखाएँ।'],
    ['paper', 'Print ruled, square or dotted sheets.', 'लाइन, चौखाने या बिंदु वाले पन्ने छापें।'],
    ['figures', 'Work out a grade average.', 'ग्रेड का औसत निकालें।'],
    ['chart', 'Turn marks into a chart.', 'अंकों से चार्ट बनाएँ।'],
    ['diagram', 'Draw a flowchart for a lesson.', 'पाठ के लिए फ़्लोचार्ट बनाएँ।'],
    ['pages', 'Join worksheets into one PDF.', 'वर्कशीट को एक PDF में जोड़ें।'],
    ['cite', 'Write a source in APA, MLA or Chicago style.', 'स्रोत को APA, MLA या Chicago शैली में लिखें।'],
  ],
  creator: [
    ['media', 'Cut a clip and burn in the subtitles.', 'क्लिप काटें और उस पर सबटाइटल लगाएँ।'],
    ['captions', 'Write and time subtitles next to your video.', 'वीडियो के साथ सबटाइटल लिखें और समय मिलाएँ।'],
    ['audio', 'Clean the noise out of a recording.', 'रिकॉर्डिंग से शोर हटाएँ।'],
    ['socialimg', 'Make a thumbnail, a post or a banner.', 'थंबनेल, पोस्ट या बैनर बनाएँ।'],
    ['socialfit', 'Fit one photo to every platform.', 'एक फ़ोटो को हर प्लेटफ़ॉर्म के आकार में लाएँ।'],
    ['cutout', 'Take the background off a photo.', 'फ़ोटो से पीछे का हिस्सा हटाएँ।'],
    ['carousel', 'Slice a wide picture into panels to swipe.', 'चौड़ी तस्वीर को स्वाइप करने वाले हिस्सों में काटें।'],
    ['counter', 'See if a caption fits before you post.', 'पोस्ट करने से पहले देखें कि कैप्शन समाएगा या नहीं।'],
  ],
  developer: [
    ['json', 'Format JSON and find the line that breaks it.', 'JSON को साफ़ करें और गड़बड़ वाली लाइन ढूँढें।'],
    ['encode', 'Decode a JWT, Base64 or a URL.', 'JWT, Base64 या URL को डिकोड करें।'],
    ['regex', 'Try a pattern on real text.', 'असली टेक्स्ट पर पैटर्न आज़माएँ।'],
    ['diff', 'Compare two versions line by line.', 'दो संस्करणों की लाइन-दर-लाइन तुलना करें।'],
    ['config', 'Change JSON to YAML or TOML, and back.', 'JSON को YAML या TOML में बदलें, और वापस भी।'],
    ['cron', 'See when a schedule will run next.', 'देखें कि शेड्यूल अगली बार कब चलेगा।'],
    ['password', 'Make a UUID, a token or a password.', 'UUID, टोकन या पासवर्ड बनाएँ।'],
    ['checksum', 'Check a download against its SHA-256.', 'डाउनलोड को उसके SHA-256 से मिलाएँ।'],
  ],
}
