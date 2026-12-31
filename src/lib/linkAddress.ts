import { plainDigits } from './digits'

/**
 * What someone types as a link, as a full address: `example.com`, an email or a
 * phone number work too. Null when it is none of these. Only kinds that are
 * safe to press come back, never `javascript:` or a file on the device.
 */
export function linkAddress(typed: string): string | null {
  const text = plainDigits(typed.trim())
  if (!text) return null
  try {
    if (/^tel:./i.test(text)) return new URL(text.replace(/\s+/g, '')).href
    if (/^mailto:./i.test(text)) return new URL(text.replace(/^mailto:\s+/i, 'mailto:')).href
    if (/^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/.test(text)) return new URL(`mailto:${text}`).href
    const digits = text.replace(/\D/g, '')
    if (/^\+?[\d\s()-]+$/.test(text) && digits.length >= 7) return `tel:${text.startsWith('+') ? '+' : ''}${digits}`
    if (!/^https?:\/\//i.test(text) && /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text)) return null
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
    // A plain number is read as an old way to write a server's address: 12345 would open 0.0.48.57.
    if (/^[\d.]+$/.test(url.hostname) && !text.includes(url.hostname)) return null
    return /[^.]\.[^.]/.test(url.hostname) || url.hostname === 'localhost' ? url.href : null
  } catch {
    return null
  }
}
