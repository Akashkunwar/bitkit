import { LANGUAGES, type Language } from './i18n'
import { OG_LOCALE, SHARE_IMAGE, type PageMeta } from './pageMeta'
import { siteUrl } from './siteUrl'

/** Updates the matching tag, adding or removing it as needed. */
function put(selector: string, create: () => HTMLElement, attribute: string, value: string | null): void {
  const found = document.head.querySelector(selector)
  if (value === null) {
    found?.remove()
    return
  }
  const node = found ?? document.head.appendChild(create())
  if (node.getAttribute(attribute) !== value) node.setAttribute(attribute, value)
}

function meta(kind: 'name' | 'property', key: string, value: string | null): void {
  const create = () => {
    const node = document.createElement('meta')
    node.setAttribute(kind, key)
    return node
  }
  put(`meta[${kind}="${key}"]`, create, 'content', value)
}

function link(rel: string, language: string | null, href: string | null): void {
  const create = () => {
    const node = document.createElement('link')
    node.rel = rel
    if (language) node.hreflang = language
    return node
  }
  put(`link[rel="${rel}"]${language ? `[hreflang="${language}"]` : ''}`, create, 'href', href)
}

/** Everything about the page except its title, which a running timer may have replaced. */
export function writeHead(page: PageMeta, language: Language): void {
  const address = page.canonical === null ? null : siteUrl() + page.canonical
  meta('name', 'description', page.description)
  meta('name', 'robots', address ? null : 'noindex')
  meta('property', 'og:title', page.title)
  meta('property', 'og:description', page.description)
  meta('property', 'og:url', address)
  meta('property', 'og:locale', OG_LOCALE[language])
  meta('property', 'og:image', siteUrl() + page.image)
  meta('property', 'og:image:type', 'image/png')
  meta('property', 'og:image:width', String(SHARE_IMAGE.width))
  meta('property', 'og:image:height', String(SHARE_IMAGE.height))
  meta('property', 'og:image:alt', page.imageAlt)
  link('canonical', null, address)
  for (const { code } of LANGUAGES) {
    const other = page.alternates.find((entry) => entry.language === code)
    link('alternate', code, other ? siteUrl() + other.path : null)
  }
  link('alternate', 'x-default', page.alternates.length ? siteUrl() + page.alternates[0].path : null)

  // Written into the static page about that page alone (src/prerender/structuredData.ts).
  // Search engines load every address by itself, so after moving on it only has to go.
  const data = document.head.querySelector<HTMLElement>('script[type="application/ld+json"]')
  if (data && data.dataset.page !== page.canonical) data.remove()
}
