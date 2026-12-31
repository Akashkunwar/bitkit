import { describe, expect, it } from 'vitest'
import { encodeSecret, hasOtpLink, readOtpLinks } from '../lib/otpauth'
import { recognise } from '../lib/pasteKind'
import { decodeBase32, otpSettings, totpCode } from '../lib/totp'

const KEY = 'JBSWY3DPEHPK3PXP'
const only = (text: string) => {
  const links = readOtpLinks(text)!
  expect(links.problems).toEqual([])
  expect(links.accounts).toHaveLength(1)
  return links.accounts[0]
}

describe('codes of every kind', () => {
  // The table at the end of RFC 6238, which gives each hash a key of its own length.
  const seed = (length: number) => new TextEncoder().encode('1234567890'.repeat(7).slice(0, length))
  it.each([
    [59, '94287082', '46119246', '90693936'],
    [1111111109, '07081804', '68084774', '25091201'],
    [1234567890, '89005924', '91819424', '93441116'],
    [20000000000, '65353130', '77737706', '47863826'],
  ])('matches RFC 6238 at %i seconds', async (seconds, sha1, sha256, sha512) => {
    expect(await totpCode(seed(20), seconds * 1000, 30, 8, 'SHA1')).toBe(sha1)
    expect(await totpCode(seed(32), seconds * 1000, 30, 8, 'SHA256')).toBe(sha256)
    expect(await totpCode(seed(64), seconds * 1000, 30, 8, 'SHA512')).toBe(sha512)
  })

  it('changes a sixty-second code once a minute', async () => {
    const at = (seconds: number) => totpCode(seed(20), seconds * 1000, 60, 6)
    expect(await at(119)).toBe(await at(60))
    expect(await at(120)).not.toBe(await at(119))
    // Counter 1 of thirty seconds and of sixty seconds is the same code.
    expect(await at(60)).toBe('287082')
  })

  it('takes the standard for what an account leaves out, and refuses nonsense', () => {
    expect(otpSettings({})).toEqual({ algorithm: 'SHA1', digits: 6, period: 30 })
    expect(otpSettings({ digits: 8, period: 60, algorithm: 'SHA512' })).toMatchObject({ digits: 8, period: 60 })
    for (const wrong of [{ digits: 1000 }, { digits: '6' }, { period: 0 }, { period: NaN }, { algorithm: 'MD5' }]) {
      expect(otpSettings(wrong)).toBeNull()
    }
  })
})

describe('setup links', () => {
  it('reads name, key and settings', () => {
    expect(
      only(
        `otpauth://totp/ACME%20Co:maya@example.com?secret=${KEY}&issuer=ACME%20Co&algorithm=SHA256&digits=8&period=60`,
      ),
    ).toEqual({ label: 'ACME Co: maya@example.com', secret: KEY, algorithm: 'SHA256', digits: 8, period: 60 })
  })

  it('fills in the standard, and forgives how people write it', () => {
    expect(only(`OTPAUTH://TOTP/maya?SECRET=jbsw+y3dp-ehpk3pxp==`)).toEqual({
      label: 'maya',
      secret: KEY,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
    })
    expect(only(`"otpauth://totp/My Bank:maya?secret=${KEY}&issuer=My Bank",`).label).toBe('My Bank: maya')
    expect(only(`otpauth://totp/?secret=${KEY}&issuer=GitHub`).label).toBe('GitHub')
    expect(only(`otpauth://totp/100%:x?secret=${KEY}&algorithm=HmacSHA512`)).toMatchObject({ algorithm: 'SHA512' })
    expect(only(`otpauth://totp/%E0%A4%AC%E0%A5%88%E0%A4%82%E0%A4%95?secret=${KEY}`).label).toBe('बैंक')
  })

  it('does not take the words after a link for a part of the key', () => {
    for (const after of [' thanks', ' please add this', '.', ')', ' Thanks!'])
      expect(only(`otpauth://totp/maya?issuer=ACME&secret=${KEY}${after}`).secret).toBe(KEY)
    expect(only(`otpauth://totp/maya?secret=${KEY}&digits=8 thanks`).digits).toBe(8)
    expect(only('otpauth://totp/maya?secret=JBSW Y3DP EHPK 3PXP').secret).toBe(KEY)
  })

  it('reads a link copied from the source of a page', () => {
    expect(only(`otpauth://totp/maya?secret=${KEY}&amp;issuer=ACME&amp;digits=8`)).toMatchObject({
      label: 'ACME: maya',
      digits: 8,
    })
  })

  it('reads a list, and says what is wrong with the rest', () => {
    const links = readOtpLinks(
      [
        `otpauth://totp/a?secret=${KEY}`,
        `otpauth://hotp/b?secret=${KEY}&counter=1`,
        'otpauth://totp/c?secret=',
        `otpauth://totp/d?secret=${KEY}&digits=10`,
        `otpauth://totp/e?secret=${KEY}&period=0`,
        `otpauth://totp/f?secret=${KEY}&algorithm=MD5`,
        `otpauth://totp/g?secret=GEZDGNBVGY3TQOJQ otpauth://totp/h?secret=${KEY}`,
      ].join('\n'),
    )!
    expect(links.accounts.map(({ label }) => label)).toEqual(['a', 'g', 'h'])
    expect(links.problems).toEqual(['counter', 'broken', 'settings', 'settings', 'settings'])
  })

  it('leaves other text alone', () => {
    for (const text of ['', KEY, 'https://example.com/?secret=abc', 'otpauth']) expect(readOtpLinks(text)).toBeNull()
    expect(readOtpLinks('otpauth://')!.problems).toEqual(['broken'])
  })

  it('writes a key the way it is read', () => {
    for (const length of [8, 10, 16, 20, 32, 33, 64]) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + 200) % 256)
      expect(decodeBase32(encodeSecret(bytes))).toEqual(bytes)
    }
  })
})

describe('the transfer code of Google Authenticator', () => {
  const field = (id: number, value: number | number[]) =>
    typeof value === 'number' ? [id * 8, value] : [id * 8 + 2, value.length, ...value]
  const words = (text: string) => [...new TextEncoder().encode(text)]
  const key = [...decodeBase32(KEY)]
  const link = (bytes: number[]) =>
    `otpauth-migration://offline?data=${encodeURIComponent(btoa(String.fromCharCode(...bytes)))}`

  it('reads every account in it', () => {
    const one = [
      ...field(1, key),
      ...field(2, words('ACME:maya')),
      ...field(3, words('ACME')),
      ...field(4, 1),
      ...field(5, 1),
      ...field(6, 2),
    ]
    const two = [...field(1, key.concat(1)), ...field(2, words('बैंक')), ...field(4, 2), ...field(5, 2), ...field(6, 2)]
    const counter = [...field(1, key), ...field(2, words('old')), ...field(6, 1), ...field(7, 5)]
    const links = readOtpLinks(
      link([...field(1, one), ...field(1, two), ...field(1, counter), ...field(2, 1), ...field(3, 2), ...field(4, 0)]),
    )!
    expect(links.accounts).toMatchObject([
      { label: 'ACME: maya', secret: KEY, algorithm: 'SHA1', digits: 6, period: 30 },
      { label: 'बैंक', algorithm: 'SHA256', digits: 8 },
    ])
    expect(links.problems).toEqual(['counter'])
    expect(links.parts).toEqual([{ batch: 0, index: 1, count: 2 }])
  })

  it('tells the codes of a split list apart', () => {
    const code = (index: number, byte: number) =>
      link([
        ...field(1, [...field(1, key.concat(byte)), ...field(2, words(`n${index}`))]),
        ...field(3, 2),
        ...field(4, index),
        ...field(5, 9),
      ])
    const links = readOtpLinks(`${code(0, 1)}\n${code(1, 2)}`)!
    expect(links.accounts).toHaveLength(2)
    expect(links.parts).toEqual([
      { batch: 9, index: 1, count: 2 },
      { batch: 9, index: 2, count: 2 },
    ])
  })

  it('reads the example that is passed around with the format', () => {
    // From the notes of people who worked the format out: one account, "Example:alice@google.com".
    const text = 'otpauth-migration://offline?data=CjEKCkhlbGxvId6tvu8SGEV4YW1wbGU6YWxpY2VAZ29vZ2xlLmNvbRoHRXhhbXBsZTAC'
    expect(only(text)).toMatchObject({ label: 'Example: alice@google.com', secret: KEY })
  })

  it('is refused when it is cut short', () => {
    const whole = link([...field(1, [...field(1, key), ...field(2, words('maya'))])])
    expect(readOtpLinks(whole.slice(0, -12))).toMatchObject({ accounts: [], problems: ['broken'] })
    expect(readOtpLinks('otpauth-migration://offline?data=%%%')!.problems).toEqual(['broken'])
    expect(readOtpLinks('otpauth-migration://offline')!.problems).toEqual(['broken'])
  })
})

it('is known as a setup link when pasted on Home', () => {
  expect(recognise(`otpauth://totp/a:maya@example.com?secret=${KEY}`)?.kind).toBe('login')
  expect(hasOtpLink('see otpauth://totp/a')).toBe(true)
})
