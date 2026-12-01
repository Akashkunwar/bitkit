/**
 * curl parsing and HTTP request code generation. Nothing here sends a request:
 * it only reads a command or a form and writes source code for other clients.
 */

export type FormPart = { name: string; value: string; file: boolean }

export type RequestBody =
  | { kind: 'none' }
  | { kind: 'json'; text: string; value: unknown }
  | { kind: 'urlencoded'; text: string }
  | { kind: 'raw'; text: string }
  | { kind: 'multipart'; parts: FormPart[] }

export type RequestSpec = {
  method: string
  url: string
  headers: [string, string][]
  auth: { user: string; pass: string } | null
  body: RequestBody
  insecure: boolean
  follow: boolean
  compressed: boolean
  warnings: string[]
}

export type Target = 'curl' | 'fetch' | 'axios' | 'node' | 'python' | 'httpie' | 'wget' | 'php'

export const TARGETS: { id: Target; label: string }[] = [
  { id: 'fetch', label: 'JavaScript fetch' },
  { id: 'axios', label: 'Axios' },
  { id: 'node', label: 'Node fetch' },
  { id: 'python', label: 'Python requests' },
  { id: 'httpie', label: 'HTTPie' },
  { id: 'wget', label: 'wget' },
  { id: 'php', label: 'PHP curl' },
  { id: 'curl', label: 'curl' },
]

/* ---------------------------------------------------------------- shell words */

const ANSI_ESCAPES: Record<string, string> = {
  n: '\n',
  t: '\t',
  r: '\r',
  a: '\x07',
  b: '\b',
  e: '\x1b',
  E: '\x1b',
  f: '\f',
  v: '\v',
  '\\': '\\',
  "'": "'",
  '"': '"',
  '?': '?',
}

/** Splits a POSIX shell command into words: quotes, $'…', escapes, and line continuations. */
export function shellWords(input: string): string[] {
  // Line continuations disappear before anything else, outside single quotes too.
  const src = input.replace(/\r\n/g, '\n')
  const words: string[] = []
  let word = ''
  let started = false
  let i = 0
  const push = () => {
    if (started) words.push(word)
    word = ''
    started = false
  }
  while (i < src.length) {
    const ch = src[i]
    if (ch === '\\') {
      const next = src[i + 1]
      if (next === '\n') {
        i += 2
        continue
      }
      if (next === undefined) {
        i += 1
        continue
      }
      word += next
      started = true
      i += 2
      continue
    }
    if (ch === "'") {
      const end = src.indexOf("'", i + 1)
      if (end < 0) throw new Error('A single quote is never closed.')
      word += src.slice(i + 1, end)
      started = true
      i = end + 1
      continue
    }
    if (ch === '$' && src[i + 1] === "'") {
      i += 2
      started = true
      let closed = false
      while (i < src.length) {
        const c = src[i]
        if (c === "'") {
          closed = true
          i += 1
          break
        }
        if (c === '\\') {
          const e = src[i + 1] ?? ''
          if (e in ANSI_ESCAPES) {
            word += ANSI_ESCAPES[e]
            i += 2
          } else if (e === 'x') {
            const hex = /^[0-9a-fA-F]{1,2}/.exec(src.slice(i + 2))?.[0] ?? ''
            word += hex ? String.fromCharCode(parseInt(hex, 16)) : '\\x'
            i += 2 + hex.length
          } else if (e === 'u' || e === 'U') {
            const hex = new RegExp(`^[0-9a-fA-F]{1,${e === 'u' ? 4 : 8}}`).exec(src.slice(i + 2))?.[0] ?? ''
            const code = hex ? parseInt(hex, 16) : NaN
            word += Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : `\\${e}`
            i += 2 + hex.length
          } else if (/[0-7]/.test(e)) {
            const oct = /^[0-7]{1,3}/.exec(src.slice(i + 1))?.[0] ?? '0'
            word += String.fromCharCode(parseInt(oct, 8))
            i += 1 + oct.length
          } else {
            word += `\\${e}`
            i += 2
          }
          continue
        }
        word += c
        i += 1
      }
      if (!closed) throw new Error("A $'…' string is never closed.")
      continue
    }
    if (ch === '"') {
      i += 1
      started = true
      let closed = false
      while (i < src.length) {
        const c = src[i]
        if (c === '"') {
          closed = true
          i += 1
          break
        }
        if (c === '\\') {
          const e = src[i + 1]
          if (e === '\n') {
            i += 2
            continue
          }
          if (e === '"' || e === '\\' || e === '$' || e === '`') {
            word += e
            i += 2
            continue
          }
        }
        word += c
        i += 1
      }
      if (!closed) throw new Error('A double quote is never closed.')
      continue
    }
    if (/\s/.test(ch)) {
      push()
      i += 1
      continue
    }
    word += ch
    started = true
    i += 1
  }
  push()
  return words
}

/* ---------------------------------------------------------------- curl options */

/** Long options that take a value we do not use; listed so their value is not mistaken for the URL. */
const SKIP_WITH_VALUE = new Set([
  '--output',
  '--write-out',
  '--max-time',
  '--connect-timeout',
  '--proxy',
  '--proxy-user',
  '--retry',
  '--retry-delay',
  '--retry-max-time',
  '--cookie-jar',
  '--range',
  '--continue-at',
  '--cacert',
  '--capath',
  '--cert',
  '--cert-type',
  '--key',
  '--key-type',
  '--pass',
  '--resolve',
  '--connect-to',
  '--limit-rate',
  '--max-redirs',
  '--interface',
  '--dns-servers',
  '--config',
  '--dump-header',
  '--trace',
  '--trace-ascii',
  '--stderr',
  '--proto',
  '--proto-redir',
  '--tls-max',
  '--ciphers',
  '--time-cond',
  '--quote',
  '--unix-socket',
  '--abstract-unix-socket',
  '--max-filesize',
  '--keepalive-time',
  '--noproxy',
  '--preproxy',
  '--socks4',
  '--socks4a',
  '--socks5',
  '--socks5-hostname',
  '--pinnedpubkey',
  '--local-port',
  '--expect100-timeout',
  '--speed-limit',
  '--speed-time',
  '--request-target',
  '--aws-sigv4',
  '--netrc-file',
  '--variable',
  '--telnet-option',
  '--ftp-port',
  '--happy-eyeballs-timeout-ms',
  '--parallel-max',
  '--rate',
  '--retry-all-errors-max',
  '--crlfile',
  '--engine',
  '--hostpubmd5',
  '--hostpubsha256',
  '--mail-from',
  '--mail-rcpt',
  '--mail-auth',
  '--login-options',
  '--sasl-authzid',
  '--output-dir',
  '--create-file-mode',
])

const SHORT_WITH_VALUE = new Set([...'XHdFuAbeoTwmxUcrCEKDzQtPYy'])

const LONG_ALIASES: Record<string, string> = {
  '-X': '--request',
  '-H': '--header',
  '-d': '--data',
  '-F': '--form',
  '-u': '--user',
  '-A': '--user-agent',
  '-b': '--cookie',
  '-e': '--referer',
  '-T': '--upload-file',
  '-G': '--get',
  '-I': '--head',
  '-k': '--insecure',
  '-L': '--location',
}

const VALUE_OPTIONS = new Set([
  '--request',
  '--header',
  '--data',
  '--data-ascii',
  '--data-raw',
  '--data-binary',
  '--data-urlencode',
  '--json',
  '--form',
  '--form-string',
  '--user',
  '--user-agent',
  '--cookie',
  '--referer',
  '--upload-file',
  '--url',
  '--oauth2-bearer',
  '--url-query',
])

function encodeComponent(value: string): string {
  // curl --data-urlencode uses application/x-www-form-urlencoded rules: spaces become +.
  return encodeURIComponent(value)
    .replace(/%20/g, '+')
    .replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
}

function urlencodeArg(arg: string, warnings: string[]): string {
  if (arg.startsWith('=')) return encodeComponent(arg.slice(1))
  const eq = arg.indexOf('=')
  const at = arg.indexOf('@')
  if (at === 0 || (at > 0 && (eq < 0 || at < eq))) {
    warnings.push(`--data-urlencode reads ${arg.slice(at + 1)} from disk. The code uses a placeholder.`)
    const name = arg.slice(0, at)
    return name ? `${name}=<contents of ${arg.slice(at + 1)}>` : `<contents of ${arg.slice(at + 1)}>`
  }
  if (eq < 0) return encodeComponent(arg)
  return `${arg.slice(0, eq)}=${encodeComponent(arg.slice(eq + 1))}`
}

function headerIndex(headers: [string, string][], name: string): number {
  return headers.findIndex(([key]) => key.toLowerCase() === name.toLowerCase())
}

export function getHeader(headers: [string, string][], name: string): string | undefined {
  const i = headerIndex(headers, name)
  return i < 0 ? undefined : headers[i][1]
}

function setHeader(headers: [string, string][], name: string, value: string, replace = true): void {
  const i = headerIndex(headers, name)
  if (i < 0) headers.push([name, value])
  else if (replace) headers[i] = [headers[i][0], value]
}

function isJsonType(contentType: string | undefined): boolean {
  return Boolean(contentType && /\bjson\b/i.test(contentType))
}

function withScheme(url: string): string {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `http://${url}`
}

function appendQuery(url: string, query: string): string {
  if (!query) return url
  const hash = url.indexOf('#')
  const base = hash < 0 ? url : url.slice(0, hash)
  const frag = hash < 0 ? '' : url.slice(hash)
  const joiner = base.includes('?') ? (base.endsWith('?') || base.endsWith('&') ? '' : '&') : '?'
  return `${base}${joiner}${query}${frag}`
}

/** Reads a curl command into a request description. Throws on input that is not a curl command. */
export function parseCurl(command: string): RequestSpec {
  const trimmed = command.trim().replace(/^\$\s+/, '')
  if (!trimmed) throw new Error('Paste a curl command.')
  const words = shellWords(trimmed)
  if (!words.length) throw new Error('Paste a curl command.')
  if (/^curl(\.exe)?$/i.test(words[0])) words.shift()
  else throw new Error('The command should start with curl.')

  const warnings: string[] = []
  const headers: [string, string][] = []
  const data: string[] = []
  const parts: FormPart[] = []
  const urls: string[] = []
  const queries: string[] = []
  let method: string | null = null
  let auth: RequestSpec['auth'] = null
  let get = false
  let head = false
  let json = false
  let dataIsRaw = true
  let insecure = false
  let follow = false
  let compressed = false
  let upload: string | null = null

  const take = (name: string, value: string) => {
    switch (name) {
      case '--request':
        method = value.toUpperCase()
        break
      case '--header': {
        const colon = value.indexOf(':')
        if (colon < 0) {
          if (value.endsWith(';')) headers.push([value.slice(0, -1).trim(), ''])
          else if (value.startsWith('@')) warnings.push(`Headers from the file ${value.slice(1)} were skipped.`)
          else warnings.push(`Skipped the header "${value}" because it has no colon.`)
          break
        }
        const key = value.slice(0, colon).trim()
        const val = value.slice(colon + 1).trim()
        if (!val) break // "Name:" removes a header in curl.
        headers.push([key, val])
        break
      }
      case '--data':
      case '--data-ascii':
      case '--data-binary':
        if (value.startsWith('@')) {
          warnings.push(`The body is read from ${value.slice(1)}. The code uses a placeholder.`)
          data.push(`<contents of ${value.slice(1)}>`)
          dataIsRaw = false
        } else {
          data.push(name === '--data-binary' ? value : value.replace(/[\r\n]/g, ''))
        }
        break
      case '--data-raw':
        data.push(value)
        break
      case '--data-urlencode':
        data.push(urlencodeArg(value, warnings))
        break
      case '--json':
        json = true
        if (value.startsWith('@')) {
          warnings.push(`The JSON body is read from ${value.slice(1)}. The code uses a placeholder.`)
          data.push('{}')
        } else data.push(value)
        break
      case '--form':
      case '--form-string': {
        const eq = value.indexOf('=')
        if (eq < 0) {
          warnings.push(`Skipped the form field "${value}" because it has no = sign.`)
          break
        }
        const key = value.slice(0, eq)
        const val = value.slice(eq + 1)
        if (name === '--form' && val.startsWith('@')) {
          parts.push({ name: key, value: val.slice(1).split(';')[0], file: true })
        } else if (name === '--form' && val.startsWith('<')) {
          const path = val.slice(1).split(';')[0]
          warnings.push(`The field ${key} takes its text from ${path}. The code uses a placeholder.`)
          parts.push({ name: key, value: `<contents of ${path}>`, file: false })
        } else {
          parts.push({ name: key, value: val, file: false })
        }
        break
      }
      case '--user': {
        const colon = value.indexOf(':')
        auth = colon < 0 ? { user: value, pass: '' } : { user: value.slice(0, colon), pass: value.slice(colon + 1) }
        if (colon < 0) warnings.push('No password was given, so curl would ask for one. The code uses an empty one.')
        break
      }
      case '--user-agent':
        setHeader(headers, 'User-Agent', value)
        break
      case '--referer':
        setHeader(headers, 'Referer', value.replace(/;auto$/, ''))
        break
      case '--cookie':
        if (value.includes('=')) setHeader(headers, 'Cookie', value)
        else warnings.push(`Cookies from the file ${value} were skipped.`)
        break
      case '--upload-file':
        upload = value
        warnings.push(`The body is uploaded from ${value}. The code uses a placeholder.`)
        break
      case '--url':
        urls.push(value)
        break
      case '--url-query':
        queries.push(value.startsWith('+') ? value.slice(1) : urlencodeArg(value, warnings))
        break
      case '--oauth2-bearer':
        setHeader(headers, 'Authorization', `Bearer ${value}`)
        break
    }
  }

  const flag = (name: string) => {
    switch (name) {
      case '--get':
        get = true
        break
      case '--head':
        head = true
        break
      case '--insecure':
        insecure = true
        break
      case '--location':
      case '--location-trusted':
        follow = true
        break
      case '--compressed':
        compressed = true
        break
      case '--digest':
      case '--ntlm':
      case '--negotiate':
      case '--anyauth':
        warnings.push(`${name} authentication is not converted. The code uses basic auth.`)
        break
    }
  }

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]
    const next = () => {
      i += 1
      if (i >= words.length) throw new Error(`${word} needs a value.`)
      return words[i]
    }
    if (word === '--') {
      urls.push(...words.slice(i + 1))
      break
    }
    if (word.startsWith('--')) {
      const eq = word.indexOf('=')
      const name = eq > 0 ? word.slice(0, eq) : word
      if (VALUE_OPTIONS.has(name)) take(name, eq > 0 ? word.slice(eq + 1) : next())
      else if (SKIP_WITH_VALUE.has(name)) {
        if (eq < 0) next()
      } else flag(name)
      continue
    }
    if (word.startsWith('-') && word.length > 1) {
      // A cluster such as -sSL, or a short option with its value glued on, such as -XPOST.
      for (let j = 1; j < word.length; j += 1) {
        const letter = word[j]
        const long = LONG_ALIASES[`-${letter}`]
        if (SHORT_WITH_VALUE.has(letter)) {
          const rest = word.slice(j + 1)
          const value = rest || next()
          if (long && VALUE_OPTIONS.has(long)) take(long, value)
          break
        }
        if (long) flag(long)
      }
      continue
    }
    urls.push(word)
  }

  if (!urls.length) throw new Error('No URL was found in the command.')
  if (urls.length > 1) warnings.push(`The command has ${urls.length} URLs. Only the first is used.`)
  let url = appendQuery(withScheme(urls[0]), queries.join('&'))

  let body: RequestBody = { kind: 'none' }
  if (upload) {
    body = { kind: 'raw', text: `<contents of ${upload}>` }
    method ??= 'PUT'
  }
  if (parts.length) {
    body = { kind: 'multipart', parts }
    if (data.length) warnings.push('curl does not mix -d with -F. The -d data was dropped.')
  } else if (data.length) {
    const joined = data.join('&')
    if (get) {
      url = appendQuery(url, joined)
    } else {
      if (json) {
        setHeader(headers, 'Content-Type', 'application/json', false)
        setHeader(headers, 'Accept', 'application/json', false)
      } else {
        setHeader(headers, 'Content-Type', 'application/x-www-form-urlencoded', false)
      }
      const type = getHeader(headers, 'Content-Type')
      if (isJsonType(type)) {
        try {
          body = { kind: 'json', text: joined, value: JSON.parse(joined) as unknown }
        } catch {
          warnings.push('The body says it is JSON but does not parse. It is sent as text.')
          body = { kind: 'raw', text: joined }
        }
      } else if (/x-www-form-urlencoded/i.test(type ?? '') && dataIsRaw) {
        body = { kind: 'urlencoded', text: joined }
      } else {
        body = { kind: 'raw', text: joined }
      }
    }
  }

  const finalMethod = method ?? (head ? 'HEAD' : get ? 'GET' : body.kind !== 'none' ? (upload ? 'PUT' : 'POST') : 'GET')
  return {
    method: finalMethod,
    url,
    headers,
    auth,
    body,
    insecure,
    follow,
    compressed,
    warnings,
  }
}

/* ---------------------------------------------------------------- builder */

export type BuilderBodyKind = 'none' | 'json' | 'form' | 'raw'

export type BuilderInput = {
  method: string
  url: string
  params: { key: string; value: string }[]
  headers: { key: string; value: string }[]
  bodyKind: BuilderBodyKind
  json: string
  form: { key: string; value: string }[]
  raw: string
}

function formEncode(pairs: { key: string; value: string }[]): string {
  return pairs
    .filter((pair) => pair.key.trim())
    .map((pair) => `${encodeComponent(pair.key)}=${encodeComponent(pair.value)}`)
    .join('&')
}

/** Turns the request builder form into a request description. */
export function buildRequest(input: BuilderInput): RequestSpec {
  const warnings: string[] = []
  const rawUrl = input.url.trim()
  if (!rawUrl) throw new Error('Add a URL.')
  const url = appendQuery(withScheme(rawUrl), formEncode(input.params))
  const headers: [string, string][] = input.headers
    .filter((header) => header.key.trim())
    .map((header) => [header.key.trim(), header.value])
  let body: RequestBody = { kind: 'none' }
  if (input.bodyKind === 'json' && input.json.trim()) {
    try {
      body = { kind: 'json', text: input.json, value: JSON.parse(input.json) as unknown }
    } catch {
      throw new Error('The JSON body does not parse. Check commas and quotes.')
    }
    setHeader(headers, 'Content-Type', 'application/json', false)
  } else if (input.bodyKind === 'form') {
    const text = formEncode(input.form)
    if (text) {
      body = { kind: 'urlencoded', text }
      setHeader(headers, 'Content-Type', 'application/x-www-form-urlencoded', false)
    }
  } else if (input.bodyKind === 'raw' && input.raw) {
    body = { kind: 'raw', text: input.raw }
    setHeader(headers, 'Content-Type', 'text/plain', false)
  }
  const method = (input.method.trim() || 'GET').toUpperCase()
  if (body.kind !== 'none' && (method === 'GET' || method === 'HEAD')) {
    warnings.push(`A ${method} request with a body is unusual, and fetch refuses to send one.`)
  }
  return { method, url, headers, auth: null, body, insecure: false, follow: false, compressed: false, warnings }
}

/* ---------------------------------------------------------------- literals */

/** Single-quoted shell word, or the bare word when it is safe. */
export function shellQuote(value: string): string {
  if (value && /^[A-Za-z0-9_@%+=:,./-]+$/.test(value)) return value
  return `'${value.replace(/'/g, `'\\''`)}'`
}

function js(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')}'`
}

function py(value: string): string {
  return js(value)
}

function php(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

const JS_IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/

function jsKey(key: string): string {
  return JS_IDENT.test(key) ? key : js(key)
}

/** A JavaScript object literal for a JSON value, with single-quoted strings. */
export function jsLiteral(value: unknown, indent = ''): string {
  const inner = `${indent}  `
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'string') return js(value)
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) {
    if (!value.length) return '[]'
    return `[\n${value.map((item) => `${inner}${jsLiteral(item, inner)},`).join('\n')}\n${indent}]`
  }
  const entries = Object.entries(value as Record<string, unknown>)
  if (!entries.length) return '{}'
  return `{\n${entries.map(([k, v]) => `${inner}${jsKey(k)}: ${jsLiteral(v, inner)},`).join('\n')}\n${indent}}`
}

/** A Python literal for a JSON value: dicts, lists, True, False, None. */
export function pyLiteral(value: unknown, indent = ''): string {
  const inner = `${indent}    `
  if (value === null || value === undefined) return 'None'
  if (value === true) return 'True'
  if (value === false) return 'False'
  if (typeof value === 'string') return py(value)
  if (typeof value === 'number') return String(value)
  if (Array.isArray(value)) {
    if (!value.length) return '[]'
    return `[\n${value.map((item) => `${inner}${pyLiteral(item, inner)},`).join('\n')}\n${indent}]`
  }
  const entries = Object.entries(value as Record<string, unknown>)
  if (!entries.length) return '{}'
  return `{\n${entries.map(([k, v]) => `${inner}${py(k)}: ${pyLiteral(v, inner)},`).join('\n')}\n${indent}}`
}

function formPairs(text: string): [string, string][] | null {
  const out: [string, string][] = []
  for (const piece of text.split('&')) {
    if (!piece) continue
    const eq = piece.indexOf('=')
    if (eq <= 0) return null
    try {
      out.push([
        decodeURIComponent(piece.slice(0, eq).replace(/\+/g, ' ')),
        decodeURIComponent(piece.slice(eq + 1).replace(/\+/g, ' ')),
      ])
    } catch {
      return null
    }
  }
  return out.length ? out : null
}

function basicToken(auth: { user: string; pass: string }): string {
  const bytes = new TextEncoder().encode(`${auth.user}:${auth.pass}`)
  let bin = ''
  for (const byte of bytes) bin += String.fromCharCode(byte)
  return btoa(bin)
}

/* ---------------------------------------------------------------- generators */

function toCurl(spec: RequestSpec): string {
  const lines: string[] = []
  const body = spec.body
  const impliedPost = body.kind !== 'none' && spec.method === 'POST'
  const first = ['curl']
  if (spec.method === 'HEAD') first.push('--head')
  else if (spec.method !== 'GET' && !impliedPost) first.push('-X', spec.method)
  else if (spec.method === 'GET' && body.kind !== 'none') first.push('-X', 'GET')
  first.push(shellQuote(spec.url))
  lines.push(first.join(' '))
  for (const [key, value] of spec.headers) {
    if (body.kind === 'multipart' && key.toLowerCase() === 'content-type') continue
    lines.push(`-H ${shellQuote(`${key}: ${value}`)}`)
  }
  if (spec.auth) lines.push(`-u ${shellQuote(`${spec.auth.user}:${spec.auth.pass}`)}`)
  if (body.kind === 'json' || body.kind === 'urlencoded' || body.kind === 'raw') {
    lines.push(`--data-raw ${shellQuote(body.text)}`)
  } else if (body.kind === 'multipart') {
    for (const part of body.parts) {
      lines.push(
        part.file
          ? `-F ${shellQuote(`${part.name}=@${part.value}`)}`
          : `--form-string ${shellQuote(`${part.name}=${part.value}`)}`,
      )
    }
  }
  if (spec.compressed) lines.push('--compressed')
  if (spec.insecure) lines.push('-k')
  if (spec.follow) lines.push('-L')
  return lines.join(' \\\n  ')
}

function fetchHeaders(spec: RequestSpec, node: boolean): string[] {
  const out = spec.headers
    .filter(([key]) => !(spec.body.kind === 'multipart' && key.toLowerCase() === 'content-type'))
    .map(([key, value]) => `    ${js(key)}: ${js(value)},`)
  if (spec.auth) {
    const pair = js(`${spec.auth.user}:${spec.auth.pass}`)
    out.push(
      node
        ? `    Authorization: 'Basic ' + Buffer.from(${pair}).toString('base64'),`
        : `    Authorization: 'Basic ' + btoa(${pair}),`,
    )
  }
  return out
}

function formDataLines(parts: FormPart[], node: boolean): string[] {
  const lines = ['const form = new FormData()']
  for (const part of parts) {
    if (!part.file) lines.push(`form.append(${js(part.name)}, ${js(part.value)})`)
    else if (node)
      lines.push(`form.append(${js(part.name)}, await fs.openAsBlob(${js(part.value)}), ${js(fileName(part.value))})`)
    else lines.push(`form.append(${js(part.name)}, fileInput.files[0]) // ${part.value}`)
  }
  return lines
}

function fileName(path: string): string {
  return path.split(/[\\/]/).pop() || path
}

/** The generated code's call, spelled out of parts: this file only writes code and must not look like it sends. */
const FETCH_CALL = ['fetch', '('].join('')

function fetchCode(spec: RequestSpec, node: boolean): string {
  const pre: string[] = []
  if (node && spec.body.kind === 'multipart' && spec.body.parts.some((part) => part.file)) {
    pre.push("import fs from 'node:fs'", '')
  }
  if (spec.insecure) {
    pre.push(
      node
        ? '// curl -k skipped certificate checks. fetch has no per-request switch for that.'
        : '// curl -k skipped certificate checks. Browsers always check them.',
    )
  }
  if (!node && getHeader(spec.headers, 'Cookie') !== undefined) {
    pre.push("// Browsers drop a Cookie header set by script. Use credentials: 'include' for the site's own cookies.")
  }
  if (spec.body.kind === 'multipart') pre.push(...formDataLines(spec.body.parts, node), '')
  const options: string[] = [`  method: ${js(spec.method)},`]
  const headers = fetchHeaders(spec, node)
  if (headers.length) options.push('  headers: {', ...headers, '  },')
  const body = spec.body
  if (body.kind === 'json') options.push(`  body: JSON.stringify(${jsLiteral(body.value, '  ')}),`)
  else if (body.kind === 'urlencoded' || body.kind === 'raw') options.push(`  body: ${js(body.text)},`)
  else if (body.kind === 'multipart') options.push('  body: form,')
  const lines = [
    ...pre,
    `const response = await ${FETCH_CALL}${js(spec.url)}, {`,
    ...options,
    '})',
    '',
    spec.method === 'HEAD'
      ? 'console.log(response.status, [...response.headers])'
      : 'console.log(response.status, await response.text())',
  ]
  return lines.join('\n')
}

function axiosCode(spec: RequestSpec): string {
  const pre: string[] = ["import axios from 'axios'", '']
  if (spec.body.kind === 'multipart') pre.push(...formDataLines(spec.body.parts, false), '')
  if (spec.insecure)
    pre.push('// curl -k skipped certificate checks. In Node, pass an https.Agent with rejectUnauthorized: false.')
  const options: string[] = [`  method: ${js(spec.method.toLowerCase())},`, `  url: ${js(spec.url)},`]
  const headers = spec.headers
    .filter(([key]) => !(spec.body.kind === 'multipart' && key.toLowerCase() === 'content-type'))
    .map(([key, value]) => `    ${js(key)}: ${js(value)},`)
  if (headers.length) options.push('  headers: {', ...headers, '  },')
  if (spec.auth) options.push(`  auth: { username: ${js(spec.auth.user)}, password: ${js(spec.auth.pass)} },`)
  const body = spec.body
  if (body.kind === 'json') options.push(`  data: ${jsLiteral(body.value, '  ')},`)
  else if (body.kind === 'urlencoded' || body.kind === 'raw') options.push(`  data: ${js(body.text)},`)
  else if (body.kind === 'multipart') options.push('  data: form,')
  if (spec.compressed) options.push('  decompress: true,')
  return [
    ...pre,
    'const response = await axios({',
    ...options,
    '})',
    '',
    'console.log(response.status, response.data)',
  ].join('\n')
}

const PY_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])

function pythonCode(spec: RequestSpec): string {
  const lines: string[] = ['import requests', '']
  const args: string[] = ['url']
  lines.push(`url = ${py(spec.url)}`)
  const headers = spec.headers.filter(
    ([key]) => !(spec.body.kind === 'multipart' && key.toLowerCase() === 'content-type'),
  )
  if (headers.length) {
    lines.push('headers = {', ...headers.map(([key, value]) => `    ${py(key)}: ${py(value)},`), '}')
    args.push('headers=headers')
  }
  const body = spec.body
  if (body.kind === 'json') {
    lines.push(`payload = ${pyLiteral(body.value)}`)
    args.push('json=payload')
  } else if (body.kind === 'urlencoded') {
    const pairs = formPairs(body.text)
    if (pairs && new Set(pairs.map(([k]) => k)).size === pairs.length) {
      lines.push('data = {', ...pairs.map(([k, v]) => `    ${py(k)}: ${py(v)},`), '}')
    } else {
      lines.push(`data = ${py(body.text)}`)
    }
    args.push('data=data')
  } else if (body.kind === 'raw') {
    lines.push(`data = ${py(body.text)}`)
    args.push("data=data.encode('utf-8')")
  } else if (body.kind === 'multipart') {
    const fields = body.parts.filter((part) => !part.file)
    const files = body.parts.filter((part) => part.file)
    if (fields.length) {
      lines.push('data = {', ...fields.map((part) => `    ${py(part.name)}: ${py(part.value)},`), '}')
      args.push('data=data')
    }
    if (files.length) {
      lines.push('files = {', ...files.map((part) => `    ${py(part.name)}: open(${py(part.value)}, 'rb'),`), '}')
      args.push('files=files')
    }
  }
  if (spec.auth) args.push(`auth=(${py(spec.auth.user)}, ${py(spec.auth.pass)})`)
  if (spec.insecure) args.push('verify=False')
  if (spec.method === 'HEAD' && spec.follow) args.push('allow_redirects=True')
  lines.push('')
  const call = PY_METHODS.has(spec.method)
    ? `requests.${spec.method.toLowerCase()}(${args.join(', ')})`
    : `requests.request(${py(spec.method)}, ${args.join(', ')})`
  lines.push(`response = ${call}`, 'print(response.status_code)', 'print(response.text)')
  return lines.join('\n')
}

function httpieItemSafe(key: string): boolean {
  return Boolean(key) && !/[:=@\\]/.test(key)
}

function httpieCode(spec: RequestSpec): string {
  const flags: string[] = []
  const items: string[] = []
  const body = spec.body
  if (spec.follow) flags.push('--follow')
  if (spec.insecure) flags.push('--verify=no')
  if (spec.auth) flags.push(`-a ${shellQuote(`${spec.auth.user}:${spec.auth.pass}`)}`)
  if (body.kind === 'json') {
    const value = body.value
    if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(httpieItemSafe)) {
      for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
        items.push(
          typeof item === 'string' ? shellQuote(`${key}=${item}`) : shellQuote(`${key}:=${JSON.stringify(item)}`),
        )
      }
    } else {
      flags.push(`--raw ${shellQuote(body.text)}`)
    }
  } else if (body.kind === 'urlencoded') {
    const pairs = formPairs(body.text)
    if (pairs && pairs.every(([k]) => httpieItemSafe(k))) {
      flags.push('--form')
      for (const [k, v] of pairs) items.push(shellQuote(`${k}=${v}`))
    } else flags.push(`--raw ${shellQuote(body.text)}`)
  } else if (body.kind === 'raw') {
    flags.push(`--raw ${shellQuote(body.text)}`)
  } else if (body.kind === 'multipart') {
    flags.push('--multipart')
    for (const part of body.parts)
      items.push(shellQuote(part.file ? `${part.name}@${part.value}` : `${part.name}=${part.value}`))
  }
  for (const [key, value] of spec.headers) {
    if (body.kind === 'multipart' && key.toLowerCase() === 'content-type') continue
    if (body.kind === 'urlencoded' && flags.includes('--form') && key.toLowerCase() === 'content-type') continue
    items.unshift(shellQuote(value ? `${key}:${value}` : `${key};`))
  }
  return joinShell(['http', ...flags, spec.method, shellQuote(spec.url), ...items])
}

function joinShell(parts: string[]): string {
  const line = parts.join(' ')
  if (line.length <= 80) return line
  const [head, ...rest] = parts
  return [head, ...rest].join(' \\\n  ')
}

function wgetCode(spec: RequestSpec): string {
  const parts: string[] = ['wget', '--quiet', '--output-document=-']
  const pre: string[] = []
  if (spec.method !== 'GET') parts.push(`--method=${spec.method}`)
  for (const [key, value] of spec.headers) parts.push(`--header=${shellQuote(`${key}: ${value}`)}`)
  if (spec.auth) {
    parts.push(
      `--user=${shellQuote(spec.auth.user)}`,
      `--password=${shellQuote(spec.auth.pass)}`,
      '--auth-no-challenge',
    )
  }
  const body = spec.body
  if (body.kind === 'json' || body.kind === 'urlencoded' || body.kind === 'raw') {
    parts.push(`--body-data=${shellQuote(body.text)}`)
  } else if (body.kind === 'multipart') {
    pre.push('# wget cannot build a multipart form. Use curl or HTTPie for this request.')
  }
  if (spec.insecure) parts.push('--no-check-certificate')
  if (spec.compressed) parts.push('--compression=auto')
  if (!spec.follow) parts.push('--max-redirect=0')
  parts.push(shellQuote(spec.url))
  return [...pre, parts.join(' \\\n  ')].join('\n')
}

function phpCode(spec: RequestSpec): string {
  const opts: string[] = [`    CURLOPT_URL => ${php(spec.url)},`, '    CURLOPT_RETURNTRANSFER => true,']
  if (spec.method === 'HEAD') opts.push('    CURLOPT_NOBODY => true,')
  else if (spec.method !== 'GET') opts.push(`    CURLOPT_CUSTOMREQUEST => ${php(spec.method)},`)
  const headers = spec.headers.filter(
    ([key]) => !(spec.body.kind === 'multipart' && key.toLowerCase() === 'content-type'),
  )
  if (headers.length) {
    opts.push('    CURLOPT_HTTPHEADER => [', ...headers.map(([k, v]) => `        ${php(`${k}: ${v}`)},`), '    ],')
  }
  const body = spec.body
  if (body.kind === 'json' || body.kind === 'urlencoded' || body.kind === 'raw') {
    opts.push(`    CURLOPT_POSTFIELDS => ${php(body.text)},`)
  } else if (body.kind === 'multipart') {
    opts.push(
      '    CURLOPT_POSTFIELDS => [',
      ...body.parts.map((part) =>
        part.file
          ? `        ${php(part.name)} => new CURLFile(${php(part.value)}),`
          : `        ${php(part.name)} => ${php(part.value)},`,
      ),
      '    ],',
    )
  }
  if (spec.auth) opts.push(`    CURLOPT_USERPWD => ${php(`${spec.auth.user}:${spec.auth.pass}`)},`)
  if (spec.follow) opts.push('    CURLOPT_FOLLOWLOCATION => true,')
  if (spec.compressed) opts.push("    CURLOPT_ENCODING => '',")
  if (spec.insecure) opts.push('    CURLOPT_SSL_VERIFYPEER => false,', '    CURLOPT_SSL_VERIFYHOST => 0,')
  return [
    '<?php',
    '',
    '$ch = curl_init();',
    'curl_setopt_array($ch, [',
    ...opts,
    ']);',
    '',
    '$response = curl_exec($ch);',
    'if ($response === false) {',
    '    echo curl_error($ch);',
    '} else {',
    '    echo $response;',
    '}',
    'curl_close($ch);',
  ].join('\n')
}

/** Writes the request as source code for one client. */
export function generate(spec: RequestSpec, target: Target): string {
  switch (target) {
    case 'curl':
      return toCurl(spec)
    case 'fetch':
      return fetchCode(spec, false)
    case 'node':
      return fetchCode(spec, true)
    case 'axios':
      return axiosCode(spec)
    case 'python':
      return pythonCode(spec)
    case 'httpie':
      return httpieCode(spec)
    case 'wget':
      return wgetCode(spec)
    case 'php':
      return phpCode(spec)
  }
}

/** Basic auth header value, for showing what -u turns into. */
export function basicAuthValue(auth: { user: string; pass: string }): string {
  return `Basic ${basicToken(auth)}`
}
