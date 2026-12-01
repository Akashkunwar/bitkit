/**
 * Code to image: a small tokenizer for a dozen languages, colour themes, and
 * the layout shared by the canvas (PNG) and SVG renderers. The tokenizer is
 * deliberately modest: strings, comments, keywords, numbers, function names,
 * types, and HTML tags. It is not a parser, so it never fails on odd input.
 */

export type Lang = 'plain' | 'js' | 'python' | 'html' | 'css' | 'json' | 'bash' | 'sql' | 'go' | 'rust' | 'java'

export const LANGS: { value: Lang; label: string }[] = [
  { value: 'js', label: 'JavaScript / TypeScript' },
  { value: 'python', label: 'Python' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'json', label: 'JSON' },
  { value: 'bash', label: 'Bash' },
  { value: 'sql', label: 'SQL' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
  { value: 'java', label: 'Java' },
  { value: 'plain', label: 'Plain text' },
]

export type TokenKind =
  'plain' | 'keyword' | 'string' | 'comment' | 'number' | 'fn' | 'type' | 'tag' | 'attr' | 'property' | 'punct'

export type Token = { text: string; kind: TokenKind }

type Spec = {
  line?: string[]
  block?: [string, string][]
  quotes: string[]
  triple?: boolean
  keywords: Set<string>
  literals?: Set<string>
  caseInsensitive?: boolean
  upperTypes?: boolean
  dollarVars?: boolean
}

const words = (text: string) => new Set(text.split(/\s+/).filter(Boolean))

const SPECS: Record<Exclude<Lang, 'plain' | 'html'>, Spec> = {
  js: {
    line: ['//'],
    block: [['/*', '*/']],
    quotes: ['"', "'", '`'],
    keywords: words(
      'abstract as async await break case catch class const continue debugger declare default delete do else enum export extends finally for from function get if implements import in instanceof interface keyof let new of package private protected public readonly return satisfies set static super switch this throw try type typeof var void while with yield',
    ),
    literals: words('true false null undefined NaN Infinity'),
    upperTypes: true,
  },
  python: {
    line: ['#'],
    quotes: ['"', "'"],
    triple: true,
    keywords: words(
      'and as assert async await break class continue def del elif else except finally for from global if import in is lambda match case nonlocal not or pass raise return try while with yield self',
    ),
    literals: words('True False None'),
    upperTypes: true,
  },
  css: {
    block: [['/*', '*/']],
    quotes: ['"', "'"],
    keywords: words('important inherit initial unset revert auto none'),
  },
  json: {
    quotes: ['"'],
    keywords: new Set(),
    literals: words('true false null'),
  },
  bash: {
    line: ['#'],
    quotes: ['"', "'"],
    keywords: words(
      'if then else elif fi case esac for while until do done in function return local export readonly declare set unset shift exit source alias echo cd',
    ),
    literals: words('true false'),
    dollarVars: true,
  },
  sql: {
    line: ['--'],
    block: [['/*', '*/']],
    quotes: ["'", '"'],
    caseInsensitive: true,
    keywords: words(
      'select from where and or not insert into values update set delete create table drop alter add column primary key foreign references index view join inner left right outer full cross on as group by order having limit offset distinct union all case when then else end is in like between exists default unique check constraint returning with asc desc begin commit rollback',
    ),
    literals: words('null true false'),
  },
  go: {
    line: ['//'],
    block: [['/*', '*/']],
    quotes: ['"', "'", '`'],
    keywords: words(
      'break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var',
    ),
    literals: words('true false nil iota'),
    upperTypes: true,
  },
  rust: {
    line: ['//'],
    block: [['/*', '*/']],
    quotes: ['"'],
    keywords: words(
      'as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait type unsafe use where while',
    ),
    literals: words('true false None Some Ok Err'),
    upperTypes: true,
  },
  java: {
    line: ['//'],
    block: [['/*', '*/']],
    quotes: ['"', "'"],
    keywords: words(
      'abstract assert break case catch class const continue default do else enum extends final finally for goto if implements import instanceof interface native new package private protected public record return static strictfp super switch synchronized this throw throws transient try var void volatile while yield',
    ),
    literals: words('true false null'),
    upperTypes: true,
  },
}

const IDENT_START = /[A-Za-z_$]/
const IDENT = /[A-Za-z0-9_$]/
const NUMBER = /^(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)[A-Za-z%]*/

function push(out: Token[], text: string, kind: TokenKind) {
  if (!text) return
  const last = out[out.length - 1]
  if (last && last.kind === kind) last.text += text
  else out.push({ text, kind })
}

function readQuoted(code: string, start: number, close: string): number {
  let i = start + 1
  while (i < code.length) {
    const ch = code[i]
    if (ch === '\\') {
      i += 2
      continue
    }
    if (code.startsWith(close, i)) return i + close.length
    // A plain quote never runs past the end of its line; template and raw strings may.
    if (ch === '\n' && close !== '`' && close.length === 1) return i
    i += 1
  }
  return code.length
}

function tokenizeHtml(code: string): Token[] {
  const out: Token[] = []
  let i = 0
  while (i < code.length) {
    if (code.startsWith('<!--', i)) {
      const end = code.indexOf('-->', i + 4)
      const stop = end < 0 ? code.length : end + 3
      push(out, code.slice(i, stop), 'comment')
      i = stop
      continue
    }
    if (code[i] === '<' && /[A-Za-z/!]/.test(code[i + 1] ?? '')) {
      let j = i + 1
      if (code[j] === '/' || code[j] === '!') j += 1
      while (j < code.length && /[A-Za-z0-9:-]/.test(code[j])) j += 1
      push(out, code.slice(i, j), 'tag')
      i = j
      // Attributes until the closing angle bracket.
      while (i < code.length && code[i] !== '>') {
        const ch = code[i]
        if (ch === '"' || ch === "'") {
          const end = code.indexOf(ch, i + 1)
          const stop = end < 0 ? code.length : end + 1
          push(out, code.slice(i, stop), 'string')
          i = stop
        } else if (/[A-Za-z_:@]/.test(ch)) {
          let k = i
          while (k < code.length && /[A-Za-z0-9_:.@-]/.test(code[k])) k += 1
          push(out, code.slice(i, k), 'attr')
          i = k
        } else if (ch === '/' && code[i + 1] === '>') {
          break
        } else {
          push(out, ch, ch === '=' ? 'punct' : 'plain')
          i += 1
        }
      }
      if (code.startsWith('/>', i)) {
        push(out, '/>', 'tag')
        i += 2
      } else if (code[i] === '>') {
        push(out, '>', 'tag')
        i += 1
      }
      continue
    }
    if (code[i] === '&') {
      const m = /^&[#A-Za-z0-9]+;/.exec(code.slice(i, i + 12))
      if (m) {
        push(out, m[0], 'number')
        i += m[0].length
        continue
      }
    }
    push(out, code[i], 'plain')
    i += 1
  }
  return out
}

/** Splits code into coloured runs. Joining every token's text gives back the input. */
export function tokenize(code: string, lang: Lang): Token[] {
  if (lang === 'plain') return code ? [{ text: code, kind: 'plain' }] : []
  if (lang === 'html') return tokenizeHtml(code)
  const spec = SPECS[lang]
  const out: Token[] = []
  let i = 0
  let depth = 0
  let prevSignificant = ''
  while (i < code.length) {
    const ch = code[i]
    const rest = code.slice(i, i + 4)

    // Comments.
    const line = spec.line?.find((marker) => code.startsWith(marker, i))
    if (line && (lang !== 'bash' || i === 0 || /\s/.test(code[i - 1]))) {
      const end = code.indexOf('\n', i)
      const stop = end < 0 ? code.length : end
      push(out, code.slice(i, stop), 'comment')
      i = stop
      continue
    }
    const block = spec.block?.find(([open]) => code.startsWith(open, i))
    if (block) {
      const end = code.indexOf(block[1], i + block[0].length)
      const stop = end < 0 ? code.length : end + block[1].length
      push(out, code.slice(i, stop), 'comment')
      i = stop
      continue
    }

    // Strings.
    if (spec.triple && (rest.startsWith('"""') || rest.startsWith("'''"))) {
      const close = rest.slice(0, 3)
      const end = code.indexOf(close, i + 3)
      const stop = end < 0 ? code.length : end + 3
      push(out, code.slice(i, stop), 'string')
      i = stop
      prevSignificant = 'str'
      continue
    }
    if (lang === 'rust' && ch === "'") {
      const m = /^'(?:\\.|[^\\'\n])'/.exec(code.slice(i, i + 12))
      if (m) {
        push(out, m[0], 'string')
        i += m[0].length
      } else {
        // A lifetime such as 'a or 'static.
        let j = i + 1
        while (j < code.length && IDENT.test(code[j])) j += 1
        push(out, code.slice(i, j), 'type')
        i = j
      }
      continue
    }
    if (spec.quotes.includes(ch)) {
      const stop = readQuoted(code, i, ch)
      const text = code.slice(i, stop)
      // A JSON key is a string followed by a colon.
      let k = stop
      while (k < code.length && (code[k] === ' ' || code[k] === '\t')) k += 1
      push(out, text, lang === 'json' && code[k] === ':' ? 'property' : 'string')
      i = stop
      prevSignificant = 'str'
      continue
    }

    // Numbers, and CSS hex colours.
    if (lang === 'css' && ch === '#' && depth > 0) {
      const m = /^#[0-9a-fA-F]{3,8}\b/.exec(code.slice(i, i + 10))
      if (m) {
        push(out, m[0], 'number')
        i += m[0].length
        continue
      }
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(code[i + 1] ?? '') && !IDENT.test(prevSignificant.slice(-1)))) {
      const m = NUMBER.exec(code.slice(i, i + 64))
      if (m) {
        push(out, m[0], 'number')
        i += m[0].length
        prevSignificant = '0'
        continue
      }
    }

    // Shell variables.
    if (spec.dollarVars && ch === '$') {
      const m = /^\$(?:\{[^}\n]*\}|[A-Za-z_][A-Za-z0-9_]*|[0-9#?@*!$-])/.exec(code.slice(i, i + 64))
      if (m) {
        push(out, m[0], 'attr')
        i += m[0].length
        continue
      }
    }

    // Identifiers and words.
    if (IDENT_START.test(ch) || (lang === 'css' && (ch === '-' || ch === '@') && /[A-Za-z-]/.test(code[i + 1] ?? ''))) {
      let j = i + 1
      const identChar = lang === 'css' || lang === 'bash' ? /[A-Za-z0-9_$-]/ : IDENT
      while (j < code.length && identChar.test(code[j])) j += 1
      const word = code.slice(i, j)
      const key = spec.caseInsensitive ? word.toLowerCase() : word
      let k = j
      while (k < code.length && (code[k] === ' ' || code[k] === '\t')) k += 1
      let kind: TokenKind = 'plain'
      if (lang === 'css') {
        if (word.startsWith('@')) kind = 'keyword'
        else if (depth > 0 && code[k] === ':') kind = 'property'
        else if (depth > 0 && spec.keywords.has(key)) kind = 'keyword'
        else if (depth > 0 && code[k] === '(') kind = 'fn'
        else if (depth === 0) kind = 'tag'
      } else if (spec.keywords.has(key)) kind = 'keyword'
      else if (spec.literals?.has(key)) kind = 'number'
      else if (code[k] === '(') kind = 'fn'
      else if (spec.upperTypes && /^[A-Z][A-Za-z0-9_]*[a-z][A-Za-z0-9_]*$/.test(word)) kind = 'type'
      push(out, word, kind)
      i = j
      prevSignificant = word
      continue
    }

    if (lang === 'css') {
      if (ch === '{') depth += 1
      else if (ch === '}') depth = Math.max(0, depth - 1)
    }
    const isPunct = /[{}()[\];,.:=+\-*/<>!&|?%^~]/.test(ch)
    push(out, ch, isPunct ? 'punct' : 'plain')
    if (!/\s/.test(ch)) prevSignificant = ch
    i += 1
  }
  return out
}

/** Splits tokens into lines; a token that spans lines is cut at each newline. */
export function toLines(tokens: Token[]): Token[][] {
  const lines: Token[][] = [[]]
  for (const token of tokens) {
    const parts = token.text.split('\n')
    parts.forEach((part, index) => {
      if (index > 0) lines.push([])
      if (part) lines[lines.length - 1].push({ text: part, kind: token.kind })
    })
  }
  return lines
}

export function lineLength(line: Token[]): number {
  return line.reduce((sum, token) => sum + [...token.text].length, 0)
}

/** Hard-wraps one line of tokens at `cols` characters. An empty line stays one empty row. */
export function wrapLine(line: Token[], cols: number): Token[][] {
  const width = Math.max(1, Math.floor(cols))
  const rows: Token[][] = [[]]
  let used = 0
  for (const token of line) {
    let chars = [...token.text]
    while (chars.length) {
      if (used >= width) {
        rows.push([])
        used = 0
      }
      const take = chars.slice(0, width - used)
      rows[rows.length - 1].push({ text: take.join(''), kind: token.kind })
      used += take.length
      chars = chars.slice(take.length)
    }
  }
  return rows
}

/** A rough guess at the language, from patterns that rarely appear elsewhere. */
export function detectLanguage(code: string): Lang {
  const text = code.trim()
  if (!text) return 'plain'
  if (/^[[{]/.test(text)) {
    try {
      JSON.parse(text)
      return 'json'
    } catch {
      /* not JSON */
    }
  }
  if (/^<(!doctype|html|\w+[\s>/])/i.test(text) && /<\/?\w+[^>]*>/.test(text)) return 'html'
  if (/^#!.*\b(ba|z)?sh\b/.test(text) || /^\s*(echo|export|sudo|apt|npm|cd|ls|mkdir|curl|git)\s/m.test(text)) {
    if (!/[;{}]\s*$/m.test(text) || /^#!/.test(text)) return 'bash'
  }
  if (/\b(select|insert\s+into|create\s+table|update)\b[\s\S]*\b(from|values|set|where|\()/i.test(text)) {
    if (/^\s*(select|insert|create|update|delete|with|alter|drop)\b/im.test(text)) return 'sql'
  }
  if (/^package\s+\w+/m.test(text) || /\bfunc\s+(\(\w+\s+\*?\w+\)\s*)?\w+\s*\(/.test(text) || /\w+\s*:=\s*/.test(text))
    return 'go'
  if (/\bfn\s+\w+\s*[(<]/.test(text) || /\blet\s+mut\b/.test(text) || /\bimpl\b.*\{/.test(text)) return 'rust'
  if (/\b(public|private)\s+(static\s+)?(class|void|final)\b/.test(text) || /System\.out\./.test(text)) return 'java'
  if (/^\s*(def|class)\s+\w+.*:\s*$/m.test(text) || /^\s*(from\s+\w+\s+)?import\s+\w+(\s+as\s+\w+)?\s*$/m.test(text))
    return 'python'
  if (/^\s*print\(/m.test(text) && !/;\s*$/m.test(text)) return 'python'
  if (/^[^{}]*[.#@:]?[\w-]+[^{]*\{\s*[\w-]+\s*:[^;]+;/m.test(text) && !/\b(function|=>|const|let)\b/.test(text))
    return 'css'
  if (/\b(const|let|var|function|import|export|interface|=>|console\.)\b/.test(text) || /=>/.test(text)) return 'js'
  return 'plain'
}

export type CodeTheme = {
  id: string
  label: string
  dark: boolean
  bg: string
  fg: string
  bar: string
  lineNo: string
  highlight: string
  colors: Record<Exclude<TokenKind, 'plain'>, string>
}

export const CODE_THEMES: CodeTheme[] = [
  {
    id: 'night',
    label: 'Night',
    dark: true,
    bg: '#0f1419',
    fg: '#d6dde6',
    bar: '#171e26',
    lineNo: '#4c5a69',
    highlight: 'rgba(120, 170, 255, 0.14)',
    colors: {
      keyword: '#ff7b72',
      string: '#a5d6ff',
      comment: '#6e7f91',
      number: '#79c0ff',
      fn: '#d2a8ff',
      type: '#ffa657',
      tag: '#7ee787',
      attr: '#79c0ff',
      property: '#7ee787',
      punct: '#9fb0c2',
    },
  },
  {
    id: 'violet',
    label: 'Violet',
    dark: true,
    bg: '#282a36',
    fg: '#f8f8f2',
    bar: '#21222c',
    lineNo: '#6272a4',
    highlight: 'rgba(255, 255, 255, 0.08)',
    colors: {
      keyword: '#ff79c6',
      string: '#f1fa8c',
      comment: '#6272a4',
      number: '#bd93f9',
      fn: '#50fa7b',
      type: '#8be9fd',
      tag: '#ff79c6',
      attr: '#50fa7b',
      property: '#66d9ef',
      punct: '#f8f8f2',
    },
  },
  {
    id: 'ember',
    label: 'Ember',
    dark: true,
    bg: '#272822',
    fg: '#f8f8f2',
    bar: '#1e1f1a',
    lineNo: '#75715e',
    highlight: 'rgba(255, 255, 255, 0.08)',
    colors: {
      keyword: '#f92672',
      string: '#e6db74',
      comment: '#88846f',
      number: '#ae81ff',
      fn: '#a6e22e',
      type: '#66d9ef',
      tag: '#f92672',
      attr: '#a6e22e',
      property: '#66d9ef',
      punct: '#f8f8f2',
    },
  },
  {
    id: 'arctic',
    label: 'Arctic',
    dark: true,
    bg: '#2e3440',
    fg: '#d8dee9',
    bar: '#272c36',
    lineNo: '#616e88',
    highlight: 'rgba(136, 192, 208, 0.14)',
    colors: {
      keyword: '#81a1c1',
      string: '#a3be8c',
      comment: '#7b88a1',
      number: '#b48ead',
      fn: '#88c0d0',
      type: '#8fbcbb',
      tag: '#81a1c1',
      attr: '#8fbcbb',
      property: '#88c0d0',
      punct: '#eceff4',
    },
  },
  {
    id: 'forest',
    label: 'Forest',
    dark: true,
    bg: '#132019',
    fg: '#dbe8d8',
    bar: '#0e1913',
    lineNo: '#557a62',
    highlight: 'rgba(201, 241, 80, 0.12)',
    colors: {
      keyword: '#c9f150',
      string: '#f2c879',
      comment: '#6c8d77',
      number: '#f59e7a',
      fn: '#7fd8c4',
      type: '#a7c7ff',
      tag: '#c9f150',
      attr: '#7fd8c4',
      property: '#7fd8c4',
      punct: '#b6c9b2',
    },
  },
  {
    id: 'ink',
    label: 'Ink (light)',
    dark: false,
    bg: '#ffffff',
    fg: '#24292f',
    bar: '#f3f4f6',
    lineNo: '#9aa3ad',
    highlight: 'rgba(255, 213, 79, 0.32)',
    colors: {
      keyword: '#cf222e',
      string: '#0a3069',
      comment: '#6e7781',
      number: '#0550ae',
      fn: '#8250df',
      type: '#953800',
      tag: '#116329',
      attr: '#0550ae',
      property: '#116329',
      punct: '#57606a',
    },
  },
  {
    id: 'sand',
    label: 'Sand (light)',
    dark: false,
    bg: '#fdf6e3',
    fg: '#586e75',
    bar: '#eee8d5',
    lineNo: '#93a1a1',
    highlight: 'rgba(181, 137, 0, 0.16)',
    colors: {
      keyword: '#859900',
      string: '#2aa198',
      comment: '#93a1a1',
      number: '#d33682',
      fn: '#268bd2',
      type: '#b58900',
      tag: '#268bd2',
      attr: '#b58900',
      property: '#268bd2',
      punct: '#657b83',
    },
  },
  {
    id: 'mono',
    label: 'Mono (light)',
    dark: false,
    bg: '#fafaf7',
    fg: '#1c1c1a',
    bar: '#ecebe6',
    lineNo: '#a3a29b',
    highlight: 'rgba(0, 0, 0, 0.06)',
    colors: {
      keyword: '#000000',
      string: '#4b4b46',
      comment: '#9a9a93',
      number: '#1c1c1a',
      fn: '#1c1c1a',
      type: '#33332f',
      tag: '#000000',
      attr: '#4b4b46',
      property: '#33332f',
      punct: '#6b6b65',
    },
  },
]

export function tokenColor(theme: CodeTheme, kind: TokenKind): string {
  return kind === 'plain' ? theme.fg : theme.colors[kind]
}

/** Parses "3, 5-7" into a set of 1-based line numbers. */
export function parseLineList(input: string, max = 10_000): Set<number> {
  const out = new Set<number>()
  for (const part of input.split(/[,\s]+/)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part.trim())
    if (!m) continue
    const a = Number(m[1])
    const b = m[2] ? Number(m[2]) : a
    for (let n = Math.min(a, b); n <= Math.max(a, b) && n <= max; n += 1) if (n > 0) out.add(n)
  }
  return out
}

export type Backdrop =
  { kind: 'gradient'; stops: string[] } | { kind: 'solid'; color: string } | { kind: 'transparent' }

export type CodeImageOptions = {
  theme: CodeTheme
  fontSize: number
  /** Space around the window, in CSS pixels. */
  padding: number
  chrome: boolean
  title: string
  lineNumbers: boolean
  highlight: Set<number>
  backdrop: Backdrop
  /** Window width in CSS pixels, or null to fit the longest line. */
  width: number | null
}

export type Row = { tokens: Token[]; lineNo: number | null; source: number }

export type CodeLayout = {
  width: number
  height: number
  window: { x: number; y: number; width: number; height: number }
  bar: number
  inner: number
  gutter: number
  lineHeight: number
  charWidth: number
  codeX: number
  codeY: number
  radius: number
  rows: Row[]
}

/** Positions everything in CSS pixels; renderers multiply by their own scale. */
export function layoutCode(lines: Token[][], options: CodeImageOptions, charWidth: number): CodeLayout {
  const fontSize = options.fontSize
  const lineHeight = Math.round(fontSize * 1.6)
  const inner = Math.round(fontSize * 1.4)
  const bar = options.chrome ? Math.round(fontSize * 2.6) : 0
  const digits = String(Math.max(1, lines.length)).length
  const gutter = options.lineNumbers ? Math.ceil((digits + 2) * charWidth) : 0
  const longest = Math.max(1, ...lines.map(lineLength))
  const autoWidth = Math.ceil(inner * 2 + gutter + longest * charWidth)
  const minWidth = options.chrome ? Math.round(fontSize * 16) : Math.round(fontSize * 6)
  const windowWidth = Math.max(minWidth, options.width ?? autoWidth)
  const cols = options.width ? Math.max(8, Math.floor((windowWidth - inner * 2 - gutter) / charWidth)) : longest
  const rows: Row[] = []
  lines.forEach((line, index) => {
    wrapLine(line, cols).forEach((tokens, part) =>
      rows.push({ tokens, lineNo: part === 0 ? index + 1 : null, source: index + 1 }),
    )
  })
  const windowHeight = bar + inner * 2 + rows.length * lineHeight
  const pad = options.padding
  return {
    width: windowWidth + pad * 2,
    height: windowHeight + pad * 2,
    window: { x: pad, y: pad, width: windowWidth, height: windowHeight },
    bar,
    inner,
    gutter,
    lineHeight,
    charWidth,
    codeX: pad + inner + gutter,
    codeY: pad + bar + inner,
    radius: Math.round(fontSize * 0.75),
    rows,
  }
}

export const MONO_STACK = "ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace"
export const DOT_COLORS = ['#ff5f57', '#febc2e', '#28c840']

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Paints the image. `scale` is the device pixel factor (2 for a crisp PNG). */
export function drawCodeImage(
  ctx: CanvasRenderingContext2D,
  layout: CodeLayout,
  options: CodeImageOptions,
  scale: number,
): void {
  const { theme } = options
  const { window: win } = layout
  ctx.save()
  ctx.scale(scale, scale)
  ctx.clearRect(0, 0, layout.width, layout.height)
  const backdrop = options.backdrop
  if (backdrop.kind === 'solid') {
    ctx.fillStyle = backdrop.color
    ctx.fillRect(0, 0, layout.width, layout.height)
  } else if (backdrop.kind === 'gradient') {
    const g = ctx.createLinearGradient(0, 0, layout.width, layout.height)
    const stops = backdrop.stops.length ? backdrop.stops : ['#888888']
    stops.forEach((color, i) => g.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), color))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, layout.width, layout.height)
  }

  const roundRect = () => {
    ctx.beginPath()
    ctx.roundRect(win.x, win.y, win.width, win.height, layout.radius)
  }
  if (backdrop.kind !== 'transparent' && options.padding > 0) {
    ctx.save()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)'
    ctx.shadowBlur = Math.min(48, options.padding)
    ctx.shadowOffsetY = Math.min(16, options.padding / 3)
    roundRect()
    ctx.fillStyle = theme.bg
    ctx.fill()
    ctx.restore()
  }
  ctx.save()
  roundRect()
  ctx.clip()
  ctx.fillStyle = theme.bg
  ctx.fillRect(win.x, win.y, win.width, win.height)

  const fontSize = options.fontSize
  if (layout.bar) {
    ctx.fillStyle = theme.bar
    ctx.fillRect(win.x, win.y, win.width, layout.bar)
    const r = Math.max(4, Math.round(fontSize * 0.42))
    DOT_COLORS.forEach((color, i) => {
      ctx.beginPath()
      ctx.arc(win.x + layout.inner + r + i * r * 3.2, win.y + layout.bar / 2, r, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
    })
    if (options.title) {
      ctx.font = `500 ${Math.round(fontSize * 0.85)}px ${MONO_STACK}`
      ctx.fillStyle = theme.lineNo
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(options.title, win.x + win.width / 2, win.y + layout.bar / 2, win.width - layout.inner * 2 - r * 12)
    }
  }

  ctx.font = `${fontSize}px ${MONO_STACK}`
  ctx.textBaseline = 'middle'
  layout.rows.forEach((row, index) => {
    const top = layout.codeY + index * layout.lineHeight
    const mid = top + layout.lineHeight / 2
    if (options.highlight.has(row.source)) {
      ctx.fillStyle = theme.highlight
      ctx.fillRect(win.x, top, win.width, layout.lineHeight)
    }
    if (options.lineNumbers && row.lineNo !== null) {
      ctx.fillStyle = theme.lineNo
      ctx.textAlign = 'right'
      ctx.fillText(String(row.lineNo), layout.codeX - layout.charWidth * 1.5, mid)
    }
    ctx.textAlign = 'left'
    let col = 0
    for (const token of row.tokens) {
      ctx.fillStyle = tokenColor(theme, token.kind)
      ctx.fillText(token.text, layout.codeX + col * layout.charWidth, mid)
      col += [...token.text].length
    }
  })
  ctx.restore()
  ctx.restore()
}

/** The same picture as SVG text elements, so the code stays selectable and searchable. */
export function codeImageSvg(layout: CodeLayout, options: CodeImageOptions): string {
  const { theme } = options
  const { window: win } = layout
  const f = (n: number) => String(Math.round(n * 100) / 100)
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(layout.width)}" height="${f(layout.height)}" viewBox="0 0 ${f(layout.width)} ${f(layout.height)}">`,
    '<defs>',
  ]
  const backdrop = options.backdrop
  if (backdrop.kind === 'gradient') {
    const stops = backdrop.stops.length ? backdrop.stops : ['#888888']
    parts.push('<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">')
    stops.forEach((color, i) =>
      parts.push(`<stop offset="${stops.length === 1 ? 0 : f(i / (stops.length - 1))}" stop-color="${color}"/>`),
    )
    parts.push('</linearGradient>')
  }
  const shadow = backdrop.kind !== 'transparent' && options.padding > 0
  if (shadow) {
    parts.push(
      `<filter id="shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="${f(Math.min(16, options.padding / 3))}" stdDeviation="${f(Math.min(48, options.padding) / 2)}" flood-color="#000" flood-opacity="0.35"/></filter>`,
    )
  }
  parts.push(
    `<clipPath id="win"><rect x="${f(win.x)}" y="${f(win.y)}" width="${f(win.width)}" height="${f(win.height)}" rx="${layout.radius}"/></clipPath>`,
  )
  parts.push('</defs>')
  if (backdrop.kind === 'gradient') parts.push(`<rect width="100%" height="100%" fill="url(#bg)"/>`)
  if (backdrop.kind === 'solid') parts.push(`<rect width="100%" height="100%" fill="${backdrop.color}"/>`)
  parts.push(
    `<rect x="${f(win.x)}" y="${f(win.y)}" width="${f(win.width)}" height="${f(win.height)}" rx="${layout.radius}" fill="${theme.bg}"${shadow ? ' filter="url(#shadow)"' : ''}/>`,
  )
  parts.push('<g clip-path="url(#win)">')
  const fontSize = options.fontSize
  if (layout.bar) {
    parts.push(
      `<rect x="${f(win.x)}" y="${f(win.y)}" width="${f(win.width)}" height="${layout.bar}" fill="${theme.bar}"/>`,
    )
    const r = Math.max(4, Math.round(fontSize * 0.42))
    DOT_COLORS.forEach((color, i) =>
      parts.push(
        `<circle cx="${f(win.x + layout.inner + r + i * r * 3.2)}" cy="${f(win.y + layout.bar / 2)}" r="${r}" fill="${color}"/>`,
      ),
    )
    if (options.title) {
      parts.push(
        `<text x="${f(win.x + win.width / 2)}" y="${f(win.y + layout.bar / 2)}" text-anchor="middle" dominant-baseline="central" font-family="${escapeXml(MONO_STACK)}" font-size="${f(fontSize * 0.85)}" font-weight="500" fill="${theme.lineNo}">${escapeXml(options.title)}</text>`,
      )
    }
  }
  parts.push(
    `<g font-family="${escapeXml(MONO_STACK)}" font-size="${fontSize}" xml:space="preserve" dominant-baseline="central">`,
  )
  layout.rows.forEach((row, index) => {
    const top = layout.codeY + index * layout.lineHeight
    const mid = top + layout.lineHeight / 2
    if (options.highlight.has(row.source)) {
      parts.push(
        `<rect x="${f(win.x)}" y="${f(top)}" width="${f(win.width)}" height="${layout.lineHeight}" fill="${theme.highlight}"/>`,
      )
    }
    if (options.lineNumbers && row.lineNo !== null) {
      parts.push(
        `<text x="${f(layout.codeX - layout.charWidth * 1.5)}" y="${f(mid)}" text-anchor="end" fill="${theme.lineNo}">${row.lineNo}</text>`,
      )
    }
    if (row.tokens.length) {
      const spans = row.tokens
        .map((token) => `<tspan fill="${tokenColor(theme, token.kind)}">${escapeXml(token.text)}</tspan>`)
        .join('')
      parts.push(`<text x="${f(layout.codeX)}" y="${f(mid)}">${spans}</text>`)
    }
  })
  parts.push('</g>', '</g>', '</svg>')
  return parts.join('\n')
}
