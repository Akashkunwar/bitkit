import { dialable, readPhone } from './phone'

/** `country` is where a number without a calling code belongs. Without either there is nobody to open a chat with. */
export function whatsappLink(phone: string, text: string, country = ''): string {
  const read = readPhone(phone, country)
  if (!read.ok) throw new Error('Choose the country, or write the number with + and its country code.')
  const q = text.trim() ? `?text=${encodeURIComponent(text.trim())}` : ''
  return `https://wa.me/${read.digits}${q}`
}

export type UtmParts = {
  url: string
  source: string
  medium: string
  campaign: string
  term?: string
  content?: string
}

export function utmLink(parts: UtmParts): string {
  const raw = parts.url.trim()
  if (!raw) throw new Error('Add a destination URL.')
  const href = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`
  const url = new URL(href)
  // Chrome takes "not a site" as a host and writes the spaces as %20.
  if (/[%\s]/.test(url.hostname)) throw new Error('That does not look like a web address. Check it.')
  url.searchParams.set('utm_source', parts.source.trim())
  url.searchParams.set('utm_medium', parts.medium.trim())
  url.searchParams.set('utm_campaign', parts.campaign.trim())
  if (parts.term?.trim()) url.searchParams.set('utm_term', parts.term.trim())
  if (parts.content?.trim()) url.searchParams.set('utm_content', parts.content.trim())
  return url.toString()
}

export type VCard = {
  name: string
  org?: string
  title?: string
  phone?: string
  email?: string
  url?: string
}

/**
 * Escapes a TEXT value per RFC 5545 3.3.11 / RFC 2426 2.4.2.
 * Backslash goes first so the escapes we add below are not re-escaped.
 */
function esc(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll(';', '\\;').replaceAll(',', '\\,').replaceAll(/\r?\n/g, '\\n')
}

/** Folds content lines to 75 octets per RFC 5545 3.1, continuing with a leading space. */
function foldLine(line: string): string {
  const bytes = new TextEncoder().encode(line)
  if (bytes.length <= 75) return line
  const out: string[] = []
  let start = 0
  let limit = 75
  while (start < bytes.length) {
    let end = Math.min(start + limit, bytes.length)
    // Never split a multi-byte character: back up off continuation bytes.
    while (end > start && end < bytes.length && (bytes[end] & 0xc0) === 0x80) end -= 1
    out.push(new TextDecoder().decode(bytes.subarray(start, end)))
    start = end
    limit = 74 // continuation lines carry a leading space
  }
  return out.join('\r\n ')
}

function serialize(lines: string[]): string {
  return `${lines.filter(Boolean).map(foldLine).join('\r\n')}\r\n`
}

/** Splits a display name into the five vCard N components (family;given;middle;prefix;suffix). */
function nameParts(name: string): string {
  const trimmed = name.trim()
  // "Kumar, Akash" is the family-first convention; without this it reads backwards.
  const comma = trimmed.indexOf(',')
  if (comma > 0) {
    const family = trimmed.slice(0, comma).trim()
    const rest = trimmed
      .slice(comma + 1)
      .trim()
      .split(/\s+/)
      .filter(Boolean)
    return `${esc(family)};${esc(rest[0] ?? '')};${esc(rest.slice(1).join(' '))};;`
  }
  const words = trimmed.split(/\s+/)
  if (words.length === 1) return `${esc(words[0])};;;;`
  return `${esc(words[words.length - 1])};${esc(words[0])};${esc(words.slice(1, -1).join(' '))};;`
}

export function vcard(card: VCard): string {
  if (!card.name.trim()) throw new Error('A name is required.')
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    // N is mandatory in vCard 3.0; iOS and Android Contacts drop cards without it.
    `N:${nameParts(card.name)}`,
    `FN:${esc(card.name.trim())}`,
    card.org?.trim() ? `ORG:${esc(card.org.trim())}` : '',
    card.title?.trim() ? `TITLE:${esc(card.title.trim())}` : '',
    dialable(card.phone ?? '') ? `TEL;TYPE=CELL:${dialable(card.phone ?? '')}` : '',
    card.email?.trim() ? `EMAIL;TYPE=INTERNET:${esc(card.email.trim())}` : '',
    card.url?.trim() ? `URL:${esc(card.url.trim())}` : '',
    'END:VCARD',
  ]
  return serialize(lines)
}

export type EventCard = {
  title: string
  start: string
  end?: string
  location?: string
  description?: string
}

/**
 * A time for a calendar file. One with a zone becomes UTC, one without stays as
 * the clock on the wall, and a bare date is a whole day.
 */
export function calendarStamp(value: string): string {
  const text = value.trim()
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text) && text.includes('T')) {
    const instant = new Date(text)
    if (Number.isNaN(instant.getTime())) return ''
    return instant
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z')
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(text)
  if (!match) return ''
  const [, year, month, day, hour, minute, second] = match
  return hour ? `${year}${month}${day}T${hour}${minute}${second ?? '00'}` : `${year}${month}${day}`
}

const timeLine = (name: string, stamp: string) => `${name}${stamp.length === 8 ? ';VALUE=DATE' : ''}:${stamp}`

/** The same event always gets the same id, so importing it twice does not make two. */
function eventId(...parts: string[]): string {
  let hash = 0x811c9dc5
  for (const letter of parts.join('\n')) hash = Math.imul(hash ^ letter.codePointAt(0)!, 0x01000193) >>> 0
  return `${hash.toString(36)}@bitkit.local`
}

/** One event as a calendar file. Times are stamps from `calendarStamp`. */
export function calendarFile(event: EventCard, now = new Date()): string {
  const { title, start, end = '', location = '', description = '' } = event
  return serialize([
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BitKit//Local//EN',
    'BEGIN:VEVENT',
    `UID:${start}-${eventId(title.trim(), location.trim())}`,
    `DTSTAMP:${calendarStamp(now.toISOString())}`,
    timeLine('DTSTART', start),
    end ? timeLine('DTEND', end) : '',
    `SUMMARY:${esc(title.trim())}`,
    location.trim() ? `LOCATION:${esc(location.trim())}` : '',
    description.trim() ? `DESCRIPTION:${esc(description.trim())}` : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ])
}

/** An event at a fixed moment, an hour long when no end is given. */
export function icsEvent(event: EventCard): string {
  if (!event.title.trim()) throw new Error('An event title is required.')
  const start = new Date(event.start)
  if (Number.isNaN(start.getTime())) throw new Error('Use a valid start date and time.')
  const end = event.end ? new Date(event.end) : new Date(start.getTime() + 60 * 60 * 1000)
  if (Number.isNaN(end.getTime())) throw new Error('Use a valid end date and time.')
  if (end < start) throw new Error('The event ends before it starts.')
  return calendarFile({
    ...event,
    start: calendarStamp(start.toISOString()),
    end: calendarStamp(end.toISOString()),
  })
}
