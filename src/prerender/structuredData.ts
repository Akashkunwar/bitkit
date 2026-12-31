import { plainText } from '../app/pages/richTextMarks'
import { toolText } from '../lib/hiTools'
import { makeTranslator, type Language } from '../lib/i18n'
import { jobForPath, jobText } from '../lib/jobPages'
import { localPath } from '../lib/localePath'
import type { PageHelp } from '../lib/pageHelp'
import type { PageMeta } from '../lib/pageMeta'
import { CATEGORIES, CATEGORY_META, getTool, toolForPath, type ToolCategory } from '../registry'

/** The nearest names schema.org and search engines know for our categories. */
const KIND: Record<ToolCategory, string> = {
  Document: 'BusinessApplication',
  Image: 'MultimediaApplication',
  Calculators: 'UtilitiesApplication',
  Business: 'BusinessApplication',
  Time: 'UtilitiesApplication',
  Files: 'UtilitiesApplication',
  Writing: 'UtilitiesApplication',
  Media: 'MultimediaApplication',
  Data: 'BusinessApplication',
  Design: 'DesignApplication',
  Social: 'SocialNetworkingApplication',
  Developer: 'DeveloperApplication',
  Explore: 'UtilitiesApplication',
  Games: 'GameApplication',
  Site: 'UtilitiesApplication',
}

/**
 * The page described for search engines (schema.org, as JSON-LD): what the tool
 * is, where it sits on the site, and its questions. Only says what the page
 * itself shows. There are no ratings, because nobody has rated anything.
 */
export function structuredData(
  meta: PageMeta,
  language: Language,
  path: string,
  help: PageHelp | null,
  site: string,
): object | null {
  if (meta.canonical === null) return null
  const url = site + meta.canonical
  const address = (to: string) => site + localPath(language, to)
  const t = makeTranslator(language)

  if (path === '/') {
    return {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'BitKit',
      url,
      description: meta.description,
      inLanguage: language,
    }
  }

  const tool = toolForPath(path)
  const job = jobForPath(path)
  const category = tool?.category ?? CATEGORIES.find((name) => CATEGORY_META[name].path === path)
  const trail: { name: string; to: string }[] = [{ name: t('nav.home'), to: '/' }]
  if (category && category !== 'Site') trail.push({ name: t(`category.${category}`), to: CATEGORY_META[category].path })
  if (tool) trail.push({ name: toolText(language, tool).title, to: tool.path })
  if (job) trail.push({ name: jobText(language, job).title, to: job.path })
  if (!category) trail.push({ name: meta.title.replace(/ \| BitKit$/, ''), to: path })

  const graph: object[] = [
    {
      '@type': 'BreadcrumbList',
      itemListElement: trail.map(({ name, to }, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name,
        item: address(to),
      })),
    },
  ]
  if (tool) {
    graph.unshift({
      // Search engines read a game on its own as something sold in a shop.
      '@type': tool.category === 'Games' ? ['VideoGame', 'WebApplication'] : 'WebApplication',
      name: trail[trail.length - 1].name,
      url,
      description: meta.description,
      image: site + meta.image,
      applicationCategory: KIND[tool.category],
      operatingSystem: 'Any',
      browserRequirements: 'Requires JavaScript',
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      inLanguage: language,
    })
  }
  if (help?.questions?.length) {
    const named = (id: string) => {
      const other = getTool(id)
      return other ? toolText(language, other).title : id
    }
    graph.push({
      '@type': 'FAQPage',
      mainEntity: help.questions.map(({ q, a }) => ({
        '@type': 'Question',
        name: q,
        acceptedAnswer: { '@type': 'Answer', text: plainText(a, named) },
      })),
    })
  }
  return { '@context': 'https://schema.org', '@graph': graph }
}
