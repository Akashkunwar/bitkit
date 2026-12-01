import { describe, expect, it } from 'vitest'
import {
  compressIpv6,
  convertIpv4,
  expandIpv6,
  ipv4Cidr,
  ipv6Cidr,
  parseIpv6,
  rangeToCidrs,
  splitByPrefix,
  splitIntoParts,
  vlsmPlan,
} from '../lib/ipnet'
import { parseSubnet } from '../lib/subnet'
import { opensshPrivateKey, sshFingerprint, sshMpint, sshPublicBlob, sshPublicLine, toPem } from '../lib/keypair'
import {
  decryptBytes,
  encryptBlob,
  FileCryptError,
  HEADER_SIZE,
  parseHeader,
  passwordHint,
  safeName,
} from '../lib/fileCrypt'
import { branchName, buildCommit, combineIgnores, IGNORE_TEMPLATES, slugify } from '../lib/gitkit'
import { bump, compareText, describeRange, maxSatisfying, parse, satisfies, sortVersions } from '../lib/semver'
import { asciiTable, extensionsForMime, gitCommands, httpHeaders, mimeForExtension, mimeRows } from '../lib/devRef'
import { parseUserAgent } from '../lib/userAgent'
import { buildDocument, escapeForTag, isConsoleMessage } from '../lib/playground'

const hex = (text: string) => new Uint8Array(text.match(/../g)!.map((b) => parseInt(b, 16)))
const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

describe('IPv4 CIDR', () => {
  it('breaks down a /24 and keeps the subnet.ts contract', () => {
    const r = ipv4Cidr('192.168.1.10/24')
    expect(r.network).toBe('192.168.1.0')
    expect(r.broadcast).toBe('192.168.1.255')
    expect(r.first).toBe('192.168.1.1')
    expect(r.last).toBe('192.168.1.254')
    expect(r.netmask).toBe('255.255.255.0')
    expect(r.wildcard).toBe('0.0.0.255')
    expect(r.hosts).toBe(254)
    expect(r.className).toBe('C')
    expect(r.type.kind).toBe('private')
    expect(r.integer).toBe(3232235786)
    expect(r.binary.mask).toBe('11111111.11111111.11111111.00000000')
    expect(parseSubnet('10.0.0.1/31').hosts).toBe(2)
  })

  it('reads masks, bare addresses, and special ranges', () => {
    expect(ipv4Cidr('10.1.2.3 255.255.0.0').prefix).toBe(16)
    expect(ipv4Cidr('10.1.2.3/255.255.255.252').prefix).toBe(30)
    expect(ipv4Cidr('8.8.8.8').prefix).toBe(32)
    expect(ipv4Cidr('8.8.8.8').type.kind).toBe('public')
    expect(ipv4Cidr('100.64.1.1/10').type.label).toMatch(/carrier NAT/)
    expect(ipv4Cidr('127.0.0.1/8').type.label).toBe('Loopback')
    expect(ipv4Cidr('255.255.255.255').type.label).toBe('Limited broadcast')
    expect(ipv4Cidr('224.0.0.1').className).toBe('D (multicast)')
    expect(() => ipv4Cidr('10.0.0.1 255.0.255.0')).toThrow(/contiguous/)
    expect(() => ipv4Cidr('10.0.0.256/8')).toThrow()
  })
})

describe('IPv6', () => {
  it('expands and compresses per RFC 5952', () => {
    const v = parseIpv6('2001:DB8:0:0:1:0:0:1')!
    expect(expandIpv6(v)).toBe('2001:0db8:0000:0000:0001:0000:0000:0001')
    expect(compressIpv6(v)).toBe('2001:db8::1:0:0:1')
    expect(compressIpv6(parseIpv6('2001:db8:0:1:1:1:1:1')!)).toBe('2001:db8:0:1:1:1:1:1')
    expect(compressIpv6(parseIpv6('0:0:0:0:0:0:0:0')!)).toBe('::')
    expect(compressIpv6(parseIpv6('::1')!)).toBe('::1')
    expect(compressIpv6(parseIpv6('fe80::1%eth0')!)).toBe('fe80::1')
    expect(parseIpv6('1:2:3:4:5:6:7:8:9')).toBeNull()
    expect(parseIpv6('1::2::3')).toBeNull()
    expect(parseIpv6('::ffff:192.0.2.1')).toBe((0xffffn << 32n) | 0xc0000201n)
  })

  it('computes prefix ranges, counts, and types', () => {
    const r = ipv6Cidr('2001:db8:abcd:12::5/64')
    expect(r.network).toBe('2001:db8:abcd:12::/64')
    expect(r.first).toBe('2001:db8:abcd:12::')
    expect(r.last).toBe('2001:db8:abcd:12:ffff:ffff:ffff:ffff')
    expect(r.count).toBe(18446744073709551616n)
    expect(r.type).toBe('Documentation')
    expect(ipv6Cidr('fe80::1').type).toBe('Link-local')
    expect(ipv6Cidr('fd12:3456::1').type).toBe('Unique local (ULA)')
    expect(ipv6Cidr('ff02::1').type).toBe('Multicast')
    expect(ipv6Cidr('::1').type).toBe('Loopback')
    expect(ipv6Cidr('2606:4700::1111').type).toBe('Global unicast')
    const mapped = ipv6Cidr('::ffff:c000:201')
    expect(mapped.type).toBe('IPv4-mapped')
    expect(mapped.mappedIpv4).toBe('192.0.2.1')
    expect(mapped.compressed).toBe('::ffff:192.0.2.1')
    expect(ipv6Cidr('::/0').count).toBe(2n ** 128n)
  })
})

describe('Range to CIDR and splitting', () => {
  it('covers a range with the fewest blocks', () => {
    expect(rangeToCidrs('192.168.0.0', '192.168.0.255')).toEqual(['192.168.0.0/24'])
    expect(rangeToCidrs('10.0.0.1', '10.0.0.10')).toEqual([
      '10.0.0.1/32',
      '10.0.0.2/31',
      '10.0.0.4/30',
      '10.0.0.8/31',
      '10.0.0.10/32',
    ])
    expect(rangeToCidrs('0.0.0.0', '255.255.255.255')).toEqual(['0.0.0.0/0'])
    expect(rangeToCidrs('2001:db8::', '2001:db8::ff')).toEqual(['2001:db8::/120'])
    expect(() => rangeToCidrs('10.0.0.9', '10.0.0.1')).toThrow(/comes after/)
  })

  it('splits into equal subnets', () => {
    const r = splitIntoParts('10.0.0.0/24', 3)
    expect(r.newPrefix).toBe(26)
    expect(r.count).toBe(4n)
    expect(r.rows.map((row) => row.cidr)).toEqual(['10.0.0.0/26', '10.0.0.64/26', '10.0.0.128/26', '10.0.0.192/26'])
    const big = splitByPrefix('10.0.0.0/8', 24, 10)
    expect(big.count).toBe(65536n)
    expect(big.rows).toHaveLength(10)
    expect(big.truncated).toBe(true)
    expect(splitByPrefix('2001:db8::/32', 48).rows[1].cidr).toBe('2001:db8:1::/48')
  })

  it('plans VLSM largest first', () => {
    const plan = vlsmPlan('192.168.10.0/24', 'Sales 50\nOffice 100\nLink 2')
    expect(plan.rows.map((row) => [row.label, row.network])).toEqual([
      ['Office', '192.168.10.0/25'],
      ['Sales', '192.168.10.128/26'],
      ['Link', '192.168.10.192/30'],
    ])
    expect(plan.rows[1].broadcast).toBe('192.168.10.191')
    expect(plan.rows[0].spare).toBe(26)
    expect(plan.free).toEqual(['192.168.10.196/30', '192.168.10.200/29', '192.168.10.208/28', '192.168.10.224/27'])
    expect(() => vlsmPlan('10.0.0.0/28', '20')).toThrow(/does not fit/)
  })

  it('converts between IPv4 forms', () => {
    const r = convertIpv4('3232235777')
    expect(r.dotted).toBe('192.168.1.1')
    expect(r.hex).toBe('0xC0A80101')
    expect(r.mapped).toBe('::ffff:192.168.1.1')
    expect(r.mappedHex).toBe('::ffff:c0a8:101')
    expect(convertIpv4('0xC0A80101').integer).toBe('3232235777')
    expect(convertIpv4('11000000.10101000.00000001.00000001').dotted).toBe('192.168.1.1')
    expect(convertIpv4('::ffff:c0a8:101').dotted).toBe('192.168.1.1')
    expect(convertIpv4('10.0.0.1').octal).toBe('012.00.00.01')
    expect(() => convertIpv4('4294967296')).toThrow(/bigger/)
  })
})

describe('Key pairs and OpenSSH encoding', () => {
  // RFC 8032 test 1. Expected values were checked with `ssh-keygen -y` and `ssh-keygen -l`.
  const jwk: JsonWebKey = {
    kty: 'OKP',
    crv: 'Ed25519',
    x: b64url(hex('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a')),
    d: b64url(hex('9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60')),
  }

  it('encodes mpints with sign padding', () => {
    expect([...sshMpint(new Uint8Array([0, 0, 0x7f]))]).toEqual([0, 0, 0, 1, 0x7f])
    expect([...sshMpint(new Uint8Array([0x80]))]).toEqual([0, 0, 0, 2, 0, 0x80])
    expect([...sshMpint(new Uint8Array([0, 0]))]).toEqual([0, 0, 0, 0])
  })

  it('writes the Ed25519 public line and fingerprint', async () => {
    const blob = sshPublicBlob(jwk)
    expect(sshPublicLine('ssh-ed25519', blob, ' me@host ')).toBe(
      'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAINdamAGCsQq31Uv+08lkBzoO4XLz2qYjJa8CGmj3B1Ea me@host',
    )
    expect(await sshFingerprint(blob)).toBe('SHA256:bbXpuKG6zhzdmnxq256TlqzFBzRl2f6OOg722cYNbU8')
  })

  it('writes an openssh-key-v1 file that ssh-keygen reads', () => {
    expect(opensshPrivateKey(jwk, 'rfc8032', 0x01020304)).toBe(
      [
        '-----BEGIN OPENSSH PRIVATE KEY-----',
        'b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2gtZW',
        'QyNTUxOQAAACDXWpgBgrEKt9VL/tPJZAc6DuFy89qmIyWvAhpo9wdRGgAAAJABAgMEAQID',
        'BAAAAAtzc2gtZWQyNTUxOQAAACDXWpgBgrEKt9VL/tPJZAc6DuFy89qmIyWvAhpo9wdRGg',
        'AAAECdYbGd7/1aYLqESvSS7CzEREnFaXsyaRlwO6wDHK5/YNdamAGCsQq31Uv+08lkBzoO',
        '4XLz2qYjJa8CGmj3B1EaAAAAB3JmYzgwMzIBAgMEBQY=',
        '-----END OPENSSH PRIVATE KEY-----',
        '',
      ].join('\n'),
    )
  })

  it('encodes RSA and ECDSA public blobs', () => {
    const rsa = sshPublicBlob({ kty: 'RSA', e: 'AQAB', n: b64url(new Uint8Array([0xc1, 0x02])) })
    // string "ssh-rsa", mpint 65537, mpint 0x00c102
    expect([...rsa]).toEqual([
      0, 0, 0, 7, 115, 115, 104, 45, 114, 115, 97, 0, 0, 0, 3, 1, 0, 1, 0, 0, 0, 3, 0, 0xc1, 0x02,
    ])
    const ec = sshPublicBlob({
      kty: 'EC',
      crv: 'P-256',
      x: b64url(new Uint8Array(32).fill(1)),
      y: b64url(new Uint8Array(32).fill(2)),
    })
    expect(ec.length).toBe(4 + 19 + 4 + 8 + 4 + 65)
    expect(new TextDecoder().decode(ec.slice(4, 23))).toBe('ecdsa-sha2-nistp256')
    expect(ec[4 + 19 + 4 + 8 + 4]).toBe(4)
  })

  it('wraps PEM at 64 columns', () => {
    const pem = toPem(new Uint8Array(60), 'PUBLIC KEY')
    expect(pem.split('\n')[1]).toHaveLength(64)
    expect(pem.startsWith('-----BEGIN PUBLIC KEY-----\n')).toBe(true)
  })
})

describe('File encryption', () => {
  const data = new Uint8Array(5000).map((_, i) => (i * 7) & 255)

  it('round-trips with the name inside the payload', async () => {
    const locked = await encryptBlob(data, 'report 2026.pdf', 'correct horse', { iterations: 10_000 })
    expect(new TextDecoder().decode(locked.slice(0, 9))).toBe('BITKITENC')
    expect(locked[9]).toBe(1)
    expect(parseHeader(locked).iterations).toBe(10_000)
    expect(locked.length).toBe(HEADER_SIZE + 2 + 'report 2026.pdf'.length + data.length + 16)
    // The name is not readable in the file.
    expect(new TextDecoder().decode(locked)).not.toContain('report')
    const open = await decryptBytes(locked, 'correct horse')
    expect(open.name).toBe('report 2026.pdf')
    expect([...open.data]).toEqual([...data])
  })

  it('defaults to 600,000 iterations', async () => {
    const locked = await encryptBlob(new Uint8Array([1]), 'a', 'pw')
    expect(parseHeader(locked).iterations).toBe(600_000)
  })

  it('reports a wrong password, a tampered header, and a foreign file', async () => {
    const locked = await encryptBlob(data, 'x.bin', 'right', { iterations: 10_000 })
    await expect(decryptBytes(locked, 'wrong')).rejects.toMatchObject({ kind: 'password' })
    const tampered = locked.slice()
    tampered[20] ^= 1
    await expect(decryptBytes(tampered, 'right')).rejects.toBeInstanceOf(FileCryptError)
    await expect(decryptBytes(new TextEncoder().encode('hello world, not locked'), 'x')).rejects.toThrow(/BITKITENC/)
    await expect(decryptBytes(locked.slice(0, 50), 'right')).rejects.toThrow(/cut short/)
  })

  it('cleans names and rates passwords', () => {
    expect(safeName('../../etc/passwd', 'x')).toBe('passwd')
    expect(safeName('..', 'fallback')).toBe('fallback')
    expect(passwordHint('password1').tone).toBe('bad')
    expect(passwordHint('Tr0ub4dor&3xyzLong!').tone).toBe('ok')
  })
})

describe('Git helpers', () => {
  it('has the bundled templates and dedupes when combining', () => {
    expect(IGNORE_TEMPLATES.length).toBeGreaterThanOrEqual(20)
    const out = combineIgnores(['node', 'web', 'macos'], '.secrets/\nnode_modules/')
    expect(out.startsWith('# Node\nnode_modules/\n')).toBe(true)
    expect(out.match(/^node_modules\/$/gm)).toHaveLength(1)
    expect(out).toContain('# React / Vite / Next\n')
    expect(out).toContain('# macOS\n.DS_Store')
    expect(out).toContain('# Project\n.secrets/')
    expect(out.endsWith('\n')).toBe(true)
  })

  it('builds a conventional commit with footers and checks', () => {
    const r = buildCommit({
      type: 'feat',
      scope: 'api',
      description: 'add token refresh.',
      body: 'Refresh tokens a minute before they expire.',
      breaking: true,
      breakingNote: 'The /auth endpoint now returns 201.',
      refs: '42, PROJ-7',
    })
    expect(r.message).toBe(
      'feat(api)!: add token refresh\n\nRefresh tokens a minute before they expire.\n\nBREAKING CHANGE: The /auth endpoint now returns 201.\nRefs: #42\nRefs: PROJ-7',
    )
    expect(r.checks).toEqual([])
    const bad = buildCommit({
      type: 'Feat',
      scope: '',
      description: 'Added '.padEnd(80, 'x'),
      body: '',
      breaking: false,
      breakingNote: '',
      refs: '',
    })
    const texts = bad.checks.map((c) => c.text).join(' ')
    expect(texts).toMatch(/lowercase/)
    expect(texts).toMatch(/72 or fewer/)
    expect(texts).toMatch(/imperative/)
  })

  it('makes branch slugs within the length', () => {
    expect(slugify('Fix: Café login — “broken” on iOS!')).toBe('fix-cafe-login-broken-on-ios')
    expect(branchName('feature/', 'PROJ-123', 'Add dark mode toggle')).toBe('feature/PROJ-123-add-dark-mode-toggle')
    const long = branchName('fix/', 'ABC-1', 'make the settings page load much faster on slow phones', 30)
    expect(long.length).toBeLessThanOrEqual(30)
    expect(long).toBe('fix/ABC-1-make-the-settings')
    expect(long.endsWith('-')).toBe(false)
  })
})

describe('SemVer', () => {
  it('parses with prerelease and build', () => {
    expect(parse('v1.2.3-beta.11+exp.sha.5114f85')).toEqual({
      major: 1,
      minor: 2,
      patch: 3,
      prerelease: ['beta', 11],
      build: ['exp', 'sha', '5114f85'],
    })
    expect(parse('1.2')).toBeNull()
    expect(parse('01.2.3')).toBeNull()
    expect(parse('1.2.3-01')).toBeNull()
  })

  it('orders as the spec example says', () => {
    const order = [
      '1.0.0-alpha',
      '1.0.0-alpha.1',
      '1.0.0-alpha.beta',
      '1.0.0-beta',
      '1.0.0-beta.2',
      '1.0.0-beta.11',
      '1.0.0-rc.1',
      '1.0.0',
    ]
    const shuffled = [...order].reverse()
    expect(sortVersions(shuffled).sorted).toEqual(order)
    expect(sortVersions(['2.0.0', 'nope', '1.0.0'], true)).toEqual({ sorted: ['2.0.0', '1.0.0'], invalid: ['nope'] })
    expect(compareText('1.0.0+a', '1.0.0+b')).toBe(0)
    expect(compareText('1.10.0', '1.9.9')).toBe(1)
  })

  it('bumps like semver.inc', () => {
    expect(bump('1.2.3', 'major')).toBe('2.0.0')
    expect(bump('1.2.3', 'minor')).toBe('1.3.0')
    expect(bump('1.2.3', 'patch')).toBe('1.2.4')
    expect(bump('1.2.3-beta.1', 'patch')).toBe('1.2.3')
    expect(bump('1.0.0-rc.1', 'major')).toBe('1.0.0')
    expect(bump('1.2.0-rc.1', 'minor')).toBe('1.2.0')
    expect(bump('1.2.3', 'prerelease', 'beta')).toBe('1.2.4-beta.0')
    expect(bump('1.2.4-beta.0', 'prerelease', 'beta')).toBe('1.2.4-beta.1')
    expect(bump('1.2.4-beta.1', 'prerelease', 'rc')).toBe('1.2.4-rc.0')
    expect(bump('1.2.4-alpha', 'prerelease')).toBe('1.2.4-alpha.0')
    expect(bump('1.2.3', 'prerelease')).toBe('1.2.4-0')
    expect(bump('1.2.3', 'premajor', 'rc')).toBe('2.0.0-rc.0')
    expect(bump('1.2.3+build', 'patch')).toBe('1.2.4')
  })

  it('expands ranges like node-semver', () => {
    expect(describeRange('^1.2.3')).toBe('>=1.2.3 <2.0.0-0')
    expect(describeRange('^0.2.3')).toBe('>=0.2.3 <0.3.0-0')
    expect(describeRange('^0.0.3')).toBe('>=0.0.3 <0.0.4-0')
    expect(describeRange('^0.0.x')).toBe('>=0.0.0 <0.1.0-0')
    expect(describeRange('^1.x')).toBe('>=1.0.0 <2.0.0-0')
    expect(describeRange('~1.2')).toBe('>=1.2.0 <1.3.0-0')
    expect(describeRange('~1')).toBe('>=1.0.0 <2.0.0-0')
    expect(describeRange('1.2.3 - 2.3')).toBe('>=1.2.3 <2.4.0-0')
    expect(describeRange('1.2 - 2.3.4')).toBe('>=1.2.0 <=2.3.4')
    expect(describeRange('>1.2')).toBe('>=1.3.0')
    expect(describeRange('<=1.2')).toBe('<1.3.0-0')
    expect(describeRange('1.x || >=2.5.0')).toBe('>=1.0.0 <2.0.0-0 || >=2.5.0')
    expect(describeRange('*')).toBe('*')
    expect(describeRange('')).toBe('*')
    expect(() => describeRange('^banana')).toThrow()
  })

  it('checks satisfaction with prerelease rules', () => {
    const yes: [string, string][] = [
      ['1.2.3', '^1.2.3'],
      ['1.9.9', '^1.2.3'],
      ['0.2.9', '^0.2.3'],
      ['1.2.9', '~1.2.3'],
      ['2.3.9', '1.2.3 - 2.3'],
      ['1.2.3-beta.4', '^1.2.3-beta.2'],
      ['1.2.3-beta.2', '>=1.2.3-beta.2 <1.3.0'],
      ['3.0.0', '1.x || >=2.5.0'],
      ['1.2.3', '>= 1.2.0 < 1.3'],
      ['1.2.3', '=1.2.3'],
      ['1.2.3', '*'],
      ['1.2.3', 'x'],
      ['1.0.0', '>=1.0.0-0'],
    ]
    const no: [string, string][] = [
      ['2.0.0', '^1.2.3'],
      ['2.0.0-beta', '^1.2.3'],
      ['1.3.0-beta', '^1.2.3'],
      ['0.3.0', '^0.2.3'],
      ['0.0.4', '^0.0.3'],
      ['1.3.0', '~1.2.3'],
      ['1.2.4-beta.1', '^1.2.3-beta.2'],
      ['1.2.3-alpha', '*'],
      ['2.4.0', '1.2.3 - 2.3'],
      ['2.2.0', '1.x || >=2.5.0'],
      ['1.2.3', '>1.2'],
    ]
    for (const [v, r] of yes) expect(satisfies(v, r), `${v} in ${r}`).toBe(true)
    for (const [v, r] of no) expect(satisfies(v, r), `${v} not in ${r}`).toBe(false)
    expect(satisfies('1.3.0-beta', '^1.2.3', true)).toBe(true)
    expect(maxSatisfying(['1.2.3', '1.4.0', '2.0.0', '1.5.0-rc.1'], '^1.2.0')).toBe('1.4.0')
  })
})

describe('Dev reference data', () => {
  it('has the expected sizes', () => {
    expect(gitCommands().length).toBeGreaterThanOrEqual(60)
    expect(httpHeaders().length).toBeGreaterThanOrEqual(60)
    expect(mimeRows().length).toBeGreaterThanOrEqual(150)
    expect(asciiTable()).toHaveLength(128)
  })

  it('maps MIME both ways', () => {
    expect(mimeForExtension('.JPG')).toEqual(['image/jpeg'])
    expect(mimeForExtension('photo.webp')).toEqual(['image/webp'])
    expect(extensionsForMime('image/jpeg; q=1')).toEqual(['jpeg', 'jpg', 'jpe', 'jfif'])
    expect(mimeForExtension('ts')).toEqual(['video/mp2t', 'text/typescript'])
    const exts = mimeRows().map((r) => r.ext)
    expect(new Set(exts).size).toBe(exts.length - 1) // only ts appears twice
  })

  it('builds the ASCII rows', () => {
    const t = asciiTable()
    expect(t[10]).toMatchObject({ char: 'LF', name: 'Line feed', hex: '0A', oct: '012', bin: '00001010' })
    expect(t[65]).toMatchObject({ char: 'A', html: '&#65;' })
    expect(t[38].html).toBe('&amp;')
    expect(t[127].char).toBe('DEL')
  })

  it('parses common user agents', () => {
    const chromeWin = parseUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    )
    expect(chromeWin).toMatchObject({
      browser: 'Chrome',
      browserVersion: '131.0.0.0',
      engine: 'Blink',
      os: 'Windows',
      device: 'Desktop',
    })
    const safariIphone = parseUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    )
    expect(safariIphone).toMatchObject({
      browser: 'Safari',
      browserVersion: '17.4',
      engine: 'WebKit',
      os: 'iOS',
      osVersion: '17.4',
      device: 'Mobile',
    })
    const firefoxMac = parseUserAgent(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0',
    )
    expect(firefoxMac).toMatchObject({
      browser: 'Firefox',
      engine: 'Gecko',
      engineVersion: '133.0',
      os: 'macOS',
      osVersion: '10.15',
    })
    const edgeAndroidTab = parseUserAgent(
      'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 EdgA/131.0.0.0',
    )
    expect(edgeAndroidTab).toMatchObject({ browser: 'Edge', os: 'Android', osVersion: '14', device: 'Tablet' })
    expect(parseUserAgent('Googlebot/2.1 (+http://www.google.com/bot.html)').device).toBe('Bot')
  })
})

describe('Playground document', () => {
  it('escapes closing tags in user code', () => {
    expect(escapeForTag('a</script>b</SCRIPT>', 'script')).toBe('a<\\/script>b<\\/SCRIPT>')
  })

  it('places the JS and reports its first line', () => {
    const doc = buildDocument(
      { html: '<p>Hi</p>', css: 'p{color:red}', js: 'console.log("</script>")' },
      { token: 'tok', origin: 'http://localhost' },
    )
    const lines = doc.split('\n')
    const jsLine = Number(/var JS_LINE = (\d+);/.exec(doc)?.[1])
    expect(lines[jsLine - 1]).toBe('console.log("<\\/script>")')
    expect(doc).toContain('var TOKEN = "tok";')
    expect(doc).toContain('<p>Hi</p>')
    const plain = buildDocument({ html: '<p>Hi</p>', css: '', js: '' })
    expect(plain).not.toContain('bitkit-playground')
  })

  it('injects into a full document', () => {
    const doc = buildDocument(
      { html: '<!doctype html><html><head><title>T</title></head><body><p>x</p></body></html>', css: '', js: 'go()' },
      { token: 't', origin: '*' },
    )
    expect(doc.indexOf('var TOKEN')).toBeGreaterThan(doc.indexOf('<head>'))
    expect(doc.indexOf('go()')).toBeLessThan(doc.indexOf('</body>'))
  })

  it('validates messages by channel and token', () => {
    expect(isConsoleMessage({ channel: 'bitkit-playground', token: 'a', level: 'log', text: 'x' }, 'a')).toBe(true)
    expect(isConsoleMessage({ channel: 'bitkit-playground', token: 'b', level: 'log', text: 'x' }, 'a')).toBe(false)
    expect(isConsoleMessage('nope', 'a')).toBe(false)
  })
})
