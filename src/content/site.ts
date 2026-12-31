/**
 * Facts about the site itself: where the code lives and who runs it. The
 * About, Terms, Privacy and Roadmap pages, the footer and the README read them
 * from here, so each one is written down once.
 */

/** Where anyone can read the code and open an issue. */
export const SOURCE_URL = 'https://github.com/Akashkunwar/bitkit'

/**
 * OWNER: only you know these, so they are empty on purpose. Nothing about an
 * empty one is shown. Fill one in and it appears where the comment says.
 */
export const OWNER_FACTS = {
  /** The person or company that runs the site. Shown on About and Terms. */
  operator: '',
  /** An address for questions about terms or privacy. Shown on About and Terms. */
  contactEmail: '',
  /** The country whose law covers the terms, for example 'India'. Shown on Terms. */
  country: '',
  /** A page where people can support the project, starting https://. Shown on About. */
  supportUrl: '',
  /** A public board where people vote, such as GitHub Discussions, starting https://. Until then Roadmap opens IDEAS_URL. */
  votingUrl: '',
}

/** Opens a new issue on the source code site with the title already filled in. */
export function newIssueUrl(title: string, body = ''): string {
  return `${SOURCE_URL}/issues/new?${new URLSearchParams(body ? { title, body } : { title })}`
}

/** Every open idea, most wanted first. Works without setting anything up on the source code site. */
export const IDEAS_URL = `${SOURCE_URL}/issues?${new URLSearchParams({ q: 'is:issue is:open in:title Idea sort:reactions-+1-desc' })}`

/** True when an owner fact holds a web address that is safe to put in a link. */
export function isWebAddress(value: string): boolean {
  return /^https:\/\/[^\s/]+\.[^\s]+$/.test(value)
}
