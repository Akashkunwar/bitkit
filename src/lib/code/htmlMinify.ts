/**
 * Makes HTML smaller by editing the original text at places a real HTML parser
 * points out. The page is never rebuilt from the parsed tree, so odd markup,
 * fragments and attribute quoting come out as they went in.
 */
import { defaultTreeAdapter as tree, parse, parseFragment, type DefaultTreeAdapterTypes, type Token } from 'parse5'
import { minifyCss } from './cssMinify'
import { minifyJs } from './jsMinify'
import { CodeError, KEEPS_SPACES, KEEPS_SPACES_CLASS, lineAt } from './types'

type Node = DefaultTreeAdapterTypes.Node
type Element = DefaultTreeAdapterTypes.Element
type Edit = { from: number; to: number; text: string }

const SPACES = /[ \t\n\f\r]+/g
const ONLY_SPACES = /^[ \t\n\f\r]*$/
const VERBATIM = new Set(['pre', 'textarea', 'listing', 'xmp', 'plaintext', 'iframe', 'noembed', 'noframes'])
/** The parser drops one line break right after these start tags, so what follows them is left alone. */
const EATS_NEWLINE = new Set(['pre', 'textarea', 'listing'])
/** Spaces directly inside these are never shown, whatever the page's CSS says. */
const NEVER_SHOWN = new Set(['html', 'head', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'colgroup'])
const JS_TYPE = /^(?:|module|(?:text|application)\/(?:x-)?(?:java|ecma)script)$/i
/** Comments that browsers, servers or frameworks act on. An empty one marks a place for Vue, Lit and React. */
const WORKING_COMMENT = /^<!--(?:\s*(?:\[if\b|<!\[|\[endif|#|!|\/?ko\b|\/?\$|\/?\[|\/?\]|\/?lit-|\?lit)|\s*-->)/i
const TEMPLATE_TAG = /<%|%>|<\?(?!xml[\s-])/i

const attr = (element: Element, name: string) => element.attrs.find((item) => item.name === name)?.value

/** One space per gap. Text in {{ }} and {% %} is template code, so it stays as it is. */
function joinSpaces(text: string): string {
  return text
    .split(/(\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\})/)
    .map((part, index) => (index % 2 ? part : part.replace(SPACES, ' ')))
    .join('')
}

function keepsSpaces(element: Element): boolean {
  return (
    VERBATIM.has(element.tagName) ||
    KEEPS_SPACES.test(attr(element, 'style') ?? '') ||
    KEEPS_SPACES_CLASS.test(attr(element, 'class') ?? '') ||
    attr(element, 'xml:space') === 'preserve' ||
    element.attrs.some((item) => item.prefix === 'xml' && item.name === 'space' && item.value === 'preserve')
  )
}

class Minifier {
  private edits = new Map<number, Edit>()
  private spans: { from: number; to: number; eats: boolean }[] = []
  keepsSpaces = false

  constructor(private readonly source: string) {}

  private edit(from: number, to: number, text: string) {
    this.edits.set(from, { from, to, text })
  }

  private cover(at: Token.Location | null | undefined, eats = false) {
    if (at) this.spans.push({ from: at.startOffset, to: at.endOffset, eats })
  }

  private startTag(element: Element) {
    const where = element.sourceCodeLocation
    if (!where) return
    const tag = where.startTag ?? where
    this.cover(tag, EATS_NEWLINE.has(element.tagName))
    this.cover(where.endTag)
    let from = tag.startOffset
    const attrs = Object.values(where.attrs ?? {}).sort((a, b) => a.startOffset - b.startOffset)
    for (const item of attrs) {
      this.gap(from, item.startOffset)
      from = item.endOffset
    }
    const tail = this.source.slice(from, tag.endOffset)
    // The space in "href=x />" keeps the slash out of the address.
    this.edit(from, tag.endOffset, tail.replace(/\s+>$/, '>').replace(/\s+\/>$/, ' />'))
  }

  private gap(from: number, to: number) {
    const text = this.source.slice(from, to)
    if (!/["'=]/.test(text)) this.edit(from, to, text.replace(SPACES, ' '))
  }

  private async contents(element: Element) {
    const text = element.childNodes[0]
    if (!text || !tree.isTextNode(text) || !text.sourceCodeLocation) return
    this.cover(text.sourceCodeLocation)
    const { startOffset: from, endOffset: to } = text.sourceCodeLocation
    const type = (attr(element, 'type') ?? '').trim()
    try {
      if (element.tagName === 'style') {
        if (KEEPS_SPACES.test(text.value)) this.keepsSpaces = true
        if (/^(?:|text\/css)$/i.test(type)) this.edit(from, to, minifyCss(text.value))
      } else if (JS_TYPE.test(type) && attr(element, 'src') === undefined)
        this.edit(from, to, await minifyJs(text.value))
    } catch {
      // A block that cannot be read, or is written in something else, stays exactly as it was.
    }
  }

  private text(node: DefaultTreeAdapterTypes.TextNode, parent: Node, verbatim: boolean) {
    const at = node.sourceCodeLocation
    if (!at) return
    this.cover(at)
    if (verbatim) return
    const raw = this.source.slice(at.startOffset, at.endOffset)
    const hidden = tree.isElementNode(parent) && NEVER_SHOWN.has(parent.tagName)
    if (/<[a-z!/?]/i.test(raw)) {
      // The parser moved text out of place, so this stretch also holds tags. Only the usual page ending is safe.
      const tags = raw.match(/<\/(?:body|html)\s*>/gi) ?? []
      if (ONLY_SPACES.test(raw.replace(/<\/(?:body|html)\s*>/gi, '')))
        this.edit(at.startOffset, at.endOffset, tags.join(''))
    } else if (hidden && ONLY_SPACES.test(raw)) this.edit(at.startOffset, at.endOffset, '')
    else this.edit(at.startOffset, at.endOffset, joinSpaces(raw))
  }

  async walk(node: Node, verbatim = false): Promise<void> {
    if (tree.isTextNode(node) || tree.isDocumentTypeNode(node)) {
      if (tree.isDocumentTypeNode(node)) this.cover(node.sourceCodeLocation)
      else if (node.parentNode) this.text(node, node.parentNode, verbatim)
      return
    }
    if (tree.isCommentNode(node)) {
      const at = node.sourceCodeLocation
      if (!at) return
      this.cover(at)
      const raw = this.source.slice(at.startOffset, at.endOffset)
      if (raw.startsWith('<!--') && !WORKING_COMMENT.test(raw)) this.edit(at.startOffset, at.endOffset, '')
      return
    }
    let inner = verbatim
    if (tree.isElementNode(node)) {
      this.startTag(node)
      inner = verbatim || keepsSpaces(node)
      if (node.tagName === 'script' || node.tagName === 'style') return this.contents(node)
    }
    const children = 'content' in node ? node.content.childNodes : 'childNodes' in node ? node.childNodes : []
    for (const child of children) await this.walk(child, inner)
  }

  /** Spaces between the parts of a page, which the parser itself throws away. */
  private dropGaps() {
    let end = 0
    let eats = false
    const spans = [...this.spans, { from: this.source.length, to: this.source.length, eats: false }]
    for (const span of spans.sort((a, b) => a.from - b.from || a.to - b.to)) {
      if (span.from > end && !eats && ONLY_SPACES.test(this.source.slice(end, span.from))) this.edit(end, span.from, '')
      if (span.to >= end) eats = span.eats
      end = Math.max(end, span.to)
    }
  }

  finish(): string {
    this.dropGaps()
    let out = ''
    let at = 0
    let commentEnd = -1
    for (const { from, to, text } of [...this.edits.values()].sort((a, b) => a.from - b.from)) {
      if (from < at) continue
      out += this.source.slice(at, from)
      // "a <!-- note --> b" would otherwise keep a space from each side.
      out += from === commentEnd && out.endsWith(' ') ? text.replace(/^ /, '') : text
      if (this.source.startsWith('<!--', from)) commentEnd = to
      at = to
    }
    return out + this.source.slice(at)
  }
}

/** The page as a browser reads it, without comments and with every gap as one space. */
function outline(source: string): string {
  const parts: string[] = []
  const visit = (node: Node, verbatim: boolean) => {
    if (tree.isTextNode(node)) {
      const parent = node.parentNode
      if (verbatim) parts.push(node.value)
      else if (
        !ONLY_SPACES.test(node.value) ||
        !parent ||
        !tree.isElementNode(parent) ||
        !NEVER_SHOWN.has(parent.tagName)
      ) {
        const text = node.value.replace(SPACES, ' ')
        const joined = parts.at(-1)?.endsWith(' ') ? text.replace(/^ /, '') : text
        if (joined) parts.push(joined)
      }
    } else if (tree.isElementNode(node)) {
      parts.push(`<${node.tagName} ${JSON.stringify(node.attrs)}>`)
      const inner = verbatim || keepsSpaces(node)
      if (node.tagName !== 'script' && node.tagName !== 'style')
        for (const child of 'content' in node ? node.content.childNodes : node.childNodes) visit(child, inner)
      // The spaces before </body> and </html> end the last line, so they show nothing.
      if (node.tagName === 'body') parts.push((parts.pop() ?? '').replace(/ $/, ''))
      parts.push('</>')
    } else if ('childNodes' in node) for (const child of node.childNodes) visit(child, verbatim)
  }
  visit(open(source), false)
  return parts.join('')
}

function open(source: string): Node {
  const options = { sourceCodeLocationInfo: true, scriptingEnabled: false }
  return /<(?:!doctype|\/?(?:html|head|body))[\s>]/i.test(source)
    ? parse(source, options)
    : parseFragment(source, options)
}

export async function minifyHtml(input: string): Promise<{ text: string; keepsSpaces: boolean }> {
  const source = input.replace(/^[ \t\n\f\r]+|[ \t\n\f\r]+$/g, '')
  const template = source.search(TEMPLATE_TAG)
  if (template >= 0) throw new CodeError({ reason: 'template', ...lineAt(source, template) })
  const minifier = new Minifier(source)
  await minifier.walk(open(source))
  const text = minifier.finish()
  if (outline(text) !== outline(source)) throw new CodeError({ reason: 'unsafe' })
  return { text, keepsSpaces: minifier.keepsSpaces }
}
