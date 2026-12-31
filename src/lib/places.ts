import { stripAccents } from './glyphs'
import { listZones } from './liveClock'
import { countryName, countryOfZone, modernZone, usableZone } from './zones'

/**
 * Finding a place by the name people use for it.
 *
 * A time zone is named after one city, so India is only "Kolkata" and most of
 * the United States is four names. The list below adds the cities people look
 * for; every other zone the browser knows is offered under its own name.
 */

export type Place = { name: string; country: string; zone: string }

/** Name | Hindi | zone | other names and the short names of the zone. */
const CITIES = `
Mumbai|मुंबई|Asia/Kolkata|bombay ist
Delhi|दिल्ली|Asia/Kolkata|new delhi ncr ist नई दिल्ली
Bengaluru|बेंगलुरु|Asia/Kolkata|bangalore ist बंगलौर
Chennai|चेन्नई|Asia/Kolkata|madras ist
Kolkata|कोलकाता|Asia/Kolkata|calcutta ist कलकत्ता
Hyderabad|हैदराबाद|Asia/Kolkata|ist
Pune|पुणे|Asia/Kolkata|poona ist
Ahmedabad|अहमदाबाद|Asia/Kolkata|ist
Jaipur|जयपुर|Asia/Kolkata|ist
Lucknow|लखनऊ|Asia/Kolkata|ist
Kochi|कोच्चि|Asia/Kolkata|cochin ist
Chandigarh|चंडीगढ़|Asia/Kolkata|ist
Indore|इंदौर|Asia/Kolkata|ist
Surat|सूरत|Asia/Kolkata|ist
Nagpur|नागपुर|Asia/Kolkata|ist
Patna|पटना|Asia/Kolkata|ist
Gurugram|गुरुग्राम|Asia/Kolkata|gurgaon ist
Noida|नोएडा|Asia/Kolkata|ist
Goa|गोवा|Asia/Kolkata|panaji ist
Karachi|कराची|Asia/Karachi|pkt
Lahore|लाहौर|Asia/Karachi|pkt
Islamabad|इस्लामाबाद|Asia/Karachi|rawalpindi pkt
Dhaka|ढाका|Asia/Dhaka|dacca bst
Chittagong|चटगाँव|Asia/Dhaka|chattogram
Kathmandu|काठमांडू|Asia/Kathmandu|katmandu npt
Colombo|कोलंबो|Asia/Colombo|
Thimphu|थिम्फू|Asia/Thimphu|
Malé|माले|Indian/Maldives|male maldives
Kabul|काबुल|Asia/Kabul|
Dubai|दुबई|Asia/Dubai|gst gulf uae
Abu Dhabi|अबू धाबी|Asia/Dubai|gst gulf uae
Sharjah|शारजाह|Asia/Dubai|gst gulf uae
Doha|दोहा|Asia/Qatar|gulf
Riyadh|रियाद|Asia/Riyadh|gulf ksa
Jeddah|जेद्दा|Asia/Riyadh|gulf ksa mecca
Kuwait City|कुवैत सिटी|Asia/Kuwait|gulf
Muscat|मस्कट|Asia/Muscat|gulf
Manama|मनामा|Asia/Bahrain|gulf
Tehran|तेहरान|Asia/Tehran|
Baghdad|बगदाद|Asia/Baghdad|
Jerusalem|यरूशलम|Asia/Jerusalem|
Tel Aviv|तेल अवीव|Asia/Jerusalem|
Amman|अम्मान|Asia/Amman|
Beirut|बेरूत|Asia/Beirut|
Istanbul|इस्तांबुल|Europe/Istanbul|constantinople
Ankara|अंकारा|Europe/Istanbul|
Tashkent|ताशकंद|Asia/Tashkent|
Almaty|अल्माटी|Asia/Almaty|
Singapore|सिंगापुर|Asia/Singapore|sgt
Kuala Lumpur|कुआलालंपुर|Asia/Kuala_Lumpur|kl myt
Jakarta|जकार्ता|Asia/Jakarta|wib
Bali|बाली|Asia/Makassar|denpasar wita
Bangkok|बैंकॉक|Asia/Bangkok|
Hanoi|हनोई|Asia/Ho_Chi_Minh|
Ho Chi Minh City|हो ची मिन्ह सिटी|Asia/Ho_Chi_Minh|saigon
Manila|मनीला|Asia/Manila|
Yangon|यांगून|Asia/Yangon|rangoon
Phnom Penh|नोम पेन्ह|Asia/Phnom_Penh|
Hong Kong|हांगकांग|Asia/Hong_Kong|hkt
Shanghai|शंघाई|Asia/Shanghai|cst
Beijing|बीजिंग|Asia/Shanghai|peking cst
Shenzhen|शेनझेन|Asia/Shanghai|cst
Guangzhou|ग्वांगझू|Asia/Shanghai|canton cst
Taipei|ताइपे|Asia/Taipei|
Seoul|सियोल|Asia/Seoul|kst
Tokyo|टोक्यो|Asia/Tokyo|jst
Osaka|ओसाका|Asia/Tokyo|jst
Sydney|सिडनी|Australia/Sydney|aest aedt
Melbourne|मेलबर्न|Australia/Melbourne|aest aedt
Canberra|कैनबरा|Australia/Sydney|aest aedt
Brisbane|ब्रिस्बेन|Australia/Brisbane|aest
Perth|पर्थ|Australia/Perth|awst
Adelaide|एडिलेड|Australia/Adelaide|acst acdt
Auckland|ऑकलैंड|Pacific/Auckland|nzst nzdt
Wellington|वेलिंगटन|Pacific/Auckland|nzst nzdt
Suva|सूवा|Pacific/Fiji|fiji
London|लंदन|Europe/London|gmt bst uk britain england
Manchester|मैनचेस्टर|Europe/London|gmt bst uk britain england
Birmingham|बर्मिंघम|Europe/London|gmt bst uk britain england
Edinburgh|एडिनबरा|Europe/London|gmt bst uk britain scotland
Dublin|डबलिन|Europe/Dublin|
Lisbon|लिस्बन|Europe/Lisbon|
Paris|पेरिस|Europe/Paris|cet cest
Berlin|बर्लिन|Europe/Berlin|cet cest
Munich|म्यूनिख|Europe/Berlin|münchen cet cest
Frankfurt|फ्रैंकफर्ट|Europe/Berlin|cet cest
Hamburg|हैम्बर्ग|Europe/Berlin|cet cest
Amsterdam|एम्स्टर्डम|Europe/Amsterdam|cet cest holland
Brussels|ब्रसेल्स|Europe/Brussels|cet cest
Madrid|मैड्रिड|Europe/Madrid|cet cest
Barcelona|बार्सिलोना|Europe/Madrid|cet cest
Rome|रोम|Europe/Rome|cet cest
Milan|मिलान|Europe/Rome|cet cest
Zurich|ज़्यूरिख|Europe/Zurich|cet cest
Geneva|जिनेवा|Europe/Zurich|cet cest
Vienna|वियना|Europe/Vienna|cet cest
Prague|प्राग|Europe/Prague|cet cest
Warsaw|वारसॉ|Europe/Warsaw|cet cest
Budapest|बुडापेस्ट|Europe/Budapest|cet cest
Copenhagen|कोपेनहेगन|Europe/Copenhagen|cet cest
Stockholm|स्टॉकहोम|Europe/Stockholm|cet cest
Oslo|ओस्लो|Europe/Oslo|cet cest
Helsinki|हेलसिंकी|Europe/Helsinki|eet eest
Athens|एथेंस|Europe/Athens|eet eest
Bucharest|बुखारेस्ट|Europe/Bucharest|eet eest
Kyiv|कीव|Europe/Kyiv|kiev eet eest
Moscow|मॉस्को|Europe/Moscow|msk
Saint Petersburg|सेंट पीटर्सबर्ग|Europe/Moscow|msk
Cairo|काहिरा|Africa/Cairo|
Lagos|लागोस|Africa/Lagos|wat
Abuja|अबूजा|Africa/Lagos|wat
Accra|अक्रा|Africa/Accra|
Nairobi|नैरोबी|Africa/Nairobi|eat
Addis Ababa|अदीस अबाबा|Africa/Addis_Ababa|eat
Johannesburg|जोहान्सबर्ग|Africa/Johannesburg|joburg sast
Cape Town|केप टाउन|Africa/Johannesburg|sast
Durban|डरबन|Africa/Johannesburg|sast
Pretoria|प्रिटोरिया|Africa/Johannesburg|sast
Casablanca|कासाब्लांका|Africa/Casablanca|
Port Louis|पोर्ट लुइस|Indian/Mauritius|mauritius
New York|न्यूयॉर्क|America/New_York|nyc est edt eastern
Boston|बोस्टन|America/New_York|est edt eastern
Washington DC|वॉशिंगटन डीसी|America/New_York|est edt eastern
Atlanta|अटलांटा|America/New_York|est edt eastern
Miami|मियामी|America/New_York|est edt eastern florida
Philadelphia|फ़िलाडेल्फ़िया|America/New_York|est edt eastern
Toronto|टोरंटो|America/Toronto|est edt eastern
Ottawa|ओटावा|America/Toronto|est edt eastern
Montreal|मॉन्ट्रियल|America/Toronto|est edt eastern
Chicago|शिकागो|America/Chicago|cst cdt central
Dallas|डलास|America/Chicago|cst cdt central texas
Houston|ह्यूस्टन|America/Chicago|cst cdt central texas
Austin|ऑस्टिन|America/Chicago|cst cdt central texas
Winnipeg|विनिपेग|America/Winnipeg|cst cdt central
Denver|डेनवर|America/Denver|mst mdt mountain
Calgary|कैलगरी|America/Edmonton|mst mdt mountain
Phoenix|फ़ीनिक्स|America/Phoenix|mst arizona
San Francisco|सैन फ़्रांसिस्को|America/Los_Angeles|sf bay area pst pdt pacific california
Los Angeles|लॉस एंजिलिस|America/Los_Angeles|la pst pdt pacific california
San Jose, California|सैन होज़े, कैलिफ़ोर्निया|America/Los_Angeles|silicon valley pst pdt pacific
San Diego|सैन डिएगो|America/Los_Angeles|pst pdt pacific california
Seattle|सिएटल|America/Los_Angeles|pst pdt pacific
Las Vegas|लास वेगास|America/Los_Angeles|pst pdt pacific
Vancouver|वैंकूवर|America/Vancouver|pst pdt pacific
Anchorage|एंकरेज|America/Anchorage|alaska
Honolulu|होनोलूलू|Pacific/Honolulu|hawaii hst
Mexico City|मेक्सिको सिटी|America/Mexico_City|
São Paulo|साओ पाउलो|America/Sao_Paulo|brt
Rio de Janeiro|रियो डी जनेरियो|America/Sao_Paulo|brt
Buenos Aires|ब्यूनस आयर्स|America/Argentina/Buenos_Aires|
Santiago|सैंटियागो|America/Santiago|
Bogotá|बोगोटा|America/Bogota|
Lima|लीमा|America/Lima|
Caracas|कराकस|America/Caracas|
UTC|UTC|UTC|gmt zulu universal यूटीसी
`

type Entry = { en: string; hi: string; zone: string; country: string | null; names: string; more: string }

/**
 * Lower case, no accents, and `_` or `/` as a space, so that "sao paulo" finds São Paulo.
 * Many Hindi keyboards leave out the dot of क़ and write ँ as ं.
 */
function plain(text: string): string {
  return stripAccents(
    text
      .normalize('NFD')
      .replace(/\u093c/g, '')
      .replace(/\u0901/g, '\u0902'),
  )
    .toLowerCase()
    .replace(/[_/,.\s-]+/g, ' ')
    .trim()
}

/** What people call a country besides its name. */
const ALSO: Record<string, string> = {
  AE: 'emirates यूएई',
  CN: 'चीन',
  GB: 'england britain इंग्लैंड ब्रिटेन यूके',
  IN: 'bharat hindustan हिंदुस्तान',
  NL: 'holland',
  US: 'usa america अमेरिका यूएसए',
}

let entries: Entry[] | null = null

function allEntries(): Entry[] {
  if (entries) return entries
  const make = (en: string, hi: string, zone: string, more: string): Entry => {
    const country = countryOfZone(zone)
    const land = country
      ? `${countryName(country, 'en')} ${countryName(country, 'hi')} ${country} ${ALSO[country] ?? ''}`
      : ''
    return { en, hi, zone, country, names: `${plain(en)}|${plain(hi)}`, more: plain(`${more} ${land} ${zone}`) }
  }
  const cities = CITIES.trim()
    .split('\n')
    .map((line) => {
      const [en, hi, zone, more] = line.split('|')
      return make(en, hi, zone, more)
    })
    .filter((entry) => usableZone(entry.zone))
  const rest = listZones()
    .map(modernZone)
    .filter((zone) => zone.includes('/') && !zone.startsWith('Etc/'))
    .map((zone) => ({ zone, name: zone.split('/').pop()!.replaceAll('_', ' ') }))
    .filter(({ zone, name }) => !cities.some((entry) => entry.zone === zone && plain(entry.en).startsWith(plain(name))))
    .map(({ zone, name }) => {
      const country = countryOfZone(zone)
      // Asia/Qatar is named after its country, whose Hindi name the browser knows.
      const own = country && plain(countryName(country, 'en')) === plain(name)
      return make(name, own ? countryName(country, 'hi') : name, zone, '')
    })
  entries = [...cities, ...rest]
  return entries
}

function shown(entry: Entry, language: string): Place {
  return {
    name: language === 'hi' ? entry.hi : entry.en,
    country: entry.country ? countryName(entry.country, language) : '',
    zone: entry.zone,
  }
}

/** Offered before anything is typed. */
const POPULAR = ['Delhi', 'London', 'New York', 'Dubai', 'Singapore', 'San Francisco', 'Toronto', 'Sydney']

export function popularPlaces(language: string): Place[] {
  return POPULAR.map((name) => allEntries().find((entry) => entry.en === name))
    .filter((entry): entry is Entry => !!entry)
    .map((entry) => shown(entry, language))
}

/** IST, EST, GMT: whoever types one means the clock and not Istanbul. */
const CLOCK_NAME = /^([a-z]{1,4}t|msk|utc|wib|wita)$/

/** Places for what was typed: a city, an old name, a country, or a short name such as IST. */
export function findPlaces(query: string, language: string, limit = 8): Place[] {
  const wanted = plain(query)
  if (!wanted) return []
  const words = wanted.split(' ')
  const joined = words.join('')
  const ranked: { entry: Entry; score: number }[] = []
  for (const entry of allEntries()) {
    const names = entry.names.split('|')
    const more = ` ${entry.more} `
    let score = 0
    if (names.includes(wanted)) score = 100
    else if (more.includes(` ${wanted} `)) score = CLOCK_NAME.test(wanted) ? 95 : 80
    else if (names.some((name) => name.startsWith(wanted))) score = 90
    else if (names.some((name) => name.includes(` ${wanted}`))) score = 70
    else if (more.includes(` ${wanted}`)) score = 60
    // "Kathmandu, Nepal" and "newyork".
    else if (words.length > 1 && words.every((word) => ` ${names.join(' ')} ${more}`.includes(` ${word}`))) score = 50
    else if (joined.length > 3 && names.some((name) => name.replaceAll(' ', '').startsWith(joined))) score = 45
    else if (wanted.length > 2 && names.some((name) => name.includes(wanted))) score = 40
    if (score) ranked.push({ entry, score })
  }
  // The sort is stable, so equal ones stay in the order of the list, where the large cities come first.
  return ranked
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ entry }) => shown(entry, language))
}

/** The name to show for a zone nobody has named, in the visitor's language where there is one. */
export function placeForZone(zone: string, language: string): string {
  const now = modernZone(zone)
  const own = plain(now.split('/').pop() ?? now)
  const list = allEntries()
  const entry =
    list.find((item) => item.zone === now && plain(item.en).startsWith(own)) ?? list.find((item) => item.zone === now)
  if (entry) return language === 'hi' ? entry.hi : entry.en
  return now.split('/').pop()!.replaceAll('_', ' ')
}
