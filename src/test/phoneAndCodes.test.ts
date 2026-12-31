import { describe, expect, it } from 'vitest'
import { calendarStamp, icsEvent, vcard, whatsappLink } from '../lib/links'
import { CALLING_CODES, dialable, readPhone } from '../lib/phone'
import {
  bitcoinPayload,
  emailPayload,
  eventPayload,
  linkNotes,
  parseUpiPayload,
  phonePayload,
  upiPayload,
  upiProblem,
} from '../lib/qr'

const digits = (input: string, country = '') => {
  const read = readPhone(input, country)
  return read.ok ? read.digits : read.reason
}

describe('phone numbers in a contact', () => {
  it('keeps the plus sign', () => {
    expect(vcard({ name: 'Asha', phone: '+91 98765 43210' })).toContain('TEL;TYPE=CELL:+919876543210')
    expect(vcard({ name: 'Asha', phone: '098765 43210' })).toContain('TEL;TYPE=CELL:09876543210')
    expect(vcard({ name: 'Asha', phone: ' ' })).not.toContain('TEL')
  })

  it('reads other digits, a bracketed zero and an extension', () => {
    expect(dialable('+९१ ९८७६५ ४३२१०')).toBe('+919876543210')
    expect(dialable('+44 (0)20 7946 0958')).toBe('+442079460958')
    expect(dialable('022 1234 5678 ext. 12')).toBe('02212345678,12')
    expect(phonePayload('९८७६५ ४३२१०')).toBe('tel:9876543210')
  })
})

describe('WhatsApp numbers', () => {
  it('has a usable calling code for every country in the list', () => {
    expect(CALLING_CODES.length).toBeGreaterThan(200)
    for (const entry of CALLING_CODES) {
      expect(entry.country).toMatch(/^[A-Z]{2}$/)
      expect(entry.code).toMatch(/^[1-9]\d{0,3}$/)
      expect(entry.min).toBeGreaterThan(3)
      expect(entry.max).toBeGreaterThanOrEqual(entry.min)
    }
    expect(new Set(CALLING_CODES.map((entry) => entry.country)).size).toBe(CALLING_CODES.length)
  })

  it('does not make a link from a local number without a country', () => {
    expect(() => whatsappLink('09876543210', '')).toThrow()
    expect(digits('09876543210')).toBe('country')
    expect(digits('9876543210')).toBe('country')
    expect(digits('919876543210')).toBe('919876543210')
  })

  it('adds the code of the chosen country and drops the zero dialled at home', () => {
    expect(whatsappLink('098765 43210', 'नमस्ते & hi', 'IN')).toBe(
      `https://wa.me/919876543210?text=${encodeURIComponent('नमस्ते & hi')}`,
    )
    expect(digits('9876543210', 'IN')).toBe('919876543210')
    expect(digits('91 98765 43210', 'IN')).toBe('919876543210')
    // Ten digits that happen to start with 91 are a whole Indian number.
    expect(digits('9198765432', 'IN')).toBe('919198765432')
    expect(digits('07911 123456', 'GB')).toBe('447911123456')
    expect(digits('8 912 345-67-89', 'RU')).toBe('79123456789')
    // The zero is part of the number in Italy and Ivory Coast.
    expect(digits('06 1234 5678', 'IT')).toBe('390612345678')
    expect(digits('07 01 02 03 04', 'CI')).toBe('2250701020304')
  })

  it('lets a number with its own code win over the chosen country', () => {
    expect(digits('+971 50 123 4567', 'IN')).toBe('971501234567')
    expect(digits('00971 50 123 4567', 'IN')).toBe('971501234567')
    expect(readPhone('+1 415 555 0100', 'IN')).toMatchObject({ ok: true, code: '1', country: null, doubt: null })
  })

  it('flags a number that is too short or too long', () => {
    expect(readPhone('98765', 'IN')).toMatchObject({ ok: true, doubt: 'short', expected: '10' })
    expect(readPhone('+91 98765 432101', '')).toMatchObject({ ok: true, doubt: 'long' })
    expect(digits('12', 'IN')).toBe('length')
    expect(digits('+91 9876543210123456', '')).toBe('length')
    expect(digits('call me', 'IN')).toBe('empty')
  })
})

describe('email and coin codes', () => {
  it('writes a space as %20', () => {
    expect(emailPayload({ to: 'a@b.com', subject: 'Hello there', body: 'x y & z\nnext' })).toBe(
      'mailto:a@b.com?subject=Hello%20there&body=x%20y%20%26%20z%0D%0Anext',
    )
    expect(bitcoinPayload({ address: 'bc1q', amount: '', label: 'Tip jar' })).toBe('bitcoin:bc1q?label=Tip%20jar')
  })
})

describe('UPI codes', () => {
  const base = { id: 'shop@okhdfc', name: 'Asha Stores', amount: '', note: '' }

  it('builds a payment request', () => {
    expect(upiPayload(base)).toBe('upi://pay?pa=shop@okhdfc&pn=Asha%20Stores&cu=INR')
    expect(upiPayload({ ...base, amount: '₹1,250.5', note: 'Bill #12 & tea' })).toBe(
      'upi://pay?pa=shop@okhdfc&pn=Asha%20Stores&am=1250.50&cu=INR&tn=Bill%20%2312%20%26%20tea',
    )
    expect(upiPayload({ ...base, name: 'आशा स्टोर', amount: '१२०' })).toContain('am=120.00')
  })

  it('says what is wrong and makes no code', () => {
    expect(upiProblem({ ...base, id: 'shop@ok.hdfc' })).toBe('id')
    expect(upiProblem({ ...base, id: 'someone@example.com' })).toBe('id')
    expect(upiProblem({ ...base, name: ' ' })).toBe('name')
    for (const amount of ['0', '-5', '10.005', 'abc', '1e-9']) expect(upiProblem({ ...base, amount })).toBe('amount')
    expect(upiPayload({ ...base, amount: '0' })).toBe('')
  })

  it('reads one back', () => {
    const config = { id: 'a.b-1@ybl', name: 'Café & Co', amount: '99.00', note: 'Table 4' }
    expect(parseUpiPayload(upiPayload(config))).toEqual(config)
    expect(parseUpiPayload('https://example.com')).toBeNull()
    expect(linkNotes('upi://pay?pa=a@b')[0]).toBe('This uses upi, not a normal web link.')
  })
})

describe('calendar event codes', () => {
  it('escapes commas and semicolons and has the lines calendars ask for', () => {
    const event = eventPayload({
      title: 'Tea, cake; talk',
      start: '2026-11-23T09:30',
      end: '2026-11-23T10:30',
      location: '12, MG Road; Pune',
    })
    expect(event).toContain('SUMMARY:Tea\\, cake\\; talk')
    expect(event).toContain('LOCATION:12\\, MG Road\\; Pune')
    expect(event).toContain('DTEND:20261123T103000')
    expect(event).toMatch(/\r\nUID:\S+@bitkit\.local\r\n/)
    expect(event).toMatch(/\r\nDTSTAMP:\d{8}T\d{6}Z\r\n/)
  })

  it('gives two events at the same time ids of their own, also in Hindi', () => {
    const id = (title: string) =>
      /UID:(\S+)/.exec(eventPayload({ title, start: '2026-11-23T09:30', end: '', location: '' }))![1]
    expect(id('चाय')).not.toBe(id('बैठक'))
    expect(id('चाय')).toBe(id('चाय'))
  })

  it('marks a bare date as a whole day', () => {
    expect(eventPayload({ title: 'Holi', start: '2026-03-04', end: '', location: '' })).toContain(
      'DTSTART;VALUE=DATE:20260304',
    )
    expect(calendarStamp('2026-11-23T18:55:45+05:30')).toBe('20261123T132545Z')
    expect(calendarStamp('soon')).toBe('')
  })

  it('refuses an event that ends before it starts', () => {
    expect(() => icsEvent({ title: 'x', start: '2026-03-01T10:00', end: '2026-03-01T09:00' })).toThrow('ends before')
  })
})
