import {
  CORE_SCHEMA,
  DUMP_SCHEMA,
  NOT_RESOLVED,
  dump as yamlDump,
  floatCoreTag,
  intCoreTag,
  load as yamlLoad,
  mapTag,
  type ScalarTagDefinition,
} from 'js-yaml'
import { TomlDate, parse as tomlParse, stringify as tomlStringify } from 'smol-toml'
import {
  ExactNumber,
  isJsonObject,
  isNumberValue,
  parseExactJson,
  respaceJson,
  stringifyExact,
  toExactNumber,
} from './exactJson'
import { markTomlNumbers } from './tomlNumbers'

export type ConfigFormat = 'json' | 'yaml' | 'toml'

export const CONFIG_FORMATS: { value: ConfigFormat; label: string; ext: string }[] = [
  { value: 'json', label: 'JSON', ext: 'json' },
  { value: 'yaml', label: 'YAML', ext: 'yaml' },
  { value: 'toml', label: 'TOML', ext: 'toml' },
]

export function detectFormat(input: string, filename?: string): ConfigFormat {
  const name = filename?.toLowerCase() ?? ''
  if (name.endsWith('.json')) return 'json'
  if (name.endsWith('.yaml') || name.endsWith('.yml')) return 'yaml'
  if (name.endsWith('.toml')) return 'toml'

  const trimmed = input.trim()
  // A `[table]` header occupies its own line, which a JSON array never does —
  // check it before the leading-bracket heuristic or every TOML file with a
  // table at the top reads as JSON.
  if (/^\s*\[{1,2}[^\][]+\]{1,2}\s*$/m.test(trimmed)) return 'toml'
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return 'json'
  if (/^\s*[\w.-]+\s*=\s*/m.test(trimmed)) return 'toml'
  return 'yaml'
}

/** A reason a document cannot be converted, in both languages. */
export class ConfigError extends Error {
  readonly hi: string
  constructor(en: string, hi: string) {
    super(en)
    this.hi = hi
  }
}

/* ---------------------------------------------------------------- numbers */

type YamlNumber = number | ExactNumber

/** A plain YAML decimal (+1, 007, 1., .5) in JSON spelling, or null for hex, octal, .inf and .nan. */
function yamlToJsonNumber(source: string): string | null {
  const match = /^([-+]?)(\d*)(?:\.(\d*))?([eE][-+]?\d+)?$/.exec(source)
  if (!match || (!match[2] && !match[3])) return null
  const fraction = source.includes('.') ? `.${match[3] || '0'}` : ''
  return `${match[1] === '-' ? '-' : ''}${match[2].replace(/^0+(?=\d)/, '') || '0'}${fraction}${match[4] ?? ''}`
}

/** YAML 1.1 readers only see a float when it has a dot and a signed exponent. */
function numberToYaml(source: string): string {
  const match = /^([^eE]+)[eE]([-+]?)(\d+)$/.exec(source)
  if (!match) return source
  return `${match[1].includes('.') ? match[1] : `${match[1]}.0`}e${match[2] || '+'}${match[3]}`
}

/** The library's number tag, taught to keep written digits that JavaScript would change. */
function exactTag(tag: ScalarTagDefinition<number>, whole: boolean): ScalarTagDefinition<YamlNumber> {
  return {
    ...tag,
    resolve: (source, isExplicit, tagName) => {
      const json = /^[-+]?\d+$/.test(source) === whole ? yamlToJsonNumber(source) : null
      if (json !== null) return toExactNumber(json)
      const value = tag.resolve(source, isExplicit, tagName)
      if (value === NOT_RESOLVED || !whole || Number.isSafeInteger(value)) return value
      // Only hex, octal and binary get here. BigInt reads those prefixes, but not a sign.
      const digits = BigInt(source.replace(/^[-+]/, '')).toString()
      return toExactNumber(source.startsWith('-') ? `-${digits}` : digits)
    },
    identify: (data: unknown) =>
      data instanceof ExactNumber ? /^-?\d+$/.test(data.source) === whole : tag.identify(data),
    represent: (data: YamlNumber) => (data instanceof ExactNumber ? numberToYaml(data.source) : tag.represent(data)),
  }
}

const EXACT_TAGS = [exactTag(intCoreTag, true), exactTag(floatCoreTag, false)]

const keyText = (key: unknown) => (key instanceof ExactNumber ? key.source : key)

/** The library's mapping, which would otherwise turn away a key like 1.10 as an object. */
const exactMapTag: typeof mapTag = {
  ...mapTag,
  addPair: (map, key, value) => mapTag.addPair(map, keyText(key), value),
  has: (map, key) => mapTag.has(map, keyText(key)),
  get: (map, key) => mapTag.get(map, keyText(key)),
}

const LOAD_SCHEMA = CORE_SCHEMA.withTags(EXACT_TAGS, exactMapTag)

/** Keeps the dumper's wider idea of which strings need quotes, and adds 1e400 and the like. */
const EXACT_DUMP_SCHEMA = DUMP_SCHEMA.withTags(
  DUMP_SCHEMA.tags.flatMap((tag) => {
    const exact = EXACT_TAGS.find((item) => item.tagName === tag.tagName)
    if (!exact || tag.nodeKind !== 'scalar') return []
    return {
      ...exact,
      // The dumper quotes text by these two, so 12:30 and 1_000 stay text for older readers.
      implicitFirstChars: tag.implicitFirstChars,
      checkPattern: (source: string) => tag.checkPattern(source) || exact.checkPattern(source),
      resolve: (source: string, isExplicit: boolean, tagName: string) => {
        const value = tag.resolve(source, isExplicit, tagName)
        return value === NOT_RESOLVED ? exact.resolve(source, isExplicit, tagName) : value
      },
    }
  }),
)

/** The TOML printer writes dates through toISOString, which lets a number print as it was written. */
class TomlNumber extends Date {
  private readonly source: string
  constructor(source: string) {
    super(0)
    this.source = source
  }
  override toISOString(): string {
    return this.source
  }
}

const TOML_MAX = 9223372036854775807n

function numberToToml(value: number | bigint | ExactNumber, path: string): number | TomlNumber {
  if (typeof value === 'number' && Number.isSafeInteger(value)) return value
  const source = String(value)
  if (/^-?\d+$/.test(source)) {
    const whole = BigInt(source)
    if (whole > TOML_MAX || whole < -TOML_MAX - 1n) {
      throw new ConfigError(
        `“${path}” is too big for a TOML whole number, which stops at ${TOML_MAX}. Put quotes around its value to keep every digit.`,
        `“${path}” TOML की पूर्ण संख्या के लिए बहुत बड़ा है, जिसकी सीमा ${TOML_MAX} है। हर अंक बचाने के लिए उसके मान को quotes में रखें।`,
      )
    }
    return new TomlNumber(source)
  }
  return typeof value === 'number' ? value : new TomlNumber(source)
}

/** Copies a document, passing every number, big integer and string through `change`. */
function mapScalars(value: unknown, change: (node: unknown, path: string) => unknown, path = ''): unknown {
  if (Array.isArray(value)) return value.map((item, i) => mapScalars(item, change, `${path}[${i}]`))
  if (isJsonObject(value) && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, mapScalars(item, change, path ? `${path}.${key}` : key)]),
    )
  }
  return change(value, path)
}

function parseToml(input: string): unknown {
  const options = { integersAsBigInt: 'asNeeded' } as const
  // The first pass is for the error messages, which quote the text as it was typed.
  tomlParse(input, options)
  const marked = markTomlNumbers(input)
  return mapScalars(tomlParse(marked.text, options), (node) => {
    if (typeof node === 'bigint') return toExactNumber(String(node))
    return typeof node === 'string' ? (marked.restore(node) ?? node) : node
  })
}

/** JSON has no infinity or NaN, and printing them as null would lose the value without a word. */
function assertJsonEncodable(value: unknown): void {
  mapScalars(value, (node, path) => {
    if (typeof node === 'number' && !Number.isFinite(node)) {
      throw new ConfigError(
        `JSON has no infinity or NaN. Remove or change “${path || 'the root'}”.`,
        `JSON में infinity या NaN नहीं होता। “${path || 'root'}” को हटाएँ या बदलें।`,
      )
    }
    return node
  })
}

export function parseConfig(input: string, format: ConfigFormat): unknown {
  if (!input.trim()) return null
  if (format === 'json') return parseExactJson(input)
  if (format === 'yaml') return yamlLoad(input, { schema: LOAD_SCHEMA })
  return parseToml(input)
}

/**
 * TOML has no top-level scalars or arrays and cannot express a null, so a
 * document that would silently lose data is rejected with a clear reason
 * rather than emitted in a broken form.
 */
function assertTomlEncodable(value: unknown): void {
  if (!isJsonObject(value)) {
    throw new Error('TOML needs a table at the top level — an object with named keys.')
  }
  const walk = (node: unknown, path: string): void => {
    if (node === null) throw new Error(`TOML has no null. Remove or change “${path || 'the root'}”.`)
    if (Array.isArray(node)) {
      node.forEach((item, i) => walk(item, `${path}[${i}]`))
      return
    }
    if (typeof node === 'object') {
      for (const [key, item] of Object.entries(node as Record<string, unknown>)) {
        walk(item, path ? `${path}.${key}` : key)
      }
    }
  }
  walk(value, '')
}

export function formatConfig(value: unknown, format: ConfigFormat, indent = 2): string {
  if (value == null && format !== 'json') return ''
  if (format === 'json') {
    assertJsonEncodable(value)
    return stringifyExact(value, indent)
  }
  if (format === 'yaml') {
    let lineWidth = 100
    const plain = mapScalars(value, (node) => {
      // The printer would fold a number longer than the line into a text block.
      if (node instanceof ExactNumber && node.source.length > 80) lineWidth = -1
      // YAML has no time of day, so 07:32:00 goes out as text.
      return node instanceof TomlDate && node.isTime() ? node.toISOString() : node
    })
    return yamlDump(plain, { indent, lineWidth, noRefs: true, sortKeys: false, schema: EXACT_DUMP_SCHEMA })
  }
  assertTomlEncodable(value)
  return tomlStringify(mapScalars(value, (node, path) => (isNumberValue(node) ? numberToToml(node, path) : node)))
}

export type ConvertResult = { output: string; error: string | null; errorHi?: string }

export function convertConfig(input: string, from: ConfigFormat, to: ConfigFormat, indent = 2): ConvertResult {
  try {
    // Same format in and out is only a tidy-up, so the text itself is re-spaced.
    if (from === 'json' && to === 'json' && input.trim()) {
      return { output: respaceJson(input, ' '.repeat(indent)), error: null }
    }
    const value = parseConfig(input, from)
    return { output: formatConfig(value, to, indent), error: null }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not convert that document.'
    return { output: '', error: message, ...(err instanceof ConfigError ? { errorHi: err.hi } : {}) }
  }
}
