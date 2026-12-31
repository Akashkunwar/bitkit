import { plainDigits } from './digits'

/**
 * Phone numbers as people write them, brought to the form that works from any
 * country. "098765 43210" only means something inside India; WhatsApp and a
 * saved contact need 91 98765 43210.
 */

/** Country, calling code, and how many digits follow it. Lengths are a guide, used only to warn, never to refuse. */
const CODES = `
AF 93 9|AL 355 8-9|DZ 213 8-9|AS 1684 7|AD 376 6-9|AO 244 9|AI 1264 7|AG 1268 7|AR 54 10-11|AM 374 8|AW 297 7|AU 61 9
AT 43 7-13|AZ 994 9|BS 1242 7|BH 973 8|BD 880 8-10|BB 1246 7|BY 375 9|BE 32 8-9|BZ 501 7|BJ 229 8-10|BM 1441 7|BT 975 7-8
BO 591 8|BA 387 8-9|BW 267 7-8|BR 55 10-11|BN 673 7|BG 359 8-9|BF 226 8|BI 257 8|KH 855 8-9|CM 237 9|CA 1 10|CV 238 7
KY 1345 7|CF 236 8|TD 235 8|CL 56 9|CN 86 10-11|CO 57 10|KM 269 7|CG 242 9|CD 243 9|CK 682 5|CR 506 8|CI 225 10|HR 385 8-9
CU 53 8|CW 599 7-8|CY 357 8|CZ 420 9|DK 45 8|DJ 253 8|DM 1767 7|DO 1 10|EC 593 8-9|EG 20 8-10|SV 503 8|GQ 240 9|ER 291 7
EE 372 7-8|SZ 268 8|ET 251 9|FK 500 5|FO 298 6|FJ 679 7|FI 358 5-12|FR 33 9|GF 594 9|PF 689 8|GA 241 7-8|GM 220 7|GE 995 9
DE 49 6-11|GH 233 9|GI 350 8|GR 30 10|GL 299 6|GD 1473 7|GP 590 9|GU 1671 7|GT 502 8|GN 224 9|GW 245 9|GY 592 7|HT 509 8
HN 504 8|HK 852 8|HU 36 8-9|IS 354 7-9|IN 91 10|ID 62 7-12|IR 98 10|IQ 964 8-10|IE 353 7-9|IL 972 8-9|IT 39 6-11|JM 1876 7
JP 81 9-10|JO 962 8-9|KZ 7 10|KE 254 9|KI 686 5-8|XK 383 8-9|KW 965 8|KG 996 9|LA 856 8-10|LV 371 8|LB 961 7-8|LS 266 8
LR 231 7-9|LY 218 8-9|LI 423 7-9|LT 370 8|LU 352 4-11|MO 853 8|MG 261 9|MW 265 7-9|MY 60 8-10|MV 960 7|ML 223 8|MT 356 8
MH 692 7|MQ 596 9|MR 222 8|MU 230 7-8|YT 262 9|MX 52 10|FM 691 7|MD 373 8|MC 377 8-9|MN 976 8|ME 382 8|MS 1664 7|MA 212 9
MZ 258 8-9|MM 95 7-10|NA 264 8-9|NR 674 7|NP 977 8-10|NL 31 9|NC 687 6|NZ 64 8-10|NI 505 8|NE 227 8|NG 234 8-10|MK 389 8
MP 1670 7|NO 47 8|OM 968 8|PK 92 9-10|PW 680 7|PS 970 8-9|PA 507 7-8|PG 675 7-8|PY 595 8-9|PE 51 8-9|PH 63 8-10|PL 48 9
PT 351 9|PR 1 10|QA 974 8|RE 262 9|RO 40 9|RU 7 10|RW 250 9|WS 685 5-7|SM 378 6-10|ST 239 7|SA 966 9|SN 221 9|RS 381 8-9
SC 248 7|SL 232 8|SG 65 8|SX 1721 7|SK 421 9|SI 386 8|SB 677 5-7|SO 252 7-9|ZA 27 9|KR 82 8-10|SS 211 9|ES 34 9|LK 94 9
KN 1869 7|LC 1758 7|VC 1784 7|SD 249 9|SR 597 6-7|SE 46 7-9|CH 41 9|SY 963 8-9|TW 886 8-9|TJ 992 9|TZ 255 9|TH 66 8-9
TL 670 7-8|TG 228 8|TO 676 5-7|TT 1868 7|TN 216 8|TR 90 10|TM 993 8|TC 1649 7|TV 688 5-6|UG 256 9|UA 380 9|AE 971 8-9
GB 44 9-10|US 1 10|UY 598 8|VI 1340 7|UZ 998 9|VU 678 5-7|VE 58 10|VN 84 9-10|YE 967 7-9|ZM 260 9|ZW 263 8-10
`

export type CallingCode = { country: string; code: string; min: number; max: number }

export const CALLING_CODES: CallingCode[] = CODES.trim()
  .split(/[|\n]/)
  .map((row) => {
    const [country, code, length] = row.split(' ')
    const [min, max = min] = length.split('-').map(Number)
    return { country, code, min, max }
  })

const BY_COUNTRY = new Map(CALLING_CODES.map((entry) => [entry.country, entry]))
/** Several countries share +1 and +7. The one with the most people stands for the code. */
const MAIN = new Set(['US', 'RU', 'RE'])

export const callingCode = (country: string): CallingCode | undefined => BY_COUNTRY.get(country)

/** The 0 in front of a number at home is part of it here, and stays when calling from abroad. */
const KEEPS_ZERO = new Set(['IT', 'SM', 'CI', 'GA', 'CG', 'BJ'])
/** What people dial before a number at home, where it is not 0. */
const HOME_PREFIX: Record<string, string> = { RU: '8', KZ: '8', LT: '8', HU: '06' }

export type PhoneRead =
  | {
      ok: true
      /** Calling code and number, digits only. */
      digits: string
      code: string
      /** Null when several countries share the code and none was chosen. */
      country: string | null
      /** The number of digits does not fit that country. */
      doubt: 'short' | 'long' | null
      /** What the country expects, such as "10" or "8-9". */
      expected: string
    }
  | { ok: false; reason: 'empty' | 'country' | 'length' }

function fromCode(digits: string): CallingCode | null {
  let found: CallingCode | null = null
  for (const entry of CALLING_CODES) {
    if (!digits.startsWith(entry.code)) continue
    if (!found || entry.code.length > found.code.length || (entry.code === found.code && MAIN.has(entry.country)))
      found = entry
  }
  return found
}

const onlyCountry = (entry: CallingCode) =>
  CALLING_CODES.some((other) => other.code === entry.code && other !== entry) ? null : entry.country

function judge(entry: CallingCode, number: string, country: string | null): PhoneRead {
  const digits = entry.code + number
  // 15 is the most a phone number can have anywhere.
  if (digits.length > 15 || number.length < 4) return { ok: false, reason: 'length' }
  return {
    ok: true,
    digits,
    code: entry.code,
    country,
    doubt: number.length < entry.min ? 'short' : number.length > entry.max ? 'long' : null,
    expected: entry.min === entry.max ? String(entry.min) : `${entry.min}-${entry.max}`,
  }
}

/** The number without an extension, and the extension. */
function split(input: string): { main: string; extension: string } {
  const text = plainDigits(input).trim()
  const found = /^(.*\d.*?)[\s,;]*(?:\bextension|\bext|\bextn|\bx|#|एक्सटेंशन)\.?:?\s*(\d{1,6})\s*$/i.exec(text)
  return found ? { main: found[1], extension: found[2] } : { main: text, extension: '' }
}

/**
 * Reads a number for use from any country. `country` is where it belongs when it
 * is written without a calling code; empty when the visitor says the code is in it.
 */
export function readPhone(input: string, country: string): PhoneRead {
  const { main } = split(input)
  const international = /^\s*(\+|\(\s*\+|00)/.test(main)
  let digits = (international ? main.replace(/\(0\)/g, '') : main).replace(/\D/g, '')
  if (!digits) return { ok: false, reason: 'empty' }
  if (international) {
    if (!main.includes('+')) digits = digits.replace(/^00/, '')
    const entry = fromCode(digits)
    if (!entry) return { ok: false, reason: 'country' }
    return judge(entry, digits.slice(entry.code.length), onlyCountry(entry))
  }

  const home = callingCode(country)
  if (!home) {
    const entry = fromCode(digits)
    const read = entry ? judge(entry, digits.slice(entry.code.length), onlyCountry(entry)) : null
    // Without a + there is only the length to tell a full number from a local one.
    return read?.ok && !read.doubt ? read : { ok: false, reason: 'country' }
  }
  const fits = (length: number) => length >= home.min && length <= home.max
  if (!fits(digits.length)) {
    const prefix = HOME_PREFIX[country] ?? '0'
    const rest = digits.slice(home.code.length)
    if (digits.startsWith(home.code) && fits(rest.length)) digits = rest
    else if (digits.startsWith(prefix) && !KEEPS_ZERO.has(country)) digits = digits.slice(prefix.length)
  } else if (digits.startsWith('0') && !KEEPS_ZERO.has(country)) digits = digits.slice(1)
  return judge(home, digits, country)
}

/** For a contact: digits with the leading +, and an extension after a pause. */
export function dialable(input: string): string {
  const { main, extension } = split(input)
  const plus = /^\s*\(?\s*\+/.test(main)
  const digits = (plus ? main.replace(/\(0\)/g, '') : main).replace(/\D/g, '')
  if (!digits) return ''
  return `${plus ? '+' : ''}${digits}${extension ? `,${extension}` : ''}`
}
