/**
 * Documents that hold somebody else's HTML, for showing in an <iframe>.
 *
 * The frame is the second lock. cleanHtml takes out everything that would load
 * from another server or run; the policy here makes the browser refuse it even
 * if something slips past, and the frame keeps the document's own look from
 * spilling over the rest of the app.
 */

type PolicyOptions = {
  /** Let the app's own font files through. Only for HTML that has been cleaned. */
  appFonts?: boolean
  /** Let pictures, styles and fonts come from any site. Only after the visitor has asked for it. */
  remote?: boolean
}

/** A Content-Security-Policy under which a document can draw itself but contact nobody. */
export function offlinePolicy({ appFonts = false, remote = false }: PolicyOptions = {}): string {
  const sites = remote ? ' https: http:' : ''
  return [
    "default-src 'none'",
    `img-src data: blob:${sites}`,
    'media-src data: blob:',
    `font-src data:${appFonts ? " 'self'" : ''}${sites}`,
    `style-src 'unsafe-inline'${sites}`,
    "form-action 'none'",
  ].join('; ')
}

/** Sandbox flags to go with it: no scripts and no forms, but a clicked link may open a new tab. */
export const FRAME_SANDBOX = 'allow-same-origin allow-popups allow-popups-to-escape-sandbox'

export const FRAME_STYLE_ID = 'frame-style'

/**
 * An empty page to put cleaned HTML into.
 *
 * The base address makes "#part" mean this document rather than the page
 * around it, and stops a stray picture name from being looked up on our site.
 */
export function frameShell(): string {
  return (
    '<!doctype html><html><head><meta charset="utf-8">' +
    `<meta http-equiv="Content-Security-Policy" content="${offlinePolicy({ appFonts: true })}">` +
    '<meta name="referrer" content="no-referrer">' +
    '<base href="about:srcdoc" target="_blank">' +
    `<style id="${FRAME_STYLE_ID}"></style></head><body></body></html>`
  )
}

/** Rules every frame starts from. The height follows the content, so the frame itself must never scroll. */
const FRAME_BASE = `
:root { color-scheme: light; }
html, body { margin: 0; padding: 0; background: transparent; }
body { display: flow-root; overflow: hidden; }
img { max-width: 100%; }
`

/** Puts cleaned HTML and its CSS into a loaded frame. */
export function fillFrame(doc: Document, html: string, css: string, lang: string): void {
  doc.documentElement.lang = lang
  const style = doc.getElementById(FRAME_STYLE_ID)
  if (style) style.textContent = FRAME_BASE + css
  doc.body.innerHTML = html
  for (const link of doc.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')) link.target = '_self'
}

/** Follows a link to another part of the same document. The page around the frame does the scrolling. */
export function followAnchor(event: MouseEvent): void {
  const link = (event.target as Element | null)?.closest?.('a[href^="#"]')
  if (!link) return
  event.preventDefault()
  let id = link.getAttribute('href')!.slice(1)
  try {
    id = decodeURIComponent(id)
  } catch {
    // A stray % is part of the name.
  }
  link.ownerDocument.getElementById(id)?.scrollIntoView({ block: 'start' })
}

const APP_TOKENS = [
  '--bg',
  '--bg-elev',
  '--bg-mute',
  '--ink',
  '--muted',
  '--line',
  '--line-strong',
  '--accent',
  '--accent-strong',
  '--font-ui',
  '--font-display',
  '--font-mono',
]

/** The app's fonts, with addresses that still work inside the frame. */
function appFontFaces(): string {
  const faces: string[] = []
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      continue // Added by a browser extension, and not ours to read.
    }
    const base = sheet.href ?? document.baseURI
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue
      faces.push(rule.cssText.replace(/url\("([^"]+)"\)/g, (_m, url: string) => `url("${new URL(url, base).href}")`))
    }
  }
  return faces.join('\n')
}

/**
 * CSS that makes a frame read like the rest of the app, in whichever theme is
 * on. The values are copied because a frame does not inherit them.
 */
export function appThemeCss(): string {
  const root = getComputedStyle(document.documentElement)
  const tokens = APP_TOKENS.map((name) => `${name}: ${root.getPropertyValue(name).trim()};`).join(' ')
  return `${appFontFaces()}
:root { color-scheme: ${root.colorScheme || 'light'}; ${tokens} font-size: ${root.fontSize}; }
body { color: var(--ink); font: 0.9375rem/1.6 var(--font-ui); -webkit-font-smoothing: antialiased; overflow-wrap: anywhere; }
a { color: var(--accent-strong); text-decoration-thickness: 1px; text-underline-offset: 3px; }
h1, h2, h3, h4 { font-family: var(--font-display); font-weight: 650; letter-spacing: -0.022em; line-height: 1.15; }
hr { border: 0; border-top: 1px solid var(--line); margin: 1rem 0; }
code, kbd, samp, pre { font-family: var(--font-mono); font-size: 0.9em; }
pre { background: var(--bg-mute); padding: 0.8rem; border-radius: 8px; overflow: auto; }
pre code { font-size: inherit; }
p > code, li > code, td > code { padding: 0.1em 0.38em; border: 1px solid var(--line); border-radius: 6px; background: var(--bg-mute); }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid var(--line); padding: 0.4rem 0.55rem; }
body > :first-child { margin-top: 0; }
body > :last-child { margin-bottom: 0; }
`
}
