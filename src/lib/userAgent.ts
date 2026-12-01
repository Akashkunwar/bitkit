/**
 * A small user-agent parser: browser, engine, OS, and device type from the UA
 * string alone. UA strings are frozen or reduced in modern browsers (Chrome
 * reports "Windows NT 10.0" for Windows 11 and a fixed Android model), so the
 * result is a best guess, not ground truth.
 */

export type UaInfo = {
  browser: string
  browserVersion: string
  engine: string
  engineVersion: string
  os: string
  osVersion: string
  device: 'Desktop' | 'Mobile' | 'Tablet' | 'Bot' | 'TV' | 'Console' | 'Unknown'
}

function grab(ua: string, re: RegExp): string {
  return re.exec(ua)?.[1] ?? ''
}

const BROWSERS: { name: string; re: RegExp }[] = [
  { name: 'Edge', re: /Edg(?:e|A|iOS)?\/([\d.]+)/ },
  { name: 'Opera', re: /(?:OPR|Opera|OPiOS)\/([\d.]+)/ },
  { name: 'Samsung Internet', re: /SamsungBrowser\/([\d.]+)/ },
  { name: 'Vivaldi', re: /Vivaldi\/([\d.]+)/ },
  { name: 'Yandex', re: /YaBrowser\/([\d.]+)/ },
  { name: 'UC Browser', re: /UCBrowser\/([\d.]+)/ },
  { name: 'Brave', re: /Brave\/([\d.]+)/ },
  { name: 'Firefox', re: /(?:Firefox|FxiOS)\/([\d.]+)/ },
  { name: 'Chrome', re: /(?:Chrome|CriOS)\/([\d.]+)/ },
  { name: 'Safari', re: /Version\/([\d.]+).*Safari\// },
  { name: 'Internet Explorer', re: /(?:MSIE |Trident\/.*rv:)([\d.]+)/ },
]

const WINDOWS: Record<string, string> = {
  '10.0': '10 or 11',
  '6.3': '8.1',
  '6.2': '8',
  '6.1': '7',
  '6.0': 'Vista',
  '5.1': 'XP',
}

function detectOs(ua: string): { os: string; osVersion: string } {
  if (/Windows Phone/.test(ua)) return { os: 'Windows Phone', osVersion: grab(ua, /Windows Phone (?:OS )?([\d.]+)/) }
  if (/Windows NT/.test(ua)) {
    const nt = grab(ua, /Windows NT ([\d.]+)/)
    return { os: 'Windows', osVersion: WINDOWS[nt] ?? nt }
  }
  if (/CrOS/.test(ua)) return { os: 'ChromeOS', osVersion: grab(ua, /CrOS \S+ ([\d.]+)/) }
  if (/Android/.test(ua)) return { os: 'Android', osVersion: grab(ua, /Android ([\d.]+)/) }
  if (/iPhone|iPad|iPod/.test(ua)) {
    return {
      os: /iPad/.test(ua) ? 'iPadOS' : 'iOS',
      osVersion: grab(ua, /OS (\d+(?:_\d+)*) like Mac/).replace(/_/g, '.'),
    }
  }
  if (/Mac OS X/.test(ua)) return { os: 'macOS', osVersion: grab(ua, /Mac OS X (\d+(?:[._]\d+)*)/).replace(/_/g, '.') }
  if (/PlayStation/.test(ua)) return { os: 'PlayStation', osVersion: grab(ua, /PlayStation \w+ ([\d.]+)/) }
  if (/Linux/.test(ua)) return { os: /Ubuntu/.test(ua) ? 'Ubuntu' : 'Linux', osVersion: '' }
  if (/FreeBSD/.test(ua)) return { os: 'FreeBSD', osVersion: '' }
  return { os: 'Unknown', osVersion: '' }
}

function detectEngine(ua: string): { engine: string; engineVersion: string } {
  if (/iPhone|iPad|iPod/.test(ua)) return { engine: 'WebKit', engineVersion: grab(ua, /AppleWebKit\/([\d.]+)/) }
  if (/Trident\//.test(ua)) return { engine: 'Trident', engineVersion: grab(ua, /Trident\/([\d.]+)/) }
  if (/Edge\/\d/.test(ua)) return { engine: 'EdgeHTML', engineVersion: grab(ua, /Edge\/([\d.]+)/) }
  if (/Gecko\/\d/.test(ua) && /Firefox|rv:/.test(ua)) return { engine: 'Gecko', engineVersion: grab(ua, /rv:([\d.]+)/) }
  if (/Chrome\/|CriOS|Chromium/.test(ua)) return { engine: 'Blink', engineVersion: grab(ua, /Chrome\/([\d.]+)/) }
  if (/AppleWebKit/.test(ua)) return { engine: 'WebKit', engineVersion: grab(ua, /AppleWebKit\/([\d.]+)/) }
  if (/Presto/.test(ua)) return { engine: 'Presto', engineVersion: grab(ua, /Presto\/([\d.]+)/) }
  return { engine: 'Unknown', engineVersion: '' }
}

function detectDevice(ua: string): UaInfo['device'] {
  if (/bot|crawler|spider|crawling|slurp|facebookexternalhit|preview/i.test(ua)) return 'Bot'
  if (/SmartTV|SMART-TV|Tizen.*TV|Web0S|AppleTV|GoogleTV|BRAVIA|AFT[A-Z]/i.test(ua)) return 'TV'
  if (/PlayStation|Xbox|Nintendo/i.test(ua)) return 'Console'
  if (/iPad|Tablet|PlayBook|Silk|Kindle/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) return 'Tablet'
  if (/Mobi|iPhone|iPod|Android|Windows Phone|BlackBerry|Opera Mini/.test(ua)) return 'Mobile'
  if (/Windows NT|Macintosh|X11|CrOS|Linux/.test(ua)) return 'Desktop'
  return 'Unknown'
}

export function parseUserAgent(ua: string): UaInfo {
  const text = ua.trim()
  let browser = 'Unknown'
  let browserVersion = ''
  for (const candidate of BROWSERS) {
    const match = candidate.re.exec(text)
    if (match) {
      browser = candidate.name
      browserVersion = match[1]
      break
    }
  }
  if (/bot|crawler|spider/i.test(text) && browser === 'Unknown') {
    browser = grab(text, /(\w*bot\w*)/i) || 'Bot'
    browserVersion = grab(text, /bot\/([\d.]+)/i)
  }
  return {
    browser,
    browserVersion,
    ...detectEngine(text),
    ...detectOs(text),
    device: detectDevice(text),
  }
}
