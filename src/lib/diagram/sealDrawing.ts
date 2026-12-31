/**
 * Takes out of a finished drawing everything that would make a browser contact another server.
 *
 * The frame it is drawn in already refuses to load anything. This is for afterwards: a saved SVG is opened in programs
 * that know nothing of that frame. As in cleanHtml.ts, what may stay is listed rather than what must go.
 */
import { tokenize, TokenType } from '@csstools/css-tokenizer'
import { CSS_FUNCTIONS } from '../cleanHtml'

const SVG = 'http://www.w3.org/2000/svg'
const XHTML = 'http://www.w3.org/1999/xhtml'
const MATHML = 'http://www.w3.org/1998/Math/MathML'

/** The HTML a label may hold. */
const LABEL_TAGS = new Set(
  (
    'div span p br hr b i em strong u s sub sup small mark del ins code pre kbd ul ol li a label blockquote ' +
    'h1 h2 h3 h4 h5 h6 table thead tbody tr th td'
  ).split(' '),
)

/** Moving parts can rewrite an address after it was checked. Diagrams hold none of these. */
const BARRED_SVG = new Set(['script', 'animate', 'set', 'animatemotion', 'animatetransform', 'feimage'])

const PICTURE = /^\s*data:image\//i
/** A mark, gradient or shape elsewhere in the same drawing. */
const isPart = (address: string) => /^\s*#/.test(address)
const staysHere = (address: string) => isPart(address) || PICTURE.test(address)

/**
 * CSS without the declarations that could load something. Takes a whole sheet or the inside of a style attribute.
 * It reads tokens, as a browser does, so an address cannot hide behind an escape or a comment.
 */
export function sealCss(css: string): string {
  const out: string[] = []
  let part = ''
  let open = false
  let bad = false
  const tokens = tokenize({ css })
  tokens.forEach((token, i) => {
    const [type, raw] = token
    if (type === TokenType.EOF) return
    if (type === TokenType.OpenCurly) {
      // What stands before a brace is a selector or a condition, and those load nothing.
      out.push(part, raw)
      ;[part, open, bad] = ['', false, false]
      return
    }
    if (type === TokenType.Semicolon || type === TokenType.CloseCurly) {
      if (!bad) out.push(part, type === TokenType.Semicolon ? raw : '')
      if (type === TokenType.CloseCurly) out.push(raw)
      ;[part, open, bad] = ['', false, false]
      return
    }
    // "@import" and its kin end in a semicolon. "@media" opens a brace, so it never gets this far as a bad one.
    if (!open && type === TokenType.AtKeyword) bad = true
    if (type !== TokenType.Whitespace && type !== TokenType.Comment) open = true
    if (type === TokenType.URL && !staysHere(token[4].value)) bad = true
    if (type === TokenType.BadURL || type === TokenType.BadString) bad = true
    if (type === TokenType.Function) {
      const name = token[4].value.toLowerCase()
      if (name === 'url') {
        const next = tokens.slice(i + 1).find(([kind]) => kind !== TokenType.Whitespace && kind !== TokenType.Comment)
        if (!next || next[0] !== TokenType.String || !staysHere(next[4].value)) bad = true
      } else if (name !== 'var' && !CSS_FUNCTIONS.has(name)) bad = true
    }
    part += raw
  })
  if (!bad) out.push(part)
  return out.join('')
}

const isLink = (element: Element) => element.localName === 'a'

/** Works on the drawing itself, which must not be part of a live page yet. */
export function sealDrawing(svg: Element): void {
  for (const element of [svg, ...svg.querySelectorAll('*')]) {
    const tag = element.localName.toLowerCase()
    const known =
      (element.namespaceURI === SVG && !BARRED_SVG.has(tag)) ||
      (element.namespaceURI === XHTML && LABEL_TAGS.has(tag)) ||
      element.namespaceURI === MATHML
    if (!known) {
      element.remove()
      continue
    }
    for (const { name, value } of [...element.attributes]) {
      const plain = name.toLowerCase().replace(/^.*:/, '')
      if (/^on/.test(plain) || /^(?:src|srcset|poster|background|data|action|formaction|ping|base)$/.test(plain)) {
        element.removeAttribute(name)
      } else if (plain === 'href') {
        // A link waits for a click. Everything else that has an address loads it at once.
        const fine = isLink(element) ? /^\s*(?:https?:|mailto:|#)/i.test(value) : staysHere(value)
        if (!fine) element.removeAttribute(name)
      } else if (plain === 'style') {
        const sealed = sealCss(value)
        if (sealed !== value) element.setAttribute(name, sealed)
      } else if (/[(\\]/.test(value) && !/^(?:id|class|title|alt|d|aria-.*|data-.*)$/.test(plain)) {
        if (sealCss(value) !== value) element.removeAttribute(name)
      }
    }
    if (tag === 'style') element.textContent = sealCss(element.textContent ?? '')
    if (tag === 'image' && !element.hasAttribute('href') && !element.hasAttribute('xlink:href')) element.remove()
  }
}

/** Does the text ask for something that is left out? Only used to say so; nothing depends on it. */
export function asksForMore(code: string): boolean {
  return (
    /<\s*(?:img|image|picture|video|audio|iframe|object|embed|link|style)\b/i.test(code) ||
    /@\{[^}]*\bimg["']?\s*:\s*(?!["'\s]*data:)/i.test(code) ||
    /\bthemeCSS\b|@import\b|!\[[^\]]*\]\(/i.test(code) ||
    /\b(?:url|image-set)\s*\(\s*["']?\s*(?!#|data:)/i.test(code)
  )
}
