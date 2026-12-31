/** The words of an EPUB book, chapter by chapter. An EPUB is a ZIP of web pages with a list of the order to read them. */

import { unzip } from './zipRead'

export type Chapter = { title: string; text: string }

export class EpubError extends Error {
  constructor(readonly code: 'locked' | 'broken') {
    super(code)
    this.name = 'EpubError'
  }
}

const WANTED = /(?:\.opf|\.ncx|\.x?html?|\.xml)$/i

/** Fonts are often scrambled in books that anybody may open. Anything else that is encrypted means a locked book. */
const FONT_SCRAMBLING = /idpf\.org\/2008\/embedding|ns\.adobe\.com\/pdf\/enc#RC/

const BLOCKS = new Set(
  (
    'address article aside blockquote body caption dd div dl dt figcaption figure footer form h1 h2 h3 h4 h5 h6 ' +
    'header hr li main nav ol p pre section table td th tr ul'
  ).split(' '),
)
const SKIPPED = new Set('audio head math nav rp rt script style svg template title video'.split(' '))
/** Page numbers of the printed book, and the little numbers that point to footnotes. */
const NOT_READ = /\b(?:doc-)?(?:pagebreak|noteref)\b/

const name = (node: Element) => node.localName.toLowerCase()
const kind = (node: Element) => `${node.getAttribute('epub:type') ?? ''} ${node.getAttribute('role') ?? ''}`
const tidy = (text: string) => text.replace(/\s+/g, ' ').trim()

export function parse(source: string): Document {
  const strict = new DOMParser().parseFromString(source, 'application/xhtml+xml')
  // Many books are not quite right as XML. A browser reads them as ordinary web pages.
  return strict.getElementsByTagName('parsererror').length
    ? new DOMParser().parseFromString(source, 'text/html')
    : strict
}

const parseXml = (source: string) => new DOMParser().parseFromString(source, 'application/xml')

const all = (root: Document | Element, wanted: string) =>
  [...root.getElementsByTagName('*')].filter((node) => name(node) === wanted)

/** The paragraphs of a page, cut wherever one of `places` begins. The first part has no place. */
function readPage(page: Document, places: Set<string>): { place: string | null; text: string; heading: string }[] {
  type Part = { place: string | null; paragraphs: string[]; heading: string }
  let part: Part = { place: null, paragraphs: [], heading: '' }
  const parts = [part]
  let line = ''
  const endLine = () => {
    const words = tidy(line)
    if (words) part.paragraphs.push(words)
    line = ''
  }
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE) {
      line += node.textContent ?? ''
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const element = node as Element
    const tag = name(element)
    const id = element.getAttribute('id') ?? (tag === 'a' ? element.getAttribute('name') : null)
    if (id && places.has(id)) {
      endLine()
      part = { place: id, paragraphs: [], heading: '' }
      parts.push(part)
    }
    if (SKIPPED.has(tag) || element.hasAttribute('hidden') || NOT_READ.test(kind(element))) return
    if (tag === 'br') {
      line += ' '
      return
    }
    const block = BLOCKS.has(tag)
    if (block) endLine()
    element.childNodes.forEach(walk)
    if (block) {
      if (/^h[1-6]$/.test(tag) && !part.heading) part.heading = tidy(line)
      endLine()
    }
  }
  walk(page.body ?? page.documentElement)
  endLine()
  return parts.map(({ place, paragraphs, heading }) => ({ place, heading, text: paragraphs.join('\n\n') }))
}

/** Joins an address in a book to the folder of the file it stands in. */
export function resolvePath(from: string, href: string): string {
  const parts = from.split('/').slice(0, -1)
  let path = href.split('#')[0]
  try {
    path = decodeURIComponent(path)
  } catch {
    /* a stray % sign; the name is used as it stands */
  }
  for (const step of path.split('/')) {
    if (step === '..') parts.pop()
    else if (step && step !== '.') parts.push(step)
  }
  return parts.join('/')
}

type Entry = { path: string; place: string | null; title: string }

const entry = (from: string, href: string, title: string): Entry => ({
  path: resolvePath(from, href),
  place: href.includes('#') ? href.slice(href.indexOf('#') + 1) : null,
  title: tidy(title),
})

/** The table of contents: the newer kind is a web page, the older one an NCX file. */
function contents(from: string, source: string): Entry[] {
  if (/<(?:\w+:)?ncx\b/i.test(source)) {
    return all(parseXml(source), 'navpoint').map((point) => {
      const label = all(point, 'text')[0]?.textContent ?? ''
      return entry(from, all(point, 'content')[0]?.getAttribute('src') ?? '', label)
    })
  }
  const lists = all(parse(source), 'nav')
  const toc = lists.find((list) => /\b(?:doc-)?toc\b/.test(kind(list))) ?? lists[0]
  if (!toc) return []
  return all(toc, 'a').map((link) => entry(from, link.getAttribute('href') ?? '', link.textContent ?? ''))
}

export type EpubPackage = {
  /** The pages of the book in reading order. */
  order: string[]
  toc: Entry[]
  title: string
}

/** The list of what is in a book, from its text files. Rejects a book with copy protection. */
export function readPackage(files: Map<string, string>): EpubPackage {
  const scrambled = files.get('META-INF/encryption.xml')
  if (scrambled) {
    const methods = all(parseXml(scrambled), 'encryptionmethod').map((node) => node.getAttribute('Algorithm') ?? '')
    if (methods.some((method) => !FONT_SCRAMBLING.test(method))) throw new EpubError('locked')
  }
  const opf =
    all(parseXml(files.get('META-INF/container.xml') ?? '<x/>'), 'rootfile')[0]?.getAttribute('full-path') ??
    [...files.keys()].find((path) => /\.opf$/i.test(path)) ??
    ''
  const book = files.get(opf)
  if (!book) throw new EpubError('broken')

  const list = parseXml(book)
  const items = new Map(all(list, 'item').map((item) => [item.getAttribute('id') ?? '', item]))
  const pathOf = (item: Element | undefined) => (item ? resolvePath(opf, item.getAttribute('href') ?? '') : '')
  const spine = all(list, 'spine')[0]
  const order = all(list, 'itemref')
    .filter((ref) => ref.getAttribute('linear') !== 'no')
    .map((ref) => pathOf(items.get(ref.getAttribute('idref') ?? '')))

  const nav = [...items.values()].find((item) => /\bnav\b/.test(item.getAttribute('properties') ?? ''))
  const ncx =
    items.get(spine?.getAttribute('toc') ?? '') ??
    [...items.values()].find((item) => item.getAttribute('media-type') === 'application/x-dtbncx+xml')
  let toc: Entry[] = []
  for (const path of [pathOf(nav), pathOf(ncx)]) {
    const source = files.get(path)
    if (!toc.length && source) toc = contents(path, source).filter((item) => item.title)
  }
  return { order, toc, title: tidy(all(list, 'title')[0]?.textContent ?? '') }
}

export async function epubChapters(bytes: Uint8Array): Promise<Chapter[]> {
  const files = new Map<string, string>()
  for (const { name, data } of await unzip(bytes, (path) => WANTED.test(path))) {
    files.set(name, new TextDecoder().decode(data))
  }
  const { order, toc } = readPackage(files)

  const chapters: Chapter[] = []
  for (const path of order) {
    const source = files.get(path)
    if (!source) continue
    const here = toc.filter((item) => item.path === path)
    const places = new Set(here.flatMap((item) => (item.place ? [item.place] : [])))
    readPage(parse(source), places).forEach((part, index) => {
      const listed =
        here.find((item) => item.place === part.place) ?? (index === 0 && !places.size ? here[0] : undefined)
      if (!part.text) return
      const last = chapters[chapters.length - 1]
      // A long chapter can be spread over several files, and only the first is in the table of contents.
      if (!listed && last && toc.length) last.text += `\n\n${part.text}`
      else chapters.push({ title: listed?.title ?? part.heading, text: part.text })
    })
  }
  return chapters
}
