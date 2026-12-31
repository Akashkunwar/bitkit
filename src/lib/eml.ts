/**
 * Reading a saved e-mail (.eml).
 *
 * A message is lines of headers, an empty line, and a body that can be split
 * into parts: the same words as plain text and as a web page, the pictures in
 * them, and the attachments.
 */
import type { DocBlock } from './docBlocks'
import { pictureAddress } from './docPicture'
import type { ReadDocument } from './docxRead'
import { formatBytes } from './format'
import { sanitizeHtml } from './markdown'
import { lose, OfficeError, type Lost } from './officeXml'
import { blocksFromHtml } from './pdf'
import { decodeText, detectEncoding } from './textEncoding'

type Part = {
  type: string
  /** What stands behind the type, such as `charset` and `boundary`, by small letters. */
  settings: Map<string, string>
  headers: Map<string, string>
  body: string
}

/** One letter for each byte, so that a message can be cut up as text without harming what is in it. */
function toBinary(bytes: Uint8Array): string {
  let out = ''
  for (let at = 0; at < bytes.length; at += 0x8000) out += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return out
}
const toBytes = (binary: string) => Uint8Array.from(binary, (ch) => ch.charCodeAt(0) & 255)

function decode(bytes: Uint8Array, charset?: string): string {
  if (charset) {
    try {
      return new TextDecoder(charset.trim().toLowerCase()).decode(bytes)
    } catch {
      /* a name no browser knows */
    }
  }
  return decodeText(bytes, detectEncoding(bytes))
}

function fromQuoted(text: string, header = false): string {
  const plain = header ? text.replaceAll('_', ' ') : text.replace(/[ \t]+(?=\r?\n)/g, '').replace(/=\r?\n/g, '')
  return plain.replace(/=([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
}

function fromBase64(text: string): string {
  const clean = text.replace(/[^A-Za-z0-9+/]/g, '')
  try {
    return atob(clean.length % 4 === 1 ? clean.slice(0, -1) : clean)
  } catch {
    return ''
  }
}

/** `=?UTF-8?B?4KSo4KSu?=` is how a header writes anything but plain English letters. */
export function decodeHeader(value: string): string {
  const joined = value.replace(/\?=\s+=\?/g, '?==?')
  let out = ''
  let at = 0
  let held: { charset: string; bytes: string } | null = null
  const flush = () => {
    if (held) out += decode(toBytes(held.bytes), held.charset)
    held = null
  }
  for (const found of joined.matchAll(/=\?([^?*]+)(?:\*[^?]*)?\?([bq])\?([^?]*)\?=/gi)) {
    const before = joined.slice(at, found.index)
    if (before) {
      flush()
      out += decode(toBytes(before))
    }
    const bytes = /b/i.test(found[2]) ? fromBase64(found[3]) : fromQuoted(found[3], true)
    // One letter can be cut in two between neighbours, so they are put together first.
    const last = held as { charset: string; bytes: string } | null
    if (last?.charset === found[1]) last.bytes += bytes
    else {
      flush()
      held = { charset: found[1], bytes }
    }
    at = found.index + found[0].length
  }
  flush()
  const rest = joined.slice(at)
  return (out + (/[\x80-\xff]/.test(rest) ? decode(toBytes(rest)) : rest)).replace(/\s+/g, ' ').trim()
}

function readSettings(value: string): Map<string, string> {
  const out = new Map<string, string>()
  const pieces = new Map<string, { text: string; coded: boolean }[]>()
  for (const [, name, quoted, bare] of value.matchAll(/;\s*([^\s=;]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;\s]*))/g)) {
    const text = quoted?.replace(/\\(.)/g, '$1') ?? bare ?? ''
    // `filename*0*=UTF-8''%E0%A4` is a long name in numbered pieces, written like an address.
    const split = /^([^*]+)\*(?:(\d+)(\*)?)?$/.exec(name)
    if (!split) out.set(name.toLowerCase(), decodeHeader(text))
    else {
      const key = split[1].toLowerCase()
      const list = pieces.get(key) ?? []
      list[Number(split[2] ?? 0)] = { text, coded: split[2] === undefined || !!split[3] }
      pieces.set(key, list)
    }
  }
  for (const [name, list] of pieces) {
    let charset: string | undefined
    const bytes = list
      .map(({ text, coded }, i) => {
        if (!coded) return text
        const start = i === 0 ? /^([^']*)'[^']*'/.exec(text) : null
        charset ??= start?.[1]
        return text
          .slice(start?.[0].length ?? 0)
          .replace(/%([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
      })
      .join('')
    out.set(name, decode(toBytes(bytes), charset || 'utf-8'))
  }
  return out
}

function readPart(source: string): Part {
  const end = /\r?\n\r?\n/.exec(source)
  const top = source.startsWith('\n') || source.startsWith('\r\n') ? '' : source.slice(0, end?.index ?? source.length)
  const body = top ? (end ? source.slice(end.index + end[0].length) : '') : source.replace(/^\r?\n/, '')
  const headers = new Map<string, string>()
  for (const line of top.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const colon = line.indexOf(':')
    const name = line.slice(0, colon).trim().toLowerCase()
    if (colon > 0 && !/\s/.test(name) && !headers.has(name)) headers.set(name, line.slice(colon + 1).trim())
  }
  const kind = headers.get('content-type') ?? 'text/plain'
  return { type: kind.split(';')[0].trim().toLowerCase(), settings: readSettings(kind), headers, body }
}

function bodyBytes({ headers, body }: Part): Uint8Array {
  const way = (headers.get('content-transfer-encoding') ?? '').toLowerCase()
  if (way.includes('base64')) return toBytes(fromBase64(body))
  return toBytes(way.includes('quoted') ? fromQuoted(body) : body)
}

function partsOf(part: Part): Part[] {
  const boundary = part.settings.get('boundary')
  if (!boundary) return []
  const mark = boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pieces = `\n${part.body}`.split(new RegExp(`\\r?\\n--${mark}(--)?[ \\t]*(?=\\r?\\n|$)`))
  // Every other piece says whether the line before it was the closing one.
  const out: Part[] = []
  for (let i = 1; i < pieces.length; i += 2) {
    if (pieces[i]) break
    if (pieces[i + 1] !== undefined) out.push(readPart(pieces[i + 1].replace(/^\r?\n/, '')))
  }
  return out
}

type Found = {
  html: string | null
  text: string | null
  pictures: Map<string, Uint8Array>
  attachments: { name: string; size: number }[]
  /** Messages passed on inside this one. */
  messages: Part[]
}

function addHtml(found: Found, html: string): void {
  // Words that came before it as plain text stay in front.
  found.html = (found.html ?? (found.text ? plainHtml(found.text) : '')) + html
  found.text = null
}

function addText(found: Found, text: string): void {
  if (found.html !== null) found.html += plainHtml(text)
  else found.text = [found.text, text].filter(Boolean).join('\n\n')
}

/** Some programs break long lines and leave a space at the end to say that the line goes on. */
function unflow(text: string, dropSpace: boolean): string {
  const out: string[] = []
  let open: string | null = null
  for (const line of text.split(/\r?\n/)) {
    const quote = /^>*/.exec(line)![0]
    const words = line.slice(quote.length).replace(/^ /, '')
    if (open === quote) out[out.length - 1] += words
    else out.push(quote ? `${quote} ${words}` : words)
    // "-- " stands above a signature.
    open = words.endsWith(' ') && words !== '-- ' ? quote : null
    if (open !== null && dropSpace) out[out.length - 1] = out[out.length - 1].slice(0, -1)
  }
  return out.join('\n')
}

function collect(part: Part, found: Found): void {
  const place = part.headers.get('content-disposition') ?? ''
  const name = readSettings(place).get('filename') ?? part.settings.get('name')
  const attached = /^\s*attachment/i.test(place)
  if (part.type.startsWith('multipart/')) {
    const parts = partsOf(part)
    if (part.type === 'multipart/alternative') {
      // The same message in several forms. The best one is the last that can be read.
      const inner = parts.map((one) => {
        const own: Found = { ...found, html: null, text: null }
        collect(one, own)
        return own
      })
      const html = [...inner].reverse().find((one) => one.html !== null)?.html ?? null
      const text = inner.find((one) => one.text !== null)?.text ?? null
      if (html !== null) addHtml(found, html)
      else if (text !== null) addText(found, text)
    } else for (const one of parts) collect(one, found)
    return
  }
  if (part.type === 'message/rfc822') {
    found.messages.push(part)
    return
  }
  const id = part.headers.get('content-id')?.replace(/^\s*<|>\s*$/g, '')
  if (!attached && (part.type === 'text/html' || part.type === 'text/plain') && !name) {
    const words = decode(bodyBytes(part), part.settings.get('charset'))
    if (part.type === 'text/html') addHtml(found, words)
    else if (/^flowed$/i.test(part.settings.get('format') ?? ''))
      addText(found, unflow(words, /^yes$/i.test(part.settings.get('delsp') ?? '')))
    else addText(found, words)
    return
  }
  const data = bodyBytes(part)
  if (id && part.type.startsWith('image/')) {
    found.pictures.set(id, data)
    if (!attached) return
  }
  found.attachments.push({ name: name ?? part.type, size: data.length })
}

const escaped = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
const plainHtml = (text: string) => `<p>${escaped(text.trim()).replace(/\r?\n/g, '<br>')}</p>`

const LINK = /https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]']/g

/** Plain messages keep their lines, and addresses in them can be pressed. */
function textBlocks(text: string): DocBlock[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n+/)
    .map((part) => part.replace(/[ \t]+$/gm, '').replace(/^\n+|\n+$/g, ''))
    .filter((part) => part.trim())
    .map((part): DocBlock => {
      const runs = []
      let at = 0
      for (const link of part.matchAll(LINK)) {
        if (link.index > at) runs.push({ text: part.slice(at, link.index) })
        runs.push({ text: link[0], href: link[0] })
        at = link.index + link[0].length
      }
      if (at < part.length) runs.push({ text: part.slice(at) })
      return { kind: 'p', runs }
    })
}

function messageBlocks(message: Part, language: 'en' | 'hi', lost: Lost, depth = 0): DocBlock[] {
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const header = (name: string) => decodeHeader(message.headers.get(name) ?? '')
  const found: Found = { html: null, text: null, pictures: new Map(), attachments: [], messages: [] }
  collect(message, found)

  const out: DocBlock[] = []
  out.push({
    kind: 'h',
    level: depth ? 2 : 1,
    runs: [{ text: header('subject') || L('(no subject)', '(कोई विषय नहीं)') }],
  })
  const lines: [string, string][] = [
    [L('From', 'भेजने वाला'), header('from')],
    [L('To', 'पाने वाला'), header('to')],
    [L('Cc', 'Cc'), header('cc')],
    // As the sender's clock had it. The name of the time zone behind it says nothing new.
    [L('Date', 'तारीख़'), header('date').replace(/\s*\([^)]*\)$/, '')],
  ]
  const known = lines.filter(([, value]) => value)
  if (known.length) {
    out.push({
      kind: 'table',
      rows: known,
      rich: known.map(([name, value]) => [[{ text: name, bold: true }], [{ text: value }]]),
      header: false,
    })
  }

  if (found.html !== null) {
    const page = new DOMParser().parseFromString(found.html, 'text/html')
    for (const image of page.querySelectorAll('img')) {
      const from = image.getAttribute('src') ?? ''
      if (from.startsWith('data:')) continue
      let id = from.replace(/^cid:/i, '')
      try {
        id = decodeURIComponent(id)
      } catch {
        /* a stray % sign */
      }
      const data = /^cid:/i.test(from) ? found.pictures.get(id) : undefined
      const address = data && pictureAddress(data)
      if (address) image.setAttribute('src', address)
      else {
        // A picture one or two dots wide only tells the sender that the message was opened.
        const dot = [image.getAttribute('width'), image.getAttribute('height')].some((side) =>
          /^[012]$/.test(side ?? ''),
        )
        if (from && !dot) lose(lost, /^(?:https?:)?\/\//i.test(from) ? 'webPictures' : 'pictures')
        image.removeAttribute('src')
      }
    }
    const body = blocksFromHtml(sanitizeHtml(page.body.innerHTML))
    // Lines across a message part one answer from the next. They do not end a page.
    out.push(...body.filter((block) => block.kind !== 'break'))
  } else if (found.text) out.push(...textBlocks(found.text))

  if (found.attachments.length) {
    lose(lost, 'attachments', found.attachments.length)
    out.push({ kind: 'h', level: 4, runs: [{ text: L('Attachments', 'साथ जुड़ी फ़ाइलें') }] })
    for (const { name, size } of found.attachments) {
      out.push({ kind: 'li', depth: 0, marker: '•', runs: [{ text: `${name} (${formatBytes(size)})` }] })
    }
  }
  if (depth < 3) {
    for (const inner of found.messages) {
      out.push({ kind: 'break' })
      const way = inner.headers.get('content-transfer-encoding') ?? ''
      out.push(
        ...messageBlocks(
          readPart(/base64|quoted/i.test(way) ? toBinary(bodyBytes(inner)) : inner.body),
          language,
          lost,
          depth + 1,
        ),
      )
    }
  }
  return out
}

export function readEml(bytes: Uint8Array, language: 'en' | 'hi' = 'en'): ReadDocument {
  // Some programs put a line of their own before the first header.
  const source = toBinary(bytes).replace(/^(?:\xef\xbb\xbf)?\s*(?:>?From [^\r\n]*\r?\n)?/, '')
  const message = readPart(source)
  if (!['from', 'to', 'subject', 'date', 'received', 'message-id'].some((name) => message.headers.has(name))) {
    throw new OfficeError(
      'This does not look like a saved e-mail. In your mail program choose Save as, or Download message, and use that file.',
      'यह सेव किया हुआ ई-मेल नहीं लगता। अपने मेल प्रोग्राम में Save as या Download message चुनें और वही फ़ाइल डालें।',
    )
  }
  const lost: Lost = {}
  return { blocks: messageBlocks(message, language, lost), lost }
}
