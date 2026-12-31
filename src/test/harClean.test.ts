import { describe, expect, it } from 'vitest'
import { REMOVE_ALL, cleanHar, parseHar, sanitizeHar, type HarOptions } from '../lib/har'

const KEEP_MORE: HarOptions = { addressValues: false, otherHeaders: false, sentBodies: false, responseBodies: false }

const jwt = (mark: string) => `eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI${mark}.c2lnbmF0dXJl${mark}`
const base64 = (text: string) => btoa(text)

/** One request as Chrome, Firefox and proxies write it. Every private value carries the word CANARY and a number. */
function leaky() {
  return {
    log: {
      version: '1.2',
      creator: { name: 'WebInspector', version: '537.36' },
      pages: [
        {
          id: 'page_1',
          startedDateTime: '2025-12-22T10:00:00.000Z',
          title: 'https://shop.example/cb?code=CANARY01#access_token=CANARY02',
          comment: 'Inbox of canary03@example.com',
        },
      ],
      entries: [
        {
          pageref: 'page_1',
          time: 81.5,
          startedDateTime: '2025-12-22T10:00:01.000Z',
          serverIPAddress: '93.184.216.34',
          _initiator: {
            type: 'script',
            url: 'https://shop.example/app.js?sig=CANARY04',
            stack: {
              callFrames: [{ functionName: 'go', url: 'https://shop.example/app.js?sig=CANARY05', lineNumber: 7 }],
            },
          },
          request: {
            method: 'POST',
            url: 'https://asha:CANARY06@shop.example/login;jsessionid=CANARY07?code=CANARY08&page=2&next=https%3A%2F%2Fshop.example%2Fcb%3Ftoken%3DCANARY09',
            httpVersion: 'http/2.0',
            headers: [
              { name: ':path', value: '/login?code=CANARY08' },
              { name: 'Accept-Language', value: 'hi-IN' },
              { name: 'Cookie', value: 'SID=CANARY10aa; theme=dark' },
              { name: 'Authorization', value: `Basic ${base64('asha:CANARY11')}` },
              { name: 'X-Api-Key', value: 'CANARY12' },
              { name: 'X-CSRF-Token', value: 'CANARY13' },
              { name: 'X-Shop-Session', value: 'CANARY14' },
              { name: 'X-Amz-Security-Token', value: 'CANARY15' },
              { name: 'Sec-WebSocket-Protocol', value: `base64url.bearer.authorization.${jwt('CANARY16')}` },
              { name: 'Referer', value: 'https://shop.example/reset/CANARY17?email=canary18%40example.com' },
            ],
            cookies: [{ name: 'SID', value: 'CANARY10aa', path: '/', httpOnly: true }],
            queryString: [
              { name: 'code', value: 'CANARY08' },
              { name: 'page', value: '2' },
              { name: 'next', value: 'https://shop.example/cb?token=CANARY09' },
            ],
            postData: {
              mimeType: 'application/x-www-form-urlencoded',
              text: 'username=CANARY19&password=CANARY20&remember=on',
              params: [
                { name: 'username', value: 'CANARY19' },
                { name: 'password', value: 'CANARY20' },
                { name: '{"pin":"CANARY21"}', value: '' },
              ],
            },
          },
          response: {
            status: 302,
            headers: [
              { name: 'Set-Cookie', value: 'SID=CANARY22bb; Path=/; HttpOnly\nREFRESH=CANARY23cc; Secure' },
              { name: 'Location', value: '/cb?code=CANARY24&state=CANARY25' },
              {
                name: 'Content-Security-Policy',
                value: "default-src 'self'; report-uri https://log.example/csp?key=CANARY26",
              },
              { name: 'Cache-Control', value: 'no-store, max-age=0' },
            ],
            cookies: [{ name: 'REFRESH', value: 'CANARY23cc' }],
            redirectURL: 'https://shop.example/cb?code=CANARY24&state=CANARY25',
            content: {
              size: 90,
              mimeType: 'application/json; charset=utf-8',
              text: `{"access_token":"CANARY27","user":{"email":"canary28@example.com","otp":493817},"note":"${jwt('CANARY29')}"}`,
            },
          },
          _webSocketMessages: [
            { type: 'send', time: 1, opcode: 1, data: '{"type":"auth","token":"CANARY30"}' },
            { type: 'receive', time: 2, opcode: 1, data: '{"session_id":"CANARY31"}' },
          ],
          // The session id from the cookie, used again in a path and a comment.
          comment: 'see /s/CANARY10aa/avatar',
        },
        {
          time: 3,
          request: {
            method: 'POST',
            url: 'https://api.example/u/CANARY10aa/file?X-Goog-Signature=CANARY32&X-Amz-Credential=CANARY33',
            headers: { Cookie: 'SID=CANARY10aa', 'X-Auth': 'CANARY34' },
            postData: {
              mimeType: 'multipart/form-data; boundary=----b',
              text: '------b\r\nContent-Disposition: form-data; name="password"\r\n\r\nCANARY35\r\n------b--\r\n',
            },
          },
          response: {
            status: 200,
            headers: [],
            content: {
              mimeType: 'text/html',
              encoding: 'base64',
              text: base64(
                '<input type="hidden" name="csrf_token" value="CANARY36"><script>const cfg = { apiKey: "CANARY37" }</script><password>CANARY38</password>',
              ),
            },
          },
        },
        {
          request: {
            method: 'POST',
            url: 'https://api.example/graphql',
            headersText: 'POST /graphql HTTP/1.1\r\nAuthorization: Bearer CANARY39\r\nAccept: */*',
            headers: [],
            postData: {
              mimeType: 'application/json',
              text: '{"query":"mutation { login(password: \\"CANARY40\\") { id } }","raw":"{\\"secret\\":\\"CANARY41\\"}","tokens":["CANARY42","CANARY43"]}',
            },
          },
          response: {
            status: 200,
            content: {
              mimeType: 'application/octet-stream',
              encoding: 'base64',
              text: base64('raw bytes CANARY44 raw'),
            },
          },
        },
      ],
    },
  }
}

/** Every canary left in the text, including ones hidden by base64 or address escapes. */
function leaks(text: string): string[] {
  const found = new Set<string>(text.match(/canary\d\d/gi) ?? [])
  for (const run of text.match(/[A-Za-z0-9+/]{12,}={0,2}/g) ?? []) {
    try {
      for (const hit of atob(run).match(/canary\d\d/gi) ?? []) found.add(`${hit} in base64`)
    } catch {
      // Not base64.
    }
  }
  return [...found].sort()
}

describe('cleaning a HAR file', () => {
  it('finds every planted secret before cleaning, so the check below means something', () => {
    const found = leaks(JSON.stringify(leaky())).join(' ').toUpperCase()
    const missing = Array.from({ length: 44 }, (_, i) => `CANARY${String(i + 1).padStart(2, '0')}`).filter(
      (name) => !found.includes(name),
    )
    expect(missing).toEqual([])
  })

  it('leaves none of them in the default clean', () => {
    const clean = sanitizeHar(JSON.stringify(leaky()))
    expect(leaks(clean)).toEqual([])
    expect(clean).not.toContain('493817')
  })

  it('leaves none of them when more is kept', () => {
    const clean = cleanHar(JSON.stringify(leaky()), KEEP_MORE).text
    expect(leaks(clean)).toEqual([])
    expect(clean).not.toContain('493817')
  })

  it('clears the four things the audit found: the cookie list, an API key, a form password and a token in a body', () => {
    const clean = sanitizeHar(
      JSON.stringify({
        log: {
          entries: [
            {
              request: {
                url: 'https://a.example/cb?code=CANARY05',
                headers: [{ name: 'X-Api-Key', value: 'CANARY01' }],
                cookies: [{ name: 'SID', value: 'CANARY02' }],
                postData: { mimeType: 'application/x-www-form-urlencoded', text: 'user=asha&password=CANARY03' },
              },
              response: {
                headers: [{ name: 'Location', value: '/home?code=CANARY05' }],
                content: { mimeType: 'application/json', text: '{"token":"CANARY04"}' },
              },
            },
          ],
        },
      }),
    )
    expect(leaks(clean)).toEqual([])
  })

  it('keeps what a person needs to find a fault', () => {
    const { entries } = JSON.parse(sanitizeHar(JSON.stringify(leaky()))).log
    expect(entries).toHaveLength(3)
    const [first] = entries
    expect(first.request.url).toBe(
      'https://removed@shop.example/login;jsessionid=removed?code=removed&page=removed&next=removed',
    )
    expect(first.response).toMatchObject({
      status: 302,
      redirectURL: 'https://shop.example/cb?code=removed&state=removed',
    })
    expect(first.time).toBe(81.5)
    expect(first.serverIPAddress).toBe('93.184.216.34')
    expect(first.startedDateTime).toBe('2025-12-22T10:00:01.000Z')
    expect(first.request.cookies[0]).toEqual({ name: 'SID', value: '[removed]', path: '/', httpOnly: true })
    const header = (name: string) =>
      [...first.request.headers, ...first.response.headers].find((item) => item.name === name).value
    expect(header('Accept-Language')).toBe('hi-IN')
    expect(header('Cache-Control')).toBe('no-store, max-age=0')
    expect(header('X-Api-Key')).toBe('[removed]')
    expect(header('Location')).toBe('/cb?code=removed&state=removed')
    expect(first.response.content).toMatchObject({
      size: 90,
      mimeType: 'application/json; charset=utf-8',
      text: '[removed]',
    })
  })

  it('keeps harmless values when the switches are off', () => {
    const { entries } = JSON.parse(cleanHar(JSON.stringify(leaky()), KEEP_MORE).text).log
    expect(entries[0].request.url).toContain('page=2')
    expect(entries[0].request.url).toContain('next=https%3A%2F%2Fshop.example%2Fcb%3Ftoken%3Dremoved')
    expect(entries[0].request.postData.text).toBe('username=removed&password=removed&remember=on')
    expect(JSON.parse(entries[0].response.content.text)).toEqual({
      access_token: '[removed]',
      user: { email: '[removed]', otp: '[removed]' },
      note: '[removed]',
    })
    expect(entries[1].response.content.text).toContain('<input type="hidden" name="csrf_token" value="[removed]">')
    expect(JSON.parse(entries[2].request.postData.text).tokens).toBe('[removed]')
  })

  it('says what was removed, by name and never by value', () => {
    const { removed } = cleanHar(JSON.stringify(leaky()))
    const names = (group: string) => removed.filter((item) => item.group === group).map((item) => item.name)
    expect(names('cookies')).toEqual(expect.arrayContaining(['SID', 'REFRESH', 'theme']))
    expect(names('logins')).toEqual(expect.arrayContaining(['Authorization', 'X-Api-Key', 'X-CSRF-Token', 'X-Auth']))
    expect(names('addresses')).toEqual(expect.arrayContaining(['code', 'state', '*login', '*path']))
    expect(names('sent')).toEqual(expect.arrayContaining(['password', '*body', '*message']))
    expect(names('received')).toContain('*body')
    expect(names('elsewhere')).toContain('*repeat')
    expect(leaks(JSON.stringify(removed))).toEqual([])
  })

  it('removes unknown headers only while that switch is on', () => {
    const text = JSON.stringify({
      log: {
        entries: [
          { request: { url: 'https://a.example/', headers: [{ name: 'X-Forwarded-For', value: '49.36.1.2' }] } },
        ],
      },
    })
    expect(cleanHar(text).text).not.toContain('49.36.1.2')
    expect(cleanHar(text, { ...REMOVE_ALL, otherHeaders: false }).text).toContain('49.36.1.2')
  })

  it('leaves an ordinary address alone', () => {
    const keep = [
      'https://cdn.example/npm/react@18.2.0/umd/react.production.min.js',
      'https://a.example/assets/index-4f3a2b1c9d8e7f6a5b4c.js',
      'https://a.example/how-to-fix-10-common-printer-problems-in-2025',
      'https://a.example/orders/123e4567-e89b-12d3-a456-426614174000',
      'https://a.example/reset/form#top',
      'https://a.example/%E0%A4%B8%E0%A5%87%E0%A4%AC?wsdl',
      '/relative/path',
    ]
    const clean = JSON.parse(
      cleanHar(JSON.stringify({ log: { entries: keep.map((url) => ({ request: { url } })) } })).text,
    )
    expect(clean.log.entries.map((entry: { request: { url: string } }) => entry.request.url)).toEqual(keep)
  })

  it('refuses a file it cannot clean instead of handing it back untouched', () => {
    for (const text of ['{"password":"hunter2"}', '[]', 'null', '{"log":{}}', '{"log":{"entries":{}}}']) {
      expect(() => sanitizeHar(text)).toThrow(/not a HAR/)
      expect(() => parseHar(text)).toThrow(/not a HAR/)
    }
    expect(() => sanitizeHar('{"log":')).toThrow(/not complete JSON/)
  })

  it('reads odd entries without failing', () => {
    const text = JSON.stringify({
      log: {
        entries: [
          null,
          7,
          {},
          { request: null, response: 5 },
          { request: { headers: [null, 'Cookie: a=CANARY01'], cookies: { a: 'CANARY02' } } },
        ],
      },
    })
    expect(parseHar(text)).toHaveLength(5)
    expect(leaks(cleanHar(text).text)).toEqual([])
  })

  it('stays quick on a long body with no line breaks or closing quotes', () => {
    const long = `"token":"${'a\\n'.repeat(200_000)}${'x@'.repeat(50_000)}${'<a '.repeat(50_000)}${'name="q" '.repeat(20_000)}`
    const text = JSON.stringify({
      log: {
        entries: [
          {
            request: { url: 'https://a.example/' },
            response: { content: { mimeType: 'application/json', text: long } },
          },
        ],
      },
    })
    const start = performance.now()
    cleanHar(text, KEEP_MORE)
    expect(performance.now() - start).toBeLessThan(5000)
  })
})
