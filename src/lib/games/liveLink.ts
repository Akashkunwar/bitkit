/**
 * Two devices on the same network, joined straight to each other with no
 * server in between. The browsers have to swap one short code each way first;
 * people carry those codes themselves, as a QR code, a link or pasted text.
 * No outside address is asked for help, so it reaches only the same network.
 */

export const LIVE_MARK = 'live'

export type Side = 'offer' | 'answer'

/** The few parts of a session description that differ from one connection to the next. */
export type Session = {
  side: Side
  ufrag: string
  pwd: string
  /** SHA-256 of the certificate, as 64 hexadecimal digits. */
  print: string
  /** Addresses on the local network, as "host port". */
  at: string[]
}

const MAX_ADDRESSES = 6

const toCode = (text: string) => btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromCode = (code: string) => atob(code.replace(/-/g, '+').replace(/_/g, '/'))

export function readSession(sdp: string, side: Side): Session | null {
  const ufrag = sdp.match(/^a=ice-ufrag:(\S+)/m)?.[1]
  const pwd = sdp.match(/^a=ice-pwd:(\S+)/m)?.[1]
  const print = sdp
    .match(/^a=fingerprint:sha-256 ([0-9A-Fa-f:]+)/m)?.[1]
    .replace(/:/g, '')
    .toLowerCase()
  if (!ufrag || !pwd || print?.length !== 64) return null
  const at: string[] = []
  for (const line of sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gim)) {
    const address = `${line[1]} ${line[2]}`
    if (!at.includes(address)) at.push(address)
  }
  return { side, ufrag, pwd, print, at: at.slice(0, MAX_ADDRESSES) }
}

export function writeSession({ side, ufrag, pwd, print, at }: Session): string {
  const lines = [
    'v=0',
    'o=- 1 2 IN IP4 127.0.0.1',
    's=-',
    't=0 0',
    'a=group:BUNDLE 0',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    ...at.map((address, index) => `a=candidate:${index + 1} 1 udp ${2113937151 - index} ${address} typ host`),
    `a=ice-ufrag:${ufrag}`,
    `a=ice-pwd:${pwd}`,
    `a=fingerprint:sha-256 ${print.toUpperCase().match(/../g)!.join(':')}`,
    `a=setup:${side === 'offer' ? 'actpass' : 'active'}`,
    'a=mid:0',
    'a=sctp-port:5000',
    'a=max-message-size:65536',
  ]
  return `${lines.join('\r\n')}\r\n`
}

export function packSession(session: Session): string {
  const { side, ufrag, pwd, print, at } = session
  return toCode([side === 'offer' ? 'o1' : 'a1', ufrag, pwd, print, ...at].join('\n'))
}

/** Reads a code, a link that holds one, or null for anything else. Every part is checked before it goes near the browser. */
export function unpackSession(text: string): Session | null {
  const code =
    text
      .match(/live=([A-Za-z0-9._-]+)/)?.[1]
      .split('.')
      .pop() ?? text.trim()
  if (!/^[A-Za-z0-9_-]{60,1500}$/.test(code)) return null
  let parts: string[]
  try {
    parts = fromCode(code).split('\n')
  } catch {
    return null
  }
  const [kind, ufrag = '', pwd = '', print = '', ...at] = parts
  if (kind !== 'o1' && kind !== 'a1') return null
  if (!/^[A-Za-z0-9+/_-]{4,256}$/.test(ufrag) || !/^[A-Za-z0-9+/_-]{22,256}$/.test(pwd)) return null
  if (!/^[0-9a-f]{64}$/.test(print) || at.length > MAX_ADDRESSES) return null
  if (!at.every((address) => /^[A-Za-z0-9.:-]{2,80} \d{1,5}$/.test(address))) return null
  return { side: kind === 'o1' ? 'offer' : 'answer', ufrag, pwd, print, at }
}

export const canGoLive = () => typeof RTCPeerConnection === 'function'

/** The part after "#" that opens a game and joins its first side: `live=connect.<code>`. */
export const liveHash = (id: string, code: string) => `${LIVE_MARK}=${id}.${code}`

export type LiveState = 'waiting' | 'open' | 'closed'

export type Live = {
  /** Resolves to the code the other device needs. */
  code: Promise<string>
  /** The first side takes the second one's code with this. False when it is not the right kind of code. */
  accept: (code: string) => Promise<boolean>
  send: (text: string) => boolean
  close: () => void
}

/** Finding the addresses on a local network takes well under a second; some browsers never say they are done. */
const GATHER_MS = 2500
const MAX_MESSAGE = 4000

async function described(peer: RTCPeerConnection, side: Side): Promise<string> {
  if (peer.iceGatheringState !== 'complete') {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, GATHER_MS)
      peer.addEventListener('icegatheringstatechange', () => {
        if (peer.iceGatheringState !== 'complete') return
        clearTimeout(timer)
        resolve()
      })
    })
  }
  const session = readSession(peer.localDescription?.sdp ?? '', side)
  if (!session || !session.at.length) throw new Error('no-address')
  return packSession(session)
}

/** Starts a connection, or joins one when given the first side's code. */
export function goLive(
  offer: Session | null,
  on: { state: (state: LiveState) => void; message: (text: string) => void },
): Live {
  const peer = new RTCPeerConnection({ iceServers: [] })
  let channel: RTCDataChannel | null = null
  let over = false
  const end = () => {
    if (over) return
    over = true
    channel?.close()
    peer.close()
    on.state('closed')
  }
  const adopt = (next: RTCDataChannel) => {
    channel = next
    next.onopen = () => on.state('open')
    next.onclose = end
    next.onmessage = (event) => {
      if (typeof event.data === 'string' && event.data.length <= MAX_MESSAGE) on.message(event.data)
    }
  }
  peer.onconnectionstatechange = () => {
    if (peer.connectionState === 'failed' || peer.connectionState === 'closed') end()
  }

  const start = async () => {
    if (offer) {
      peer.ondatachannel = (event) => adopt(event.channel)
      await peer.setRemoteDescription({ type: 'offer', sdp: writeSession(offer) })
      await peer.setLocalDescription(await peer.createAnswer())
      return described(peer, 'answer')
    }
    adopt(peer.createDataChannel('game'))
    await peer.setLocalDescription(await peer.createOffer())
    return described(peer, 'offer')
  }

  return {
    code: start(),
    accept: async (text) => {
      const answer = unpackSession(text)
      if (!answer || answer.side !== 'answer' || peer.signalingState !== 'have-local-offer') return false
      await peer.setRemoteDescription({ type: 'answer', sdp: writeSession(answer) })
      return true
    },
    send: (text) => {
      if (channel?.readyState !== 'open') return false
      channel.send(text)
      return true
    },
    close: end,
  }
}
