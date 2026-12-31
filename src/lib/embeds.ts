/**
 * Calculators other websites can show inside their own pages, at /embed/<slug>.
 *
 * These are the only addresses of the site that may stand in a frame; the build
 * writes that rule for each one here (scripts/prerender.ts). vercel.json names
 * them too, and src/test/embeds.test.ts compares the two. An address is on other
 * people's sites for good, so never rename or remove one.
 */
import type { Language } from './i18n'
import { localPath, splitLanguage } from './localePath'

export type Embed = {
  slug: string
  /** Catalogue id of the tool that does the sums. */
  toolId: string
  /** What the tool reads from ?mode=. Its own switch between modes is then hidden. */
  mode?: string
  title: string
  hi: string
  /** Height in pixels until the script fits it. Without the script a longer calculator scrolls in its frame. */
  height: number
}

export const EMBEDS: Embed[] = [
  {
    slug: 'loan-emi',
    toolId: 'finance',
    mode: 'emi',
    title: 'Loan EMI calculator',
    hi: 'लोन EMI कैलकुलेटर',
    height: 1000,
  },
  { slug: 'sip', toolId: 'finance', mode: 'sip', title: 'SIP calculator', hi: 'SIP कैलकुलेटर', height: 1000 },
  {
    slug: 'compound-interest',
    toolId: 'finance',
    mode: 'compound',
    title: 'Compound interest calculator',
    hi: 'चक्रवृद्धि ब्याज कैलकुलेटर',
    height: 1000,
  },
  {
    slug: 'discount',
    toolId: 'finance',
    mode: 'discount',
    title: 'Discount calculator',
    hi: 'छूट कैलकुलेटर',
    height: 900,
  },
  {
    slug: 'percentage',
    toolId: 'convert',
    mode: 'percent',
    title: 'Percentage calculator',
    hi: 'प्रतिशत कैलकुलेटर',
    height: 1000,
  },
  { slug: 'bmi', toolId: 'health', mode: 'bmi', title: 'BMI calculator', hi: 'BMI कैलकुलेटर', height: 900 },
  {
    slug: 'calories',
    toolId: 'health',
    mode: 'calories',
    title: 'Calorie calculator',
    hi: 'कैलोरी कैलकुलेटर',
    height: 1000,
  },
  { slug: 'age', toolId: 'age', title: 'Age calculator', hi: 'उम्र कैलकुलेटर', height: 1000 },
  { slug: 'unit-converter', toolId: 'units', title: 'Unit converter', hi: 'इकाई परिवर्तक', height: 1000 },
  { slug: 'calculator', toolId: 'calculator', title: 'Scientific calculator', hi: 'वैज्ञानिक कैलकुलेटर', height: 1000 },
]

export type EmbedTheme = 'auto' | 'light' | 'dark'

export const embedPath = (embed: Embed): string => `/embed/${embed.slug}`

export const embedTitle = (embed: Embed, language: Language): string => (language === 'hi' ? embed.hi : embed.title)

/** The calculator at an address without its language prefix. */
export function embedForPath(pathname: string): Embed | undefined {
  const slug = /^\/embed\/([\w-]+)\/?$/.exec(pathname)?.[1]
  return EMBEDS.find((embed) => embed.slug === slug)
}

/** The colours the site around the frame asked for. Null outside a frame page, or when it follows the visitor. */
export function embedTheme(place: { pathname: string; search: string }): 'light' | 'dark' | null {
  if (!splitLanguage(place.pathname).path.startsWith('/embed/')) return null
  const theme = new URLSearchParams(place.search).get('theme')
  return theme === 'light' || theme === 'dark' ? theme : null
}

/** Sent to the page around the frame, so it can make the frame as tall as the calculator. */
export const HEIGHT_MESSAGE = 'bitkit-height'

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

export type EmbedChoice = { embed: Embed; language: Language; theme: EmbedTheme; fit: boolean }

export function embedAddress({ embed, language, theme }: Omit<EmbedChoice, 'fit'>, site: string): string {
  return `${site}${localPath(language, embedPath(embed))}${theme === 'auto' ? '' : `?theme=${theme}`}`
}

/** What a site owner pastes into a page. */
export function embedCode(choice: EmbedChoice, site: string, toolPath: string): string {
  const { embed, language, fit } = choice
  const title = escape(embedTitle(embed, language))
  const full = `${site}${localPath(language, toolPath)}${embed.mode ? `?mode=${embed.mode}` : ''}`
  const credit =
    language === 'hi' ? `${title}, <a href="${full}">BitKit</a> से` : `${title} by <a href="${full}">BitKit</a>`
  const lines = [
    `<iframe src="${escape(embedAddress(choice, site))}" title="${title}" height="${embed.height}" loading="lazy" allow="clipboard-write" style="width:100%;max-width:760px;border:0"></iframe>`,
    `<p>${credit}</p>`,
  ]
  if (fit)
    lines.push(
      '<script>',
      "addEventListener('message', function (event) {",
      `  if (!event.data || event.data.type !== '${HEIGHT_MESSAGE}') return`,
      `  document.querySelectorAll('iframe[src^="${site}/"]').forEach(function (frame) {`,
      '    if (frame.contentWindow === event.source) frame.height = Number(event.data.height)',
      '  })',
      '})',
      '</script>',
    )
  return lines.join('\n')
}
