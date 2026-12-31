/**
 * Reads the drawing instructions of a PDF page far enough to find where words
 * are shown, and rewrites those places without touching anything else.
 *
 * The bytes between two changes are copied as they are, so a page keeps
 * everything this reader does not understand.
 */

/** One instruction that shows text. Counted in the order they appear, as pdf.js counts them. */
export type ShowOp = {
  start: number
  end: number
  /** What the instruction does before it shows text, written out. */
  lead: string
  /** Strings as raw bytes, with the numbers that move the pen between them. */
  items: (Uint8Array | number)[]
  /** The name the page gives the font in use. */
  font: string | null
  /** Places in `wordings` that enclose it. */
  within: number[]
}

/** Marked content that may carry its own wording for screen readers and copying. */
export type Wording = { start: number; end: number; tag: string; props: string }

export type ContentScan = {
  shows: ShowOp[]
  wordings: Wording[]
  /** How many saved states are still open at the end, and how far below zero the count ever went. */
  open: number
  deficit: number
}

/** New items for one instruction, by its number. */
export type Rewrites = ReadonlyMap<number, (Uint8Array | number)[]>

/** An operand as it was written. */
export type Value =
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: Uint8Array }
  | { kind: 'name'; value: string }
  | { kind: 'array'; value: Value[] }
  | { kind: 'dict'; value: string }
  | { kind: 'other' }

const SPACE = new Set([0, 9, 10, 12, 13, 32])
const code = (ch: string) => ch.charCodeAt(0)
const DELIMITERS = new Set([...'()<>[]{}/%'].map(code))
const isRegular = (byte: number | undefined) => byte !== undefined && !SPACE.has(byte) && !DELIMITERS.has(byte)

const ESCAPES: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12 }

const latin1 = (bytes: Uint8Array, start: number, end: number) => {
  let out = ''
  for (let i = start; i < end; i += 1) out += String.fromCharCode(bytes[i])
  return out
}

/** "#20" in a name stands for the byte 0x20. */
const plainName = (raw: string) =>
  raw.replace(/#([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))

/** Called for every operator with the values before it. `start` is where the first of those begins. */
export type OnOperator = (word: string, start: number, end: number, operands: Value[]) => void

export function scanContent(bytes: Uint8Array, onOperator?: OnOperator): ContentScan {
  let at = 0

  const skipSpace = () => {
    while (at < bytes.length) {
      if (SPACE.has(bytes[at])) at += 1
      else if (bytes[at] === code('%')) while (at < bytes.length && bytes[at] !== 10 && bytes[at] !== 13) at += 1
      else return
    }
  }

  const readString = (): Uint8Array => {
    const out: number[] = []
    let depth = 1
    at += 1
    while (at < bytes.length) {
      let byte = bytes[at]
      at += 1
      if (byte === code('(')) depth += 1
      else if (byte === code(')')) {
        depth -= 1
        if (!depth) break
      } else if (byte === 13) {
        if (bytes[at] === 10) at += 1
        byte = 10
      } else if (byte === code('\\')) {
        const next = bytes[at]
        at += 1
        if (next === 13) {
          if (bytes[at] === 10) at += 1
          continue
        }
        if (next === 10) continue
        const octal = /^[0-7]{1,3}/.exec(latin1(bytes, at - 1, Math.min(at + 2, bytes.length)))
        if (octal) {
          at += octal[0].length - 1
          byte = parseInt(octal[0], 8) & 255
        } else byte = ESCAPES[String.fromCharCode(next)] ?? next
      }
      out.push(byte)
    }
    return Uint8Array.from(out)
  }

  const readHex = (): Uint8Array => {
    const start = at + 1
    while (at < bytes.length && bytes[at] !== code('>')) at += 1
    const digits = latin1(bytes, start, at).replace(/[^0-9a-f]/gi, '')
    at += 1
    const even = digits.length % 2 ? `${digits}0` : digits
    return Uint8Array.from(even.match(/../g) ?? [], (pair) => parseInt(pair, 16))
  }

  const readName = (): string => {
    const start = at + 1
    at += 1
    while (isRegular(bytes[at])) at += 1
    return plainName(latin1(bytes, start, at))
  }

  const closes = (end: string) => latin1(bytes, at, at + end.length) === end

  /** Null at an operator or at the end. */
  const readValue = (): Value | null => {
    const byte = bytes[at]
    if (byte === code('(')) return { kind: 'string', value: readString() }
    if (byte === code('/')) return { kind: 'name', value: readName() }
    if (byte === code('<') && bytes[at + 1] === code('<')) {
      const start = at
      at += 2
      for (;;) {
        skipSpace()
        if (at >= bytes.length || closes('>>')) break
        if (!readValue()) readWord()
      }
      at = Math.min(at + 2, bytes.length)
      return { kind: 'dict', value: latin1(bytes, start, at) }
    }
    if (byte === code('<')) return { kind: 'string', value: readHex() }
    if (byte === code('[')) {
      at += 1
      const value: Value[] = []
      for (;;) {
        skipSpace()
        if (at >= bytes.length || closes(']')) break
        const item = readValue()
        if (item) value.push(item)
        else if (!readWord()) at += 1
      }
      at = Math.min(at + 1, bytes.length)
      return { kind: 'array', value }
    }
    const number = /^[+-]*(?:\d+\.?\d*|\.\d+)/.exec(latin1(bytes, at, Math.min(at + 40, bytes.length)))
    if (number) {
      at += number[0].length
      // "1-2" and "0.5.3" are written by broken software and read as one number.
      while (isRegular(bytes[at]) && /[-.\d]/.test(String.fromCharCode(bytes[at]))) at += 1
      return { kind: 'number', value: Number(number[0].replace(/^[+-]*(?=[+-])/, '')) || 0 }
    }
    return null
  }

  const readWord = (): string => {
    const start = at
    while (isRegular(bytes[at])) at += 1
    return latin1(bytes, start, at)
  }

  /** From just after "ID" to just after "EI". The picture in between can hold any byte, also "EI". */
  const skipPicture = () => {
    for (at += 1; at < bytes.length; at += 1) {
      if (bytes[at] !== code('E') || bytes[at + 1] !== code('I') || !SPACE.has(bytes[at - 1])) continue
      const after = bytes.subarray(at + 2, at + 14)
      if (after.length && !SPACE.has(after[0])) continue
      if (after.some((byte) => byte > 126 || (byte < 32 && !SPACE.has(byte)))) continue
      at += 2
      return
    }
  }

  const shows: ShowOp[] = []
  const wordings: Wording[] = []
  const saved: (string | null)[] = []
  const enclosing: (number | null)[] = []
  let font: string | null = null
  let level = 0
  let deficit = 0
  let operands: Value[] = []
  let first = 0

  for (;;) {
    skipSpace()
    if (at >= bytes.length) break
    if (!operands.length) first = at
    const value = readValue()
    if (value) {
      operands.push(value)
      continue
    }
    const word = readWord()
    if (!word) {
      at += 1 // A stray bracket. Readers skip it too.
      continue
    }
    if (word === 'true' || word === 'false' || word === 'null') {
      operands.push({ kind: 'other' })
      continue
    }
    const last = operands[operands.length - 1]
    if (word === 'q') {
      saved.push(font)
      level += 1
    } else if (word === 'Q') {
      if (saved.length) font = saved.pop() ?? null
      level -= 1
      deficit = Math.max(deficit, -level)
    } else if (word === 'Tf') {
      const name = operands[operands.length - 2]
      if (name?.kind === 'name') font = name.value
    } else if (word === 'BI') {
      while (at < bytes.length) {
        skipSpace()
        if (readValue()) continue
        const key = readWord()
        if (key === 'ID') break
        if (!key) at += 1
      }
      skipPicture()
    } else if (word === 'BMC') enclosing.push(null)
    else if (word === 'BDC') {
      const tag = operands[0]
      const props = operands[1]
      if (tag?.kind === 'name' && (props?.kind === 'dict' || props?.kind === 'name')) {
        const text = props.kind === 'name' ? `/${props.value}` : props.value
        enclosing.push(wordings.push({ start: first, end: at, tag: tag.value, props: text }) - 1)
      } else enclosing.push(null)
    } else if (word === 'EMC') enclosing.pop()
    else if (word === 'Tj' || word === "'" || word === '"' || word === 'TJ') {
      const numberAt = (i: number) => (operands[i]?.kind === 'number' ? operands[i].value : 0)
      let items: (Uint8Array | number)[] | null = null
      if (word === 'TJ' && last?.kind === 'array') {
        items = last.value.flatMap((item) => (item.kind === 'string' || item.kind === 'number' ? [item.value] : []))
      } else if (word !== 'TJ' && last?.kind === 'string') items = [last.value]
      if (items && (word !== '"' || operands.length > 2)) {
        const spacing = word === '"' ? `${numberAt(operands.length - 3)} Tw ${numberAt(operands.length - 2)} Tc ` : ''
        shows.push({
          start: first,
          end: at,
          lead: word === 'Tj' || word === 'TJ' ? '' : `${spacing}T* `,
          items,
          font,
          within: enclosing.filter((index) => index !== null),
        })
      }
    }
    onOperator?.(word, first, at, operands)
    operands = []
  }
  return { shows, wordings, open: level, deficit }
}

const hexOf = (bytes: Uint8Array) => `<${[...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')}>`

/** A number the way a PDF wants it: never "1e-7". */
export const pdfNumber = (value: number) => String(Number(value.toFixed(4)))

export const showText = (items: (Uint8Array | number)[]) =>
  `[${items.map((item) => (typeof item === 'number' ? pdfNumber(item) : hexOf(item))).join(' ')}] TJ`

const toBytes = (text: string) => Uint8Array.from(text, (ch) => ch.charCodeAt(0) & 255)

/** The same content with some of its text replaced. `hasWording` tells which marked parts carry the old words a second time. */
export function rewriteContent(
  bytes: Uint8Array,
  scan: ContentScan,
  rewrites: Rewrites,
  hasWording: (props: string) => boolean,
): Uint8Array {
  const changes: { start: number; end: number; text: string }[] = []
  const stale = new Set<number>()
  for (const [index, items] of rewrites) {
    const op = scan.shows[index]
    changes.push({ start: op.start, end: op.end, text: op.lead + showText(items) })
    for (const place of op.within) if (hasWording(scan.wordings[place].props)) stale.add(place)
  }
  for (const place of stale) {
    const { start, end, tag, props } = scan.wordings[place]
    const id = /\/MCID\s+(\d+)/.exec(props)
    changes.push({ start, end, text: id ? `/${tag} <</MCID ${id[1]}>> BDC` : `/${tag} BMC` })
  }
  changes.sort((a, b) => a.start - b.start)

  const parts: Uint8Array[] = []
  let at = 0
  for (const { start, end, text } of changes) {
    parts.push(bytes.subarray(at, start), toBytes(` ${text} `))
    at = end
  }
  parts.push(bytes.subarray(at))
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}
