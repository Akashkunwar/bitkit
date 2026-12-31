/**
 * Works out what a pasted piece of text is, and which tools can use it.
 *
 * The checks go from the most certain (a JWT, a curl command) to the least (it
 * is some text). A check only says yes when the text could hardly be anything
 * else: a wrong guess hides the tool that was wanted.
 */
import { plainDigits } from './digits'

export type PasteKind =
  | 'jwt'
  | 'login'
  | 'curl'
  | 'image'
  | 'link'
  | 'email'
  | 'phone'
  | 'colour'
  | 'time'
  | 'date'
  | 'cron'
  | 'ip'
  | 'base64'
  | 'number'
  | 'json'
  | 'har'
  | 'svg'
  | 'html'
  | 'xml'
  | 'captions'
  | 'diagram'
  | 'sql'
  | 'css'
  | 'code'
  | 'table'
  | 'config'
  | 'markdown'
  | 'list'
  | 'text'

export type Pasted = {
  kind: PasteKind
  /** What the tools should be given: the paste itself, or a tidied form of it. */
  text: string
  /** A little more about it, where that helps: a colour as hex, a time in milliseconds. */
  hex?: string
  ms?: number
}

type KindInfo = {
  en: string
  hi: string
  /** Tools that open it, best first. Every one of them reads text or a file sent to it. */
  tools: string[]
  /** The file it becomes. Without one it is a value, too small to be worth keeping as a file. */
  file?: { name: string; type: string }
}

export const PASTE_KINDS: Record<PasteKind, KindInfo> = {
  jwt: { en: 'a login token (JWT)', hi: 'एक लॉगिन टोकन (JWT)', tools: ['encode', 'codes'] },
  login: { en: 'the setup link of a two-step login', hi: 'दो चरणों वाले लॉगिन का सेटअप लिंक', tools: ['totp'] },
  curl: { en: 'a curl command', hi: 'एक curl कमांड', tools: ['request', 'codeimage', 'encode'] },
  // Turned into a real picture file before it gets here; see readPaste.
  image: { en: 'a picture', hi: 'एक तस्वीर', tools: ['encode'] },
  link: { en: 'a web address', hi: 'एक वेब पता', tools: ['qr', 'links', 'codes', 'encode'] },
  email: { en: 'an email address', hi: 'एक ईमेल पता', tools: ['qr', 'links', 'extract', 'counter'] },
  phone: { en: 'a phone number', hi: 'एक फ़ोन नंबर', tools: ['links', 'qr', 'extract', 'numwords'] },
  colour: { en: 'a colour', hi: 'एक रंग', tools: ['mix', 'ink', 'contrast'] },
  time: { en: 'a Unix time', hi: 'एक यूनिक्स समय', tools: ['convert', 'numwords', 'base'] },
  date: { en: 'a date', hi: 'एक तारीख़', tools: ['convert', 'counter'] },
  cron: { en: 'a cron schedule', hi: 'एक cron समय-सारणी', tools: ['cron'] },
  ip: { en: 'an IP address', hi: 'एक IP पता', tools: ['network'] },
  base64: { en: 'Base64 text', hi: 'Base64 टेक्स्ट', tools: ['encode', 'codes'] },
  number: { en: 'a number', hi: 'एक संख्या', tools: ['numwords', 'base', 'extract'] },
  json: {
    en: 'JSON',
    hi: 'JSON',
    tools: ['json', 'jsonquery', 'jsonkit', 'config', 'table', 'sqlgen', 'diff'],
    file: { name: 'pasted.json', type: 'application/json' },
  },
  har: {
    en: 'a HAR network log',
    hi: 'एक HAR नेटवर्क लॉग',
    tools: ['har', 'json', 'jsonquery'],
    file: { name: 'pasted.har', type: 'application/json' },
  },
  svg: {
    en: 'an SVG picture',
    hi: 'एक SVG तस्वीर',
    tools: ['svg', 'svgtools', 'image-convert', 'appicons'],
    file: { name: 'pasted.svg', type: 'image/svg+xml' },
  },
  html: {
    en: 'HTML',
    hi: 'HTML',
    tools: ['playground', 'markdown', 'office', 'text', 'codeimage', 'diff'],
    file: { name: 'pasted.html', type: 'text/html' },
  },
  xml: {
    en: 'XML',
    hi: 'XML',
    tools: ['codeimage', 'diff', 'text', 'extract'],
    file: { name: 'pasted.xml', type: 'text/xml' },
  },
  captions: {
    en: 'subtitles',
    hi: 'सबटाइटल',
    tools: ['captions', 'readability', 'speech', 'counter'],
    file: { name: 'pasted.srt', type: 'text/plain' },
  },
  diagram: {
    en: 'a Mermaid diagram',
    hi: 'एक Mermaid डायग्राम',
    tools: ['diagram', 'markdown', 'codeimage'],
    file: { name: 'pasted.mmd', type: 'text/plain' },
  },
  sql: {
    en: 'SQL',
    hi: 'SQL',
    tools: ['text', 'codeimage', 'diff'],
    file: { name: 'pasted.sql', type: 'text/plain' },
  },
  css: {
    en: 'CSS',
    hi: 'CSS',
    tools: ['text', 'codeimage', 'diff'],
    file: { name: 'pasted.css', type: 'text/css' },
  },
  code: {
    en: 'code',
    hi: 'कोड',
    tools: ['codeimage', 'diff', 'text', 'playground'],
    file: { name: 'pasted.txt', type: 'text/plain' },
  },
  table: {
    en: 'a table (CSV)',
    hi: 'एक तालिका (CSV)',
    tools: ['table', 'chart', 'csvkit', 'profile', 'sheetsplit', 'sqlgen', 'mdtable'],
    file: { name: 'pasted.csv', type: 'text/csv' },
  },
  config: {
    en: 'YAML or TOML settings',
    hi: 'YAML या TOML सेटिंग',
    tools: ['config', 'diff', 'codeimage'],
    file: { name: 'pasted.yaml', type: 'text/plain' },
  },
  markdown: {
    en: 'Markdown',
    hi: 'Markdown',
    tools: ['markdown', 'mdkit', 'textpdf', 'office', 'doc-image', 'readability'],
    file: { name: 'pasted.md', type: 'text/markdown' },
  },
  list: {
    en: 'a list',
    hi: 'एक सूची',
    tools: ['lists', 'extract', 'diff', 'text', 'notes'],
    file: { name: 'pasted.txt', type: 'text/plain' },
  },
  text: {
    en: 'text',
    hi: 'टेक्स्ट',
    tools: ['counter', 'text', 'readability', 'speech', 'textpdf', 'qr', 'notes', 'diff'],
    file: { name: 'pasted.txt', type: 'text/plain' },
  },
}

const JWT = /^(?:bearer\s+)?(eyJ[\w-]+\.[\w-]+\.[\w-]*)$/i
const LINK = /^(?:https?:\/\/|www\.)[^\s<>"]+\.[^\s<>"]+$|^https?:\/\/localhost(?::\d+)?(?:\/\S*)?$/i
/** Without https:// only well-known endings count: "notes.md" and "v2.0" are not addresses. */
const BARE_LINK = /^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+(?:com|org|net|in|co|io|dev|app|edu|gov|info|me|ai)(?:\/\S*)?$/i
const EMAIL = /^(?:mailto:)?[^\s@<>()[\],;:"]+@[a-z\d-]+(?:\.[a-z\d-]+)+$/i
const PHONE = /^(?:tel:)?\+\d[\d\s().-]{7,17}\d$|^(?:0|91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}$/
const CRON_PART = String.raw`(?:\*|\d+(?:-\d+)?|[a-z]{3}(?:-[a-z]{3})?)(?:\/\d+)?`
const CRON = new RegExp(
  `^(?:${CRON_PART}(?:,${CRON_PART})*\\s+){4}${CRON_PART}(?:,${CRON_PART})*$|^@(?:yearly|annually|monthly|weekly|daily|midnight|hourly|reboot)$`,
  'i',
)
const DATE_TIME = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:\s?Z|\s?[+-]\d{2}:?\d{2})?)?$/i
const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?!$|\/)|(?=$|\/))){4}(?:\/(?:3[0-2]|[12]?\d))?$/
const NUMBER = /^[-+]?(?:₹|\$|€|£|rs\.?)?\s?[-+]?\d[\d,]*(?:\.\d+)?$/i
const DATA_IMAGE = /^data:image\/[a-z.+-]+[;,]/i
const MERMAID =
  /^(?:---[\s\S]*?---\s*)?(?:%%.*\n\s*)*(?:graph|flowchart)\s+(?:TB|TD|BT|RL|LR)\b|^(?:%%.*\n\s*)*(?:sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|gantt|pie(?:\s+(?:title|showData))?|mindmap|timeline|gitGraph|journey)\s*(?:\n|$)/
const CUE = /^\s*(?:\d{1,2}:)?\d{1,2}:\d{2}[,.]\d{1,3}\s*-->\s*(?:\d{1,2}:)?\d{1,2}:\d{2}[,.]\d{1,3}/m
const SQL =
  /^(?:--.*\n\s*)*(?:select\s[\s\S]+\sfrom\s|insert\s+into\s|update\s+\S+\s+set\s|delete\s+from\s|(?:create|alter|drop)\s+(?:table|view|index|database|or\s+replace)\b|with\s+\S+\s+as\s*\()/i
const CSS =
  /^(?:\/\*[\s\S]*?\*\/\s*|@(?:media|import|font-face|keyframes|layer)[^{;]*[{;]\s*)*(?:[.#:*\w[][^{}<>;]*)?\{\s*(?:\/\*[\s\S]*?\*\/\s*)?(?:--)?[a-z-]+\s*:\s*[^{}]+[;}]/i
const CODE_LINE =
  /^\s*(?:import\s.+from\s|import\s+[\w.]+;?$|from\s+\S+\s+import\s|export\s+(?:default|const|function|class)\s|(?:const|let|var)\s+[\w{[][^=]*=|(?:async\s+)?function\b.*\(|def\s+\w+\(.*:\s*$|class\s+\w+.*[:{]\s*$|public\s+(?:static|class)\s|#include\s*[<"]|package\s+\w+;?$|fn\s+\w+\(|func\s+\w+\(|#!\/|<\?php|(?:if|for|while)\s*\(.*\)\s*\{|return\s.*;$|console\.log\(|print\()/
const MARKDOWN_LINE =
  /^(?:#{1,6}\s+\S|[-*+]\s+\S|\d+\.\s+\S|>\s+\S|```|\|.+\|\s*$)|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\)|`[^`\n]+`/

/** 2001 to 2100. Outside that a long number is more likely an amount or an id. */
const FIRST_MS = Date.UTC(2001, 8, 9, 1, 46, 40)
const LAST_MS = Date.UTC(2100, 0, 1)

function unixTime(text: string): number | null {
  if (!/^\d{10}(?:\.\d{1,6})?$|^\d{13}$/.test(text)) return null
  const ms = text.length === 13 ? Number(text) : Number(text) * 1000
  return ms >= FIRST_MS && ms < LAST_MS ? ms : null
}

const pair = (value: number) =>
  Math.round(Math.min(255, Math.max(0, value)))
    .toString(16)
    .padStart(2, '0')

/** A colour as #rrggbb, or null. A bare "facade" is a word, so without the # it needs a digit too. */
export function colourHex(text: string): string | null {
  const hex = /^(#?)([\da-f]{3,8})$/i.exec(text)
  if (hex) {
    const [, hash, digits] = hex
    if (
      hash
        ? ![3, 4, 6, 8].includes(digits.length)
        : !(digits.length === 6 && /\d/.test(digits) && /[a-f]/i.test(digits))
    )
      return null
    const full = digits.length < 6 ? [...digits].map((c) => c + c).join('') : digits
    return `#${full.slice(0, 6).toLowerCase()}`
  }
  const call = /^(rgb|hsl)a?\(\s*([^()]+)\)$/i.exec(text)
  if (!call) return null
  const parts = call[2].split(/[\s,/]+/).filter(Boolean)
  if (parts.length < 3 || parts.length > 4) return null
  const [a, b, c] = parts.map((part) => Number.parseFloat(part))
  if (![a, b, c].every(Number.isFinite)) return null
  if (call[1].toLowerCase() === 'rgb') {
    const scale = parts[0].endsWith('%') ? 2.55 : 1
    return `#${pair(a * scale)}${pair(b * scale)}${pair(c * scale)}`
  }
  const light = Math.min(100, Math.max(0, c)) / 100
  const depth = (Math.min(100, Math.max(0, b)) / 100) * Math.min(light, 1 - light)
  const channel = (n: number) => {
    const k = (n + (((a % 360) + 360) % 360) / 30) % 12
    return light - depth * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  }
  return `#${pair(channel(0) * 255)}${pair(channel(8) * 255)}${pair(channel(4) * 255)}`
}

function isIpv6(text: string): boolean {
  const [address, size, ...rest] = text.split('/')
  if (rest.length || (size !== undefined && !(/^\d{1,3}$/.test(size) && Number(size) <= 128))) return false
  if (!/^[\da-f:.]+$/i.test(address) || !address.includes(':') || /:::/.test(address)) return false
  const halves = address.split('::')
  if (halves.length > 2) return false
  const groups = halves.flatMap((half) => (half ? half.split(':') : []))
  const whole = groups.every((group) => /^[\da-f]{1,4}$/i.test(group))
  // "12:30" is a time of day; a full address has eight groups, or a double colon.
  return whole && (halves.length === 2 ? groups.length < 8 : groups.length === 8)
}

function isBase64(text: string): boolean {
  const joined = text.replace(/\s+/g, '')
  if (joined.length < 24 || !/^[A-Za-z\d+/]+={0,2}$/.test(joined) || joined.length % 4) return false
  // A long word, a hex digest or a plain number is made of the same letters.
  if (/^[\da-f]+$/i.test(joined) || !/[a-z]/.test(joined) || !/[A-Z]/.test(joined)) return false
  if (!/[\d+/=]/.test(joined)) return false
  try {
    return atob(joined).length > 0
  } catch {
    return false
  }
}

function jsonKind(text: string): 'json' | 'har' | null {
  if (!/^[{[]/.test(text)) return null
  if (/^\{\s*"log"\s*:\s*\{/.test(text) && /"entries"\s*:/.test(text)) return 'har'
  // Broken JSON still belongs in the JSON formatter, which shows where it breaks.
  if (/^\{\s*(?:["'}]|[\w$]+\s*:)/.test(text)) return 'json'
  // Not "[a link](https://…)", and not the [section] line that opens a TOML file.
  return /^\[\s*(?:[[{"\]]|-?\d|(?:true|false|null)\s*[,\]])/.test(text) &&
    !/^\[[^\]\n]*\](?:\(|\s*\n\s*[\w"-]+\s*=)/.test(text)
    ? 'json'
    : null
}

const SEPARATORS = ['\t', ',', ';', '|']

/** How many cells a line has. A separator inside quotes does not count. */
function cells(line: string, separator: string): number {
  let count = 1
  let quoted = false
  for (const letter of line) {
    if (letter === '"') quoted = !quoted
    else if (letter === separator && !quoted) count += 1
  }
  return count
}

function isTable(text: string): boolean {
  const lines = text.split(/\r?\n/, 200).filter((line) => line.trim())
  if (lines.length < 2) return false
  // Full stops at the ends of lines mean sentences with commas, not rows.
  if (lines.filter((line) => /[.!?।]["”’]?\s*$/.test(line)).length > lines.length / 3) return false
  return SEPARATORS.some((separator) => {
    if (separator === '|' && /^\s*\|/.test(lines[0])) return false
    const counts = lines.map((line) => cells(line, separator))
    if (counts[0] < 2) return false
    const same = counts.filter((count) => count === counts[0]).length
    return same / lines.length >= (separator === '\t' ? 0.6 : 0.8)
  })
}

const settingLines = (text: string) => text.split(/\r?\n/, 200).filter((line) => line.trim() && !/^\s*#/.test(line))

function isToml(text: string): boolean {
  const lines = settingLines(text)
  const toml = lines.filter((line) => /^\s*(?:\[{1,2}[\w."-]+\]{1,2}\s*$|[\w."-]+\s*=\s*\S)/.test(line)).length
  return toml / lines.length > 0.8 && lines.some((line) => line.includes('='))
}

function isConfig(text: string): boolean {
  const lines = settingLines(text)
  if (lines.length < 2) return false
  if (isToml(text)) return true
  if (/^---\s*\n[\w"'-]+:/.test(text) && !/\n---\s*\n/.test(text)) return true
  const keys = lines.filter((line) => /^\s*(?:-\s+)?[\w"'./-]+:(?:\s+\S.*)?$/.test(line)).length
  const items = lines.filter((line) => /^\s*-\s+\S/.test(line)).length
  // "Note: bring milk" twice is a list of notes, so ask for the indents or the bare keys real settings have.
  const nested = lines.some((line) => /^\s{2,}\S/.test(line)) || lines.some((line) => /^[\w"'./-]+:\s*$/.test(line))
  const plain = lines.every((line) => /^[\w./-]+:\s+(?:\S+|"[^"]*"|'[^']*')$/.test(line))
  return keys > 0 && (keys + items) / lines.length > 0.9 && (nested || plain)
}

/** A long paste is judged by its start; reading all of a huge file would freeze the page. */
const LOOK_AT = 100_000

/** What a pasted text is. An empty one is null. */
export function recognise(raw: string): Pasted | null {
  const full = raw.replace(/^\uFEFF/, '').trim()
  if (!full) return null
  const text = full.slice(0, LOOK_AT)
  const is = (kind: PasteKind, more?: Partial<Pasted>): Pasted => ({ kind, text: raw, ...more })

  if (/^otpauth(?:-migration)?:\/\//i.test(text)) return is('login')
  if (!/\s/.test(text) || text.length < 200) {
    const token = JWT.exec(text)
    if (token) return is('jwt', { text: token[1] })
    if (EMAIL.test(text)) return is('email', { text: text.replace(/^mailto:/i, '') })
    if (LINK.test(text) || BARE_LINK.test(text)) {
      return is('link', { text: /^https?:/i.test(text) ? text : `https://${text}` })
    }
    const hex = colourHex(text.replace(/;$/, ''))
    if (hex) return is('colour', { text: hex, hex })
    const digits = plainDigits(text)
    const ms = unixTime(digits)
    if (ms !== null) return is('time', { text: digits, ms })
    if (DATE_TIME.test(text) && !Number.isNaN(Date.parse(text.replace(' ', 'T').replace(' ', '')))) {
      return is('date', { text })
    }
    if (CRON.test(text) && (/[*/@]/.test(text) || /^[\d\s,-]+$/.test(text))) return is('cron', { text })
    if (IPV4.test(text) || isIpv6(text)) return is('ip', { text })
    if (PHONE.test(digits)) return is('phone', { text: digits.replace(/^tel:/i, '') })
    if (NUMBER.test(digits)) return is('number', { text: digits })
  }
  if (DATA_IMAGE.test(text)) return is('image')
  if (/^\$?\s*curl(?:\.exe)?\s/i.test(text) && /https?:\/\/|\s-|\w\.\w/.test(text)) {
    return is('curl', { text: full.replace(/^\$\s*/, '') })
  }

  const json = jsonKind(text)
  if (json) return is(json)
  if (/^(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*|<!doctype svg[^>]*>\s*)*<svg[\s>]/i.test(text)) return is('svg')
  if (/^<!doctype html/i.test(text) || /^<(?:html|head|body)[\s>]/i.test(text)) return is('html')
  if (/^<\?xml\s/i.test(text)) return is('xml')
  if (/^WEBVTT\b/.test(text) || CUE.test(text)) return is('captions')
  if (MERMAID.test(text)) return is('diagram')
  if (SQL.test(text)) return is('sql')
  const lines = text.split(/\r?\n/)
  if (/^</.test(text) && /<\/[a-z][\w:-]*\s*>|\/>/i.test(text)) {
    const known =
      /<(?:a|article|br|button|div|footer|form|h[1-6]|header|hr|img|input|li|link|main|meta|nav|ol|p|script|section|span|strong|style|table|td|title|tr|ul|video)[\s/>]/i
    return is(known.test(text) ? 'html' : 'xml')
  }
  if (CSS.test(text)) return is('css')
  if (isTable(text)) return is('table')
  const code = lines.filter((line) => CODE_LINE.test(line)).length
  if (code && (code >= 2 || lines.length <= 3 || /[;{}]\s*$/m.test(text))) return is('code')
  if (isConfig(text)) return is('config')
  if (isBase64(text)) return is('base64')

  const filled = lines.filter((line) => line.trim())
  if (filled.some((line) => MARKDOWN_LINE.test(line))) return is('markdown')
  const short = filled.every((line) => line.trim().length <= 60 && !/[.!?।,]$/.test(line.trim()))
  if (filled.length >= 3 && short) return is('list')
  return is('text')
}

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/svg+xml': 'svg',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
}

/** The picture held in a data: address, as a file, or null when it is damaged. */
export function pictureFromDataUrl(text: string): File | null {
  const match = /^data:(image\/[a-z.+-]+)((?:;[^,;]+)*),([\s\S]*)$/i.exec(text.trim())
  if (!match) return null
  const [, type, options, body] = match
  try {
    const bytes = /;base64/i.test(options)
      ? Uint8Array.from(atob(body.replace(/\s+/g, '')), (letter) => letter.charCodeAt(0))
      : new TextEncoder().encode(decodeURIComponent(body))
    if (!bytes.length) return null
    const mime = type.toLowerCase()
    return new File([bytes], `pasted.${EXTENSIONS[mime] ?? mime.replace(/^image\//, '')}`, { type: mime })
  } catch {
    return null
  }
}

/** The tools go by the ending where two kinds of text look alike. */
function fileName({ kind, text }: Pasted, usual: string): string {
  if (kind === 'captions' && /^\s*WEBVTT/.test(text)) return 'pasted.vtt'
  if (kind === 'config' && isToml(text.slice(0, LOOK_AT))) return 'pasted.toml'
  return usual
}

/** The file a paste becomes, for the tools that only open files. Null for a single value such as a colour. */
export function fileFromPaste(pasted: Pasted): File | null {
  if (pasted.kind === 'image') return pictureFromDataUrl(pasted.text)
  const { file } = PASTE_KINDS[pasted.kind]
  if (!file) return null
  return new File([pasted.text], fileName(pasted, file.name), { type: file.type })
}
