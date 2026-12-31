/**
 * A small, format-neutral document model.
 *
 * Word files, spreadsheets, HTML, and Markdown all get parsed into these
 * blocks, and every exporter (PDF, DOCX, HTML, Markdown, plain text) works
 * from them. That way "Word to PDF" and "PDF to Word" share one spine instead
 * of each growing its own half-converter.
 *
 * Runs carry only bold, italic, mono and a link. Colour, size, and floats are deliberately
 * dropped: pretending to preserve a full Word layout would be a lie, and the
 * honest promise is "the text, its structure, its emphasis and its pictures".
 */

/** A line break in `text` stays a line break. */
export type Run = { text: string; bold?: boolean; italic?: boolean; mono?: boolean; href?: string }

export type DocBlock =
  | { kind: 'h'; level: 1 | 2 | 3 | 4; runs: Run[] }
  | { kind: 'p'; runs: Run[] }
  | { kind: 'li'; runs: Run[]; depth: number; marker: string }
  | { kind: 'pre'; text: string }
  | {
      kind: 'table'
      /** The words of every cell. Enough for a plain table. */
      rows: string[][]
      header: boolean
      /** The same cells with their bold words and links, where the source has any. */
      rich?: Run[][][]
      /** Columns that stand to the right, as numbers do in a spreadsheet. */
      right?: boolean[]
    }
  /** `src` is a data: address. The size is in CSS pixels, 96 to the inch. */
  | { kind: 'image'; src: string; alt: string; width: number; height: number }
  | { kind: 'break' }

export type TableBlock = Extract<DocBlock, { kind: 'table' }>
export type ImageBlock = Extract<DocBlock, { kind: 'image' }>

export function run(text: string, style: Omit<Run, 'text'> = {}): Run {
  return { text, ...style }
}

export function runsOf(text: string): Run[] {
  return text ? [{ text }] : []
}

export function plain(runs: Run[]): string {
  return runs.map((r) => r.text).join('')
}

/** A link worth keeping, or nothing: a document can also hold script addresses and paths on somebody's disk. */
export function safeHref(address: string | null | undefined): string | undefined {
  const link = address?.trim()
  return link && /^(?:https?:\/\/|mailto:|tel:)\S+$/i.test(link) ? link : undefined
}

/** One cell of a table, with its bold words and links if it has any. */
export function cellRuns(table: TableBlock, row: number, column: number): Run[] {
  return table.rich?.[row]?.[column] ?? runsOf(table.rows[row]?.[column] ?? '')
}

export function blockText(block: DocBlock): string {
  if (block.kind === 'pre') return block.text
  if (block.kind === 'image') return ''
  if (block.kind === 'table') return block.rows.map((row) => row.join('\t')).join('\n')
  if (block.kind === 'break') return ''
  return plain(block.runs)
}

/** Word count across every block, used for the "what did I get" summary. */
export function countWords(blocks: DocBlock[]): number {
  return blocks.reduce((n, block) => {
    const words = blockText(block).trim().split(/\s+/).filter(Boolean)
    return n + words.length
  }, 0)
}

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

function runsToHtml(runs: Run[]): string {
  return runs
    .map((r) => {
      let html = escapeHtml(r.text).replaceAll('\n', '<br />')
      if (r.mono) html = `<code>${html}</code>`
      if (r.italic) html = `<em>${html}</em>`
      if (r.bold) html = `<strong>${html}</strong>`
      const href = safeHref(r.href)
      if (href) html = `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${html}</a>`
      return html
    })
    .join('')
}

/** What an item of a numbered list needs to say so that its number is the one in the document. */
function markOf(marker: string, expected: number): string {
  if (/^\d{1,9}\.$/.test(marker)) return parseInt(marker) === expected ? '' : ` value="${parseInt(marker)}"`
  return /^[\p{L}\p{N}\p{M}.()\- ]+$/u.test(marker) ? ` style="list-style-type: '${marker} '"` : ''
}

export function blocksToHtml(blocks: DocBlock[]): string {
  const out: string[] = []
  // One entry per open list level, so nesting and ordered/unordered both survive.
  const stack: ('ul' | 'ol')[] = []
  /** The number a browser would give the next item of each open list. */
  const next: number[] = []

  const closeLists = (target: number) => {
    while (stack.length > target) {
      out.push(`</${stack.pop()}>`)
      next.pop()
      // Closing a nested list also closes the item that contained it.
      if (stack.length) out.push('</li>')
    }
  }

  for (const block of blocks) {
    if (block.kind === 'li') {
      const want = block.depth + 1
      const tag = block.marker === '\u2022' ? 'ul' : 'ol'
      // Bullets right after numbers are a list of their own.
      closeLists(stack[want - 1] && stack[want - 1] !== tag ? want - 1 : want)
      while (stack.length < want) {
        // A deeper level belongs *inside* the item above it, so reopen that item.
        if (stack.length && out[out.length - 1] === '</li>') out.pop()
        out.push(`<${tag}>`)
        stack.push(tag)
        next.push(1)
      }
      const mark = tag === 'ol' ? markOf(block.marker, next[want - 1]) : ''
      next[want - 1] = (/^\d+\.$/.test(block.marker) ? parseInt(block.marker) : next[want - 1]) + 1
      out.push(`<li${mark}>${runsToHtml(block.runs)}`)
      out.push('</li>')
      continue
    }

    closeLists(0)
    if (block.kind === 'h') out.push(`<h${block.level}>${runsToHtml(block.runs)}</h${block.level}>`)
    else if (block.kind === 'p') out.push(`<p>${runsToHtml(block.runs)}</p>`)
    else if (block.kind === 'pre') out.push(`<pre><code>${escapeHtml(block.text)}</code></pre>`)
    else if (block.kind === 'break') out.push('<hr />')
    else if (block.kind === 'image') {
      if (!block.src.startsWith('data:image/')) continue
      const size = `width="${Math.round(block.width)}" height="${Math.round(block.height)}"`
      out.push(`<p><img src="${escapeHtml(block.src)}" alt="${escapeHtml(block.alt)}" ${size} /></p>`)
    } else {
      const rows = block.rows
        .map((row, i) => {
          const tag = block.header && i === 0 ? 'th' : 'td'
          const cells = row.map((_, c) => {
            const side = block.right?.[c] ? ' align="right"' : ''
            return `<${tag}${side}>${runsToHtml(cellRuns(block, i, c))}</${tag}>`
          })
          return `<tr>${cells.join('')}</tr>`
        })
        .join('')
      out.push(`<table>${rows}</table>`)
    }
  }
  closeLists(0)
  return out.join('')
}

function runsToMarkdown(runs: Run[]): string {
  return runs
    .map((r) => {
      // Two spaces before the end of a line keep the break.
      const text = r.text.replace(/([*_`])/g, '\\$1').replace(/ *\n/g, '  \n')
      if (!text.trim()) return text
      // Stars only count when they touch a word, so the spaces go outside them.
      const [, before, core, after] = /^(\s*)([^]*?)(\s*)$/.exec(text)!
      let marked = core
      if (r.mono) marked = `\`${r.text.trim()}\``
      else if (r.bold && r.italic) marked = `***${core}***`
      else if (r.bold) marked = `**${core}**`
      else if (r.italic) marked = `_${core}_`
      const href = safeHref(r.href)
      if (href) marked = `[${marked}](${href.replaceAll('(', '%28').replaceAll(')', '%29')})`
      return before + marked + after
    })
    .join('')
}

/**
 * `pictureName` says under which file name a picture is saved beside the
 * Markdown. Without it only the description of a picture is written.
 */
export function blocksToMarkdown(blocks: DocBlock[], pictureName?: (image: ImageBlock) => string): string {
  const out: string[] = []
  for (const block of blocks) {
    if (block.kind === 'h') out.push(`${'#'.repeat(block.level)} ${runsToMarkdown(block.runs)}`)
    else if (block.kind === 'p') out.push(runsToMarkdown(block.runs))
    else if (block.kind === 'li')
      out.push(`${'  '.repeat(block.depth)}${block.marker === '•' ? '-' : block.marker} ${runsToMarkdown(block.runs)}`)
    else if (block.kind === 'pre') out.push(`\`\`\`\n${block.text}\n\`\`\``)
    else if (block.kind === 'break') out.push('---')
    else if (block.kind === 'image') {
      const alt = block.alt.replace(/[[\]\s]+/g, ' ').trim()
      if (pictureName) out.push(`![${alt}](${encodeURI(pictureName(block))})`)
      else if (alt) out.push(`[${alt}]`)
    } else {
      const escape = (cell: string) => cell.replaceAll('|', '\\|').replace(/\s+/g, ' ').trim()
      const [head, ...rest] = block.rich ? block.rich.map((row) => row.map(runsToMarkdown)) : block.rows
      if (!head) continue
      // The whole table is one block: a blank line between rows would end it.
      out.push(
        [
          `| ${head.map(escape).join(' | ')} |`,
          `| ${head.map(() => '---').join(' | ')} |`,
          ...rest.map((row) => `| ${row.map(escape).join(' | ')} |`),
        ].join('\n'),
      )
    }
  }
  return (
    out
      .join('\n\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim() + '\n'
  )
}

export function blocksToText(blocks: DocBlock[]): string {
  const out: string[] = []
  for (const block of blocks) {
    if (block.kind === 'li') out.push(`${'  '.repeat(block.depth)}${block.marker} ${plain(block.runs)}`)
    else if (block.kind === 'break') out.push('—'.repeat(20))
    else if (block.kind === 'image') {
      if (block.alt.trim()) out.push(`[${block.alt.trim()}]`)
    } else out.push(blockText(block))
  }
  return (
    out
      .join('\n\n')
      .replace(/\n{4,}/g, '\n\n\n')
      .trim() + '\n'
  )
}

/** First heading, else first non-empty paragraph — used to name the output file. */
export function documentTitle(blocks: DocBlock[], fallback = 'document'): string {
  const heading = blocks.find((b) => b.kind === 'h')
  if (heading) {
    const text = plain((heading as Extract<DocBlock, { kind: 'h' }>).runs).trim()
    if (text) return text.slice(0, 80)
  }
  const para = blocks.find((b) => b.kind === 'p' && plain(b.runs).trim().length > 3)
  if (para)
    return plain((para as Extract<DocBlock, { kind: 'p' }>).runs)
      .trim()
      .slice(0, 60)
  return fallback
}
