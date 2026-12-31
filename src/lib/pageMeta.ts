/**
 * What the browser tab, bookmarks, search engines and link previews are told
 * about each address. The running app (src/app/PageHead.tsx) and the static
 * pages written at build time (src/prerender) both use this, so they agree.
 */
import { GAME_COUNT, TOOL_COUNT, toolForPath, type ToolMeta } from '../registry'
import { toolText } from './hiTools'
import { LANGUAGES, type Language } from './i18n'
import { embedForPath, embedTitle } from './embeds'
import { jobForPath, jobText } from './jobPages'
import { localPath } from './localePath'
import { SEARCH_TITLES } from './searchTitles'
import { SITE_PAGES } from './sitePages'

export type PageMeta = {
  title: string
  description: string
  /** The one address this page should be filed under. Null keeps it out of search results. */
  canonical: string | null
  /** The same page in every language, without the site's address. Empty when it is kept out of search results. */
  alternates: { language: Language; path: string }[]
  /** The picture a link preview shows. src/prerender/shareCard.tsx draws one per page. */
  image: string
  imageAlt: string
}

/** The size every link preview picture has, public/og.png included. */
export const SHARE_IMAGE = { width: 1200, height: 630 }

export const OG_LOCALE: Record<Language, string> = { en: 'en_US', hi: 'hi_IN' }

const BRAND = 'BitKit'

/** Search results cut a description off at about this length. */
const DESCRIPTION_MAX = 158

/** Adds whole sentences to a short blurb for as long as they fit. */
function fill(blurb: string, sentences: string[]): string {
  let text = /[.!?।]$/.test(blurb) ? blurb : `${blurb}.`
  for (const sentence of sentences) {
    if (text.length + 1 + sentence.length <= DESCRIPTION_MAX) text += ` ${sentence}`
  }
  return text
}

/** What a short description is filled up with. */
const EXTRAS: Record<Language, string[]> = {
  en: ['Free, in your browser, with no account.', 'Works on phones and computers.'],
  hi: ['मुफ़्त, सीधे आपके ब्राउज़र में।', 'खाता बनाने की ज़रूरत नहीं।'],
}

function toolTitle(tool: ToolMeta, language: Language): string {
  if (language === 'hi') return toolText('hi', tool).title
  return SEARCH_TITLES[tool.id] ?? (tool.category === 'Games' ? `${tool.title}: free online game` : tool.title)
}

function toolDescription(tool: ToolMeta, language: Language): string {
  const { blurb } = toolText(language, tool)
  return language === 'en' && tool.category === 'Games'
    ? fill(blurb, ['Play free in your browser, on a phone or a computer.', 'No account needed.'])
    : fill(blurb, EXTRAS[language])
}

/** Pages that show only what is on the visitor's own device, so search engines are kept away from them. */
export const OWN_PAGES: Record<string, Record<Language, { title: string; description: string }>> = {
  '/share': {
    en: { title: 'Shared files', description: 'Open the files you shared with BitKit in a tool.' },
    hi: { title: 'साझा की गई फ़ाइलें', description: 'साझा की गई फ़ाइलें किसी उपकरण में खोलें।' },
  },
  '/my-tools': {
    en: { title: 'My tools', description: 'Put your pinned tools in order, sort them into folders and share a list.' },
    hi: { title: 'मेरे उपकरण', description: 'पिन किए उपकरण क्रम में लगाएँ, फ़ोल्डरों में बाँटें और सूची शेयर करें।' },
  },
  '/recent-results': {
    en: {
      title: 'Recent results',
      description: 'The files and text you made with BitKit in the last 24 hours, on this device.',
    },
    hi: { title: 'हाल के नतीजे', description: 'पिछले 24 घंटे में BitKit से बनी फ़ाइलें और टेक्स्ट, इसी डिवाइस पर।' },
  },
}

/** The page at an address without its language prefix. Hindi pages are filed under their own /hi address. */
export function pageMeta(pathname: string, language: Language): PageMeta {
  const { path, ...words } = pageWords(pathname, language)
  return {
    ...words,
    image: path === null ? '/og.png' : `/og/${language}${path === '/' ? '/home' : path}.png`,
    imageAlt: words.title,
    canonical: path === null ? null : localPath(language, path),
    alternates: path === null ? [] : LANGUAGES.map(({ code }) => ({ language: code, path: localPath(code, path) })),
  }
}

function pageWords(pathname: string, language: Language): { title: string; description: string; path: string | null } {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  const hi = language === 'hi'

  if (path === '/' || path === '') {
    return {
      title: hi
        ? `${BRAND}: ${TOOL_COUNT - GAME_COUNT} निजी उपकरण और ${GAME_COUNT} गेम, बिना अपलोड`
        : `${BRAND}: ${TOOL_COUNT - GAME_COUNT} private tools and ${GAME_COUNT} games, no uploads`,
      description: hi
        ? 'PDF, तस्वीरें, दस्तावेज़, कैलकुलेटर, परिवर्तक, कोड और खेल। सब कुछ आपके ब्राउज़र में चलता है। मुफ़्त, बिना खाते के।'
        : 'Free tools for PDFs, images, documents, calculators, code and games. Everything runs in your browser, with no account and no uploads.',
      path: '/',
    }
  }

  // A calculator for other websites. Search engines should find the tool itself instead.
  const embed = embedForPath(path)
  if (embed) {
    const title = embedTitle(embed, language)
    return {
      title: `${title} | ${BRAND}`,
      description: hi ? `BitKit का ${title}, दूसरी वेबसाइटों के लिए।` : `${title} from ${BRAND}, for other websites.`,
      path: null,
    }
  }

  const job = jobForPath(path)
  if (job) {
    const { title, blurb } = jobText(language, job)
    return { title: `${title} | ${BRAND}`, description: fill(blurb, EXTRAS[language]), path: job.path }
  }

  const tool = toolForPath(path)
  if (tool) {
    return {
      title: `${toolTitle(tool, language)} | ${BRAND}`,
      description: toolDescription(tool, language),
      path: tool.path,
    }
  }

  const page = SITE_PAGES.find((entry) => entry.path === path)
  if (page) {
    const copy = hi ? page.hi : page
    return { title: `${copy.title} | ${BRAND}`, description: copy.description, path: page.path }
  }

  if (Object.hasOwn(OWN_PAGES, path)) {
    const { title, description } = OWN_PAGES[path][language]
    return { title: `${title} | ${BRAND}`, description, path: null }
  }

  return {
    title: `${hi ? 'पेज नहीं मिला' : 'Page not found'} | ${BRAND}`,
    description: hi
      ? 'यह पेज मौजूद नहीं है।'
      : 'This page does not exist. The link may be old, or the tool may have moved.',
    path: null,
  }
}
