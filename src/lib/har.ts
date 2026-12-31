export type HarRow = { url: string; method: string; status: number; timeMs: number }

export class HarError extends Error {
  constructor(
    readonly code: 'json' | 'shape',
    message: string,
  ) {
    super(message)
    this.name = 'HarError'
  }
}

type Dict = Record<string, unknown>

const isDict = (value: unknown): value is Dict => typeof value === 'object' && value !== null && !Array.isArray(value)

function readHar(text: string): { har: Dict; entries: unknown[] } {
  let har: unknown
  try {
    har = JSON.parse(text)
  } catch {
    throw new HarError('json', 'This is not complete JSON, so it cannot be read as a HAR file.')
  }
  const log = isDict(har) ? har.log : null
  if (!isDict(har) || !isDict(log) || !Array.isArray(log.entries)) {
    throw new HarError('shape', 'This is JSON, but it has no list of requests, so it is not a HAR file.')
  }
  return { har, entries: log.entries }
}

export function parseHar(text: string): HarRow[] {
  return readHar(text).entries.map((item) => {
    const entry = isDict(item) ? item : {}
    const request = isDict(entry.request) ? entry.request : {}
    const response = isDict(entry.response) ? entry.response : {}
    return {
      url: typeof request.url === 'string' ? request.url : '',
      method: typeof request.method === 'string' ? request.method : '',
      status: typeof response.status === 'number' ? response.status : 0,
      timeMs: typeof entry.time === 'number' ? entry.time : 0,
    }
  })
}

/* ---------- Cleaning ---------- */

/** What replaces a removed value. In an address it has to be plain letters. */
const GONE = '[removed]'
const GONE_IN_ADDRESS = 'removed'

/** Each switch removes a whole kind of data. With it off, only the parts that look like a secret go. */
export type HarOptions = {
  /** Every value after "?" in an address. */
  addressValues: boolean
  /** Headers that are not on the list of well-known, harmless ones. */
  otherHeaders: boolean
  /** Forms, request bodies and sent WebSocket messages. */
  sentBodies: boolean
  /** Response bodies and received messages. */
  responseBodies: boolean
}

export const REMOVE_ALL: HarOptions = {
  addressValues: true,
  otherHeaders: true,
  sentBodies: true,
  responseBodies: true,
}

export type RemovedGroup = 'cookies' | 'logins' | 'headers' | 'addresses' | 'sent' | 'received' | 'elsewhere'

/** `name` is the field's own name, or one of the starred kinds below when the value had none. */
export type RemovedValue = { group: RemovedGroup; name: string; count: number }
export type NamelessKind = '*body' | '*message' | '*path' | '*login' | '*token' | '*email' | '*repeat'

export type CleanedHar = { text: string; removed: RemovedValue[] }

/** Headers whose value says how a request works, not who made it. Addresses inside them are still cleaned. */
const PLAIN_HEADERS = new Set(
  `accept accept-ch accept-charset accept-encoding accept-language accept-patch accept-post accept-ranges age allow
  alt-svc alt-used cache-control cdn-cache-control cf-cache-status cf-ray clear-site-data connection content-disposition
  content-encoding content-language content-length content-location content-range content-security-policy
  content-security-policy-report-only content-type critical-ch date dnt etag expect expect-ct expires host if-match
  if-modified-since if-none-match if-range if-unmodified-since keep-alive last-modified link location max-forwards nel
  origin origin-agent-cluster permissions-policy pragma priority range referer referrer-policy refresh report-to
  reporting-endpoints retry-after save-data sec-gpc sec-purpose sec-websocket-accept sec-websocket-extensions
  sec-websocket-key sec-websocket-version server server-timing service-worker service-worker-allowed sourcemap
  strict-transport-security te timing-allow-origin trailer transfer-encoding upgrade upgrade-insecure-requests user-agent
  vary via warning x-amz-cf-id x-amz-cf-pop x-amz-id-2 x-amz-request-id x-amzn-requestid x-amzn-trace-id x-cache
  x-cache-hits x-content-type-options x-correlation-id x-dns-prefetch-control x-download-options x-frame-options
  x-github-request-id x-permitted-cross-domain-policies x-powered-by x-request-id x-requested-with x-robots-tag x-runtime
  x-served-by x-timer x-ua-compatible x-vercel-cache x-vercel-id x-xss-protection traceparent
  :authority :method :path :scheme :status`.split(/\s+/),
)
const PLAIN_HEADER_FAMILIES = /^(?:access-control|cross-origin|sec-ch|sec-fetch|x-ratelimit|ratelimit)-/
const ADDRESS_HEADERS = new Set(['location', 'content-location', 'referer', 'origin', 'sourcemap', ':path'])
/** Headers that hold addresses among other text, often without the site: '</next?cursor=…>; rel="next"'. */
const MIXED_HEADERS = new Set([
  'link',
  'refresh',
  'report-to',
  'reporting-endpoints',
  'content-security-policy',
  'content-security-policy-report-only',
])

/** Whole words, after "accessToken" and "access_token" are split up. */
const SECRET_WORDS = new Set(
  `pass passwd password pwd pw passphrase passcode pin otp totp mfa 2fa token tokens secret secrets auth oauth oauth2
  authorization authentication bearer jwt jws sid sess session sessionid csrf xsrf sig signature hmac credential credentials
  cred creds assertion saml ticket verifier cookie cookies cvv cvc cvn card cardnumber iban ssn aadhaar aadhar username
  email phone mobile captcha recaptcha apikey authkey`.split(/\s+/),
)
/** Words that are a secret in an address or a form, but too common to blank everywhere: "state", "code", "key". */
const LIKELY_WORDS = new Set(
  'code key keys state nonce challenge user login account invite magic mail uid hash'.split(' '),
)
const SECRET_PARTS =
  /passw|passphrase|secret|token|apikey|accesskey|privatekey|sessid|sessionid|csrf|xsrf|credential|authoriz|signature|samlre|username|email/

/** The same words as people name fields in other languages. */
const SECRET_ABROAD =
  /पासवर्ड|ओटीपी|टोकन|senha|contrase[nñ]a|kennwort|motdepasse|mot[_ -]de[_ -]passe|пароль|密[码碼]|パスワード/i

function isSecretName(name: string, likely = true): boolean {
  if (SECRET_ABROAD.test(name)) return true
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
  if (words.some((word) => SECRET_WORDS.has(word) || (likely && LIKELY_WORDS.has(word)))) return true
  return SECRET_PARTS.test(words.join(''))
}

/** Tokens that can be recognised by their shape, whatever they are called. */
const TOKEN = new RegExp(
  [
    'eyJ[\\w-]{8,}\\.[\\w-]{4,}(?:\\.[\\w-]*){0,4}',
    '\\b[spr]k_(?:live|test)_\\w{8,}',
    '\\brzp_(?:live|test)_\\w{8,}',
    '\\bsk-[\\w-]{16,}',
    '\\bgh[opusr]_\\w{16,}',
    '\\bgithub_pat_\\w{16,}',
    '\\bglpat-[\\w-]{12,}',
    '\\bxox[abeoprs]-[\\w-]{8,}',
    '\\bA[KS]IA[0-9A-Z]{12,}',
    '\\bAIza[\\w-]{20,}',
    '\\bya29\\.[\\w-]{8,}',
    '\\bnpm_\\w{20,}',
    '\\bhf_\\w{20,}',
    '\\bshp(?:at|ca|pa|ss)_\\w{16,}',
    '\\bSG\\.[\\w-]{10,}\\.[\\w-]{10,}',
    '-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----[^-]{0,20000}',
  ].join('|'),
  'g',
)
const EMAIL = /\b[\w.+%-]{1,64}@[a-z][\w-]{0,62}(?:\.[\w-]{1,62}){0,4}\.[a-z]{2,24}/gi
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

const has = (pattern: RegExp, value: string) => value.search(pattern) >= 0

/** A long run of random-looking letters and digits, a known token, or an email address. */
function looksSecret(value: string): boolean {
  if (value.length < 6) return false
  if (has(TOKEN, value) || has(EMAIL, value)) return true
  if (value.length < 20 || /\s/.test(value) || UUID.test(value) || /\.[a-z][a-z0-9]{1,4}$/i.test(value)) return false
  const run = (value.match(/[A-Za-z0-9+/]+/g) ?? []).reduce(
    (long, part) => (part.length > long.length ? part : long),
    '',
  )
  if (run.length < 16 || !/[A-Za-z]/.test(run)) return false
  if (/\d/.test(run)) return true
  // Letters only: random text changes case far more often than words written like thisOne.
  const turns = (run.match(/[a-z](?=[A-Z])|[A-Z](?=[a-z])/g) ?? []).length
  return turns / run.length > 0.4
}

/** The part of an address after one of these is a private link, even when it is short. */
const PRIVATE_LINK =
  /^(?:reset|reset-password|password-reset|(?:set|new|change|forgot)-password|passwordless|password|code|recover|recovery|verify|verification|confirm|confirmation|activate|activation|invite|invites|invitation|invitations|join|magic|magic-link|unsubscribe|unlock|token|tokens|otp|session|sessions|share|shared)$/i

/** File and network details that hold no typed text, and must stay exact. */
const EXACT_KEYS = new Set([
  'mimeType',
  'startedDateTime',
  'httpVersion',
  'version',
  'id',
  'pageref',
  'method',
  'statusText',
  'serverIPAddress',
  'connection',
  'expires',
  'domain',
  'path',
  'encoding',
])

function decode(value: string): string {
  try {
    return decodeURIComponent(value.replaceAll('+', ' '))
  } catch {
    return value
  }
}

function fromBase64(value: string): string | null {
  try {
    const bytes = Uint8Array.from(atob(value.replace(/\s+/g, '')), (char) => char.charCodeAt(0))
    return new TextDecoder().decode(bytes)
  } catch {
    return null
  }
}

/** A name that holds an email address, a token or JSON would give it away if it were listed. */
const isPrivateName = (name: string) => has(TOKEN, name) || has(EMAIL, name) || /["{]/.test(name)

/** What stands where a field's name should be is really a value. */
const isValueNotName = (name: string) => looksSecret(name) || name.length > 100 || /["{]/.test(name)

/** Worth looking for in the rest of the file: long enough, and not a word, a date or an address. */
function isDistinct(value: string): boolean {
  if (value.length > 4096 || value.includes('://') || value.startsWith('/')) return false
  if (/^\d{4}-\d\d-\d\d/.test(value) || /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(value)) return false
  if (/^\d+$/.test(value)) return value.length >= 9
  if (/\d/.test(value) && /\p{L}/u.test(value)) return value.length >= 6
  return value.length >= 16 || (value.length >= 8 && /[a-z]/.test(value) && /[^a-z\s]/.test(value))
}

class Cleaner {
  private readonly found = new Map<string, RemovedValue>()
  private readonly secrets = new Set<string>()
  /** How many addresses deep inside each other the current one is. */
  private depth = 0

  constructor(private readonly options: HarOptions) {}

  get removed(): RemovedValue[] {
    return [...this.found.values()].sort((a, b) => b.count - a.count)
  }

  /** `again` is for a value that the file lists twice, such as a cookie header and the cookie list. */
  private note(group: RemovedGroup, name: string, again = false) {
    const label = isPrivateName(name) ? '*token' : name.length > 60 ? `${name.slice(0, 57)}…` : name
    const key = `${group}\n${label}`
    const item = this.found.get(key)
    if (!item) this.found.set(key, { group, name: label, count: 1 })
    else if (!again) item.count += 1
  }

  private remember(value: string) {
    for (const form of [value.trim(), decode(value.trim())]) if (isDistinct(form)) this.secrets.add(form)
  }

  private take(group: RemovedGroup, name: string, value: string, marker = GONE): string {
    this.note(group, name)
    this.remember(value)
    return marker
  }

  clean(har: Dict) {
    this.object(har)
    this.sweep(har)
  }

  /* --- the tree --- */

  private walk(value: unknown, key: string): unknown {
    if (typeof value === 'string') return this.string(value, key)
    if (typeof value === 'number') return isSecretName(key, false) ? this.take('elsewhere', key, String(value)) : value
    if (Array.isArray(value)) return this.array(value, key)
    if (!isDict(value)) return value
    if (key === 'postData') return this.sent(value)
    if (key === 'content') return this.received(value)
    if (key === 'cookies' || key === 'queryString' || /headers$/i.test(key)) return this.table(value, key)
    this.object(value)
    return value
  }

  private object(node: Dict) {
    for (const key of Object.keys(node)) node[key] = this.walk(node[key], key)
    if (typeof node.name === 'string' && isSecretName(node.name, false) && isScalar(node.value) && node.value !== '') {
      node.value = this.take('elsewhere', node.name, String(node.value))
    }
  }

  private array(list: unknown[], key: string): unknown[] {
    const pair =
      key === 'cookies'
        ? (name: string, value: string) => this.take('cookies', name, value)
        : /headers$/i.test(key)
          ? (name: string, value: string) => this.header(name, value)
          : key === 'queryString'
            ? (name: string, value: string) => this.queryValue(name, value, GONE, true)
            : null
    if (pair) {
      return list.map((item) => {
        if (!isDict(item)) return typeof item === 'string' ? this.string(item, 'headersText') : item
        const name = String(item.name ?? '')
        for (const extra of Object.keys(item)) {
          if (extra === 'value')
            item.value = isScalar(item.value) && item.value !== '' ? pair(name, String(item.value)) : ''
          else if (extra === 'name') item.name = key === 'queryString' ? this.queryName(name) : item.name
          else item[extra] = this.walk(item[extra], extra)
        }
        return item
      })
    }
    if (/messages$/i.test(key)) return list.map((item) => (isDict(item) ? this.message(item) : this.walk(item, key)))
    return list.map((item) => this.walk(item, key))
  }

  /** Some exporters write headers and cookies as { name: value } instead of a list. */
  private table(node: Dict, key: string): Dict {
    for (const name of Object.keys(node)) {
      const value = node[name]
      if (key === 'cookies' && isDict(value) && isScalar(value.value)) {
        value.value = value.value === '' ? '' : this.take('cookies', name, String(value.value))
      } else if (!isScalar(value) || value === '') node[name] = this.walk(value, name)
      else if (key === 'cookies') node[name] = this.take('cookies', name, String(value))
      else if (key === 'queryString') node[name] = this.queryValue(name, String(value), GONE, true)
      else node[name] = this.header(name, String(value))
    }
    return node
  }

  private string(value: string, key: string): string {
    if (!value || EXACT_KEYS.has(key)) return value
    if (key === 'postData') return String(this.sent({ text: value }).text)
    if (key === 'content') return String(this.received({ text: value }).text)
    if (/ur[li]$/i.test(key)) return this.address(value)
    if (/headerstext$/i.test(key)) {
      return value.replace(
        /^([^\s:][^:\r\n]*|:[a-z]+)(:[ \t]*)([^\r\n]+)/gm,
        (_all, name: string, gap: string, rest: string) => [name, gap, this.header(name, rest)].join(''),
      )
    }
    if (isSecretName(key, false)) return this.take('elsewhere', key, value)
    return this.text(value, 'elsewhere')
  }

  /* --- headers --- */

  private header(rawName: string, value: string): string {
    const name = rawName.trim().toLowerCase()
    if (name === 'cookie' || name === 'set-cookie' || name === 'set-cookie2') {
      const pairs = name === 'cookie' ? value.split(';') : value.split('\n').map((line) => line.split(';')[0])
      for (const pair of pairs) {
        const at = pair.indexOf('=')
        this.note('cookies', at > 0 ? pair.slice(0, at).trim() : rawName, true)
        this.remember(pair.slice(at + 1))
      }
      return GONE
    }
    if (PLAIN_HEADERS.has(name) || PLAIN_HEADER_FAMILIES.test(name)) {
      if (name === 'content-type' || name === 'permissions-policy') return value
      if (ADDRESS_HEADERS.has(name)) return this.address(value)
      const cleaned = this.text(value, 'addresses')
      if (!MIXED_HEADERS.has(name)) return cleaned
      return cleaned.replace(
        /(^|[\s<"',;=])(?![a-z][a-z0-9+.-]*:)([^\s<>"',;=?]*\?[^\s<>"',;]+)/gi,
        (_all, start: string, address: string) => start + this.address(address),
      )
    }
    if (isSecretName(name) || name === 'www-authenticate' || name === 'proxy-authenticate') {
      const token = value.replace(/^[A-Za-z]+\s+/, '')
      this.remember(token)
      if (/^basic\s/i.test(value))
        fromBase64(token)
          ?.split(':')
          .forEach((part) => this.remember(part))
      return this.take('logins', rawName, value)
    }
    if (looksSecret(value)) return this.take('logins', rawName, value)
    if (this.options.otherHeaders) {
      this.note('headers', rawName)
      return GONE
    }
    return this.text(value, 'headers')
  }

  /* --- addresses --- */

  private address(address: string): string {
    if (/^data:/i.test(address)) {
      const comma = address.indexOf(',')
      if (comma < 0) return address
      const kind = address.slice(0, comma)
      if (!this.options.responseBodies) {
        if (/^data:(?:image|font|audio|video)\/(?!svg)/i.test(kind)) return address
        const data = address.slice(comma + 1)
        const plain = /;base64$/i.test(kind) ? fromBase64(decode(data)) : decode(data)
        if (plain !== null && this.text(plain, 'received') === plain) return address
      }
      this.note('received', '*body')
      return `${kind},${GONE_IN_ADDRESS}`
    }
    const hashAt = address.indexOf('#')
    const main = hashAt < 0 ? address : address.slice(0, hashAt)
    const askAt = main.indexOf('?')
    let out = this.path(askAt < 0 ? main : main.slice(0, askAt))
    if (askAt >= 0) out += `?${this.query(main.slice(askAt + 1))}`
    if (hashAt < 0) return out
    const hash = address.slice(hashAt + 1)
    if (hash.includes('?')) return `${out}#${this.address(hash)}`
    if (hash.includes('=')) return `${out}#${this.query(hash)}`
    if (hash.includes('/')) return `${out}#${this.path(hash)}`
    return `${out}#${looksSecret(decode(hash)) ? this.take('addresses', '*path', hash, GONE_IN_ADDRESS) : hash}`
  }

  private path(path: string): string {
    const host = path.match(/^[a-z][a-z0-9+.-]{0,30}:\/\/[^/]*|^\/\/[^/]*/i)?.[0] ?? ''
    const at = host.lastIndexOf('@')
    let start = host
    if (at >= 0) {
      const from = host.indexOf('//') + 2
      for (const part of host.slice(from, at).split(':')) this.remember(part)
      start =
        host.slice(0, from) + this.take('addresses', '*login', host.slice(from, at), GONE_IN_ADDRESS) + host.slice(at)
    }
    let before = ''
    const rest = path
      .slice(host.length)
      .split('/')
      .map((segment) => {
        const [name, ...extras] = segment.split(';')
        const plain = decode(name)
        const linked = PRIVATE_LINK.test(before) && /^(?=.*\d)[^.]{6,}$|^[^.]{16,}$/.test(plain)
        before = plain
        const kept = linked || looksSecret(plain) ? this.take('addresses', '*path', name, GONE_IN_ADDRESS) : name
        return [kept, ...extras.map((extra) => this.query(extra))].join(';')
      })
      .join('/')
    return start + rest
  }

  private query(query: string): string {
    return query
      .split('&')
      .map((part) => {
        const at = part.indexOf('=')
        if (at < 0) return this.bareValue(part)
        const name = part.slice(0, at)
        const value = part.slice(at + 1)
        return `${this.queryName(name)}=${value && this.queryValue(name, value, GONE_IN_ADDRESS)}`
      })
      .join('&')
  }

  /** A name can be the secret itself: "?eyJhbGciOi…", or JSON posted as a form. */
  private queryName(name: string): string {
    if (!isValueNotName(decode(name))) return name
    return this.take('addresses', '*token', name, GONE_IN_ADDRESS)
  }

  /** "?wsdl" and "?v2" say how a page works, but "?9876543210" and "?asha+rao" are values with no name. */
  private bareValue(part: string): string {
    const plain = decode(part)
    const flag = /^[\p{L}\p{M}\w.-]{0,30}$/u.test(plain) && !/^(?=.*\d).{6,}$/.test(plain)
    if (flag || !this.options.addressValues) return this.queryName(part)
    return this.take('addresses', '*path', part, GONE_IN_ADDRESS)
  }

  private queryValue(rawName: string, value: string, marker: string, again = false): string {
    const name = isValueNotName(decode(rawName)) ? '*token' : decode(rawName)
    const plain = decode(value)
    const secret = isSecretName(name) || looksSecret(plain)
    if (secret) this.remember(value)
    if (secret || this.options.addressValues) {
      this.note('addresses', name, again)
      return marker
    }
    // "next=https%3A%2F%2F…%3Fcode%3D…": an address inside the address.
    if (/[?&#;/]/.test(plain)) {
      if (this.depth > 4) return this.take('addresses', name, value, marker)
      this.depth += 1
      const cleaned = this.pairs(/[?#]|:\/\//.test(plain) ? this.address(plain) : plain, 'addresses')
      this.depth -= 1
      if (cleaned !== plain) return marker === GONE ? cleaned : encodeURIComponent(cleaned)
    }
    return this.nested(value, plain, marker, 'addresses')
  }

  /** "variables=%7B%22password%22…": JSON inside a form field or an address. */
  private nested(value: string, plain: string, marker: string, group: RemovedGroup): string {
    if (!/["'<{]/.test(plain)) return value
    const cleaned = this.text(plain, group)
    if (cleaned === plain) return value
    return marker === GONE ? cleaned : encodeURIComponent(cleaned)
  }

  /* --- bodies --- */

  private sent(node: Dict): Dict {
    const all = this.options.sentBodies
    const form = String(node.mimeType ?? '').includes('urlencoded')
    for (const key of Object.keys(node)) {
      const value = node[key]
      if (key === 'params' && Array.isArray(value)) {
        for (const item of value) if (isDict(item)) this.field(item, all)
      } else if (key === 'text' && value) {
        const raw = typeof value === 'string' ? value : JSON.stringify(value)
        const body = node.encoding === 'base64' ? fromBase64(raw) : raw
        delete node.encoding
        // Binary data cannot be checked, so it never stays.
        node.text = !body || body.includes('\u0000') ? this.drop('sent', '*body') : this.body(body, form, all, 'sent')
      } else {
        node[key] = this.walk(value, key)
      }
    }
    return node
  }

  private field(item: Dict, all: boolean) {
    const name = String(item.name ?? '')
    if (isValueNotName(name)) item.name = this.take('sent', '*body', name)
    for (const key of Object.keys(item)) {
      const value = item[key]
      if (key === 'name' || key === 'contentType' || !isScalar(value) || value === '') continue
      const text = String(value)
      if (isSecretName(name) || looksSecret(text)) item[key] = this.take('sent', name, text)
      else if (all) {
        this.note('sent', name)
        item[key] = GONE
      } else item[key] = this.text(text, 'sent')
    }
  }

  private received(node: Dict): Dict {
    const all = this.options.responseBodies
    const type = String(node.mimeType ?? '').toLowerCase()
    const written = /json|xml|text|javascript|ecmascript|urlencoded|graphql|svg/.test(type) || !type
    for (const key of Object.keys(node)) {
      const value = node[key]
      if (key !== 'text') {
        node[key] = this.walk(value, key)
        continue
      }
      if (!value) continue
      let body = typeof value === 'string' ? value : JSON.stringify(value)
      if (node.encoding === 'base64') {
        const plain = written ? fromBase64(body) : null
        if (all || plain === null) {
          // Pictures, fonts and sound can stay when bodies are kept. Other binary data cannot be checked.
          if (!all && /^(?:image|font|audio|video)\//.test(type)) continue
          this.note('received', '*body')
          node.text = GONE
          delete node.encoding
          if (plain !== null && /json|urlencoded/.test(type)) this.text(plain, 'received')
          continue
        }
        body = plain
        delete node.encoding
      }
      // Scripts and pages are full of names like "token" that hold nothing, so only data is searched before it goes.
      node.text =
        all && !/json|urlencoded/.test(type)
          ? this.drop('received', '*body')
          : this.body(body, type.includes('urlencoded'), all, 'received')
    }
    return node
  }

  private message(node: Dict): Dict {
    const group = node.type === 'send' || node.type === 'request' ? 'sent' : 'received'
    const all = group === 'sent' ? this.options.sentBodies : this.options.responseBodies
    for (const key of Object.keys(node)) {
      const value = node[key]
      if (key !== 'data' || !isScalar(value) || value === '') node[key] = this.walk(value, key)
      else if (all || node.opcode === 2) {
        this.text(String(value), group)
        node.data = this.drop(group, '*message')
      } else node.data = this.text(String(value), group)
    }
    return node
  }

  private drop(group: RemovedGroup, name: NamelessKind): string {
    this.note(group, name)
    return GONE
  }

  /** Reads the secrets out of a body first, so the same password or token is also found elsewhere in the file. */
  private body(body: string, form: boolean, all: boolean, group: 'sent' | 'received'): string {
    const cleaned = form
      ? body
          .split('&')
          .map((part) => {
            const at = part.indexOf('=')
            const name = decode(part.slice(0, Math.max(at, 0)))
            const value = part.slice(at + 1)
            if (!value) return part
            if (!(isSecretName(name) || looksSecret(decode(value))))
              return part.slice(0, at + 1) + this.nested(value, decode(value), GONE_IN_ADDRESS, group)
            return `${part.slice(0, at + 1)}${this.take(group, name || '*body', value, GONE_IN_ADDRESS)}`
          })
          .join('&')
      : this.text(body, group)
    return all ? this.drop(group, '*body') : cleaned
  }

  /* --- free text --- */

  /** Cleans addresses, "name": "value" fields, forms, XML, tokens and email addresses inside any text. */
  private text(text: string, group: RemovedGroup): string {
    let out = text.replace(/\b(?:https?|wss?):\/\/[^\s"'<>\\]+/gi, (address) => this.address(address))
    const secret = (name: string, value: string) => value !== GONE && value !== GONE_IN_ADDRESS && isSecretName(name)
    // A whole request pasted into a note: "Cookie: a=1; b=2"
    out = out.replace(
      /(^|[\r\n])((?:set-)?cookie2?)(:[ \t]*)([^\r\n]+)/gi,
      (_all, start: string, name: string, gap: string, value: string) => start + name + gap + this.header(name, value),
    )
    // {"name":"password","value":"…"}, in either order
    out = out.replace(
      /("(?:name|key|id|field)"\s*:\s*"([^"\\]{1,80})"\s*,\s*"(?:value|val)"\s*:\s*)"([^"\\]*(?:\\[\s\S][^"\\]*)*)"/gi,
      (all, start: string, name: string, value: string) =>
        value && secret(name, value) ? `${start}"${this.take(group, name, value)}"` : all,
    )
    out = out.replace(
      /("(?:value|val)"\s*:\s*)"([^"\\]{1,4000})"(\s*,\s*"(?:name|key|id|field)"\s*:\s*"([^"\\]{1,80})")/gi,
      (all, start: string, value: string, rest: string, name: string) =>
        secret(name, value) ? `${start}"${this.take(group, name, value)}"${rest}` : all,
    )
    // "password": "…", "pin": 1234, "tokens": ["…"]
    out = out.replace(
      /"([^"\\\r\n]{1,80})"(\s*:\s*)("[^"\\]*(?:\\[\s\S][^"\\]*)*"|-?\d[\d.eE+-]*|\[[^[\]{}]*\])/g,
      (all, name: string, gap: string, value: string) => {
        const plain = value.replace(/^"|"$/g, '')
        return plain && secret(name, plain) ? `"${name}"${gap}"${this.take(group, name, plain)}"` : all
      },
    )
    // password: "…", password="…", and the same inside JSON that was quoted once more: \"password\":\"…\"
    out = out.replace(
      /\b([A-Za-z_][\w-]{0,60})((?:\\?["'])?\s*[:=]\s*)(\\?["'])([^"'\\\r\n]{1,4000})\3/g,
      (all, name: string, gap: string, quote: string, value: string) =>
        secret(name, value) ? [name, gap, quote, this.take(group, name, value), quote].join('') : all,
    )
    out = out.replace(
      /(\\"([^"\\]{1,80})\\"\s*:\s*)(-?\d[\d.]*)/g,
      (all, start: string, name: string, value: string) =>
        secret(name, value) ? `${start}\\"${this.take(group, name, value)}\\"` : all,
    )
    out = out.replace(
      /(content-disposition:[^\r\n]{0,200}?name="([^"\r\n]{1,80})"[^\r\n]{0,500}(?:\r?\n[^\r\n]{1,500}){0,5}\r?\n\r?\n)([\s\S]*?)(?=\r?\n--|$)/gi,
      (all, start: string, name: string, value: string) =>
        value && (secret(name, value) || looksSecret(value)) ? start + this.take(group, name, value) : all,
    )
    out = out.replace(
      /<([\w:.-]{1,80})((?:\s[^<>]*)?)>([^<]+)<\/\1>/g,
      (all, name: string, extra: string, value: string) =>
        secret(name, value) ? `<${name}${extra}>${this.take(group, name, value)}</${name}>` : all,
    )
    out = out.replace(/<(?:input|meta)\b[^<>]*>/gi, (tag) => {
      const name = tag.match(/\bname\s*=\s*["']?([^"'\s>]+)/i)?.[1]
      if (!name || !isSecretName(name)) return tag
      return tag.replace(
        /(\b(?:value|content)\s*=\s*)("[^"]+"|'[^']+'|[^\s"'>]+)/i,
        (all, start: string, value: string) =>
          secret(name, value) ? `${start}"${this.take(group, name, value.replace(/^["']|["']$/g, ''))}"` : all,
      )
    })
    // password: …, alone on a line, as in YAML and settings files
    out = out.replace(
      /(^|[\r\n])([ \t-]{0,40})([A-Za-z_][\w.-]{0,60})([ \t]*[:=][ \t]*)([^\s"'<>{}()[\],;][^\r\n"'<>{}()[\],;]{0,400})(?=[\r\n]|$)/g,
      (all, start: string, indent: string, name: string, gap: string, value: string) =>
        !/^(?:true|false|null|none|undefined)\s*$/i.test(value) && value !== GONE && isSecretName(name, false)
          ? [start, indent, name, gap, this.take(group, name, value)].join('')
          : all,
    )
    out = this.pairs(out, group)
    out = out.replace(TOKEN, (token) => this.take(group, '*token', token))
    out = out.replace(
      /\b(Bearer|Basic|Negotiate|NTLM)(\s+)([\w+/=.~-]{6,})/gi,
      (all, scheme: string, gap: string, token: string) =>
        /[\d=+/]/.test(token) || token.length >= 20 ? scheme + gap + this.take(group, '*token', token) : all,
    )
    return out.replace(EMAIL, (email) => this.take(group, '*email', email))
  }

  /** token=… after a "?", "&", ";" or a space. */
  private pairs(text: string, group: RemovedGroup): string {
    return text.replace(
      /(^|[?&#;,\s])([\w.%[\]-]{1,60})=([^&#;,\s"'<>\\]+)/g,
      (all, start: string, name: string, value: string) =>
        value !== GONE_IN_ADDRESS && value !== GONE && isSecretName(decode(name))
          ? `${start}${name}=${this.take(group, decode(name), value, GONE_IN_ADDRESS)}`
          : all,
    )
  }

  /* --- the same secret in a second place --- */

  /** A session id is often repeated in a path, a script address or a comment. Look for every value removed so far. */
  private sweep(har: Dict) {
    const values = new Set<string>()
    for (const secret of this.secrets) values.add(secret).add(encodeURIComponent(secret))
    if (!values.size) return
    const list = [...values]
      .sort((a, b) => b.length - a.length)
      .map((value) => value.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&'))
    const patterns: RegExp[] = []
    for (let i = 0; i < list.length; i += 500) patterns.push(new RegExp(list.slice(i, i + 500).join('|'), 'g'))
    const seen = new Map<string, string>()
    const swap = (value: string, key: string): string => {
      if (value.length < 6 || value === GONE || EXACT_KEYS.has(key)) return value
      const before = seen.get(value)
      if (before !== undefined && before === value) return value
      let out = value
      for (const pattern of patterns) {
        out = out.replace(pattern, () => {
          this.note('elsewhere', '*repeat')
          return /ur[li]$/i.test(key) ? GONE_IN_ADDRESS : GONE
        })
      }
      if (value.length < 4096) seen.set(value, out)
      return out
    }
    const visit = (node: unknown, key: string): unknown => {
      if (typeof node === 'string') return swap(node, key)
      if (Array.isArray(node)) node.forEach((item, index) => (node[index] = visit(item, key)))
      else if (isDict(node)) for (const name of Object.keys(node)) node[name] = visit(node[name], name)
      return node
    }
    visit(har, '')
  }
}

function isScalar(value: unknown): value is string | number {
  return typeof value === 'string' || typeof value === 'number'
}

/**
 * Removes logins and private data from a HAR log, and says what went.
 * Addresses, methods, status codes, times, sizes and the names of headers, cookies and fields stay.
 */
export function cleanHar(text: string, options: HarOptions = REMOVE_ALL): CleanedHar {
  const { har } = readHar(text)
  const cleaner = new Cleaner(options)
  cleaner.clean(har)
  return { text: JSON.stringify(har, null, 2), removed: cleaner.removed }
}

/** The cleaned file on its own, with everything private removed. */
export function sanitizeHar(text: string): string {
  return cleanHar(text).text
}
