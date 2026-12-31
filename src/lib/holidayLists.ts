import { toInput, type HolidaysOf } from './dates'

/**
 * Public holidays by country, to skip when counting working days.
 *
 * Most follow a rule, such as "the last Monday in May", so they are worked out
 * for any year. Those that follow the moon, or that a government names year by
 * year, are written down from the official list and stop where that list stops.
 *
 * Sources, read in December 2026: the DoPT holiday orders for 2026 and 2027
 * (India), mom.gov.sg (Singapore), gov.uk/bank-holidays (United Kingdom),
 * opm.gov (United States), canada.ca (Canada) and employment.govt.nz with the
 * Te Kāhui o Matariki Public Holiday Act 2022 (New Zealand).
 */

type Words = { en: string; hi: string }

/** `movedFrom` marks the day off in lieu of a holiday that falls on a weekend. */
type Rule = { id: string; name: Words; days: (year: number) => Date[]; movedFrom?: true }

export type HolidayList = {
  id: string
  name: Words
  /** ISO country, to put the visitor's own first. */
  country: string
  /** What the list leaves out, in one or two sentences. */
  note?: Words
  /** The last year with every holiday in it. Left out where all of them follow a rule. */
  until?: number
  /** The first year these rules are right for. */
  since: number
  rules: Rule[]
}

export type NamedDay = { id: string; name: Words; date: Date; moved: boolean }

const on = (month: number, day: number) => (year: number) => [new Date(year, month - 1, day)]

/** The nth weekday of a month, or the last one with n = -1. Sunday is 0. */
function nth(n: number, weekday: number, month: number) {
  return (year: number) => {
    if (n < 0) {
      const last = new Date(year, month, 0)
      return [new Date(year, month - 1, last.getDate() - ((last.getDay() - weekday + 7) % 7))]
    }
    const first = new Date(year, month - 1, 1).getDay()
    return [new Date(year, month - 1, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7)]
  }
}

/** Easter Sunday in the Gregorian calendar (the anonymous algorithm of 1876). */
export function easterSunday(year: number): Date {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const g = Math.floor((8 * b + 13) / 25)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(year, month - 1, day)
}

const easter = (offset: number) => (year: number) => {
  const sunday = easterSunday(year)
  return [new Date(year, sunday.getMonth(), sunday.getDate() + offset)]
}

/** Days that no rule gives: "2027-03-23". */
const listed =
  (...dates: string[]) =>
  (year: number) =>
    dates
      .filter((iso) => Number(iso.slice(0, 4)) === year)
      .map((iso) => new Date(year, Number(iso.slice(5, 7)) - 1, Number(iso.slice(8))))

const rule = (id: string, en: string, hi: string, days: Rule['days']): Rule => ({ id, name: { en, hi }, days })

const newYear = rule('new-year', "New Year's Day", 'नया साल', on(1, 1))
const goodFriday = rule('good-friday', 'Good Friday', 'गुड फ़्राइडे', easter(-2))
const easterMonday = rule('easter-monday', 'Easter Monday', 'ईस्टर सोमवार', easter(1))
const labour = rule('labour', 'Labour Day', 'मज़दूर दिवस', on(5, 1))
const ascension = rule('ascension', 'Ascension Day', 'असेंशन दिवस', easter(39))
const whitMonday = rule('whit-monday', 'Whit Monday', 'व्हिट सोमवार', easter(50))
const christmas = rule('christmas', 'Christmas Day', 'क्रिसमस', on(12, 25))
const boxing = rule('boxing', 'Boxing Day', 'बॉक्सिंग डे', on(12, 26))
const earlyMay = rule('early-may', 'Early May bank holiday', 'मई की शुरुआत की बैंक छुट्टी', nth(1, 1, 5))
const spring = rule('spring', 'Spring bank holiday', 'वसंत की बैंक छुट्टी', nth(-1, 1, 5))
const lateSummer = rule('summer', 'Summer bank holiday', 'गर्मियों की बैंक छुट्टी', nth(-1, 1, 8))
const stPatrick = rule('st-patrick', "St Patrick's Day", 'सेंट पैट्रिक दिवस', on(3, 17))

type Moving = 'next' | 'nearest'

/**
 * Adds the day off in lieu when a holiday falls on a weekend: the next weekday
 * that is not a holiday already ('next'), or Friday for a Saturday ('nearest').
 */
function withMoved(moving: Moving, rules: Rule[], keep: string[] = []): Rule[] {
  // Every rule asks about the same year in turn.
  let known: { year: number; days: Map<string, Date> } | null = null
  const shifts = (year: number): Map<string, Date> => {
    if (known?.year === year) return known.days
    const all = rules.flatMap(({ id, days }) => days(year).map((date) => ({ id, date })))
    const taken = new Set(all.map(({ date }) => toInput(date)))
    const out = new Map<string, Date>()
    for (const { id, date } of all.sort((a, b) => a.date.getTime() - b.date.getTime())) {
      const weekday = date.getDay()
      if (keep.includes(id) || (weekday !== 0 && weekday !== 6)) continue
      let to = new Date(date)
      if (moving === 'nearest') to.setDate(to.getDate() + (weekday === 6 ? -1 : 1))
      else
        while (to.getDay() === 0 || to.getDay() === 6 || taken.has(toInput(to)))
          to = new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1)
      taken.add(toInput(to))
      out.set(id, to)
    }
    known = { year, days: out }
    return out
  }
  return [
    ...rules,
    ...rules
      .filter(({ id }) => !keep.includes(id))
      .map(({ id, name }): Rule => ({
        id,
        name,
        movedFrom: true,
        days: (year) => {
          const to = shifts(year).get(id)
          return to ? [to] : []
        },
      })),
  ]
}

/** 1 February when that is a Friday, otherwise the first Monday. */
const stBrigid = (year: number) => (new Date(year, 1, 1).getDay() === 5 ? [new Date(year, 1, 1)] : nth(1, 1, 2)(year))

const mondayBefore = (month: number, day: number) => (year: number) => {
  const limit = new Date(year, month - 1, day - 1)
  return [new Date(year, month - 1, day - 1 - ((limit.getDay() + 6) % 7))]
}

export const HOLIDAY_LISTS: HolidayList[] = [
  {
    id: 'in',
    name: { en: 'India: central government', hi: 'भारत: केंद्र सरकार' },
    country: 'IN',
    since: 2026,
    until: 2027,
    note: {
      en: 'These are the days for offices in Delhi. States and banks add days of their own, so put those below. Eid and Muharram can move by a day with the moon.',
      hi: 'ये दिल्ली के दफ़्तरों की छुट्टियाँ हैं। राज्यों और बैंकों की अपनी छुट्टियाँ भी होती हैं, उन्हें नीचे लिखें। ईद और मुहर्रम चाँद के हिसाब से एक दिन आगे-पीछे हो सकते हैं।',
    },
    rules: [
      rule('republic', 'Republic Day', 'गणतंत्र दिवस', on(1, 26)),
      rule('holi', 'Holi', 'होली', listed('2026-03-04', '2027-03-23')),
      rule('eid-fitr', 'Eid ul-Fitr', 'ईद-उल-फ़ित्र', listed('2026-03-21', '2027-03-10')),
      rule('ram-navami', 'Ram Navami', 'राम नवमी', listed('2026-03-26', '2027-04-15')),
      rule('mahavir', 'Mahavir Jayanti', 'महावीर जयंती', listed('2026-03-31', '2027-04-19')),
      goodFriday,
      rule('ambedkar', 'Ambedkar Jayanti', 'आंबेडकर जयंती', listed('2026-04-14')),
      rule('buddha', 'Buddha Purnima', 'बुद्ध पूर्णिमा', listed('2026-05-01', '2027-05-20')),
      rule('eid-adha', 'Eid al-Adha (Bakrid)', 'ईद-उल-अज़हा (बकरीद)', listed('2026-05-27', '2027-05-17')),
      rule('muharram', 'Muharram', 'मुहर्रम', listed('2026-06-26', '2027-06-16')),
      rule('independence', 'Independence Day', 'स्वतंत्रता दिवस', on(8, 15)),
      rule('milad', 'Milad-un-Nabi', 'मिलाद-उन-नबी', listed('2026-08-26', '2027-08-15')),
      rule('janmashtami', 'Janmashtami', 'जन्माष्टमी', listed('2026-09-04', '2027-08-25')),
      rule('gandhi', 'Gandhi Jayanti', 'गांधी जयंती', on(10, 2)),
      rule('dussehra', 'Dussehra', 'दशहरा', listed('2026-10-20', '2027-10-09')),
      rule('diwali', 'Diwali', 'दिवाली', listed('2026-11-08', '2027-10-29')),
      rule('guru-nanak', 'Guru Nanak Jayanti', 'गुरु नानक जयंती', listed('2026-11-24', '2027-11-14')),
      christmas,
    ],
  },
  {
    id: 'us',
    name: { en: 'United States: federal', hi: 'अमेरिका: संघीय' },
    country: 'US',
    since: 2022,
    note: {
      en: 'States and private companies may keep other days.',
      hi: 'राज्यों और निजी कंपनियों की छुट्टियाँ अलग हो सकती हैं।',
    },
    rules: withMoved('nearest', [
      newYear,
      rule('mlk', 'Martin Luther King Jr. Day', 'मार्टिन लूथर किंग जूनियर दिवस', nth(3, 1, 1)),
      rule('presidents', "Washington's Birthday", 'वॉशिंगटन का जन्मदिन', nth(3, 1, 2)),
      rule('memorial', 'Memorial Day', 'मेमोरियल डे', nth(-1, 1, 5)),
      rule('juneteenth', 'Juneteenth', 'जूनटीन्थ', on(6, 19)),
      rule('july-4', 'Independence Day', 'स्वतंत्रता दिवस', on(7, 4)),
      rule('labor', 'Labor Day', 'मज़दूर दिवस', nth(1, 1, 9)),
      rule('columbus', 'Columbus Day', 'कोलंबस दिवस', nth(2, 1, 10)),
      rule('veterans', 'Veterans Day', 'वेटरन्स डे', on(11, 11)),
      rule('thanksgiving', 'Thanksgiving', 'थैंक्सगिविंग', nth(4, 4, 11)),
      christmas,
    ]),
  },
  {
    id: 'gb-eng',
    name: { en: 'United Kingdom: England and Wales', hi: 'ब्रिटेन: इंग्लैंड और वेल्स' },
    country: 'GB',
    since: 2024,
    rules: withMoved('next', [newYear, goodFriday, easterMonday, earlyMay, spring, lateSummer, christmas, boxing]),
  },
  {
    id: 'gb-sct',
    name: { en: 'United Kingdom: Scotland', hi: 'ब्रिटेन: स्कॉटलैंड' },
    country: 'GB',
    since: 2024,
    rules: withMoved('next', [
      newYear,
      rule('jan-2', '2nd January', '2 जनवरी', on(1, 2)),
      goodFriday,
      earlyMay,
      spring,
      rule('world-cup', 'World Cup bank holiday', 'विश्व कप की बैंक छुट्टी', listed('2026-06-15')),
      rule('summer', 'Summer bank holiday', 'गर्मियों की बैंक छुट्टी', nth(1, 1, 8)),
      rule('st-andrew', "St Andrew's Day", 'सेंट एंड्रयू दिवस', on(11, 30)),
      christmas,
      boxing,
    ]),
  },
  {
    id: 'gb-nir',
    name: { en: 'United Kingdom: Northern Ireland', hi: 'ब्रिटेन: उत्तरी आयरलैंड' },
    country: 'GB',
    since: 2024,
    rules: withMoved('next', [
      newYear,
      stPatrick,
      goodFriday,
      easterMonday,
      earlyMay,
      spring,
      rule('boyne', 'Battle of the Boyne', 'बॉयन की लड़ाई का दिन', on(7, 12)),
      lateSummer,
      christmas,
      boxing,
    ]),
  },
  {
    id: 'ie',
    name: { en: 'Ireland', hi: 'आयरलैंड' },
    country: 'IE',
    since: 2023,
    note: {
      en: 'Good Friday is not a public holiday in Ireland, though many offices close.',
      hi: 'आयरलैंड में गुड फ़्राइडे सार्वजनिक छुट्टी नहीं है, हालाँकि कई दफ़्तर बंद रहते हैं।',
    },
    rules: [
      newYear,
      rule('st-brigid', "St Brigid's Day", 'सेंट ब्रिजिड दिवस', stBrigid),
      stPatrick,
      easterMonday,
      rule('may', 'May holiday', 'मई की छुट्टी', nth(1, 1, 5)),
      rule('june', 'June holiday', 'जून की छुट्टी', nth(1, 1, 6)),
      rule('august', 'August holiday', 'अगस्त की छुट्टी', nth(1, 1, 8)),
      rule('october', 'October holiday', 'अक्टूबर की छुट्टी', nth(-1, 1, 10)),
      christmas,
      rule('st-stephen', "St Stephen's Day", 'सेंट स्टीफ़न दिवस', on(12, 26)),
    ],
  },
  {
    id: 'ca',
    name: { en: 'Canada: federal', hi: 'कनाडा: संघीय' },
    country: 'CA',
    since: 2021,
    note: {
      en: 'Provinces differ. Easter Monday and the Civic Holiday in August are not included.',
      hi: 'प्रांतों की छुट्टियाँ अलग हैं। ईस्टर सोमवार और अगस्त का सिविक हॉलिडे इसमें नहीं हैं।',
    },
    rules: withMoved('next', [
      newYear,
      goodFriday,
      rule('victoria', 'Victoria Day', 'विक्टोरिया दिवस', mondayBefore(5, 25)),
      rule('canada', 'Canada Day', 'कनाडा दिवस', on(7, 1)),
      rule('labour-sep', 'Labour Day', 'मज़दूर दिवस', nth(1, 1, 9)),
      rule('truth', 'Truth and Reconciliation Day', 'सत्य और मेल-मिलाप दिवस', on(9, 30)),
      rule('thanksgiving', 'Thanksgiving', 'थैंक्सगिविंग', nth(2, 1, 10)),
      rule('remembrance', 'Remembrance Day', 'स्मरण दिवस', on(11, 11)),
      christmas,
      boxing,
    ]),
  },
  {
    id: 'au',
    name: { en: 'Australia: national', hi: 'ऑस्ट्रेलिया: राष्ट्रीय' },
    country: 'AU',
    since: 2024,
    note: {
      en: "Each state adds its own days, such as the King's Birthday, and some give a Monday off when Anzac Day falls on a weekend.",
      hi: 'हर राज्य की अपनी छुट्टियाँ भी हैं, जैसे राजा का जन्मदिन। एन्ज़ैक डे सप्ताहांत पर हो, तो कुछ राज्य सोमवार को छुट्टी देते हैं।',
    },
    rules: withMoved(
      'next',
      [
        newYear,
        rule('australia', 'Australia Day', 'ऑस्ट्रेलिया दिवस', on(1, 26)),
        goodFriday,
        easterMonday,
        rule('anzac', 'Anzac Day', 'एन्ज़ैक डे', on(4, 25)),
        christmas,
        boxing,
      ],
      ['anzac'],
    ),
  },
  {
    id: 'nz',
    name: { en: 'New Zealand', hi: 'न्यूज़ीलैंड' },
    country: 'NZ',
    since: 2024,
    until: 2035,
    note: {
      en: 'Each region also has an anniversary day of its own.',
      hi: 'हर इलाके का अपना सालगिरह दिवस भी होता है।',
    },
    rules: withMoved('next', [
      newYear,
      rule('jan-2', "Day after New Year's Day", 'नए साल का दूसरा दिन', on(1, 2)),
      rule('waitangi', 'Waitangi Day', 'वाइटांगी दिवस', on(2, 6)),
      goodFriday,
      easterMonday,
      rule('anzac', 'Anzac Day', 'एन्ज़ैक डे', on(4, 25)),
      rule('king', "King's Birthday", 'राजा का जन्मदिन', nth(1, 1, 6)),
      rule(
        'matariki',
        'Matariki',
        'मातारिकी',
        listed(
          ...['2024-06-28', '2025-06-20', '2026-07-10', '2027-06-25', '2028-07-14', '2029-07-06'],
          ...['2030-06-21', '2031-07-11', '2032-07-02', '2033-06-24', '2034-07-07', '2035-06-29'],
        ),
      ),
      rule('labour-oct', 'Labour Day', 'मज़दूर दिवस', nth(4, 1, 10)),
      christmas,
      boxing,
    ]),
  },
  {
    id: 'sg',
    name: { en: 'Singapore', hi: 'सिंगापुर' },
    country: 'SG',
    since: 2026,
    until: 2027,
    rules: [
      newYear,
      rule(
        'chinese-new-year',
        'Chinese New Year',
        'चीनी नया साल',
        listed('2026-02-17', '2026-02-18', '2027-02-06', '2027-02-07', '2027-02-08'),
      ),
      rule('hari-raya-puasa', 'Hari Raya Puasa', 'हरि राया पुआसा', listed('2026-03-21', '2027-03-10')),
      goodFriday,
      labour,
      rule('hari-raya-haji', 'Hari Raya Haji', 'हरि राया हाजी', listed('2026-05-27', '2027-05-17')),
      rule('vesak', 'Vesak Day', 'वेसाक दिवस', listed('2026-05-31', '2026-06-01', '2027-05-20')),
      rule('national', 'National Day', 'राष्ट्रीय दिवस', (year) => {
        const day = new Date(year, 7, 9)
        return day.getDay() === 0 ? [day, new Date(year, 7, 10)] : [day]
      }),
      rule('deepavali', 'Deepavali', 'दीपावली', listed('2026-11-08', '2026-11-09', '2027-10-28')),
      rule('christmas', 'Christmas Day', 'क्रिसमस', on(12, 25)),
    ],
  },
  {
    id: 'de',
    name: { en: 'Germany: all states', hi: 'जर्मनी: सभी राज्य' },
    country: 'DE',
    since: 2018,
    note: {
      en: 'Only the days that all states share. Add those of your own state below.',
      hi: 'सिर्फ़ वे दिन जो सभी राज्यों में हैं। अपने राज्य की छुट्टियाँ नीचे लिखें।',
    },
    rules: [
      newYear,
      goodFriday,
      easterMonday,
      labour,
      ascension,
      whitMonday,
      rule('unity', 'German Unity Day', 'जर्मन एकता दिवस', on(10, 3)),
      christmas,
      rule('christmas-2', 'Second day of Christmas', 'क्रिसमस का दूसरा दिन', on(12, 26)),
    ],
  },
  {
    id: 'fr',
    name: { en: 'France', hi: 'फ़्रांस' },
    country: 'FR',
    since: 2010,
    note: {
      en: 'Alsace and Moselle also have Good Friday and 26 December.',
      hi: 'अलज़ास और मोज़ेल में गुड फ़्राइडे और 26 दिसंबर की छुट्टी भी होती है।',
    },
    rules: [
      newYear,
      easterMonday,
      labour,
      rule('victory', 'Victory Day 1945', 'विजय दिवस 1945', on(5, 8)),
      ascension,
      whitMonday,
      rule('bastille', 'Bastille Day', 'बैस्टिल दिवस', on(7, 14)),
      rule('assumption', 'Assumption', 'असम्प्शन दिवस', on(8, 15)),
      rule('all-saints', "All Saints' Day", 'सर्व संत दिवस', on(11, 1)),
      rule('armistice', 'Armistice Day', 'युद्धविराम दिवस', on(11, 11)),
      christmas,
    ],
  },
  {
    id: 'eu-banks',
    name: { en: 'Euro area banks (TARGET)', hi: 'यूरो क्षेत्र के बैंक (TARGET)' },
    country: '',
    since: 2002,
    note: {
      en: 'The days on which banks in the euro area do not settle payments with each other.',
      hi: 'वे दिन जब यूरो क्षेत्र के बैंक आपस में भुगतान नहीं निपटाते।',
    },
    rules: [
      newYear,
      goodFriday,
      easterMonday,
      labour,
      christmas,
      rule('christmas-2', 'Second day of Christmas', 'क्रिसमस का दूसरा दिन', on(12, 26)),
    ],
  },
]

export const holidayList = (id: string): HolidayList | null => HOLIDAY_LISTS.find((list) => list.id === id) ?? null

/** Every holiday of a list in one calendar year, in order. */
export function holidaysIn(list: HolidayList, year: number): NamedDay[] {
  // New Year's Day of the next year can be given as the Friday before it.
  return [year - 1, year, year + 1]
    .flatMap((of) =>
      list.rules.flatMap(({ id, name, days, movedFrom }) =>
        days(of).map((date) => ({ id, name, date, moved: !!movedFrom })),
      ),
    )
    .filter(({ date }) => date.getFullYear() === year)
    .sort((a, b) => a.date.getTime() - b.date.getTime())
}

/** A list as a calendar for the sums in dates.ts, without the holidays the visitor works on. */
export function listCalendar(
  list: HolidayList,
  without: readonly string[],
  nameOf: (day: NamedDay) => string,
): HolidaysOf {
  const years = new Map<number, Map<number, string>[]>()
  return (year, month) => {
    let months = years.get(year)
    if (!months) {
      months = Array.from({ length: 12 }, () => new Map<number, string>())
      for (const day of holidaysIn(list, year)) {
        if (without.includes(day.id)) continue
        const names = months[day.date.getMonth()]
        if (!names.has(day.date.getDate())) names.set(day.date.getDate(), nameOf(day))
      }
      years.set(year, months)
    }
    return months[month]
  }
}

/** The years between these two that the list does not fully know. */
export function gapsIn(list: HolidayList, from: number, to: number): { before: boolean; after: boolean } {
  return { before: from < list.since, after: list.until !== undefined && to > list.until }
}
