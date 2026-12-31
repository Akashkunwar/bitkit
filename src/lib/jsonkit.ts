/** JSON helpers: schema inference, flatten and unflatten, string escaping, and a key-order-blind diff. */

import {
  compareNumbers,
  ExactNumber,
  isJsonObject,
  isNumberValue,
  isWholeNumber,
  parseExactJson,
  stringifyExact,
} from './exactJson'

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }

/* ---------------------------------------------------------------- samples */

/**
 * Splits text holding several JSON documents (one per line, or separated by
 * blank lines or nothing at all) into parsed values.
 */
export function parseJsonSequence(text: string): unknown[] {
  const values: unknown[] = []
  let i = 0
  const n = text.length
  while (i < n) {
    while (i < n && /[\s,]/.test(text[i])) i += 1
    if (i >= n) break
    const start = i
    const first = text[i]
    if (first === '{' || first === '[') {
      let depth = 0
      let inString = false
      for (; i < n; i += 1) {
        const ch = text[i]
        if (inString) {
          if (ch === '\\') i += 1
          else if (ch === '"') inString = false
          continue
        }
        if (ch === '"') inString = true
        else if (ch === '{' || ch === '[') depth += 1
        else if (ch === '}' || ch === ']') {
          depth -= 1
          if (depth === 0) {
            i += 1
            break
          }
        }
      }
    } else if (first === '"') {
      for (i += 1; i < n; i += 1) {
        if (text[i] === '\\') i += 1
        else if (text[i] === '"') {
          i += 1
          break
        }
      }
    } else {
      while (i < n && !/[\s,{}[\]"]/.test(text[i])) i += 1
    }
    const chunk = text.slice(start, i)
    try {
      values.push(parseExactJson(chunk))
    } catch {
      const line = text.slice(0, start).split('\n').length
      throw new Error(`Sample ${values.length + 1} (line ${line}) is not valid JSON.`)
    }
  }
  return values
}

/* ---------------------------------------------------------------- schema */

type JsonType = 'null' | 'boolean' | 'integer' | 'number' | 'string' | 'object' | 'array'

type Shape = {
  types: Set<JsonType>
  objects: number
  props: Map<string, Shape>
  seen: Map<string, number>
  items: Shape | null
  formats: Set<string>
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const DATE_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(\.\d+)?([Zz]|[+-]\d{2}:\d{2})$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/
const URI_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^\s]+$/

function validDate(y: string, m: string, d: string): boolean {
  const month = Number(m)
  const day = Number(d)
  if (month < 1 || month > 12 || day < 1) return false
  const days = new Date(Date.UTC(Number(y), month, 0)).getUTCDate()
  return day <= days
}

/** The JSON Schema format a string looks like, or empty when none fits. */
export function stringFormat(value: string): string {
  const date = DATE_RE.exec(value)
  if (date) return validDate(date[1], date[2], date[3]) ? 'date' : ''
  const dt = DATE_TIME_RE.exec(value)
  if (dt) {
    const ok = validDate(dt[1], dt[2], dt[3]) && Number(dt[4]) < 24 && Number(dt[5]) < 60 && Number(dt[6]) < 61
    return ok ? 'date-time' : ''
  }
  if (UUID_RE.test(value)) return 'uuid'
  if (EMAIL_RE.test(value)) return 'email'
  if (URI_RE.test(value)) return 'uri'
  return ''
}

function emptyShape(): Shape {
  return { types: new Set(), objects: 0, props: new Map(), seen: new Map(), items: null, formats: new Set() }
}

function addSample(shape: Shape, value: unknown): void {
  if (value === null || value === undefined) {
    shape.types.add('null')
  } else if (typeof value === 'boolean') {
    shape.types.add('boolean')
  } else if (isNumberValue(value)) {
    shape.types.add(isWholeNumber(value) ? 'integer' : 'number')
  } else if (typeof value === 'string') {
    shape.types.add('string')
    shape.formats.add(stringFormat(value))
  } else if (Array.isArray(value)) {
    shape.types.add('array')
    shape.items ??= emptyShape()
    for (const item of value) addSample(shape.items, item)
  } else if (typeof value === 'object') {
    shape.types.add('object')
    shape.objects += 1
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      let prop = shape.props.get(key)
      if (!prop) {
        prop = emptyShape()
        shape.props.set(key, prop)
      }
      shape.seen.set(key, (shape.seen.get(key) ?? 0) + 1)
      addSample(prop, child)
    }
  }
}

const TYPE_ORDER: JsonType[] = ['object', 'array', 'string', 'integer', 'number', 'boolean', 'null']

function shapeToSchema(shape: Shape): Record<string, unknown> {
  const types = new Set(shape.types)
  if (types.has('integer') && types.has('number')) types.delete('integer')
  const list = TYPE_ORDER.filter((type) => types.has(type))
  const schema: Record<string, unknown> = {}
  if (list.length === 1) schema.type = list[0]
  else if (list.length > 1) schema.type = list
  if (types.has('string') && shape.formats.size === 1) {
    const [format] = shape.formats
    if (format) schema.format = format
  }
  if (types.has('object')) {
    const properties: Record<string, unknown> = {}
    const required: string[] = []
    for (const [key, prop] of shape.props) {
      properties[key] = shapeToSchema(prop)
      if (shape.seen.get(key) === shape.objects) required.push(key)
    }
    schema.properties = properties
    if (required.length) schema.required = required
  }
  if (types.has('array')) {
    schema.items = shape.items && shape.items.types.size ? shapeToSchema(shape.items) : {}
  }
  return schema
}

/** Infers a draft 2020-12 JSON Schema that every sample satisfies. */
export function inferSchema(samples: unknown[], title?: string): Record<string, unknown> {
  if (!samples.length) throw new Error('Add at least one JSON sample.')
  const shape = emptyShape()
  for (const sample of samples) addSample(shape, sample)
  const body = shapeToSchema(shape)
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    ...(title ? { title } : {}),
    ...body,
  }
}

/* ---------------------------------------------------------------- flatten */

export type ArrayStyle = 'dot' | 'bracket'

/** Flattens nested objects and arrays to one level of dot-path keys. */
export function flattenJson(value: unknown, style: ArrayStyle = 'dot'): Record<string, unknown> {
  if (!Array.isArray(value) && !isJsonObject(value)) throw new Error('Flatten needs an object or an array.')
  const out: Record<string, unknown> = {}
  const walk = (node: unknown, path: string) => {
    if (Array.isArray(node)) {
      if (!node.length && path) {
        out[path] = []
        return
      }
      node.forEach((item, index) => {
        const next = style === 'bracket' ? `${path}[${index}]` : path ? `${path}.${index}` : String(index)
        walk(item, next)
      })
      return
    }
    if (isJsonObject(node)) {
      const entries = Object.entries(node)
      if (!entries.length && path) {
        out[path] = {}
        return
      }
      for (const [key, child] of entries) walk(child, path ? `${path}.${key}` : key)
      return
    }
    out[path] = node
  }
  walk(value, '')
  return out
}

type Segment = string | number

function parsePath(path: string, style: ArrayStyle): Segment[] {
  const segments: Segment[] = []
  const re = /\[(\d+)\]|([^.[\]]+)/g
  let match: RegExpExecArray | null
  while ((match = re.exec(path))) {
    if (match[1] !== undefined) segments.push(Number(match[1]))
    else if (style === 'dot' && /^(0|[1-9]\d*)$/.test(match[2])) segments.push(Number(match[2]))
    else segments.push(match[2])
  }
  return segments
}

/** Rebuilds nested objects and arrays from dot-path keys. */
export function unflattenJson(flat: unknown, style: ArrayStyle = 'dot'): unknown {
  if (!isJsonObject(flat)) throw new Error('Unflatten needs one flat object of path keys.')
  const keys = Object.keys(flat)
  if (!keys.length) return {}
  let root: unknown = undefined
  for (const key of keys) {
    const segments = parsePath(key, style)
    if (!segments.length) throw new Error(`The key "${key}" has no path.`)
    if (root === undefined) root = typeof segments[0] === 'number' ? [] : {}
    if (Array.isArray(root) !== (typeof segments[0] === 'number')) {
      throw new Error(`The key "${key}" mixes an array and an object at the top level.`)
    }
    let node = root as Record<string | number, unknown>
    for (let i = 0; i < segments.length; i += 1) {
      const segment = segments[i]
      const last = i === segments.length - 1
      if (last) {
        node[segment] = flat[key]
        break
      }
      const wantArray = typeof segments[i + 1] === 'number'
      let child = node[segment]
      if (!Array.isArray(child) && !isJsonObject(child)) {
        child = wantArray ? [] : {}
        node[segment] = child
      } else if (Array.isArray(child) !== wantArray) {
        throw new Error(`The key "${key}" treats the same path as both an array and an object.`)
      }
      node = child as Record<string | number, unknown>
    }
  }
  return fillHoles(root)
}

function fillHoles(value: unknown): unknown {
  if (Array.isArray(value)) return Array.from(value, (item: unknown) => (item === undefined ? null : fillHoles(item)))
  if (isJsonObject(value)) {
    for (const key of Object.keys(value)) value[key] = fillHoles(value[key])
  }
  return value
}

/* ---------------------------------------------------------------- escape */

/** Text to a JSON string literal, with or without the outer quotes. */
export function escapeJsonString(text: string, quotes = true): string {
  const literal = JSON.stringify(text)
  return quotes ? literal : literal.slice(1, -1)
}

/** A JSON string literal (quoted or not) back to text. */
export function unescapeJsonString(input: string): string {
  const trimmed = input.trim()
  const quoted = trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')
  const body = quoted ? trimmed.slice(1, -1) : input
  // Raw line breaks are not legal inside a JSON string, but a pasted literal often has them.
  let fixed = ''
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i]
    if (ch === '\\') {
      fixed += ch + (body[i + 1] ?? '')
      i += 1
    } else if (ch === '"') fixed += '\\"'
    else if (ch === '\n') fixed += '\\n'
    else if (ch === '\r') fixed += '\\r'
    else if (ch === '\t') fixed += '\\t'
    else fixed += ch
  }
  try {
    return JSON.parse(`"${fixed}"`) as string
  } catch {
    const bad = /\\(?:u(?![0-9a-fA-F]{4})|[^"\\/bfnrtu])/.exec(fixed)
    throw new Error(bad ? `"${bad[0]}" is not a JSON escape.` : 'That is not a valid JSON string.')
  }
}

/* ---------------------------------------------------------------- diff */

export type DiffKind = 'added' | 'removed' | 'changed'
export type DiffEntry = { path: string; kind: DiffKind; before?: unknown; after?: unknown }
export type DiffSummary = { added: number; removed: number; changed: number; entries: DiffEntry[] }

function keyPath(base: string, key: string): string {
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) return base ? `${base}.${key}` : key
  return `${base}[${JSON.stringify(key)}]`
}

function kindOf(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  if (value instanceof ExactNumber) return 'number'
  return typeof value
}

/** Compares two JSON values. Object key order is ignored; array order counts. */
export function diffJson(before: unknown, after: unknown): DiffSummary {
  const entries: DiffEntry[] = []
  const walk = (a: unknown, b: unknown, path: string) => {
    const ka = kindOf(a)
    const kb = kindOf(b)
    if (ka !== kb) {
      entries.push({ path: path || '(root)', kind: 'changed', before: a, after: b })
      return
    }
    if (ka === 'array') {
      const left = a as unknown[]
      const right = b as unknown[]
      const shared = Math.min(left.length, right.length)
      for (let i = 0; i < shared; i += 1) walk(left[i], right[i], `${path}[${i}]`)
      for (let i = shared; i < left.length; i += 1)
        entries.push({ path: `${path}[${i}]`, kind: 'removed', before: left[i] })
      for (let i = shared; i < right.length; i += 1)
        entries.push({ path: `${path}[${i}]`, kind: 'added', after: right[i] })
      return
    }
    if (ka === 'object') {
      const left = a as Record<string, unknown>
      const right = b as Record<string, unknown>
      for (const key of Object.keys(left)) {
        const next = keyPath(path, key)
        if (!Object.prototype.hasOwnProperty.call(right, key))
          entries.push({ path: next, kind: 'removed', before: left[key] })
        else walk(left[key], right[key], next)
      }
      for (const key of Object.keys(right)) {
        if (!Object.prototype.hasOwnProperty.call(left, key)) {
          entries.push({ path: keyPath(path, key), kind: 'added', after: right[key] })
        }
      }
      return
    }
    const same = isNumberValue(a) && isNumberValue(b) ? compareNumbers(a, b) === 0 : a === b
    if (!same) entries.push({ path: path || '(root)', kind: 'changed', before: a, after: b })
  }
  walk(before, after, '')
  return {
    added: entries.filter((entry) => entry.kind === 'added').length,
    removed: entries.filter((entry) => entry.kind === 'removed').length,
    changed: entries.filter((entry) => entry.kind === 'changed').length,
    entries,
  }
}

/** Short one-line JSON for showing a value in a diff row. */
export function previewValue(value: unknown, max = 80): string {
  const text = stringifyExact(value)
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}
