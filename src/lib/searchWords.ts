/**
 * Words for the tool search: evening out spelling, and Hindi in both scripts.
 *
 * Most people here type Hindi in English letters ("photo ka size kam karna"),
 * and no two spell it alike. So a word is first reduced to how it sounds, and
 * then looked up in a short list that says what it means in the tools' own
 * words. A meaning only ever helps a tool to be found. It never rules one out.
 */

/** Lower case, with accents and Hindi spelling variants (फ़ोटो, फोटो) evened out. */
export function fold(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u093c]/g, '')
    .replace(/\u0901/g, '\u0902')
    .replace(/colou?r|colur/g, 'color')
    .normalize('NFC')
}

/** The words of a title or a search, evened out so that two spellings of one word compare as equal. */
export function words(value: string): string[] {
  return fold(value)
    .split(/[^\p{L}\p{M}\p{N}.+#]+/u)
    .map((word) => word.replace(/^[.#+]+|\.+$/g, ''))
    .filter(Boolean)
}

const HAS_LATIN = /[a-z]/

/** "awaaz", "awaz" and "avaj" sound the same, and so do "विडियो" and "वीडियो". */
function soundOf(word: string): string {
  if (HAS_LATIN.test(word)) {
    return word
      .replace(/aa+/g, 'a')
      .replace(/ee+|ii+/g, 'i')
      .replace(/oo+|uu+/g, 'u')
      .replace(/w/g, 'v')
      .replace(/z/g, 'j')
      .replace(/([b-df-hj-np-tv-z])\1+/g, '$1')
  }
  return word
    .replace(/ी/g, 'ि')
    .replace(/ू/g, 'ु')
    .replace(/ई/g, 'इ')
    .replace(/ऊ/g, 'उ')
    .replace(/ॉ/g, 'ा')
    .replace(/ऑ/g, 'आ')
}

/** What the tools call it: what people type. Several words before the colon are alternatives, the best one first. */
const NAMES = `
aadhaar: aadhar adhar adhaar आधार
age: umar umr umra aayu उम्र उमर आयु
birthday age: janm janam janamdin janmdin janmtithi जन्म जन्मदिन जन्मतिथि
date: tarikh tareekh tithi dinank तारीख तिथि दिनांक डेट
calendar month: calender कैलेंडर कैलेण्डर महीना mahina
time timer: samay vaqt समय टाइम
clock: ghadi ghari घड़ी
timer: टाइमर
alarm: अलार्म
stopwatch: स्टॉपवॉच
interest: byaj biyaj byaz sood ब्याज सूद
loan: karz karza rin udhar udhari कर्ज कर्जा ऋण लोन उधार
emi: kist kisht kishte किस्त किश्त ईएमआई
sip: एसआईपी
salary: tankha tankhwah tankhwa vetan pagar वेतन तनख्वाह सैलरी पगार
slip: parchi पर्ची स्लिप
receipt: rasid raseed raseedh रसीद
invoice bill: bil बिल इनवॉइस इन्वॉइस
challan: चालान
rent: kiraya kiraaya किराया
electricity: bijli बिजली
gst: जीएसटी
tax: टैक्स आयकर aaykar
currency money: paisa paise mudra rupya rupaya rupaye rupiya rupees rupee rupay पैसा पैसे मुद्रा रुपया रुपये रुपए रुपयों
dollar currency: डॉलर
price cost: daam dam kimat keemat bhav दाम कीमत भाव
cost: kharcha kharch खर्च खर्चा
discount: chhoot chhut छूट डिस्काउंट
percent: pratishat प्रतिशत परसेंट
profit margin: munafa labh मुनाफा लाभ
weight: vajan wajan vazan वजन
length height: lambai लंबाई
bmi: बीएमआई
home: होम
test: jaanch janch टेस्ट जांच
expense bill: khata khaata bahikhata खाता बहीखाता
area: zameen jameen jamin जमीन क्षेत्रफल
calculator: hisab hisaab ganit हिसाब गणित kalkuletar
number: ank sankhya nambar अंक संख्या नंबर
words: shabd shabdon शब्द शब्दों
text: टेक्स्ट पाठ
letter: chitthi chithi patra arji arzi avedan aavedan पत्र चिट्ठी अर्जी आवेदन
leave: chutti chhutti छुट्टी
signature sign: hastakshar dastkhat हस्ताक्षर दस्तखत साइन
photo: tasveer tasvir tasweer foto fotu photu chitra फोटो फोटू तस्वीर चित्र इमेज पिक्चर
background: baikgraund पृष्ठभूमि बैकग्राउंड
color: rang रंग कलर
video: vidio विडियो वीडियो
audio voice: awaz awaaz avaz dhwani dhvani आवाज ध्वनि ऑडियो
song: gana gaana gane gaane sangeet गाना गाने संगीत
ringtone: रिंगटोन
noise: shor शोर
pdf: पीडीएफ
word: वर्ड
excel: एक्सेल एक्सल
powerpoint: पावरपॉइंट पीपीटी
jpg: जेपीजी जेपीईजी
png: पीएनजी
gif: जिफ
zip: जिप
qr: क्यूआर
code: कोड
barcode: बारकोड
ocr: ओसीआर
mp3: एमपी3
mp4: एमपी4
link: लिंक
page: panna panne prishth पन्ना पन्ने पृष्ठ पेज
booklet: kitab pustak किताब पुस्तक
game: khel गेम खेल
players player: khiladi khiladiyon खिलाड़ी खिलाड़ियों
car driving: gaadi gadi gaari गाड़ी
race racing: रेस
running run: daud daudne दौड़ दौड़ने
snake: saap saanp samp सांप
chess: shatranj शतरंज
solitaire: tash taash ताश
maze: bhulbhulaiya भूलभुलैया
puzzle: paheli पहेली
sudoku: सुडोकू
dice: pasa paasa पासा लूडो ludo
coin: sikka सिक्का
typing: टाइपिंग
keyboard: कीबोर्ड
translate: anuvad anuwad अनुवाद
password: पासवर्ड
name: naam नाम
resume: रिज्यूमे रेज्यूमे सीवी
biodata resume: बायोडाटा
wedding: shaadi shadi vivah शादी विवाह
pregnancy: garbh garbhavastha गर्भ गर्भावस्था
period: mahvari mahwari masik माहवारी मासिक पीरियड
heart: dhadkan dharkan dil धड़कन दिल
breathing: saans सांस
sleep: neend नींद
fuel: petrol tel पेट्रोल डीजल तेल
trip: yatra safar यात्रा सफर
notes: नोट्स नोट
passport: पासपोर्ट
size resize: akar aakar साइज आकार
form: फॉर्म फार्म
cheque amount: चेक
amount: rashi rakam राशि रकम
camera: कैमरा
microphone mic: maik माइक
screen: स्क्रीन
record: rikard rikord रिकॉर्ड रिकॉर्डिंग
emoji: इमोजी
list: suchi soochi सूची लिस्ट
table: talika तालिका टेबल
chart: चार्ट ग्राफ
data: डेटा डाटा
white: safed safaid सफेद
round circle: gol गोल
invoice: dukan dukaan vyapar vyapaar दुकान व्यापार
difference compare: antar fark farq अंतर फर्क
days date: din dino दिन दिनों
certificate: सर्टिफिकेट प्रमाणपत्र
agreement: kararnama samjhauta करार करारनामा समझौता
copy: nakal नकल
card: कार्ड
scan: स्कैन स्कैनर
speed: raftar gati रफ्तार गति
calories: कैलोरी
map: naksha नक्शा
`

/** The same for verbs, by the part that stays the same: "jod" stands for jodna, jodo, jode and jodne. */
const DOING = `
merge join combine: jod mila जोड़ मिला
split cut trim crop: kat kaat काट
split: tod baant तोड़ बांट
remove delete: hata mita हटा मिटा
compress reduce: kam chhota chota chhoti choti ghata कम छोटा छोटी घटा
resize enlarge: bada badha बड़ा बढ़ा
rotate: ghuma घुमा
flip: palat ulta uchhal uchal पलट उल्टा उछाल
write type: likh लिख
read: padh पढ़
speak speech: bol sunao बोल सुनाओ
clean enhance sharpen: saaf saf साफ
enhance edit: sudhar सुधार
edit: sampadan एडिट संपादन संपादित
blur redact: chhupa chupa chhipa dhundhla छुपा छिपा धुंधला
unlock open: khol खोल
lock protect: taala ताला लॉक
fill: bhar भर
count: gin गिन
measure: naap maap नाप माप
find search: khoj dhundh dhoondh खोज ढूंढ
compare: tulna तुलना
learn: sikh seekh सीख
draw: drow ड्रॉ
fast speed: tez तेज
slow speed: dhima dheema धीमा
convert: rupantar parivart रूपांतर परिवर्त
`

/** Written as `soundOf` leaves them. */
const ENDINGS =
  /(?:kar|iye|iyen|aiye|ein|aen|ayen|aye|ana|ane|ao|na|ne|ni|no|en|ye|yen|a|e|i|o)$|(?:कर|ाइए|िए|ाएं|ाए|ाना|ाने|ाओ|ना|ने|नि|नें|एं|ए|ओ|ें|े|ो|ा|ि)$/

function readList(text: string): Map<string, string[]> {
  const list = new Map<string, string[]>()
  for (const line of text.trim().split('\n')) {
    const [means, typed] = line.split(':')
    for (const word of words(typed)) list.set(soundOf(word), means.split(' '))
  }
  return list
}

let names: Map<string, string[]> | undefined
let doing: Map<string, string[]> | undefined

const NONE: string[] = []
/** English words that only look like a Hindi verb. */
const ENGLISH = new Set(['mile', 'miles', 'nape', 'mapa', 'bole', 'todo'])
const known = new Map<string, string[]>()

function lookUp(word: string): string[] {
  names ??= readList(NAMES)
  doing ??= readList(DOING)
  const sound = soundOf(word)
  const direct = names.get(sound) ?? doing.get(sound)
  if (direct || ENGLISH.has(word)) return direct ?? NONE
  // "jodne", "jodo", "hataye": one or two endings on a verb.
  let stem = sound
  for (let i = 0; i < 2; i += 1) {
    const shorter = stem.replace(ENDINGS, '')
    if (shorter === stem || shorter.length < 2) break
    stem = shorter
    // "hataye" loses its own "a" on the way.
    const found = doing.get(stem) ?? doing.get(`${stem}a`) ?? doing.get(`${stem}ा`)
    if (found) return found
  }
  return NONE
}

/** What a Hindi word means in the tools' own words, best first. Empty for any other word. */
export function meanings(word: string): string[] {
  let found = known.get(word)
  if (!found) {
    found = lookUp(word)
    if (known.size > 5000) known.clear()
    known.set(word, found)
  }
  return found
}

/** Phrases that mean one thing, and the shorthand people type for a word. */
const SAYINGS: [RegExp, string][] = [
  [/(^| )power point(?= |$)/g, '$1powerpoint'],
  [/(^| )(?:na+m|नाम) (?:bada?l\S*|बदल\S*)/g, '$1rename'],
  [/(^| )e sign(?= |$)/g, '$1sign'],
  [/(^| )(?:kitne din|कितने दिन)(?: (?:bach|bak|बच|बाक)\S*)?/g, '$1days until'],
  // "do pdf ko ek karna": two into one.
  [/(^| )(?:ek (?:kar|bana)|एक (?:कर|बना))\S*/g, '$1merge'],
  [/(^| )to do(?= |$)/g, '$1todo'],
  // "do logon ka khel": a game for two people.
  [/(^| )(?:do|2|दो) (?:log|लोग|khiladi|खिलाडि|खिलाडी)\S*/g, '$12 players'],
  [/(^| )(?:hisa+b kita+b|हिसाब किताब)(?= |$)/g, '$1calculator'],
  [/(^| )(?:shor|शोर) (?:hata|हटा)\S*/g, '$1noise remover'],
]

export function sayings(list: string[]): string[] {
  let text = list.join(' ')
  for (const [typed, meant] of SAYINGS) text = text.replace(typed, meant)
  return text.split(' ').filter(Boolean)
}
