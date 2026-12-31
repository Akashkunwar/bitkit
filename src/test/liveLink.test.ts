import { describe, expect, it } from 'vitest'
import { liveHash, packSession, readSession, unpackSession, writeSession, type Session } from '../lib/games/liveLink'

const PRINT = 'ab'.repeat(32)
const session: Session = {
  side: 'offer',
  ufrag: 'k9Qz',
  pwd: 'abcdefghijklmnopqrstuv',
  print: PRINT,
  at: ['4653f3b4-1106-4119-8bf0-027cf5bd008d.local 49240', '192.168.1.7 50000'],
}

describe('the code that joins two devices', () => {
  it('keeps what is needed from a description and builds one that reads the same', () => {
    const again = readSession(writeSession(session), 'offer')
    expect(again).toEqual(session)
    expect(unpackSession(packSession(session))).toEqual(session)
    expect(unpackSession(`https://example.test/connect#${liveHash('connect', packSession(session))}`)).toEqual(session)
  })

  it('leaves out addresses that a server found, and reads the ones on the local network', () => {
    const sdp = [
      'a=ice-ufrag:k9Qz',
      'a=ice-pwd:abcdefghijklmnopqrstuv',
      `a=fingerprint:sha-256 ${PRINT.toUpperCase().match(/../g)!.join(':')}`,
      'a=candidate:1 1 udp 2113937151 192.168.1.7 50000 typ host generation 0',
      'a=candidate:2 1 tcp 1518280447 192.168.1.7 9 typ host tcptype active',
      'a=candidate:3 1 udp 1677729535 203.0.113.9 50000 typ srflx raddr 0.0.0.0 rport 0',
    ].join('\r\n')
    expect(readSession(sdp, 'answer')?.at).toEqual(['192.168.1.7 50000'])
    expect(readSession('v=0', 'offer')).toBeNull()
  })

  it('refuses anything that is not a code, including lines smuggled into one', () => {
    expect(unpackSession('')).toBeNull()
    expect(unpackSession('hello')).toBeNull()
    expect(unpackSession('x'.repeat(5000))).toBeNull()
    expect(unpackSession(packSession({ ...session, print: 'zz' }))).toBeNull()
    expect(unpackSession(packSession({ ...session, at: ['1.2.3.4 99 typ relay'] }))).toBeNull()
    expect(unpackSession(packSession({ ...session, ufrag: 'ab\r\na=x' }))).toBeNull()
  })
})
