/** The answers of a form as a JSON or CSV file, and back. One line of a CSV is one filled copy. */
import { parseDelimited, serializeDelimited } from './csvKit'
import { chosen, isFillable, type FormFieldView } from './pdfFormField'
import { detectDelimiter } from './table'

export type FormValues = Record<string, string>

const YES = /^(true|yes|y|on|x|1|✓|✔|हाँ|हां|haan?)$/i
const NO = /^(false|no|n|off|0|-|नहीं|nahi)$/i

const given = (fields: FormFieldView[]) => fields.filter(({ type, secret }) => isFillable(type) && !secret)
const plain = (text: string) => text.normalize('NFC').trim().toLowerCase()

/** What each column is called: the words people see, or the field's own name where two say the same. */
export function columnNames(fields: FormFieldView[]): Map<string, string> {
  const times = new Map<string, number>()
  for (const { label } of fields) times.set(plain(label), (times.get(plain(label)) ?? 0) + 1)
  return new Map(fields.map(({ name, label }) => [name, times.get(plain(label)) === 1 ? label : name]))
}

export function valuesToJson(fields: FormFieldView[], values: FormValues): string {
  const out = given(fields).map(({ name, type, several }) => {
    const value = values[name] ?? ''
    return [name, type === 'checkbox' ? value === 'true' : several ? chosen(value) : value]
  })
  return JSON.stringify(Object.fromEntries(out), null, 2)
}

/** Opens in a spreadsheet, also with Hindi in it. */
export function valuesToCsv(fields: FormFieldView[], values: FormValues): string {
  const own = given(fields)
  const names = columnNames(own)
  const cells = own.map(({ name, type, several }) => {
    const value = values[name] ?? ''
    if (type === 'checkbox') return value === 'true' ? 'yes' : 'no'
    return several ? chosen(value).join('; ') : value
  })
  return `\uFEFF${serializeDelimited([own.map(({ name }) => names.get(name)!), cells], { eol: 'crlf' })}`
}

function understood(field: FormFieldView, raw: unknown): string {
  if (Array.isArray(raw)) return raw.map((item) => understood(field, item)).join('\n')
  const value = raw === null || raw === undefined ? '' : String(raw)
  if (field.type === 'text') return field.lines ? value : value.replace(/\s*[\r\n]+\s*/g, ' ')
  const word = value.trim()
  if (field.type === 'checkbox') return YES.test(word) ? 'true' : !word || NO.test(word) ? 'false' : word
  const known = (one: string) => field.options?.find((option) => plain(option) === plain(one))
  const whole = known(word)
  if (whole !== undefined || !field.several) return whole ?? word
  return word
    .split(/[;\n]/)
    .flatMap((one) => (one.trim() ? [known(one) ?? one.trim()] : []))
    .join('\n')
}

export type ReadValues = {
  rows: FormValues[]
  /** Columns that belong to no field of this form. */
  unknown: string[]
}

export class FormValuesError extends Error {
  constructor(readonly code: 'json' | 'empty' | 'unknown') {
    super(code)
    this.name = 'FormValuesError'
  }
}

/** Reads a file of answers. Empty cells of a CSV say nothing, so the field keeps what it has. */
export function readValues(text: string, fields: FormFieldView[]): ReadValues {
  const own = given(fields)
  const names = columnNames(own)
  const find = (column: string) =>
    own.find(({ name }) => name === column.trim()) ??
    own.find(({ name }) => plain(names.get(name)!) === plain(column)) ??
    own.find(({ name }) => plain(name) === plain(column))
  const clean = text.replace(/^\uFEFF/, '')
  if (!clean.trim()) throw new FormValuesError('empty')

  let records: [column: string, value: unknown][][]
  if (/^\s*[[{]/.test(clean)) {
    let data: unknown
    try {
      data = JSON.parse(clean)
    } catch {
      throw new FormValuesError('json')
    }
    const list = (Array.isArray(data) ? data : [data]) as unknown[]
    records = list.flatMap((item) =>
      item && typeof item === 'object' && !Array.isArray(item) ? [Object.entries(item)] : [],
    )
  } else {
    const [header = [], ...lines] = parseDelimited(clean, detectDelimiter(clean)).rows
    records = lines
      .filter((line) => line.some((cell) => cell.trim()))
      .map((line) => header.flatMap((column, i): [string, unknown][] => (line[i]?.trim() ? [[column, line[i]]] : [])))
    const unknown = header.filter((column) => column.trim() && !find(column))
    if (unknown.length < header.length && records.length) return { rows: records.map(toRow), unknown }
  }
  if (!records.length) throw new FormValuesError('empty')
  const columns = [...new Set(records.flatMap((record) => record.map(([column]) => column)))]
  const unknown = columns.filter((column) => !find(column))
  if (unknown.length === columns.length) throw new FormValuesError('unknown')
  return { rows: records.map(toRow), unknown }

  function toRow(record: [string, unknown][]): FormValues {
    const row: FormValues = {}
    for (const [column, value] of record) {
      const field = find(column)
      if (field) row[field.name] = understood(field, value)
    }
    return row
  }
}

/** A file name out of what somebody typed in a cell. */
export function copyName(value: string, fallback: string): string {
  const name = value
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+|[. ]+$/g, '')
  return `${[...name].slice(0, 80).join('') || fallback}.pdf`
}
