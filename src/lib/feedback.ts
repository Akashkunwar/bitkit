import { newIssueUrl, OWNER_FACTS } from '../content/site'
import { pageName } from './problemLog'

/**
 * Reports and ideas from visitors. There is no server, so a message leaves by
 * the visitor's own email or GitHub account, and only when they send it.
 */

export type FeedbackKind = 'problem' | 'idea'

export type Feedback = {
  kind: FeedbackKind
  /** The tool or page it is about, by its English name so the reader can find it. */
  about: string
  message: string
  /** Technical lines, shown to the visitor before anything is sent. */
  details: string[]
}

/** Longer than this and some mail apps drop the end without saying so. */
export const MAX_MESSAGE = 1500

export function feedbackTitle({ kind, about }: Feedback): string {
  return kind === 'problem' ? `Problem: ${about}` : 'Tool idea'
}

export function feedbackText({ message, details }: Feedback): string {
  const text = message.trim().slice(0, MAX_MESSAGE)
  return [text, details.length ? `---\n${details.join('\n')}` : ''].filter(Boolean).join('\n\n')
}

/** Null until the owner's address is filled in, in src/content/site.ts. */
export function feedbackMailto(feedback: Feedback, address = OWNER_FACTS.contactEmail): string | null {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return null
  // Mail apps show a "+" as it is, so spaces must be written as %20.
  const parts = [
    ['subject', `BitKit. ${feedbackTitle(feedback)}`],
    ['body', feedbackText(feedback).replace(/\n/g, '\r\n')],
  ]
  return `mailto:${address}?${parts.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&')}`
}

export function feedbackIssue(feedback: Feedback): string {
  return newIssueUrl(feedbackTitle(feedback), feedbackText(feedback))
}

/**
 * What helps to find a fault. Only the mode is kept from the address: other
 * parts of it can hold something the visitor typed.
 */
export function pageDetails(): string[] {
  return [
    `Page: ${pageName()}`,
    `Window: ${window.innerWidth} × ${window.innerHeight}`,
    `Browser: ${navigator.userAgent}`,
  ]
}
