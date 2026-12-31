/**
 * Writes references from the open Citation Style Language styles
 * (https://citationstyles.org). The rules live in the style files; this reads
 * them, so a correction in the official style is picked up by replacing a file.
 */
import { nameList, type NameOptions } from './names'
import { CLOSE, OPEN, isBlank, italicise, joinAll, readField, type Rich } from './rich'
import { applyCase, type SmallWords } from './textCase'
import type { CslDate, CslItem, CslName } from './types'

type Node = { name: string; attrs: Record<string, string>; kids: Node[]; text: string }

type Term = { form: string; single: string; multiple: string; match?: string }

type Locale = {
  terms: Map<string, Term[]>
  dates: Map<string, Node>
  quoteTakesPunctuation: boolean
}

export type Style = {
  title: string
  authors: string[]
  root: Record<string, string>
  macros: Map<string, Node>
  layouts: Record<Part, Node | null>
  locale: Locale
  smallWords: SmallWords
}

/** The full reference, or the short pointer that goes in the text or a footnote. */
export type Part = 'bibliography' | 'citation'

/** `called` and `got` say whether a field was asked for and whether any had something in it. */
type Out = { rich: Rich; called: boolean; got: boolean }

const NOTHING: Out = { rich: [], called: false, got: false }

type Context = {
  style: Style
  item: CslItem
  part: Part
  names: NameOptions
  /** Fields already printed in place of a missing author, so they are not printed twice. */
  used: Set<string>
  /** The author element being stood in for, whose layout a bare `<names>` borrows. */
  standsFor?: Node
  /** While set, collects the names of the fields that get printed. */
  watch: string[] | null
}

/* ---------- Reading a style ---------- */

function toNode(element: Element): Node {
  const attrs: Record<string, string> = {}
  for (const { name, value } of element.attributes) attrs[name] = value
  return {
    name: element.localName,
    attrs,
    kids: [...element.children].map(toNode),
    text: element.children.length ? '' : (element.textContent ?? ''),
  }
}

function readXml(xml: string): Node {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('The citation rules could not be read.')
  return toNode(doc.documentElement)
}

const childOf = (node: Node | undefined | null, name: string) => node?.kids.find((kid) => kid.name === name)

function readTerm(node: Node): Term {
  return {
    form: node.attrs.form ?? 'long',
    single: childOf(node, 'single')?.text ?? node.text,
    multiple: childOf(node, 'multiple')?.text ?? node.text,
    match: node.attrs.match,
  }
}

/** Later locales win, so a style can change a word or a date order. */
function readLocale(layers: Node[]): Locale {
  const locale: Locale = { terms: new Map(), dates: new Map(), quoteTakesPunctuation: false }
  for (const layer of layers) {
    const options = childOf(layer, 'style-options')
    if (options?.attrs['punctuation-in-quote']) {
      locale.quoteTakesPunctuation = options.attrs['punctuation-in-quote'] === 'true'
    }
    for (const date of layer.kids.filter((kid) => kid.name === 'date')) locale.dates.set(date.attrs.form, date)
    for (const node of childOf(layer, 'terms')?.kids ?? []) {
      const term = readTerm(node)
      const others = (locale.terms.get(node.attrs.name) ?? []).filter((other) => other.form !== term.form)
      locale.terms.set(node.attrs.name, [...others, term])
    }
  }
  return locale
}

export function readStyle(styleXml: string, localeXml: string, smallWords: SmallWords): Style {
  const root = readXml(styleXml)
  const info = childOf(root, 'info')
  const own = root.kids.filter((kid) => kid.name === 'locale')
  const forLang = (lang: string | undefined) => own.filter((kid) => kid.attrs['xml:lang'] === lang)
  return {
    title: childOf(info, 'title')?.text ?? '',
    authors: (info?.kids ?? []).filter((kid) => kid.name === 'author').map((kid) => childOf(kid, 'name')?.text ?? ''),
    root: root.attrs,
    macros: new Map(root.kids.filter((kid) => kid.name === 'macro').map((kid) => [kid.attrs.name, kid])),
    layouts: {
      bibliography: childOf(root, 'bibliography') ?? null,
      citation: childOf(root, 'citation') ?? null,
    },
    locale: readLocale([readXml(localeXml), ...forLang(undefined), ...forLang('en'), ...forLang('en-US')]),
    smallWords,
  }
}

/* ---------- Words ---------- */

const FALLBACK: Record<string, string[]> = {
  long: ['long'],
  short: ['short', 'long'],
  symbol: ['symbol', 'short', 'long'],
  verb: ['verb', 'long'],
  'verb-short': ['verb-short', 'verb', 'long'],
}

function term(style: Style, name: string, form = 'long', plural = false): string {
  const forms = style.locale.terms.get(name)
  for (const wanted of FALLBACK[form] ?? ['long']) {
    const found = forms?.find((entry) => entry.form === wanted)
    if (found) return plural ? found.multiple : found.single
  }
  return ''
}

function ordinal(style: Style, value: number): string {
  const two = String(value % 100).padStart(2, '0')
  const one = String(value % 10).padStart(2, '0')
  const find = (key: string) => style.locale.terms.get(`ordinal-${key}`)?.[0]
  const special = value % 100 >= 10 ? find(two) : undefined
  return `${value}${(special ?? find(one))?.single ?? term(style, 'ordinal')}`
}

/* ---------- Fields ---------- */

const asNames = (value: CslItem[string]) => (Array.isArray(value) ? value : [])
const asDate = (value: CslItem[string]) =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : undefined

function hasDate(date: CslDate | undefined): date is CslDate {
  return Boolean(date && (date.literal || date['date-parts']?.[0]?.length))
}

function rawText(item: CslItem, variable: string): string {
  if (variable === 'page-first') return rawText(item, 'page').match(/^[^\s,&–-]+/)?.[0] ?? ''
  const value = item[variable]
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''
}

function isPresent(item: CslItem, variable: string): boolean {
  const value = item[variable]
  if (Array.isArray(value)) return value.length > 0
  return hasDate(asDate(value)) || rawText(item, variable) !== ''
}

/** Numbers as CSL counts them: "5", "2nd", "A12", "3-4" and "1, 2", but not "Revised". */
function isNumeric(value: string): boolean {
  return value !== '' && value.split(/\s*[,&–-]\s*/).every((part) => /^[\p{L}]{0,4}\d+[\p{L}]{0,3}$/u.test(part))
}

const NUMBER_FIELDS = new Set(
  'chapter-number collection-number edition issue locator number number-of-pages number-of-volumes page part-number printing-number section supplement-number version volume'.split(
    ' ',
  ),
)

function shortenRange(first: string, last: string, format: string | undefined): string {
  const letters = first.match(/^\p{L}+/u)?.[0]
  if (letters && format && format !== 'expanded' && last.startsWith(letters)) {
    return shortenRange(first.slice(letters.length), last.slice(letters.length), format)
  }
  if (!/^\d+$/.test(first) || !/^\d+$/.test(last)) return last
  const full = last.length < first.length ? first.slice(0, first.length - last.length) + last : last
  if (!format || format === 'expanded' || full.length !== first.length) return full
  const shared = (keep: number) => {
    let same = 0
    while (same < full.length - keep && full[same] === first[same]) same += 1
    return full.slice(same)
  }
  if (format === 'minimal') return shared(1)
  if (format === 'minimal-two') return shared(2)
  if (format.startsWith('chicago')) {
    const from = Number(first)
    if (from < 100 || from % 100 === 0) return full
    if (from % 100 < 10) return shared(1)
    return shared(2)
  }
  return full
}

function numberText(style: Style, variable: string, value: string): string {
  if (!/\d/.test(value) && variable !== 'page') return value
  const dash = value.replace(/(\S)\s*(?:--|[-–])\s*(\S)/g, '$1–$2')
  if (variable !== 'page' && variable !== 'locator') return isNumeric(value) ? dash : value
  return dash.replace(/([\p{L}\d]+)–([\p{L}\d]+)/gu, (_, first: string, last: string) => {
    return `${first}–${shortenRange(first, last, style.root['page-range-format'])}`
  })
}

function fieldRich(context: Context, variable: string, form?: string): Rich {
  const { item, style, used } = context
  if (used.has(variable)) return []
  let value = ''
  if (form === 'short') value = rawText(item, `${variable}-short`)
  if (!value) value = rawText(item, variable)
  if (!value) return []
  context.watch?.push(variable)
  if (variable === 'URL' || variable === 'DOI') return [{ text: value, keepCase: true }]
  if (NUMBER_FIELDS.has(variable)) return [{ text: numberText(style, variable, value) }]
  return readField(value)
}

/* ---------- Formatting shared by every element ---------- */

/** English capitals are wrong for a title in another language, so those stay as typed. */
function isForeign(item: CslItem): boolean {
  const language = rawText(item, 'language')
  return language !== '' && !/^en\b/i.test(language)
}

function finish(context: Context, attrs: Record<string, string>, content: Rich): Rich {
  if (isBlank(content)) return []
  let rich = content
  if (attrs['strip-periods'] === 'true') rich = rich.map((run) => ({ ...run, text: run.text.replace(/\./g, '') }))
  if (attrs['text-case'] && !(attrs['text-case'] === 'title' && isForeign(context.item)))
    rich = applyCase(rich, attrs['text-case'], context.style.smallWords)
  if (attrs['font-style'] === 'italic') rich = italicise(rich)
  if (attrs['font-weight'] === 'bold') rich = rich.map((run) => ({ ...run, bold: true }))
  if (attrs['vertical-align'] === 'sup' || attrs['vertical-align'] === 'sub') {
    const position = attrs['vertical-align']
    rich = rich.map((run) => ({ ...run, position }))
  }
  if (attrs.quotes === 'true') rich = [{ text: OPEN }, ...rich, { text: CLOSE }]
  return joinAll([[{ text: attrs.prefix ?? '' }], rich, [{ text: attrs.suffix ?? '' }]])
}

/* ---------- Elements ---------- */

/** A macro or group with anything to show counts as one filled-in field for the group around it. */
const whole = (rich: Rich): Out => ({ rich, called: true, got: !isBlank(rich) })

function renderText(node: Node, context: Context): Out {
  const { attrs } = node
  if (attrs.variable) {
    const rich = fieldRich(context, attrs.variable, attrs.form)
    return { rich: finish(context, attrs, rich), called: true, got: !isBlank(rich) }
  }
  if (attrs.macro) {
    const macro = context.style.macros.get(attrs.macro)
    if (!macro) throw new Error(`The citation rules ask for "${attrs.macro}", which is missing.`)
    const { standsFor } = context
    context.standsFor = undefined
    const inner = renderAll(macro.kids, context)
    context.standsFor = standsFor
    return whole(finish(context, attrs, inner.rich))
  }
  const words = attrs.term ? term(context.style, attrs.term, attrs.form, attrs.plural === 'true') : (attrs.value ?? '')
  const rich = finish(context, attrs, [{ text: words }])
  // "n.d." takes the place of the year, so it is an answer and not just a label.
  return attrs.term === 'no date' ? whole(rich) : { rich, called: false, got: false }
}

function renderNumber(node: Node, context: Context): Out {
  const { attrs } = node
  if (context.used.has(attrs.variable)) return { rich: [], called: true, got: false }
  const value = rawText(context.item, attrs.variable)
  if (!value) return { rich: [], called: true, got: false }
  context.watch?.push(attrs.variable)
  let words = numberText(context.style, attrs.variable, value)
  if (attrs.form === 'ordinal' && isNumeric(value)) {
    words = words.replace(/^\d+$|\b\d+\b/g, (digits) => ordinal(context.style, Number(digits)))
  }
  return { rich: finish(context, attrs, [{ text: words }]), called: true, got: true }
}

function renderLabel(node: Node, context: Context): Out {
  const { attrs } = node
  const value = rawText(context.item, attrs.variable)
  if (!value) return NOTHING
  const count = attrs.variable.startsWith('number-of-') ? Number(value) > 1 : /\w\s*[,&–-]\s*\w/.test(value)
  const plural = attrs.plural === 'always' || (attrs.plural !== 'never' && count)
  const name = attrs.variable === 'locator' ? rawText(context.item, 'label') || 'page' : attrs.variable
  return {
    rich: finish(context, attrs, [{ text: term(context.style, name, attrs.form, plural) }]),
    called: false,
    got: false,
  }
}

const DATE_ORDER = ['year', 'month', 'day']

function datePart(context: Context, part: Node, date: CslDate, values: number[]): string {
  const [year, month, day] = values
  const { name, form } = part.attrs
  const { style } = context
  if (name === 'year') {
    if (year < 0) return `${-year}${term(style, 'bc')}`
    return year < 1000 ? `${year}${term(style, 'ad')}` : String(year)
  }
  if (name === 'month') {
    if (!month) return date.season ? term(style, `season-0${date.season}`) : ''
    if (form === 'numeric') return String(month)
    if (form === 'numeric-leading-zeros') return String(month).padStart(2, '0')
    return term(style, `month-${String(month).padStart(2, '0')}`, form ?? 'long')
  }
  if (!day) return ''
  if (form === 'ordinal') return ordinal(style, day)
  return form === 'numeric-leading-zeros' ? String(day).padStart(2, '0') : String(day)
}

function renderDate(node: Node, context: Context): Out {
  const { attrs } = node
  const date = asDate(context.item[attrs.variable])
  if (!hasDate(date) || context.used.has(attrs.variable)) return { rich: [], called: true, got: false }
  context.watch?.push(attrs.variable)
  const wanted = (attrs['date-parts'] ?? 'year-month-day').split('-')
  const template = attrs.form ? context.style.locale.dates.get(attrs.form) : null
  const parts = (template ? template.kids : node.kids)
    .filter((kid) => kid.name === 'date-part' && (!template || wanted.includes(kid.attrs.name)))
    .map((kid) => {
      const change = template ? node.kids.find((own) => own.attrs.name === kid.attrs.name) : undefined
      return change ? { ...kid, attrs: { ...kid.attrs, ...change.attrs } } : kid
    })
  if (!date['date-parts']?.[0]?.length) {
    // "forthcoming" stands where the year would be, and only there.
    const hasYear = parts.some((part) => part.attrs.name === 'year')
    return whole(hasYear ? finish(context, attrs, [{ text: date.literal ?? '' }]) : [])
  }
  const delimiter = attrs.delimiter ?? template?.attrs.delimiter ?? ''
  const write = (list: Node[], values: number[], open: boolean, bare = false) => {
    const pieces = list
      .map((part) => ({ part, text: datePart(context, part, date, values) }))
      .filter((piece) => piece.text !== '')
    return joinAll(
      pieces.map(({ part, text }, index) => {
        const suffix = open && index === pieces.length - 1 ? '' : part.attrs.suffix
        const prefix = bare && index === 0 ? '' : part.attrs.prefix
        return finish(context, { ...part.attrs, prefix, suffix }, [{ text }])
      }),
      delimiter,
    )
  }
  const [from, to] = date['date-parts']
  let rich: Rich
  if (!to?.length) rich = write(parts, from, true)
  else {
    // Only the parts that differ are written twice: "March 4–7, 2019".
    const level = DATE_ORDER.findIndex((_, index) => from[index] !== to[index])
    const differs = (part: Node) => level >= 0 && DATE_ORDER.indexOf(part.attrs.name) >= level
    const start = parts.findIndex(differs)
    const end = parts.length - [...parts].reverse().findIndex(differs)
    const middle = parts.slice(start, end)
    const closing = start < 0 ? [] : write(middle, to, end === parts.length, true)
    if (isBlank(closing)) rich = write(parts, from, true)
    else {
      rich = joinAll([
        write(parts.slice(0, start), from, false),
        write(middle, from, true),
        [{ text: '–' }],
        closing,
        write(parts.slice(end), from, true),
      ])
    }
  }
  return { rich: finish(context, attrs, rich), called: true, got: !isBlank(rich) }
}

function sameNames(first: CslName[], second: CslName[]): boolean {
  return first.length > 0 && JSON.stringify(first) === JSON.stringify(second)
}

function renderNames(node: Node, context: Context): Out {
  const { style, item, used, standsFor: inherited } = context
  const options: NameOptions = { ...context.names, ...(childOf(node, 'name') ?? childOf(inherited, 'name'))?.attrs }
  const etAl = childOf(node, 'et-al') ?? childOf(inherited, 'et-al')
  // A bare stand-in for the author borrows the label too; one with its own parts leaves it out on purpose.
  const labelled = node.kids.length ? node : inherited
  const label = childOf(labelled, 'label')
  const labelFirst = Boolean(label && labelled?.kids[0] === label)
  const words = {
    and: term(style, 'and'),
    ampersand: term(style, 'and', 'symbol'),
    etAl: finish(context, etAl?.attrs ?? {}, [{ text: term(style, etAl?.attrs.term ?? 'et-al') }]),
  }
  let variables = node.attrs.variable.split(/\s+/).filter((name) => !used.has(name) && asNames(item[name]).length)
  const merged =
    variables.length === 2 &&
    variables.includes('editor') &&
    variables.includes('translator') &&
    sameNames(asNames(item.editor), asNames(item.translator))
  if (merged) variables = ['editor']
  const lists = variables.map((name) => {
    context.watch?.push(name)
    if (merged) context.watch?.push('translator')
    const names = asNames(item[name])
    const written = nameList(names, options, words)
    if (!label) return written
    const role = merged ? 'editortranslator' : name
    const plural = label.attrs.plural === 'always' || (label.attrs.plural !== 'never' && names.length > 1)
    const tag = finish(context, label.attrs, [{ text: term(style, role, label.attrs.form, plural) }])
    return joinAll(labelFirst ? [tag, written] : [written, tag])
  })
  if (lists.length) {
    const delimiter = node.attrs.delimiter ?? context.names['names-delimiter'] ?? ''
    return { rich: finish(context, node.attrs, joinAll(lists, delimiter)), called: true, got: true }
  }
  for (const other of childOf(node, 'substitute')?.kids ?? []) {
    const outer = context.watch
    const printed: string[] = []
    context.watch = printed
    context.standsFor = node
    const out = renderOne(other, context)
    context.standsFor = inherited
    context.watch = outer
    if (isBlank(out.rich)) continue
    for (const name of printed) {
      used.add(name)
      outer?.push(name)
    }
    return { rich: finish(context, node.attrs, out.rich), called: true, got: true }
  }
  return { rich: [], called: true, got: false }
}

function testCondition(node: Node, context: Context): boolean {
  const { item } = context
  const results: boolean[] = []
  for (const [name, value] of Object.entries(node.attrs)) {
    if (name === 'match') continue
    for (const one of value.split(/\s+/)) {
      if (name === 'type') results.push(item.type === one)
      else if (name === 'variable') results.push(isPresent(item, one))
      else if (name === 'is-numeric') results.push(isNumeric(rawText(item, one)))
      else if (name === 'is-uncertain-date') results.push(Boolean(asDate(item[one])?.circa))
      else if (name === 'locator')
        results.push(rawText(item, 'locator') !== '' && (rawText(item, 'label') || 'page') === one)
      // One source is written at a time, so it is always the first mention.
      else if (name === 'position') results.push(context.part === 'citation' && one === 'first')
      else results.push(false)
    }
  }
  if (node.attrs.match === 'any') return results.some(Boolean)
  if (node.attrs.match === 'none') return !results.some(Boolean)
  return results.every(Boolean)
}

/** The chosen branch reads as if its contents stood in the group around it, separators included. */
function renderChoose(node: Node, context: Context, delimiter: string): Out {
  const branch = node.kids.find((kid) => kid.name === 'else' || testCondition(kid, context))
  return branch ? renderAll(branch.kids, context, delimiter) : NOTHING
}

function renderGroup(node: Node, context: Context): Out {
  const inner = renderAll(node.kids, context, node.attrs.delimiter)
  // A group that only has its fixed words left ("In", "Retrieved") says nothing.
  if (inner.called && !inner.got) return whole([])
  return whole(finish(context, node.attrs, inner.rich))
}

function renderOne(node: Node, context: Context, delimiter = ''): Out {
  switch (node.name) {
    case 'text':
      return renderText(node, context)
    case 'number':
      return renderNumber(node, context)
    case 'label':
      return renderLabel(node, context)
    case 'date':
      return renderDate(node, context)
    case 'names':
      return renderNames(node, context)
    case 'choose':
      return renderChoose(node, context, delimiter)
    case 'group':
      return renderGroup(node, context)
    default:
      throw new Error(`The citation rules use "${node.name}", which is not supported.`)
  }
}

function renderAll(nodes: Node[], context: Context, delimiter = ''): Out {
  const outs = nodes.map((node) => renderOne(node, context, delimiter))
  return {
    rich: joinAll(
      outs.map((out) => out.rich),
      delimiter,
    ),
    called: outs.some((out) => out.called),
    got: outs.some((out) => out.got),
  }
}

/** Writes one source. An empty result means the style leaves this source out of the list. */
export function writeReference(style: Style, item: CslItem, part: Part = 'bibliography'): Rich {
  const node = style.layouts[part]
  const layout = childOf(node, 'layout')
  if (!node || !layout) return []
  const context: Context = {
    style,
    item,
    part,
    names: { ...style.root, ...node.attrs },
    used: new Set(),
    watch: null,
  }
  return finish(context, layout.attrs, renderAll(layout.kids, context).rich)
}
