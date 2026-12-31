import { parseDelimited, serializeDelimited, toTable } from '../lib/csvKit'
import { isJsonNumber, isJsonObject, parseExactJson, stringifyExact, toExactNumber } from '../lib/exactJson'
import type { Say } from './io'

/** Names for the columns: a missing one gets its number, and a repeated one a count, so that no column is lost. */
export function columnNames(headers: string[]): string[] {
  const used = new Set<string>()
  return headers.map((header, index) => {
    const base = header.trim() || `column_${index + 1}`
    let name = base
    for (let n = 2; used.has(name); n += 1) name = `${base}_${n}`
    used.add(name)
    return name
  })
}

/** Cells stay text, as 007 and long IDs should. `types` turns the ones that are written like JSON values into them. */
export function csvToJson(text: string, delimiter: string, types: boolean, indent: number): string {
  const table = toTable(parseDelimited(text, delimiter).rows)
  const names = columnNames(table.headers)
  const read = (cell: string): unknown => {
    if (!types) return cell
    if (cell === '') return null
    if (cell === 'true' || cell === 'false') return cell === 'true'
    return isJsonNumber(cell) ? toExactNumber(cell) : cell
  }
  const rows = table.rows
    .filter((row) => row.some((cell) => cell !== ''))
    .map((row) => Object.fromEntries(names.map((name, i) => [name, read(row[i])])))
  return stringifyExact(rows, indent)
}

export function jsonToCsv(text: string, delimiter: string, L: Say): string {
  const value = parseExactJson(text)
  const list = Array.isArray(value) ? value : [value]
  // Nothing found is still an answer, as in the other direction.
  if (!list.length) return ''
  const cell = (item: unknown): string => (item == null ? '' : typeof item === 'string' ? item : stringifyExact(item))
  if (list.every(Array.isArray))
    return serializeDelimited(
      list.map((row: unknown[]) => row.map(cell)),
      { delimiter },
    )
  if (!list.every(isJsonObject))
    throw new Error(
      L(
        'CSV needs a list of objects, such as [{"name": "Asha"}], or a list of lists.',
        'CSV के लिए ऑब्जेक्ट की सूची चाहिए, जैसे [{"name": "Asha"}], या सूचियों की सूची।',
      ),
    )
  const headers = [...new Set(list.flatMap((row) => Object.keys(row)))]
  return serializeDelimited([headers, ...list.map((row) => headers.map((name) => cell(row[name])))], { delimiter })
}
