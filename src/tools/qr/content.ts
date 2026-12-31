import {
  bitcoinPayload,
  emailPayload,
  eventPayload,
  locationPayload,
  mecardPayload,
  phonePayload,
  smsPayload,
  socialPayload,
  upiPayload,
  urlPayload,
  vcardPayload,
  wifiPayload,
  type ContactFields,
  type QrMode,
} from '../../lib/qr'

/** Everything typed for the kinds of code, so switching between them loses nothing. */
export type Content = {
  text: string
  url: string
  emailTo: string
  emailSubject: string
  emailBody: string
  phone: string
  smsMessage: string
  upiId: string
  upiName: string
  upiAmount: string
  upiNote: string
  contact: ContactFields
  place: string
  lat: string
  lng: string
  eventTitle: string
  eventStart: string
  eventEnd: string
  eventWhere: string
  coinAddress: string
  coinAmount: string
  coinLabel: string
  social: string
}

/** Kept apart, because a password must not be written to a draft. */
export type Wifi = { ssid: string; password: string; encryption: 'WPA' | 'WEP' | 'nopass'; hidden: boolean }

export const EMPTY_CONTENT: Content = {
  text: '',
  url: '',
  emailTo: '',
  emailSubject: '',
  emailBody: '',
  phone: '',
  smsMessage: '',
  upiId: '',
  upiName: '',
  upiAmount: '',
  upiNote: '',
  contact: {
    first: '',
    last: '',
    org: '',
    title: '',
    mobile: '',
    work: '',
    email: '',
    url: '',
    street: '',
    city: '',
    zip: '',
    country: '',
  },
  place: '',
  lat: '',
  lng: '',
  eventTitle: '',
  eventStart: '',
  eventEnd: '',
  eventWhere: '',
  coinAddress: '',
  coinAmount: '',
  coinLabel: '',
  social: '',
}

export const EMPTY_WIFI: Wifi = { ssid: '', password: '', encryption: 'WPA', hidden: false }

export const KINDS: { value: QrMode; en: string; hi: string }[] = [
  { value: 'url', en: 'Link', hi: 'लिंक' },
  { value: 'text', en: 'Text', hi: 'टेक्स्ट' },
  { value: 'upi', en: 'UPI payment', hi: 'UPI पेमेंट' },
  { value: 'wifi', en: 'Wi-Fi', hi: 'वाई-फ़ाई' },
  { value: 'vcard', en: 'Contact card', hi: 'संपर्क कार्ड' },
  { value: 'phone', en: 'Phone', hi: 'फ़ोन' },
  { value: 'sms', en: 'SMS', hi: 'SMS' },
  { value: 'email', en: 'Email', hi: 'ईमेल' },
  { value: 'location', en: 'Location', hi: 'जगह' },
  { value: 'event', en: 'Calendar event', hi: 'कैलेंडर घटना' },
  { value: 'mecard', en: 'MeCard (short contact)', hi: 'MeCard (छोटा संपर्क)' },
  { value: 'bitcoin', en: 'Bitcoin', hi: 'बिटकॉइन' },
  { value: 'facebook', en: 'Facebook', hi: 'Facebook' },
  { value: 'twitter', en: 'X / Twitter', hi: 'X / Twitter' },
  { value: 'youtube', en: 'YouTube', hi: 'YouTube' },
]

export const endsTooEarly = (content: Content) =>
  !!content.eventStart && !!content.eventEnd && content.eventEnd < content.eventStart

/** What the code will say, or nothing while something needed is missing. */
export function payloadFor(mode: QrMode, content: Content, wifi: Wifi): string {
  switch (mode) {
    case 'text':
      return content.text
    case 'url':
      return urlPayload(content.url)
    case 'wifi':
      return wifi.ssid ? wifiPayload(wifi) : ''
    case 'upi':
      return upiPayload({
        id: content.upiId,
        name: content.upiName,
        amount: content.upiAmount,
        note: content.upiNote,
      })
    case 'email':
      return content.emailTo.trim()
        ? emailPayload({ to: content.emailTo, subject: content.emailSubject, body: content.emailBody })
        : ''
    case 'phone':
      return content.phone ? phonePayload(content.phone) : ''
    case 'sms':
      return content.phone ? smsPayload(content.phone, content.smsMessage) : ''
    case 'vcard':
      return vcardPayload(content.contact)
    case 'mecard':
      return mecardPayload(content.contact)
    case 'location':
      return locationPayload({ query: content.place, lat: content.lat, lng: content.lng })
    case 'event':
      return endsTooEarly(content)
        ? ''
        : eventPayload({
            title: content.eventTitle,
            start: content.eventStart,
            end: content.eventEnd,
            location: content.eventWhere,
          })
    case 'bitcoin':
      return bitcoinPayload({ address: content.coinAddress, amount: content.coinAmount, label: content.coinLabel })
    case 'facebook':
    case 'twitter':
    case 'youtube':
      return socialPayload(mode, content.social)
  }
}
