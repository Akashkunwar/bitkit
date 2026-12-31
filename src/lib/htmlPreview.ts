/**
 * Pasted HTML, made ready to look at in a sealed frame.
 *
 * It keeps its own look, but nothing in it runs, and nothing in it is fetched
 * from another site unless the visitor asks: an email that is only looked at
 * must not tell its sender so. The policy in the page is what stops the
 * browser. The rest covers what a policy does not: hints that open a
 * connection early, refreshes, and links that would replace the preview.
 */
import { offlinePolicy } from './safeFrame'

/** No scripts, no forms, no access to BitKit. A link that is pressed opens in a tab of its own. */
export const PREVIEW_SANDBOX = 'allow-popups allow-popups-to-escape-sandbox'

/** Where an address is loaded without a press. */
const LOADS = ['src', 'poster', 'background', 'href'] as const
/** In a drawing, these can put an address into another attribute. */
const MOVES = /^(?:to|from|by|values)$/
const DROPPED = [
  'base',
  // The page's own policy would keep blocking after the visitor said yes. Ours is the stricter one.
  'meta[http-equiv="content-security-policy" i]',
  'meta[http-equiv="refresh" i]',
  'meta[name="referrer" i]',
  // Preconnect and its kin reach the other site whatever the policy says.
  'link:not([rel~="stylesheet" i])',
].join(',')
const EMBEDDED = 'iframe, frame, object, embed, video, audio, video source, audio source, track, script'
const CSS_ESCAPE = /\\([\da-f]{1,6})\s?/gi
const CSS_ADDRESS = /(url\(\s*["']?|@import\s+["'])([^"')\s]+)/gi

export type HtmlPreview = {
  /** For the frame's `srcdoc`. */
  page: string
  /** Sites its pictures, styles and fonts come from. */
  hosts: string[]
}

/** The document and every template in it. A template can turn into part of the page when it is read again. */
function* rootsOf(root: ParentNode): Generator<ParentNode> {
  yield root
  for (const template of root.querySelectorAll('template')) yield* rootsOf(template.content)
}

/** A full address where one can be worked out. The frame itself stands at no address, so "//host" means nothing in it. */
function fullAddress(value: string, base: string | null): string {
  const address = value.trim()
  if (!address || address.startsWith('#') || /^[a-z][a-z\d+.-]*:/i.test(address)) return address
  try {
    return new URL(address, base ?? undefined).href
  } catch {
    return address.startsWith('//') ? `https:${address}` : address
  }
}

function readBase(doc: Document): string | null {
  const href = doc.querySelector('base[href]')?.getAttribute('href')?.trim()
  if (!href) return null
  try {
    const url = new URL(href.startsWith('//') ? `https:${href}` : href)
    return /^https?:$/.test(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

/** Reading HTML back drops the first line break of these, so there has to be one to drop. */
function keepFirstBreak(root: ParentNode): void {
  for (const element of root.querySelectorAll('pre, textarea, listing')) {
    const first = element.firstChild
    if (first?.nodeType === Node.TEXT_NODE && first.nodeValue?.startsWith('\n'))
      first.nodeValue = `\n${first.nodeValue}`
  }
}

export function htmlPreview(html: string, { remote = false } = {}): HtmlPreview {
  // A parsed document is only read: it runs nothing and fetches nothing.
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const base = readBase(doc)
  const hosts = new Set<string>()
  const note = (address: string) => {
    if (!/^\s*https?:/i.test(address)) return
    try {
      hosts.add(new URL(address).host)
    } catch {
      // Not an address after all, so nothing will be fetched.
    }
  }
  const noteAll = (text: string) => {
    for (const [address] of text.matchAll(/https?:\/\/[^\s"'()\\;,]+/gi)) note(address)
  }
  const loaded = (value: string) => {
    const address = fullAddress(value, base)
    note(address)
    return address
  }
  const css = (text: string) => {
    const full = text.replace(CSS_ADDRESS, (_all, open: string, value: string) => open + fullAddress(value, base))
    // Any address counts, so that one written in a way not foreseen here is still named.
    const plain = full.replace(/@namespace[^;]*;/gi, '').replace(CSS_ESCAPE, (all, hex: string) => {
      const code = parseInt(hex, 16)
      return code && code <= 0x10ffff ? String.fromCodePoint(code) : all
    })
    noteAll(plain)
    return full
  }

  for (const root of rootsOf(doc)) {
    for (const element of root.querySelectorAll(DROPPED)) element.remove()
    for (const element of root.querySelectorAll(EMBEDDED)) {
      for (const name of ['src', 'srcdoc', 'data']) element.removeAttribute(name)
    }
    for (const link of root.querySelectorAll('a, area')) {
      link.removeAttribute('ping')
      link.removeAttribute('target')
      for (const name of ['href', 'xlink:href']) {
        const value = link.getAttribute(name)
        if (value === null) continue
        const address = fullAddress(value, base)
        if (address.startsWith('#')) continue
        if (/^(?:https?|mailto|tel):/i.test(address)) {
          link.setAttribute(name, address)
          link.setAttribute('target', '_blank')
          link.setAttribute('rel', 'noopener noreferrer')
        } else link.removeAttribute(name)
      }
    }
    for (const name of LOADS) {
      for (const element of root.querySelectorAll(`[${name}]:not(a, area)`)) {
        element.setAttribute(name, loaded(element.getAttribute(name)!))
      }
    }
    for (const element of root.querySelectorAll('link')) {
      // One link can ask for a style sheet and an early connection at once.
      element.setAttribute(
        'rel',
        /\balternate\b/i.test(element.getAttribute('rel')!) ? 'alternate stylesheet' : 'stylesheet',
      )
    }
    for (const element of root.querySelectorAll('svg *')) {
      for (const { name, value } of [...element.attributes]) {
        // No selector finds xlink:href in every browser, because it has a namespace.
        if (name === 'xlink:href' && element.localName !== 'a') element.setAttribute(name, loaded(value))
        else if (/url\(/i.test(value) ? name !== 'style' : MOVES.test(name)) noteAll(value)
      }
    }
    for (const element of root.querySelectorAll('[srcset]')) {
      const list = element.getAttribute('srcset')!
      // A data: address has commas of its own, and nothing in it to complete.
      if (/data:/i.test(list)) for (const [address] of list.matchAll(/https?:\/\/\S+/gi)) note(address)
      else {
        const parts = list.split(/,\s+|,(?=\S+\s)/).filter((part) => part.trim())
        element.setAttribute('srcset', parts.map((part) => part.trim().replace(/^\S+/, loaded)).join(', '))
      }
    }
    for (const element of root.querySelectorAll('[style]')) {
      const style = element.getAttribute('style')!
      const full = css(style)
      if (full !== style) element.setAttribute('style', full)
    }
    for (const element of root.querySelectorAll('style')) {
      const full = css(element.textContent ?? '')
      if (full !== element.textContent) element.textContent = full
    }
    keepFirstBreak(root)
  }

  const meta = (attributes: Record<string, string>) => {
    const element = doc.createElement('meta')
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value)
    return element
  }
  const home = doc.createElement('base')
  // Makes "#part" mean this page, and a bare file name mean nothing.
  home.setAttribute('href', 'about:srcdoc')
  // First of all: a policy only covers what comes after it.
  doc.head.prepend(
    meta({ 'http-equiv': 'Content-Security-Policy', content: offlinePolicy({ remote }) }),
    meta({ 'http-equiv': 'x-dns-prefetch-control', content: 'off' }),
    meta({ name: 'referrer', content: 'no-referrer' }),
    home,
  )
  // Without its doctype a page is laid out by the rules of 1998, and one without any was meant to be.
  const type = doc.doctype ? new XMLSerializer().serializeToString(doc.doctype) : ''
  return { page: type + doc.documentElement.outerHTML, hosts: [...hosts].sort() }
}
