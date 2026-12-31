/** Page numbers as people write them, "1-3, 5", and as the tools use them, counted from 0. */
import { plainDigits } from './digits'
import { parsePageRange } from './pdfPages'

/** Runs that go up are joined: [0, 1, 2, 4] is "1-3, 5". The order is kept. */
export function writeRange(indices: readonly number[]): string {
  const runs: [number, number][] = []
  for (const index of indices) {
    const last = runs[runs.length - 1]
    if (last && last[1] + 1 === index) last[1] = index
    else runs.push([index, index])
  }
  return runs.map(([from, to]) => (from === to ? `${from + 1}` : `${from + 1}-${to + 1}`)).join(', ')
}

/** "5-" goes on to the last page and "-3" starts at the first. */
const closeEnds = (part: string, count: number) => {
  const plain = plainDigits(part).replace(/[–—−]/g, '-').trim()
  if (/^\d+\s*-$/.test(plain)) return `${plain}${count}`
  return /^-\s*\d+$/.test(plain) ? `1${plain}` : plain
}

const pieces = (text: string) =>
  text
    .split(/[,،、;\n]/)
    .map((part) => part.trim())
    .filter(Boolean)

/** Each page once, in the order written. Throws a message that can be shown as it is. */
export function readRange(text: string, count: number): number[] {
  return [
    ...new Set(
      parsePageRange(
        pieces(text)
          .map((part) => closeEnds(part, count))
          .join(','),
        count,
      ),
    ),
  ]
}

/** Every piece between commas is a file of its own. */
export function readParts(text: string, count: number): number[][] {
  return pieces(text).map((part) => parsePageRange(closeEnds(part, count), count))
}

export const writeParts = (parts: readonly number[][]): string => parts.map((part) => writeRange(part)).join(', ')

/** Whether a new file starts at this page. */
export const startsPart = (parts: readonly number[][], page: number): boolean => parts.some((part) => part[0] === page)

/** Puts a cut before a page, or takes it away again. A page that was left out gets a file of its own. */
export function toggleCut(parts: readonly number[][], page: number): number[][] {
  const at = parts.findIndex((part) => part.includes(page))
  const next = parts.map((part) => [...part])
  if (at < 0) {
    const place = next.findIndex((part) => part[0] > page)
    next.splice(place < 0 ? next.length : place, 0, [page])
    return next
  }
  const inside = next[at].indexOf(page)
  if (inside > 0) {
    next.splice(at, 1, next[at].slice(0, inside), next[at].slice(inside))
    return next
  }
  const before = next[at - 1]
  if (!before || before[before.length - 1] !== page - 1) return next
  next.splice(at - 1, 2, [...before, ...next[at]])
  return next
}

/** Pieces of so many pages each. The last one can be shorter. */
export function chunk<T>(pages: readonly T[], size: number): T[][] {
  const step = Math.max(1, Math.floor(size) || 1)
  const out: T[][] = []
  for (let i = 0; i < pages.length; i += step) out.push(pages.slice(i, i + step))
  return out
}
