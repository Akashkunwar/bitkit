import { describe, expect, it } from 'vitest'
import { REMOVE_ALL, cleanHar, type HarOptions } from '../lib/har'

const KEEP_MORE: HarOptions = { addressValues: false, otherHeaders: false, sentBodies: false, responseBodies: false }
type Entry = { request: Record<string, unknown>; response?: Record<string, unknown> }

const clean = (entry: Entry, options = REMOVE_ALL) => {
  const { text, removed } = cleanHar(JSON.stringify({ log: { entries: [entry] } }), options)
  return { text, removed: JSON.stringify(removed), entry: JSON.parse(text).log.entries[0] }
}
const form = (text: string) => ({ mimeType: 'application/x-www-form-urlencoded', text })

describe('private values a HAR file keeps in unusual places', () => {
  it('cleans addresses without a site inside Link and Refresh headers', () => {
    const headers = [
      { name: 'Link', value: '</next?cursor=Zebra77x&page=2>; rel="next"' },
      { name: 'Refresh', value: '0; url=/cb?ref=Kiwi55' },
    ]
    const { entry } = clean({ request: { url: 'https://a.example/' }, response: { headers } })
    expect(entry.response.headers[0].value).toBe('</next?cursor=removed&page=removed>; rel="next"')
    expect(entry.response.headers[1].value).toBe('0; url=/cb?ref=removed')
  })

  it('removes a value that stands after ? without a name, but not a plain flag', () => {
    const url = (address: string) => clean({ request: { url: address } }).entry.request.url
    expect(url('https://a.example/pay?9812345670')).toBe('https://a.example/pay?removed')
    expect(url('https://a.example/find?asha+rao')).toBe('https://a.example/find?removed')
    expect(url('https://a.example/api?wsdl')).toBe('https://a.example/api?wsdl')
    expect(url('https://a.example/#/reset/Tiger90Zed')).toBe('https://a.example/#/reset/removed')
    expect(url('https://a.example/#/settings/profile')).toBe('https://a.example/#/settings/profile')
  })

  it('reads cookies and address values written as objects', () => {
    const { text } = clean({
      request: {
        url: 'https://a.example/',
        cookies: { SID: { value: 'Zebra77x', path: '/' } },
        queryString: { cursor: 'Kiwi55' },
        _raw: 'GET / HTTP/1.1\r\nCookie: a=Mango66; b=Lotus88\r\n',
      },
    })
    expect(text).not.toMatch(/Zebra77x|Kiwi55|Mango66|Lotus88/)
  })

  it('finds a password in JSON inside a form or an address, and in name and value pairs', () => {
    const nested = encodeURIComponent('{"password":"hunter2"}')
    const pairs =
      '[{"name":"password","value":"Tiger90"},{"value":"Zebra77","name":"api_key"},{"name":"t","value":"ok"}]'
    for (const entry of [
      { request: { url: 'https://a.example/', postData: form(`variables=${nested}&x=1`) } },
      { request: { url: `https://a.example/?variables=${nested}` } },
      { request: { url: `data:application/json,${nested}` } },
      { request: { url: 'https://a.example/', postData: { mimeType: 'application/json', text: pairs } } },
      { request: { url: 'https://a.example/', postData: form('पासवर्ड=hunter2') } },
      {
        request: { url: 'https://a.example/', postData: { mimeType: 'text/yaml', text: 'a: 1\npassword: hunter2\n' } },
      },
    ]) {
      expect(clean(entry, KEEP_MORE).text).not.toMatch(/hunter2|Tiger90|Zebra77/)
    }
    expect(clean({ request: { url: '', postData: { text: pairs } } }, KEEP_MORE).text).toContain('ok')
  })

  it('does not list a private value that was used as a name', () => {
    const name = 'user[asha@example.com]'
    const { text, removed } = clean({
      request: {
        url: `https://a.example/?${encodeURIComponent(name)}=1`,
        queryString: [{ name, value: '1' }],
        postData: { ...form(`${encodeURIComponent(name)}=1`), params: [{ name, value: '1' }] },
      },
    })
    expect(text + removed).not.toContain('asha')
  })

  it('leaves everyday headers and code alone', () => {
    const headers = [
      { name: 'sec-ch-ua', value: '"Not?A_Brand";v="8", "Chromium";v="130"' },
      { name: 'sec-ch-ua-mobile', value: '?0' },
      { name: 'Refresh', value: '5; url=/home' },
      { name: 'Link', value: '</style.css>; rel="preload"; as="style"' },
    ]
    const text = 'const token = t.token,\n  key: value\npassword: string;'
    const { entry } = clean(
      { request: { url: 'https://a.example/', headers }, response: { content: { mimeType: 'text/plain', text } } },
      KEEP_MORE,
    )
    expect(entry.request.headers).toEqual(headers)
    expect(entry.response.content.text).toBe(text)
  })
})
