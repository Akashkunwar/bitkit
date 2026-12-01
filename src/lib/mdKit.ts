/**
 * Markdown formatting and link checks.
 *
 * The formatter works on blocks found by a small line scanner rather than a
 * full CommonMark parser. Code (fenced and indented), front matter and raw
 * HTML pass through byte for byte; everything else is normalised.
 */

export type BlockType = 'code' | 'front' | 'html' | 'heading' | 'hr' | 'list' | 'table' | 'quote' | 'para'

export type Block = {
  type: BlockType
  lines: string[]
  /** 0-based index of the first source line. */
  start: number
  level?: number
  text?: string
}

const FENCE_OPEN = /^( {0,3})(`{3,}|~{3,})(.*)$/
const ATX = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/
const ATX_TIGHT = /^ {0,3}(#{1,6})(\p{L}.*)$/u
const HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/
const LIST = /^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]+|$)(.*)$/
const QUOTE = /^ {0,3}>/
const HTML = /^ {0,3}<(?:[a-zA-Z][\w-]*(?:[\s/>]|$)|\/[a-zA-Z]|!--)/
const SETEXT1 = /^ {0,3}=+[ \t]*$/
const SETEXT2 = /^ {0,3}-+[ \t]*$/
const TABLE_DELIM = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/

const isBlank = (line: string) => !line.trim()

function indentOf(line: string): number {
  let width = 0
  for (const ch of line) {
    if (ch === ' ') width += 1
    else if (ch === '\t') width += 4 - (width % 4)
    else break
  }
  return width
}

function fenceOpen(line: string): { char: string; len: number } | null {
  const m = FENCE_OPEN.exec(line)
  if (!m) return null
  if (m[2][0] === '`' && m[3].includes('`')) return null
  return { char: m[2][0], len: m[2].length }
}

function fenceCloses(line: string, fence: { char: string; len: number }): boolean {
  const m = /^[ \t]*(`{3,}|~{3,})[ \t]*$/.exec(line)
  return Boolean(m && m[1][0] === fence.char && m[1].length >= fence.len)
}

function isListItem(line: string): boolean {
  return LIST.test(line) && !HR.test(line)
}

function startsBlock(line: string): boolean {
  return Boolean(fenceOpen(line) || ATX.test(line) || HR.test(line) || QUOTE.test(line) || HTML.test(line))
}

export function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const n = lines.length
  const blocks: Block[] = []
  let i = 0

  if (lines[0] === '---') {
    for (let j = 1; j < Math.min(n, 400); j += 1) {
      if (lines[j] === '---' || lines[j] === '...') {
        blocks.push({ type: 'front', lines: lines.slice(0, j + 1), start: 0 })
        i = j + 1
        break
      }
    }
  }

  while (i < n) {
    const line = lines[i]
    if (isBlank(line)) {
      i += 1
      continue
    }
    const start = i

    const fence = fenceOpen(line)
    if (fence) {
      let j = i + 1
      while (j < n && !fenceCloses(lines[j], fence)) j += 1
      const end = Math.min(n, j + 1)
      blocks.push({ type: 'code', lines: lines.slice(i, end), start })
      i = end
      continue
    }

    if (indentOf(line) >= 4) {
      let j = i
      let last = i
      while (j < n && (isBlank(lines[j]) || indentOf(lines[j]) >= 4)) {
        if (!isBlank(lines[j])) last = j
        j += 1
      }
      blocks.push({ type: 'code', lines: lines.slice(i, last + 1), start })
      i = last + 1
      continue
    }

    const atx = ATX.exec(line) ?? ATX_TIGHT.exec(line)
    if (atx) {
      const text = (atx[2] ?? '').replace(/(?:^|[ \t]+)#+[ \t]*$/, '').trim()
      blocks.push({ type: 'heading', lines: [line], start, level: atx[1].length, text })
      i += 1
      continue
    }

    if (HR.test(line)) {
      blocks.push({ type: 'hr', lines: [line], start })
      i += 1
      continue
    }

    if (isListItem(line)) {
      let j = i + 1
      let prevBlank = false
      while (j < n) {
        const next = lines[j]
        if (isBlank(next)) {
          let k = j
          while (k < n && isBlank(lines[k])) k += 1
          if (k < n && (isListItem(lines[k]) || indentOf(lines[k]) >= 2)) {
            j = k
            prevBlank = true
            continue
          }
          break
        }
        if (HR.test(next) && indentOf(next) < 2) break
        if (isListItem(next) || indentOf(next) >= 1) {
          j += 1
          prevBlank = false
          continue
        }
        // Lazy continuation of the item's paragraph.
        if (!prevBlank && !startsBlock(next)) {
          j += 1
          continue
        }
        break
      }
      blocks.push({ type: 'list', lines: lines.slice(i, j), start })
      i = j
      continue
    }

    if (line.includes('|') && i + 1 < n && TABLE_DELIM.test(lines[i + 1]) && lines[i + 1].includes('-')) {
      let j = i + 2
      while (j < n && !isBlank(lines[j]) && !startsBlock(lines[j])) j += 1
      blocks.push({ type: 'table', lines: lines.slice(i, j), start })
      i = j
      continue
    }

    if (QUOTE.test(line)) {
      let j = i + 1
      while (j < n && !isBlank(lines[j])) j += 1
      blocks.push({ type: 'quote', lines: lines.slice(i, j), start })
      i = j
      continue
    }

    if (HTML.test(line)) {
      let j = i + 1
      while (j < n && !isBlank(lines[j])) j += 1
      blocks.push({ type: 'html', lines: lines.slice(i, j), start })
      i = j
      continue
    }

    // Paragraph, which may turn out to be a setext heading.
    let j = i + 1
    let setext = 0
    while (j < n && !isBlank(lines[j])) {
      if (SETEXT1.test(lines[j])) {
        setext = 1
        break
      }
      if (SETEXT2.test(lines[j])) {
        setext = 2
        break
      }
      if (startsBlock(lines[j]) || (isListItem(lines[j]) && /^[ \t]*(?:[-*+]|1[.)])[ \t]+\S/.test(lines[j]))) break
      j += 1
    }
    const body = lines.slice(i, j)
    if (setext) {
      blocks.push({
        type: 'heading',
        lines: lines.slice(i, j + 1),
        start,
        level: setext,
        text: body.map((l) => l.trim()).join(' '),
      })
      i = j + 1
    } else {
      blocks.push({ type: 'para', lines: body, start })
      i = j
    }
  }
  return blocks
}

// --- formatting ---

/** Two trailing spaces are a hard break; keep it as a backslash so trimming cannot lose it. */
function endLine(line: string, more: boolean): string {
  if (more && /\S {2,}$/.test(line)) return `${line.trimEnd()}\\`
  return line.trimEnd()
}

function shift(line: string, delta: number): string {
  if (delta > 0) return ' '.repeat(delta) + line
  if (delta < 0) {
    const lead = line.length - line.trimStart().length
    const drop = Math.min(-delta, lead)
    return line.slice(drop)
  }
  return line
}

type Level = { markerSrc: number; contentSrc: number; outContent: number; ordered: boolean; n: number }

function formatList(lines: string[]): string[] {
  const out: string[] = []
  const stack: Level[] = []
  let fence: { char: string; len: number; delta: number } | null = null
  let blank = false
  lines.forEach((line, idx) => {
    if (fence) {
      out.push(shift(line, fence.delta))
      if (fenceCloses(line, fence)) fence = null
      return
    }
    if (isBlank(line)) {
      if (!blank && out.length) out.push('')
      blank = true
      return
    }
    blank = false
    const next = lines[idx + 1]
    const more = next != null && !isBlank(next) && !isListItem(next)
    const m = isListItem(line) ? LIST.exec(line) : null
    if (m) {
      const ind = indentOf(m[1])
      const marker = m[2]
      const space = indentOf(m[3])
      const contentSrc = ind + marker.length + (space === 0 || space >= 5 ? 1 : space)
      const ordered = /\d/.test(marker)
      while (stack.length && ind < stack[stack.length - 1].markerSrc) stack.pop()
      const top = stack[stack.length - 1]
      let level: Level
      if (top && ind < top.contentSrc) {
        // Sibling of the current item.
        const n = top.ordered === ordered ? top.n + 1 : ordered ? Number.parseInt(marker, 10) : 0
        const parent = stack[stack.length - 2]
        const outIndent = parent ? parent.outContent : 0
        const outMarker = ordered ? `${n}${marker.slice(-1)}` : '-'
        level = { markerSrc: ind, contentSrc, outContent: outIndent + outMarker.length + 1, ordered, n }
        stack[stack.length - 1] = level
        out.push(endLine(`${' '.repeat(outIndent)}${outMarker}${m[4] ? ` ${m[4]}` : ''}`, more))
      } else {
        const outIndent = top ? top.outContent : 0
        const n = ordered ? Number.parseInt(marker, 10) : 0
        const outMarker = ordered ? `${n}${marker.slice(-1)}` : '-'
        level = { markerSrc: ind, contentSrc, outContent: outIndent + outMarker.length + 1, ordered, n }
        stack.push(level)
        out.push(endLine(`${' '.repeat(outIndent)}${outMarker}${m[4] ? ` ${m[4]}` : ''}`, more))
      }
      const inner = fenceOpen(m[4])
      if (inner) fence = { ...inner, delta: level.outContent - contentSrc }
      return
    }
    const ind = indentOf(line)
    let owner = stack[stack.length - 1]
    for (let k = stack.length - 1; k >= 0; k -= 1) {
      if (stack[k].contentSrc <= ind) {
        owner = stack[k]
        break
      }
    }
    const target = owner ? owner.outContent + Math.max(0, ind - owner.contentSrc) : ind
    const delta = target - ind
    const opened = fenceOpen(line.trimStart())
    if (opened) {
      fence = { ...opened, delta }
      out.push(shift(line, delta))
      return
    }
    if (owner && ind - owner.contentSrc >= 4) {
      // Indented code inside an item: shift, never trim.
      out.push(shift(line, delta))
      return
    }
    out.push(endLine(' '.repeat(target) + line.trim(), more))
  })
  while (out.length && out[out.length - 1] === '') out.pop()
  return out
}

function splitRow(line: string): string[] {
  let text = line.trim()
  if (text.startsWith('|')) text = text.slice(1)
  if (text.endsWith('|') && !text.endsWith('\\|')) text = text.slice(0, -1)
  const cells: string[] = []
  let cur = ''
  let ticks = 0
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (ch === '\\' && text[i + 1] === '|') {
      cur += '\\|'
      i += 1
      continue
    }
    if (ch === '`') {
      let run = 1
      while (text[i + run] === '`') run += 1
      if (!ticks) ticks = run
      else if (ticks === run) ticks = 0
      cur += '`'.repeat(run)
      i += run - 1
      continue
    }
    if (ch === '|' && !ticks) {
      cells.push(cur.trim())
      cur = ''
      continue
    }
    cur += ch
  }
  cells.push(cur.trim())
  return cells
}

const WIDE = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦\u{1F300}-\u{1FAFF}]/u

export function displayWidth(text: string): number {
  let width = 0
  for (const ch of text) {
    if (/\p{M}/u.test(ch)) continue
    width += WIDE.test(ch) ? 2 : 1
  }
  return width
}

type Align = 'left' | 'right' | 'center' | 'none'

function formatTable(lines: string[]): string[] {
  const header = splitRow(lines[0])
  const aligns: Align[] = splitRow(lines[1]).map((cell) => {
    const left = cell.startsWith(':')
    const right = cell.endsWith(':')
    return left && right ? 'center' : right ? 'right' : left ? 'left' : 'none'
  })
  const cols = header.length
  const body = lines.slice(2).map(splitRow)
  const rows = [header, ...body].map((row) => {
    const out = [...row]
    while (out.length < cols) out.push('')
    return out
  })
  const widths = Array.from({ length: cols }, (_, c) => Math.max(3, ...rows.map((row) => displayWidth(row[c] ?? ''))))
  const pad = (text: string, c: number) => {
    const w = widths[c]
    if (w == null) return text
    const gap = w - displayWidth(text)
    if (gap <= 0) return text
    const align = aligns[c] ?? 'none'
    if (align === 'right') return ' '.repeat(gap) + text
    if (align === 'center') return ' '.repeat(Math.floor(gap / 2)) + text + ' '.repeat(Math.ceil(gap / 2))
    return text + ' '.repeat(gap)
  }
  const render = (row: string[]) => `| ${row.map((cell, c) => pad(cell, c)).join(' | ')} |`
  const rule = widths.map((w, c) => {
    const align = aligns[c] ?? 'none'
    if (align === 'center') return `:${'-'.repeat(w - 2)}:`
    if (align === 'right') return `${'-'.repeat(w - 1)}:`
    if (align === 'left') return `:${'-'.repeat(w - 1)}`
    return '-'.repeat(w)
  })
  return [render(rows[0]), `| ${rule.join(' | ')} |`, ...rows.slice(1).map(render)]
}

function formatBlock(block: Block): string[] {
  switch (block.type) {
    case 'code':
    case 'front':
    case 'html':
      return block.lines
    case 'heading':
      return [`${'#'.repeat(block.level ?? 1)}${block.text ? ` ${block.text}` : ''}`]
    case 'hr':
      return ['---']
    case 'list':
      return formatList(block.lines)
    case 'table':
      return formatTable(block.lines)
    case 'quote':
      return block.lines.map((line, i) =>
        endLine(line.replace(/^ {0,3}((?:>[ \t]?)*>)(?=[^\s>])/, '$1 '), i < block.lines.length - 1),
      )
    case 'para':
      return block.lines.map((line, i) => endLine(line.trimStart(), i < block.lines.length - 1))
  }
}

/**
 * Normalises Markdown: ATX headings, `-` bullets, renumbered ordered lists,
 * one blank line between blocks, aligned tables, no trailing spaces, and a
 * final newline. Code blocks are left exactly as they were.
 */
export function formatMarkdown(source: string): string {
  const blocks = parseBlocks(source)
  if (!blocks.length) return ''
  return `${blocks.map((block) => formatBlock(block).join('\n')).join('\n\n')}\n`
}

// --- links ---

export type LinkType = 'inline' | 'image' | 'reference' | 'definition' | 'autolink' | 'bare'

export type LinkEntry = { type: LinkType; text: string; url: string; line: number; col: number; label?: string }

export type LinkIssueKind = 'empty' | 'duplicate' | 'unused-definition' | 'undefined-reference' | 'missing-anchor'

export type LinkIssue = { kind: LinkIssueKind; line: number; message: string }

export type LinkReport = { links: LinkEntry[]; issues: LinkIssue[]; slugs: string[] }

/** GitHub's heading anchor rule: lowercase, drop punctuation except - and _, spaces to hyphens. */
export function githubSlug(heading: string): string {
  const plain = heading
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\[[^\]]*\]/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(?<![\p{L}\p{N}])([*_])(.+?)\1(?![\p{L}\p{N}])/gu, '$2')
  return plain
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replace(/ /g, '-')
}

/** Slugs for every heading, numbered -1, -2 … on repeats as GitHub does. */
export function headingSlugs(source: string): string[] {
  const seen = new Map<string, number>()
  const out: string[] = []
  for (const block of parseBlocks(source)) {
    if (block.type !== 'heading') continue
    const base = githubSlug(block.text ?? '')
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    out.push(count ? `${base}-${count}` : base)
  }
  return out
}

const normLabel = (label: string) => label.trim().replace(/\s+/g, ' ').toLowerCase()
const blank = (match: string) => ' '.repeat(match.length)

const TEXT = String.raw`\[((?:[^\[\]\\]|\\.|\[[^\]]*\])*)\]`
const DEST = String.raw`\(\s*(<[^>\n]*>|[^\s()]*(?:\([^\s()]*\)[^\s()]*)*)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)`
const IMAGE_RE = new RegExp(`!${TEXT}${DEST}`, 'g')
const INLINE_RE = new RegExp(`${TEXT}${DEST}`, 'g')
const FULL_REF_RE = new RegExp(`(!?)${TEXT}\\[([^\\]]*)\\]`, 'g')
const SHORT_REF_RE = /(!?)\[([^[\]]+)\](?![[(:])/g
const DEF_RE = /^ {0,3}\[([^\]]+)\]:[ \t]*(<[^>]*>|\S*)/
const AUTO_RE = /<((?:https?|ftp):\/\/[^\s<>]+|mailto:[^\s<>]+|[^\s<>@]+@[^\s<>@]+\.[^\s<>]+)>/gi
const BARE_RE = /\b(?:https?:\/\/|www\.)[^\s<>]+/gi

const stripAngles = (url: string) => (url.startsWith('<') && url.endsWith('>') ? url.slice(1, -1) : url)

/** Lines that are not code, with their 1-based numbers. */
function proseLines(source: string): { text: string; line: number }[] {
  const out: { text: string; line: number }[] = []
  for (const block of parseBlocks(source)) {
    if (block.type === 'code' || block.type === 'front') continue
    let fence: { char: string; len: number } | null = null
    block.lines.forEach((text, i) => {
      if (fence) {
        if (fenceCloses(text, fence)) fence = null
        return
      }
      const opened = fenceOpen(text.trimStart())
      if (opened) {
        fence = opened
        return
      }
      // Inline code cannot hold links; blank it out but keep the columns.
      out.push({ text: text.replace(/(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g, blank), line: block.start + i + 1 })
    })
  }
  return out
}

export function analyzeLinks(source: string): LinkReport {
  const lines = proseLines(source)
  const links: LinkEntry[] = []
  const defs = new Map<string, { url: string; line: number; used: boolean }>()

  for (const { text, line } of lines) {
    const def = DEF_RE.exec(text)
    if (def && !def[1].startsWith('^')) {
      const label = normLabel(def[1])
      const url = stripAngles(def[2])
      if (!defs.has(label)) defs.set(label, { url, line, used: false })
      links.push({ type: 'definition', text: def[1], url, line, col: 1, label })
    }
  }

  const issues: LinkIssue[] = []
  for (const { text: original, line } of lines) {
    if (DEF_RE.test(original)) continue
    let text = original
    /** Runs a pattern over what is left of the line and blanks out what the handler accepts. */
    const take = (re: RegExp, handle: (m: RegExpExecArray, col: number) => boolean) => {
      let next = ''
      let at = 0
      for (const m of text.matchAll(re)) {
        const start = m.index ?? 0
        if (!handle(m as RegExpExecArray, start + 1)) continue
        next += text.slice(at, start) + blank(m[0])
        at = start + m[0].length
      }
      text = next + text.slice(at)
    }
    take(IMAGE_RE, (m, col) => {
      links.push({ type: 'image', text: m[1], url: stripAngles(m[2]), line, col })
      return true
    })
    take(INLINE_RE, (m, col) => {
      links.push({ type: 'inline', text: m[1], url: stripAngles(m[2]), line, col })
      return true
    })
    take(FULL_REF_RE, (m, col) => {
      const [, bang, label, ref] = m
      if (label.startsWith('^')) return false
      const key = normLabel(ref || label)
      const def = defs.get(key)
      if (def) def.used = true
      else
        issues.push({
          kind: 'undefined-reference',
          line,
          message: `Line ${line}: no definition for [${ref || label}].`,
        })
      links.push({ type: bang ? 'image' : 'reference', text: label, url: def?.url ?? '', line, col, label: key })
      return true
    })
    take(SHORT_REF_RE, (m, col) => {
      const [, bang, label] = m
      const key = normLabel(label)
      const def = defs.get(key)
      if (!def || label.startsWith('^')) return false
      def.used = true
      links.push({ type: bang ? 'image' : 'reference', text: label, url: def.url, line, col, label: key })
      return true
    })
    take(AUTO_RE, (m, col) => {
      links.push({ type: 'autolink', text: m[1], url: m[1], line, col })
      return true
    })
    for (const m of text.matchAll(BARE_RE)) {
      const url = m[0].replace(/[.,;:!?)\]'"*_]+$/, '')
      links.push({ type: 'bare', text: url, url, line, col: (m.index ?? 0) + 1 })
    }
  }

  links.sort((a, b) => a.line - b.line || a.col - b.col)

  const slugs = headingSlugs(source)
  const anchors = new Set(slugs)
  for (const m of source.matchAll(/<[a-z][^>]*\s(?:id|name)=["']([^"']+)["']/gi)) anchors.add(m[1].toLowerCase())

  for (const link of links) {
    if (link.type === 'reference') continue
    if ((link.type === 'inline' || link.type === 'image' || link.type === 'definition') && !link.url.trim())
      issues.push({
        kind: 'empty',
        line: link.line,
        message: `Line ${link.line}: “${link.text || 'link'}” has an empty URL.`,
      })
    if (link.url.startsWith('#') && link.url.length > 1) {
      let target = link.url.slice(1)
      try {
        target = decodeURIComponent(target)
      } catch {
        /* keep it as written */
      }
      if (!anchors.has(target.toLowerCase()))
        issues.push({
          kind: 'missing-anchor',
          line: link.line,
          message: `Line ${link.line}: no heading matches ${link.url}.`,
        })
    }
  }

  for (const [label, def] of defs)
    if (!def.used)
      issues.push({
        kind: 'unused-definition',
        line: def.line,
        message: `Line ${def.line}: [${label}] is defined but never used.`,
      })

  const byUrl = new Map<string, LinkEntry[]>()
  for (const link of links) {
    if (link.type === 'reference' || !link.url.trim()) continue
    const key = link.url.trim()
    byUrl.set(key, [...(byUrl.get(key) ?? []), link])
  }
  for (const [url, list] of byUrl) {
    if (list.length < 2) continue
    issues.push({
      kind: 'duplicate',
      line: list[0].line,
      message: `${url} appears ${list.length} times (lines ${[...new Set(list.map((l) => l.line))].join(', ')}).`,
    })
  }

  issues.sort((a, b) => a.line - b.line)
  return { links, issues, slugs }
}
