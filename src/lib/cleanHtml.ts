/**
 * Makes HTML from a note, a pasted page or an opened file safe to show.
 *
 * Two promises are kept here. Nothing in it can run, and nothing in it can
 * make the browser contact another server: opening a file must not tell
 * whoever wrote it that it was opened. What may stay is listed, rather than
 * what must go, so a way of loading things that browsers add later starts out
 * blocked.
 */
import DOMPurify from 'dompurify'
import type { Config } from 'dompurify'

const PURIFY: Config = {
  USE_PROFILES: { html: true },
  FORBID_TAGS: [
    'script',
    'style',
    'template',
    'iframe',
    'object',
    'embed',
    'form',
    'input',
    'button',
    'video',
    'audio',
    'source',
    'track',
    'link',
    'meta',
    'base',
  ],
  ALLOW_DATA_ATTR: false,
}

const ATTRIBUTES = new Set(
  (
    'align alt bgcolor border cellpadding cellspacing cite class clear color colspan coords datetime dir face ' +
    'headers height hidden high href hreflang id label lang low max min name noshade nowrap open optimum reversed ' +
    'role rowspan scope shape size span src start style summary title translate type usemap valign value width'
  ).split(' '),
)

/** Where href and src mean what they usually do. `href` waits for a click; `src` loads at once. */
const LINKS = new Set(['A', 'AREA'])

const NOWHERE = ['https://nowhere.invalid', 'http://nowhere.invalid']

/**
 * True for a data: URL or a plain file name. Resolved the way a browser would, so "ht\ntp:" and "\\host" fool nobody.
 * Two starting points, because "https:host/a.png" is a file name to a page on https and an address to any other.
 */
function isLocalUrl(value: string): boolean {
  return NOWHERE.every((base) => {
    try {
      const url = new URL(value, base)
      return url.protocol === 'data:' || url.protocol === 'blob:' || url.origin === base
    } catch {
      return false
    }
  })
}

/** Every CSS function a document may use. url(), image-set() and their kin are absent on purpose. */
export const CSS_FUNCTIONS = new Set(
  (
    'rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix light-dark calc min max clamp minmax repeat fit-content ' +
    'linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient ' +
    'repeating-conic-gradient matrix rotate scale scalex scaley skew skewx skewy translate translatex translatey ' +
    'counter counters cubic-bezier steps blur brightness contrast drop-shadow grayscale hue-rotate invert opacity ' +
    'saturate sepia circle ellipse inset polygon rect'
  ).split(' '),
)

const LOCAL_URL_OR_STRING =
  /url\(\s*(?:"data:[^"\\\n]*"|'data:[^'\\\n]*'|data:[^"'()\\\s]*)\s*\)|"(?:[^"\\\n]|\\[^])*"|'(?:[^'\\\n]|\\[^])*'/gi

/**
 * Can this CSS be applied without the browser fetching anything? Pictures and
 * fonts written into it as data: URLs are fine. A var() can stand for anything,
 * so allow it only where every custom property has been through here too.
 */
export function cssLoadsNothing(css: string, { vars = false } = {}): boolean {
  // Read from left to right in one go, as a browser does, so that quotes inside quotes cannot hide an address.
  const code = css.replace(LOCAL_URL_OR_STRING, ' ')
  // An escape or a comment outside a string can disguise a word, so anything using them is refused unread.
  if (/["'\\]|\/\*/.test(code)) return false
  return [...code.matchAll(/([\w-]*)\(/g)].every(
    ([, name]) => CSS_FUNCTIONS.has(name.toLowerCase()) || (vars && name.toLowerCase() === 'var'),
  )
}

/** `fixed` could cover the page around the document; heights taken from the window make no sense on a sheet of paper. */
function belongsInDocument(name: string, value: string): boolean {
  if (name === 'position') return value !== 'fixed' && value !== 'sticky'
  return !/\d(?:d|s|l)?v(?:h|b|i|min|max)\b/i.test(value)
}

function cleanStyle(element: HTMLElement): void {
  const { style } = element
  const names = Array.from({ length: style.length }, (_, i) => style.item(i))
  for (const name of names) {
    const value = style.getPropertyValue(name)
    // A value that reads back empty is one the browser has yet to work out, from a var() we cannot see into.
    const keep = !name.startsWith('--') && value && cssLoadsNothing(value) && belongsInDocument(name, value)
    if (!keep) style.removeProperty(name)
  }
  if (!style.length || !cssLoadsNothing(style.cssText)) element.removeAttribute('style')
}

export function cleanHtml(html: string): string {
  // The purifier parses into a document of its own that never loads anything, and the rest is done there too.
  const body = DOMPurify.sanitize(html, { ...PURIFY, RETURN_DOM: true }) as HTMLElement
  for (const element of body.querySelectorAll<HTMLElement>('*')) {
    for (const { name, value } of [...element.attributes]) {
      const allowed =
        name.startsWith('aria-') ||
        (ATTRIBUTES.has(name) &&
          (name !== 'href' || LINKS.has(element.tagName)) &&
          (name !== 'src' || (element.tagName === 'IMG' && isLocalUrl(value))))
      if (!allowed) element.removeAttribute(name)
    }
    if (element.hasAttribute('style')) cleanStyle(element)
  }
  return body.innerHTML
}

/**
 * Cleaned HTML ready to join the page itself. A picture kept by its file name
 * still works beside a saved copy of the document, but here the browser would
 * ask our own site for it, and the name can say a lot about the file.
 */
export function withoutFileNames(html: string): string {
  const { body } = document.implementation.createHTMLDocument('')
  body.innerHTML = html
  for (const image of body.querySelectorAll('img')) {
    if (!/^\s*(?:data|blob):/i.test(image.getAttribute('src') ?? '')) image.removeAttribute('src')
  }
  return body.innerHTML
}

/** Takes out of a rule or an element only the declarations that could load something. */
function dropLoads(style: CSSStyleDeclaration): void {
  if (cssLoadsNothing(style.cssText, { vars: true })) return
  for (const name of Array.from({ length: style.length }, (_, i) => style.item(i))) {
    const value = style.getPropertyValue(name)
    if (!value || !cssLoadsNothing(value, { vars: true })) style.removeProperty(name)
  }
  if (!cssLoadsNothing(style.cssText, { vars: true })) style.cssText = ''
}

/**
 * The same promise for a whole style sheet written by a converter, such as the
 * one Word files go through, which copies text from the file into its CSS.
 * Rules that load something, or that reach outside `.scope`, are left out.
 */
export function cleanSheet(css: string, scope: string): string {
  // A constructed sheet is parsed but never applied, so reading it loads nothing.
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  const own = new RegExp(`^[a-z]*\\.${scope}(?![a-z0-9])`, 'i')
  const kept: string[] = []
  for (const rule of sheet.cssRules) {
    if (rule instanceof CSSFontFaceRule) {
      if (cssLoadsNothing(rule.style.cssText)) kept.push(rule.cssText)
    } else if (rule instanceof CSSStyleRule && !rule.cssRules?.length) {
      if (!rule.selectorText.split(',').every((part) => own.test(part.trim()))) continue
      dropLoads(rule.style)
      kept.push(rule.cssText)
    }
  }
  return kept.join('\n')
}

/** And for the elements that go with it. Run it before they join the page. */
export function dropElementLoads(root: HTMLElement): void {
  for (const element of root.querySelectorAll<HTMLElement | SVGElement>('[style]')) dropLoads(element.style)
}
