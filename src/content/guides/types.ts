export type GuideText = {
  /** One or two sentences under the heading: who this is for and what they end up with. */
  intro: string
  steps: { title: string; text: string }[]
  /** Short pieces of advice, shown as a list. */
  tips: string[]
  questions: { q: string; a: string }[]
}

/**
 * One guide. Its heading and search description live in src/lib/sitePages.ts,
 * under the address /guides/<slug>. Every text may use the marks RichText
 * knows, such as [[compress]] for a link to a tool.
 */
export type Guide = {
  slug: string
  /** The tools it uses, main one first. */
  tools: string[]
  /** The day the text last changed, as YYYY-MM-DD. */
  updated: string
  en: GuideText
  hi: GuideText
}
