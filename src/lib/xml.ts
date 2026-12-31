import { ExactNumber, isJsonNumber, toExactNumber } from './exactJson'
import { csvToJson } from './textbench'

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    if (ch === '&') return '&amp;'
    if (ch === '<') return '&lt;'
    if (ch === '>') return '&gt;'
    if (ch === '"') return '&quot;'
    return '&apos;'
  })
}

/** ª, µ and º count as letters elsewhere, but not in XML. */
const NOT_IN_NAME = /[^\u200c\u200d\p{L}\p{M}\p{Nd}_.-]|[ªµº]/gu

/** A key as a tag name. XML allows letters of every script, but no spaces and no digit in front. */
function tagName(name: string): string {
  const clean = name.replace(NOT_IN_NAME, '_')
  if (!clean) return 'item'
  return /^[\p{L}_]/u.test(clean) ? clean : `_${clean}`
}

function node(value: unknown, tag: string, pad: string): string {
  const name = tagName(tag)
  if (value === null || value === undefined) return `${pad}<${name}></${name}>`
  if (typeof value === 'object' && !(value instanceof ExactNumber)) {
    const inner = Array.isArray(value)
      ? value.map((item) => node(item, 'item', `${pad}  `)).join('\n')
      : Object.entries(value)
          .map(([key, child]) => field(key, child, `${pad}  `))
          .join('\n')
    return inner ? `${pad}<${name}>\n${inner}\n${pad}</${name}>` : `${pad}<${name}></${name}>`
  }
  return `${pad}<${name}>${escapeXml(String(value))}</${name}>`
}

/** A list under a key repeats the key's tag, which is how `xmlToJson` knows it is a list. */
function field(key: string, value: unknown, pad: string): string {
  if (!Array.isArray(value) || !value.length) return node(Array.isArray(value) ? null : value, key, pad)
  return value.map((item) => node(item, key, pad)).join('\n')
}

export function jsonToXml(value: unknown): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${node(value, 'root', '')}\n`
}

function scalar(text: string): unknown {
  const value = text.trim()
  if (value === 'true') return true
  if (value === 'false') return false
  if (isJsonNumber(value) && !/[eE]/.test(value)) return toExactNumber(value)
  return text
}

function elementValue(el: Element): unknown {
  const children = [...el.children]
  if (!children.length) return scalar(el.textContent ?? '')
  const map: Record<string, unknown> = {}
  for (const child of children) {
    const key = child.tagName
    const value = elementValue(child)
    if (Object.hasOwn(map, key)) {
      const prev = map[key]
      map[key] = Array.isArray(prev) ? [...prev, value] : [prev, value]
    } else {
      map[key] = value
    }
  }
  return map
}

/** The root element becomes the object. Attributes are dropped. */
export function xmlToJson(input: string): unknown {
  const doc = new DOMParser().parseFromString(input, 'application/xml')
  const root = doc.documentElement
  if (!root || doc.querySelector('parsererror')) {
    throw new Error('That is not XML.')
  }
  const value = elementValue(root)
  // jsonToXml wraps everything in <root>. Other documents keep their root tag.
  if (root.tagName === 'root') return value
  return { [root.tagName]: value }
}

/** Header row becomes tags. One `<row>` per record, inside `<table>`. */
export function csvToXml(input: string): string {
  const rows = csvToJson(input)
  if (!rows.length) throw new Error('That CSV has no data rows.')
  return jsonToXml({ table: { row: rows } })
}
