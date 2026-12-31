import { plainDigits } from './digits'
import { parseExact, toMoney } from './exact'
import { calendarFile, calendarStamp } from './links'

export type QrMode =
  | 'text'
  | 'url'
  | 'wifi'
  | 'upi'
  | 'email'
  | 'phone'
  | 'sms'
  | 'vcard'
  | 'mecard'
  | 'location'
  | 'event'
  | 'bitcoin'
  | 'facebook'
  | 'twitter'
  | 'youtube'

export type WifiConfig = {
  ssid: string
  password: string
  encryption: 'WPA' | 'WEP' | 'nopass'
  hidden: boolean
}

export type EmailConfig = {
  to: string
  subject: string
  body: string
}

/** Escape special characters per the WIFI: URI de-facto standard. */
function escapeWifi(value: string): string {
  return value.replaceAll(/([\\;,:"])/g, '\\$1')
}

export function wifiPayload(config: WifiConfig): string {
  const parts = [
    `WIFI:T:${config.encryption};`,
    `S:${escapeWifi(config.ssid)};`,
    config.encryption === 'nopass' ? '' : `P:${escapeWifi(config.password)};`,
    config.hidden ? 'H:true;' : '',
    ';',
  ]
  return parts.join('')
}

/** `a=1&b=2` with %20 for a space. URLSearchParams writes "+", which only web forms read as a space. */
function query(parts: Record<string, string>): string {
  return Object.entries(parts)
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&')
}

const withQuery = (address: string, parts: Record<string, string>) => {
  const text = query(parts)
  return text ? `${address}?${text}` : address
}

export function emailPayload(config: EmailConfig): string {
  const to = config.to.trim().replace(/[\s%?&#]/g, encodeURIComponent)
  // RFC 6068 wants both characters of a line break.
  const body = config.body.replace(/\r?\n/g, '\r\n')
  return withQuery(`mailto:${to}`, { subject: config.subject, body })
}

const dialled = (number: string) => plainDigits(number).replaceAll(/[^\d+]/g, '')

export function phonePayload(number: string): string {
  return `tel:${dialled(number)}`
}

export type UpiConfig = { id: string; name: string; amount: string; note: string }
export type UpiProblem = 'id' | 'name' | 'amount'

/** name@bank, the way every UPI app shows it. */
const UPI_ID = /^[a-z0-9._-]{2,256}@[a-z][a-z0-9]{1,63}$/i

/** What still stops a payment code from working, or null. An empty amount lets the payer type one. */
export function upiProblem({ id, name, amount }: UpiConfig): UpiProblem | null {
  if (!UPI_ID.test(plainDigits(id).trim())) return 'id'
  if (!name.trim()) return 'name'
  if (!amount.trim()) return null
  const value = parseExact(plainDigits(amount).replace(/[₹,\s]/g, ''))
  if (!value || value.n <= 0n || toMoney(value) === '0.00') return 'amount'
  // Paise are the smallest coin, so 10.005 cannot be paid.
  return (value.n * 100n) % value.d === 0n ? null : 'amount'
}

/** A payment request that UPI apps open with everything filled in. */
export function upiPayload(config: UpiConfig): string {
  if (upiProblem(config)) return ''
  const value = parseExact(plainDigits(config.amount).replace(/[₹,\s]/g, ''))
  // The @ stays as it is: some apps do not read %40 here.
  return `upi://pay?pa=${plainDigits(config.id).trim()}&${query({
    pn: tidy(config.name),
    am: value ? toMoney(value) : '',
    cu: 'INR',
    tn: tidy(config.note),
  })}`
}

/** Who a UPI code pays, so it can be checked before anyone opens it. */
export function parseUpiPayload(raw: string): UpiConfig | null {
  if (!/^upi:\/\/pay\b/i.test(raw.trim())) return null
  try {
    const found = new URL(raw.trim()).searchParams
    const id = found.get('pa') ?? ''
    if (!id) return null
    return { id, name: found.get('pn') ?? '', amount: found.get('am') ?? '', note: found.get('tn') ?? '' }
  } catch {
    return null
  }
}

export function smsPayload(number: string, message: string): string {
  const cleaned = dialled(number)
  return message ? `sms:${cleaned}?body=${encodeURIComponent(message)}` : `sms:${cleaned}`
}

export function urlPayload(url: string): string {
  const trimmed = url.trim()
  if (!trimmed) return ''
  return /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`
}

export type ContactFields = {
  first: string
  last: string
  org: string
  title: string
  mobile: string
  work: string
  email: string
  url: string
  street: string
  city: string
  zip: string
  country: string
}

function tidy(value: string): string {
  return value.replace(/\r?\n/g, ' ').trim()
}

function vcardEscape(value: string): string {
  return tidy(value).replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;')
}

function mecardEscape(value: string): string {
  return tidy(value).replace(/\\/g, '\\\\').replace(/[;:,]/g, '\\$&')
}

function contactHasIdentity(contact: ContactFields): boolean {
  return [contact.first, contact.last, contact.org, contact.mobile, contact.work, contact.email].some((part) =>
    tidy(part),
  )
}

export function vcardPayload(contact: ContactFields): string {
  if (!contactHasIdentity(contact)) return ''
  const first = tidy(contact.first)
  const last = tidy(contact.last)
  const org = tidy(contact.org)
  const name = [first, last].filter(Boolean).join(' ') || org
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${vcardEscape(last)};${vcardEscape(first)};;;`,
    `FN:${vcardEscape(name)}`,
  ]
  if (org) lines.push(`ORG:${vcardEscape(org)}`)
  if (tidy(contact.title)) lines.push(`TITLE:${vcardEscape(contact.title)}`)
  if (tidy(contact.mobile)) lines.push(`TEL;TYPE=CELL:${vcardEscape(plainDigits(contact.mobile))}`)
  if (tidy(contact.work)) lines.push(`TEL;TYPE=WORK:${vcardEscape(plainDigits(contact.work))}`)
  if (tidy(contact.email)) lines.push(`EMAIL:${vcardEscape(contact.email)}`)
  if (tidy(contact.url)) lines.push(`URL:${vcardEscape(urlPayload(contact.url))}`)
  if ([contact.street, contact.city, contact.zip, contact.country].some((part) => tidy(part))) {
    lines.push(
      `ADR:;;${vcardEscape(contact.street)};${vcardEscape(contact.city)};;${vcardEscape(contact.zip)};${vcardEscape(contact.country)}`,
    )
  }
  lines.push('END:VCARD')
  return lines.join('\n')
}

export function mecardPayload(contact: ContactFields): string {
  if (!contactHasIdentity(contact) && ![contact.url, contact.street, contact.title].some((part) => tidy(part)))
    return ''
  const parts = ['MECARD:']
  if (tidy(contact.last) || tidy(contact.first))
    parts.push(`N:${mecardEscape(contact.last)},${mecardEscape(contact.first)};`)
  const tel = tidy(contact.mobile) || tidy(contact.work)
  if (tel) parts.push(`TEL:${mecardEscape(plainDigits(tel))};`)
  if (tidy(contact.email)) parts.push(`EMAIL:${mecardEscape(contact.email)};`)
  if (tidy(contact.url)) parts.push(`URL:${mecardEscape(urlPayload(contact.url))};`)
  if (tidy(contact.org)) parts.push(`ORG:${mecardEscape(contact.org)};`)
  const address = [contact.street, contact.city, contact.zip, contact.country].map(tidy).filter(Boolean).join(' ')
  if (address) parts.push(`ADR:${mecardEscape(address)};`)
  if (tidy(contact.title)) parts.push(`NOTE:${mecardEscape(contact.title)};`)
  if (parts.length === 1) return ''
  parts.push(';')
  return parts.join('')
}

export function locationPayload(place: { query: string; lat: string; lng: string }): string {
  const lat = place.lat.trim()
  const lng = place.lng.trim()
  if (lat && lng && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) return `geo:${lat},${lng}`
  const query = place.query.trim()
  if (!query) return ''
  return `https://maps.google.com/?q=${encodeURIComponent(query)}`
}

export function eventPayload(event: { title: string; start: string; end: string; location: string }): string {
  const title = tidy(event.title)
  const start = calendarStamp(event.start)
  if (!title || !start) return ''
  return calendarFile({ title, start, end: calendarStamp(event.end), location: tidy(event.location) }).trim()
}

export function bitcoinPayload(coin: { address: string; amount: string; label: string }): string {
  const address = coin.address.trim()
  if (!address) return ''
  return withQuery(`bitcoin:${address}`, { amount: coin.amount.trim(), label: coin.label.trim() })
}

export function socialPayload(kind: 'facebook' | 'twitter' | 'youtube', value: string): string {
  const raw = value.trim()
  if (!raw) return ''
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return raw
  const handle = raw.replace(/^@/, '').replace(/^\/+/, '')
  if (kind === 'facebook') return `https://www.facebook.com/${handle}`
  if (kind === 'twitter') return `https://x.com/${handle}`
  if (handle.startsWith('channel/') || handle.includes('/')) return `https://www.youtube.com/${handle}`
  return `https://www.youtube.com/@${handle}`
}

export type WifiFields = { ssid: string; password: string; encryption: string; hidden: boolean }

function unescapeWifi(value: string): string {
  return value.replaceAll(/\\([\\;,:"])/g, '$1')
}

/** Read the network name and password out of a WIFI: payload. */
export function parseWifiPayload(raw: string): WifiFields | null {
  const text = raw.trim()
  if (!text.toUpperCase().startsWith('WIFI:')) return null
  const fields: Record<string, string> = {}
  for (const part of text.slice(5).split(/(?<!\\);/)) {
    const idx = part.indexOf(':')
    if (idx < 0) continue
    fields[part.slice(0, idx).toUpperCase()] = unescapeWifi(part.slice(idx + 1))
  }
  if (fields.S == null) return null
  return {
    ssid: fields.S,
    password: fields.P ?? '',
    encryption: fields.T || 'nopass',
    hidden: fields.H === 'true',
  }
}

/** Plain signs about a link, in both languages. This does not contact the site. */
export function linkNotes(raw: string, language: 'en' | 'hi' = 'en'): string[] {
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    return []
  }
  const kind = url.protocol.replace(':', '')
  const web = kind === 'http' || kind === 'https'
  const notes = web ? [L(`Host: ${url.hostname}`, `साइट: ${url.hostname}`)] : []
  if (kind === 'http') notes.push(L('The link is plain HTTP.', 'यह सादा HTTP लिंक है, सुरक्षित नहीं।'))
  else if (!web) notes.push(L(`This uses ${kind}, not a normal web link.`, `यह ${kind} है, आम वेब लिंक नहीं।`))
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname))
    notes.push(L('The host is a raw IP address.', 'साइट के नाम की जगह सीधा IP पता है।'))
  if (url.hostname.includes('xn--'))
    notes.push(
      L(
        'The host uses punycode. Read the real letters before opening it.',
        'साइट के नाम में मिलते-जुलते अक्षर हो सकते हैं। खोलने से पहले ध्यान से पढ़ें।',
      ),
    )
  if (url.username || url.password)
    notes.push(L('The address hides a username or password.', 'पते में यूज़रनेम या पासवर्ड छिपा है।'))
  return notes
}
