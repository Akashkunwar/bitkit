/**
 * How a table fits on a page: which way round the page stands, how wide each
 * column is, how small the letters get, and which columns go on to another page.
 *
 * Widths are in any one unit, at the normal letter size.
 */
import type { DocBlock, TableBlock } from './docBlocks'

export type ColumnNeed = {
  /** The longest cell on one line. */
  natural: number
  /** Enough to read it well, over several lines if it is long. */
  comfort: number
}

/** Letters never get smaller than this share of the normal size: 9 points become 5. */
export const SMALLEST = 0.56
/** Past this, a long text goes onto a second line before its column gets wider. */
const COMFORT = 0.24

/** `measure` gives the width of one line. `page` is the width of a standing page without its margins. */
export function columnNeeds(
  table: TableBlock,
  measure: (text: string) => number,
  page: number,
  pad: number,
): ColumnNeed[] {
  const count = Math.max(0, ...table.rows.map((row) => row.length))
  const longest = new Array<number>(count).fill(0)
  const words = new Array<number>(count).fill(0)
  const letter = measure('m') || 1
  table.rows.forEach((row, r) => {
    const bold = table.header && r === 0 ? 1.08 : 1
    row.forEach((cell, c) => {
      // Short words that cannot beat the longest one yet are not worth measuring.
      if (cell.length * letter * 1.6 > longest[c]) {
        for (const line of cell.split('\n')) longest[c] = Math.max(longest[c], measure(line) * bold)
      }
      for (const word of cell.split(/\s+/)) {
        if (word.length * letter * 1.6 > words[c]) words[c] = Math.max(words[c], measure(word) * bold)
      }
    })
  })
  return longest.map((width, c) => {
    const natural = width + pad * 2
    return { natural, comfort: Math.min(natural, Math.max(page * COMFORT, Math.min(words[c] + pad * 2, page * 0.4))) }
  })
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
const comfortOf = (needs: ColumnNeed[]) => sum(needs.map((need) => need.comfort))

/** Column widths that fill the page, and the letter size as a share of the normal one. */
export function fitColumns(needs: ColumnNeed[], width: number): { widths: number[]; scale: number } {
  if (!needs.length) return { widths: [], scale: 1 }
  const natural = needs.map((need) => need.natural)
  const spare = width - sum(natural)
  // What is left over is shared out, so that the table is as wide as the text around it.
  if (spare >= 0) return { widths: natural.map((one) => one + spare / needs.length), scale: 1 }
  const comfort = needs.map((need) => need.comfort)
  const room = width - sum(comfort)
  if (room >= 0) {
    const wishes = needs.map((need) => need.natural - need.comfort)
    const total = sum(wishes) || 1
    return { widths: comfort.map((one, c) => one + (wishes[c] / total) * room), scale: 1 }
  }
  const scale = Math.max(SMALLEST, width / sum(comfort))
  return { widths: comfort.map((one) => (one / sum(comfort)) * width), scale }
}

/**
 * Columns in groups that each fit on a page at full size. The first column names
 * the rows, so it comes again in every group, unless it is a wide one.
 */
export function splitColumns(needs: ColumnNeed[], width: number): number[][] {
  const again = needs.length > 2 && needs[0].comfort < width * 0.35
  const groups: number[][] = []
  let used = Infinity
  needs.forEach(({ comfort }, c) => {
    if (used + comfort > width) {
      const start = again && c > 0 ? [0] : []
      groups.push(start)
      used = start.length ? needs[0].comfort : 0
    }
    groups[groups.length - 1].push(c)
    used += comfort
  })
  return groups
}

export function pickColumns(table: TableBlock, columns: number[]): TableBlock {
  return {
    ...table,
    rows: table.rows.map((row) => columns.map((c) => row[c] ?? '')),
    ...(table.rich ? { rich: table.rich.map((row) => columns.map((c) => row[c] ?? [])) } : {}),
    ...(table.right ? { right: columns.map((c) => table.right?.[c] ?? false) } : {}),
  }
}

export type TableFit = { widths: number[]; scale: number }
export type PageDirection = 'auto' | 'portrait' | 'landscape'
export type WideTables = 'fit' | 'split'

/** What stands between two page breaks. */
export type Section = {
  landscape: boolean
  blocks: Exclude<DocBlock, { kind: 'break' }>[]
  fits: Map<TableBlock, TableFit>
}

/** Decides on every page and table of a document. `standing` and `lying` are the widths between the margins. */
export function planSections(
  blocks: DocBlock[],
  options: {
    standing: number
    lying: number
    pad: number
    measure: (text: string) => number
    direction?: PageDirection
    wide?: WideTables
  },
): Section[] {
  const { standing, lying, pad, measure, direction = 'portrait', wide = 'fit' } = options
  const parts: Section['blocks'][] = [[]]
  for (const block of blocks) {
    if (block.kind === 'break') parts.push([])
    else parts[parts.length - 1].push(block)
  }
  return parts.flatMap((part): Section[] => {
    const needs = new Map<TableBlock, ColumnNeed[]>()
    let words = 0
    let cells = 0
    for (const block of part) {
      if (block.kind === 'table') {
        needs.set(block, columnNeeds(block, measure, standing, pad))
        cells += block.rows.length * 2
      } else if ('runs' in block) words += block.runs.reduce((total, run) => total + run.text.length, 0) / 60
    }
    // Turned for a table that is the point of the page, not for one inside a letter.
    const crowded = [...needs.values()].some((need) => comfortOf(need) > standing * 1.02)
    const landscape = direction === 'landscape' || (direction === 'auto' && crowded && cells > words)
    const width = landscape ? lying : standing
    const sections: Section[] = [{ landscape, blocks: [], fits: new Map() }]
    for (const block of part) {
      const last = sections[sections.length - 1]
      if (block.kind !== 'table') {
        last.blocks.push(block)
        continue
      }
      const need = needs.get(block)!
      const comfort = comfortOf(need)
      // So many columns that nobody could read them on one page go on to the next ones in any case.
      const split = comfort > width && (wide === 'split' || comfort * SMALLEST > width * 1.3)
      const share = wide === 'split' ? width : width / SMALLEST
      const groups = split ? splitColumns(need, share) : [need.map((_, c) => c)]
      groups.forEach((columns, g) => {
        const table = groups.length > 1 ? pickColumns(block, columns) : block
        if (g) sections.push({ landscape, blocks: [], fits: new Map() })
        const section = sections[sections.length - 1]
        section.blocks.push(table)
        section.fits.set(
          table,
          fitColumns(
            columns.map((c) => need[c]),
            width,
          ),
        )
      })
    }
    return sections
  })
}
