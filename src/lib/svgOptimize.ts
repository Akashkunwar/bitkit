/**
 * An SVG minifier and inspector built on DOMParser and XMLSerializer. Each
 * pass is a plain toggle so a person can see what changed and turn off any
 * pass that hurts their file. Nothing here runs the SVG; previews elsewhere
 * load the output as an <img>, where scripts never execute.
 */
import { minifyCss } from './code/cssMinify'

export type SvgOptions = {
  comments: boolean
  metadata: boolean
  titleDesc: boolean
  editorData: boolean
  emptyContainers: boolean
  unusedIds: boolean
  defaults: boolean
  whitespace: boolean
  /** Decimal places for numbers in geometry attributes, or null to leave them. */
  precision: number | null
  colors: boolean
  xmlDeclaration: boolean
  addViewBox: boolean
}

export const DEFAULT_SVG_OPTIONS: SvgOptions = {
  comments: true,
  metadata: true,
  titleDesc: false,
  editorData: true,
  emptyContainers: true,
  unusedIds: false,
  defaults: true,
  whitespace: true,
  precision: 3,
  colors: true,
  xmlDeclaration: true,
  addViewBox: true,
}

const EDITOR_PREFIXES = ['inkscape', 'sodipodi', 'sketch', 'figma', 'serif', 'adobe', 'illustrator', 'i', 'x', 'graph']
const EDITOR_NS = [
  'http://www.inkscape.org/namespaces/inkscape',
  'http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd',
  'http://www.bohemiancoding.com/sketch/ns',
  'http://www.serif.com/',
  'http://www.figma.com/figma/ns',
  'http://ns.adobe.com/AdobeIllustrator/10.0/',
  'http://ns.adobe.com/Extensibility/1.0/',
  'http://ns.adobe.com/Graphs/1.0/',
]

/** Presentation attributes that inherit, with their initial values. */
const INHERITED_DEFAULTS: Record<string, string[]> = {
  'fill-opacity': ['1'],
  'stroke-opacity': ['1'],
  'stroke-width': ['1', '1px'],
  'fill-rule': ['nonzero'],
  'clip-rule': ['nonzero'],
  'stroke-linecap': ['butt'],
  'stroke-linejoin': ['miter'],
  'stroke-miterlimit': ['4'],
  'stroke-dasharray': ['none'],
  'stroke-dashoffset': ['0'],
  stroke: ['none'],
  visibility: ['visible'],
  'font-style': ['normal'],
  'font-weight': ['normal', '400'],
}

/** Non-inherited attributes that equal their initial value. */
const PLAIN_DEFAULTS: Record<string, string[]> = {
  opacity: ['1'],
  'stop-opacity': ['1'],
  'flood-opacity': ['1'],
  display: ['inline'],
  overflow: ['visible'],
}
const ZERO_XY = new Set(['rect', 'use', 'image', 'text', 'svg', 'foreignObject', 'pattern', 'filter', 'mask'])

const GEOMETRY_ATTRS = new Set([
  'd',
  'points',
  'transform',
  'gradientTransform',
  'patternTransform',
  'viewBox',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'fx',
  'fy',
  'width',
  'height',
  'stroke-width',
  'stroke-dashoffset',
  'stroke-dasharray',
  'font-size',
  'offset',
  'stdDeviation',
  'dx',
  'dy',
])
const COLOR_ATTRS = new Set(['fill', 'stroke', 'stop-color', 'flood-color', 'lighting-color', 'color'])
const KEEP_SPACE = new Set(['text', 'tspan', 'textPath', 'style', 'script', 'title', 'desc'])

const NUMBER_RE = /-?(?:\d+\.\d*|\.\d+|\d+)(?:[eE][-+]?\d+)?/g

export function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length
}

/** Rounds a number to `precision` places and drops redundant zeros: 0.500 → .5, -0 → 0. */
export function formatNumber(value: number, precision: number): string {
  const factor = 10 ** precision
  let rounded = Math.round(value * factor) / factor
  if (Object.is(rounded, -0)) rounded = 0
  let text = String(rounded)
  if (/e/i.test(text)) text = rounded.toFixed(precision).replace(/\.?0+$/, '')
  return text.replace(/^(-?)0\./, '$1.')
}

export function roundNumbers(value: string, precision: number): string {
  return value.replace(NUMBER_RE, (match) => formatNumber(Number(match), precision))
}

/** Tightens path data: no commas, no spaces next to command letters or before a minus. */
export function compactPath(d: string): string {
  return d
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*([MmZzLlHhVvCcSsQqTtAa])\s*/g, '$1')
    .replace(/ -/g, '-')
    .replace(/(\.\d+) (?=\.\d)/g, '$1')
    .trim()
}

const hex2 = (n: number) =>
  Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0')

/** #ffffff → #fff, rgb(255, 0, 0) → #f00, upper case → lower case. Other colours pass through. */
export function shortenColor(value: string): string {
  const v = value.trim()
  const rgb = /^rgb\(\s*(\d+%?)\s*[ ,]\s*(\d+%?)\s*[ ,]\s*(\d+%?)\s*\)$/i.exec(v)
  let hex: string | null = null
  if (rgb) {
    const channel = (s: string) => (s.endsWith('%') ? (parseFloat(s) / 100) * 255 : Number(s))
    hex = `#${hex2(channel(rgb[1]))}${hex2(channel(rgb[2]))}${hex2(channel(rgb[3]))}`
  } else if (/^#[0-9a-f]{6}$/i.test(v)) hex = v.toLowerCase()
  else if (/^#[0-9a-f]{3}$/i.test(v)) return v.toLowerCase()
  if (!hex) return value
  if (hex[1] === hex[2] && hex[3] === hex[4] && hex[5] === hex[6]) return `#${hex[1]}${hex[3]}${hex[5]}`
  return hex
}

/** Quoted text and url(#aabbcc), which names an id, look like colours but are not. */
function shortenColorsInStyle(style: string): string {
  return style.replace(
    /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|url\([^)]*\)|(#[0-9a-fA-F]{6}\b|rgb\([^)]*\))/gi,
    (whole, colour?: string) => (colour ? shortenColor(colour) : whole),
  )
}

export function parseSvg(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const error = doc.getElementsByTagName('parsererror')[0]
  if (error) {
    // Browsers wrap the reason in a sentence about a page the visitor never sees.
    const detail = (error.textContent ?? '')
      .replace(/\s+/g, ' ')
      .replace(/^\s*This page contains the following errors:\s*/i, '')
      .replace(/\s*Below is a rendering of the page up to the first error\.?\s*$/i, '')
      .trim()
      .replace(/^error on/, 'Error on')
      .slice(0, 160)
    throw new Error(`This is not well-formed SVG. ${detail}`.trim())
  }
  const root = doc.documentElement
  if (root.localName !== 'svg') throw new Error('The file does not start with an <svg> element.')
  return doc
}

function elements(root: Element): Element[] {
  return [root, ...Array.from(root.getElementsByTagName('*'))]
}

function isEditorAttr(name: string): boolean {
  const prefix = name.includes(':') ? name.split(':')[0] : ''
  if (prefix === 'xmlns') return EDITOR_PREFIXES.includes(name.split(':')[1])
  if (EDITOR_PREFIXES.includes(prefix)) return true
  return name === 'data-name' || name.startsWith('data-figma') || name === 'enable-background'
}

function removeNodes(nodes: Node[]) {
  for (const node of nodes) node.parentNode?.removeChild(node)
}

function referencedIds(root: Element): Set<string> {
  const ids = new Set<string>()
  for (const el of elements(root)) {
    for (const attr of Array.from(el.attributes)) {
      for (const m of attr.value.matchAll(/url\(\s*['"]?#([^'")\s]+)/g)) ids.add(m[1])
      if ((attr.localName === 'href' || attr.name === 'xlink:href') && attr.value.startsWith('#'))
        ids.add(attr.value.slice(1))
      if (attr.localName === 'begin' || attr.localName === 'end')
        for (const m of attr.value.matchAll(/([A-Za-z_][\w-]*)\./g)) ids.add(m[1])
    }
    if (el.localName === 'style') {
      for (const m of (el.textContent ?? '').matchAll(/#([A-Za-z_][\w-]*)/g)) ids.add(m[1])
    }
  }
  return ids
}

function ancestorHas(el: Element, attr: string): boolean {
  let node = el.parentElement
  while (node) {
    if (node.hasAttribute(attr)) return true
    const style = node.getAttribute('style')
    if (style && new RegExp(`(^|;)\\s*${attr}\\s*:`).test(style)) return true
    node = node.parentElement
  }
  return false
}

function preservesSpace(el: Element): boolean {
  for (let node: Element | null = el; node; node = node.parentElement) {
    if (node.getAttribute('xml:space') === 'preserve') return true
  }
  return false
}

export type OptimizeResult = { output: string; before: number; after: number }

export function optimizeSvg(input: string, options: SvgOptions = DEFAULT_SVG_OPTIONS): OptimizeResult {
  const declaration = /^\s*<\?xml[^>]*\?>/.exec(input)?.[0]?.trim() ?? ''
  const doc = parseSvg(input)
  const root = doc.documentElement

  // Doctype and the XML declaration.
  if (options.xmlDeclaration && doc.doctype) doc.removeChild(doc.doctype)

  const walk = () => {
    const all: Node[] = []
    const visit = (node: Node) => {
      all.push(node)
      node.childNodes.forEach(visit)
    }
    doc.childNodes.forEach(visit)
    return all
  }

  if (options.comments) {
    removeNodes(walk().filter((node) => node.nodeType === 8 && node.parentNode))
  }
  if (options.metadata) {
    removeNodes(elements(root).filter((el) => el.localName === 'metadata'))
  }
  if (options.titleDesc) {
    removeNodes(elements(root).filter((el) => el.localName === 'title' || el.localName === 'desc'))
  }
  if (options.editorData) {
    removeNodes(
      elements(root).filter(
        (el) => el !== root && (EDITOR_NS.includes(el.namespaceURI ?? '') || EDITOR_PREFIXES.includes(el.prefix ?? '')),
      ),
    )
    for (const el of elements(root)) {
      for (const attr of Array.from(el.attributes)) {
        if (isEditorAttr(attr.name) || EDITOR_NS.includes(attr.namespaceURI ?? '') || EDITOR_NS.includes(attr.value))
          el.removeAttributeNode(attr)
      }
    }
  }

  if (options.defaults) {
    for (const el of elements(root)) {
      for (const attr of Array.from(el.attributes)) {
        const value = attr.value.trim()
        const name = attr.name
        if (PLAIN_DEFAULTS[name]?.includes(value)) el.removeAttribute(name)
        else if (INHERITED_DEFAULTS[name]?.includes(value) && !ancestorHas(el, name)) el.removeAttribute(name)
        else if ((name === 'x' || name === 'y') && ZERO_XY.has(el.localName) && /^0(px)?$/.test(value) && el !== root)
          el.removeAttribute(name)
      }
      if (el === root && el.getAttribute('version') === '1.1') el.removeAttribute('version')
    }
  }

  if (options.addViewBox && !root.hasAttribute('viewBox')) {
    const w = /^\s*([\d.]+)\s*(px)?\s*$/.exec(root.getAttribute('width') ?? '')
    const h = /^\s*([\d.]+)\s*(px)?\s*$/.exec(root.getAttribute('height') ?? '')
    if (w && h) root.setAttribute('viewBox', `0 0 ${Number(w[1])} ${Number(h[1])}`)
  }

  for (const el of elements(root)) {
    for (const attr of Array.from(el.attributes)) {
      let value = attr.value
      const name = attr.localName
      if (options.whitespace && name !== 'style') value = value.replace(/\s+/g, ' ').trim()
      if (options.precision !== null && GEOMETRY_ATTRS.has(name) && !(name === 'offset' && value.endsWith('%'))) {
        value = roundNumbers(value, options.precision)
      }
      if (name === 'd' && (options.whitespace || options.precision !== null)) value = compactPath(value)
      if (name === 'points' && options.whitespace) value = value.replace(/,/g, ' ').replace(/\s+/g, ' ').trim()
      if (options.colors && COLOR_ATTRS.has(name)) value = shortenColor(value)
      if (name === 'style') {
        if (options.colors) value = shortenColorsInStyle(value)
        if (options.whitespace) value = tidyCss(value)
      }
      if (value !== attr.value) attr.value = value
    }
  }

  if (options.unusedIds) {
    const used = referencedIds(root)
    for (const el of elements(root)) {
      const id = el.getAttribute('id')
      if (id !== null && !used.has(id)) el.removeAttribute('id')
    }
  }

  if (options.emptyContainers) {
    const used = referencedIds(root)
    let changed = true
    while (changed) {
      changed = false
      for (const el of elements(root)) {
        if (el === root) continue
        const name = el.localName
        const empty = !Array.from(el.childNodes).some((n) => n.nodeType === 1 || (n.textContent ?? '').trim())
        if (!empty) continue
        const removable =
          name === 'defs' ||
          (name === 'g' && !(el.getAttribute('id') && used.has(el.getAttribute('id') ?? ''))) ||
          (name === 'style' && !(el.textContent ?? '').trim())
        if (removable) {
          el.parentNode?.removeChild(el)
          changed = true
        }
      }
    }
  }

  if (options.whitespace) {
    const textNodes = walk().filter((node) => node.nodeType === 3)
    for (const node of textNodes) {
      const parent = node.parentElement
      if (!parent) continue
      if (KEEP_SPACE.has(parent.localName) || parent.closest('text')) {
        if (parent.localName !== 'style' && parent.localName !== 'script' && !preservesSpace(parent))
          node.textContent = (node.textContent ?? '').replace(/\s+/g, ' ')
        if (parent.localName === 'style') node.textContent = tidyCss(node.textContent ?? '')
      } else if (!(node.textContent ?? '').trim()) node.parentNode?.removeChild(node)
    }
  }

  let output = new XMLSerializer().serializeToString(doc)
  // Serializers differ on whether they keep the declaration; decide it here.
  output = output.replace(/^\s*<\?xml[^>]*\?>\s*/, '')
  if (!options.xmlDeclaration && declaration) output = `${declaration}\n${output}`
  if (!options.whitespace && !output.endsWith('\n')) output += '\n'
  return { output, before: utf8Bytes(input), after: utf8Bytes(output) }
}

/** A smaller file is not worth a changed picture, so CSS that cannot be read is kept as it is. */
function tidyCss(css: string): string {
  try {
    return minifyCss(css)
  } catch {
    return css
  }
}

export function savingPercent(before: number, after: number): number {
  if (!before) return 0
  return Math.round(((before - after) / before) * 1000) / 10
}

export type SafetyIssue = { kind: string; detail: string }

export type SvgReport = {
  width: string | null
  height: string | null
  viewBox: string | null
  counts: [string, number][]
  ids: string[]
  fonts: string[]
  external: string[]
  issues: SafetyIssue[]
}

function isExternal(url: string): boolean {
  const v = url.trim()
  if (!v || v.startsWith('#')) return false
  if (/^data:image\//i.test(v)) return false
  return true
}

function hrefOf(el: Element): string | null {
  return (
    el.getAttribute('href') ??
    el.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ??
    el.getAttribute('xlink:href')
  )
}

const DANGEROUS_TAGS = new Set(['script', 'foreignObject', 'iframe', 'embed', 'object', 'handler', 'listener'])

function isJavascriptUrl(value: string): boolean {
  // Browsers ignore control characters and whitespace inside the scheme.
  // eslint-disable-next-line no-control-regex
  return /^\s*j\s*a\s*v\s*a\s*s\s*c\s*r\s*i\s*p\s*t\s*:/i.test(value.replace(/[\u0000-\u001f]/g, ''))
}

export function inspectSvg(input: string): SvgReport {
  const doc = parseSvg(input)
  const root = doc.documentElement
  const counts = new Map<string, number>()
  const ids: string[] = []
  const fonts = new Set<string>()
  const external = new Set<string>()
  const issues: SafetyIssue[] = []
  for (const el of elements(root)) {
    const tag = el.localName
    counts.set(tag, (counts.get(tag) ?? 0) + 1)
    const id = el.getAttribute('id')
    if (id) ids.push(id)
    const family = el.getAttribute('font-family')
    if (family) family.split(',').forEach((f) => fonts.add(f.trim().replace(/^['"]|['"]$/g, '')))
    if (DANGEROUS_TAGS.has(tag)) {
      issues.push({
        kind: tag === 'foreignObject' ? 'foreignObject' : tag === 'script' ? 'Script' : 'Embedded content',
        detail: `<${tag}> element${tag === 'script' && el.textContent ? `: ${el.textContent.trim().slice(0, 60)}` : ''}`,
      })
    }
    for (const attr of Array.from(el.attributes)) {
      if (/^on/i.test(attr.localName)) {
        issues.push({ kind: 'Event handler', detail: `${attr.name} on <${tag}>` })
      } else if (isJavascriptUrl(attr.value)) {
        issues.push({ kind: 'javascript: URL', detail: `${attr.name} on <${tag}>` })
      } else if (attr.localName === 'attributeName' && /^(xlink:)?href$|^on/i.test(attr.value)) {
        issues.push({ kind: 'Animated link', detail: `<${tag}> changes ${attr.value}` })
      }
      for (const m of attr.value.matchAll(/url\(\s*['"]?([^'")]+)/g)) if (isExternal(m[1])) external.add(m[1].trim())
    }
    const href = hrefOf(el)
    if (href && isExternal(href) && !isJavascriptUrl(href)) {
      external.add(href)
      if (tag === 'use') issues.push({ kind: 'External <use>', detail: href })
      else issues.push({ kind: 'External link', detail: `<${tag}> → ${href}` })
    }
    if (tag === 'style') {
      const css = el.textContent ?? ''
      for (const m of css.matchAll(/font-family\s*:\s*([^;}]+)/g))
        m[1].split(',').forEach((f) => fonts.add(f.trim().replace(/^['"]|['"]$/g, '')))
      for (const m of css.matchAll(/(?:@import\s+(?:url\()?|url\()\s*['"]?([^'")\s;]+)/g)) {
        if (isExternal(m[1])) {
          external.add(m[1])
          issues.push({ kind: 'External stylesheet or font', detail: m[1] })
        }
      }
    }
    const style = el.getAttribute('style')
    if (style) {
      const m = /font-family\s*:\s*([^;]+)/.exec(style)
      if (m) m[1].split(',').forEach((f) => fonts.add(f.trim().replace(/^['"]|['"]$/g, '')))
    }
  }
  return {
    width: root.getAttribute('width'),
    height: root.getAttribute('height'),
    viewBox: root.getAttribute('viewBox'),
    counts: [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    ids,
    fonts: [...fonts].filter(Boolean),
    external: [...external],
    issues,
  }
}

/** Removes everything the safety report flags and returns the cleaned SVG. */
export function makeSvgSafe(input: string): string {
  const doc = parseSvg(input)
  const root = doc.documentElement
  removeNodes(elements(root).filter((el) => DANGEROUS_TAGS.has(el.localName)))
  for (const el of elements(root)) {
    for (const attr of Array.from(el.attributes)) {
      const external = (attr.localName === 'href' || attr.name === 'xlink:href') && isExternal(attr.value)
      const animatedLink = attr.localName === 'attributeName' && /^(xlink:)?href$|^on/i.test(attr.value)
      if (/^on/i.test(attr.localName) || isJavascriptUrl(attr.value) || external) el.removeAttributeNode(attr)
      else if (animatedLink) el.parentNode?.removeChild(el)
      else if (/url\(/.test(attr.value)) {
        const cleaned = attr.value.replace(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g, (m, url: string) =>
          isExternal(url) ? 'none' : m,
        )
        if (cleaned !== attr.value) attr.value = cleaned
      }
    }
    if (el.localName === 'style') {
      el.textContent = (el.textContent ?? '')
        .replace(/@import[^;]+;?/g, '')
        .replace(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g, (m, url: string) => (isExternal(url) ? 'none' : m))
    }
  }
  return new XMLSerializer().serializeToString(doc).replace(/^\s*<\?xml[^>]*\?>\s*/, '')
}
