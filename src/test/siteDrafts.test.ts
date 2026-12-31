import { describe, expect, it } from 'vitest'
import {
  COLLECTED,
  OFFERS,
  emptyPrivacy,
  emptySite,
  emptyTerms,
  privacyDraft,
  termsDraft,
  type PrivacyAnswers,
  type TermsAnswers,
} from '../lib/siteDrafts'

const today = new Date(2026, 11, 23)
const site = {
  name: 'Northwind Studio',
  site: 'https://northwind.example',
  email: 'hi@northwind.example',
  country: 'India',
}
const privacy = (answers: Partial<PrivacyAnswers>, language: 'en' | 'hi' = 'en') =>
  privacyDraft({ ...emptySite, ...emptyPrivacy, ...answers }, language, today)
const terms = (answers: Partial<TermsAnswers>, language: 'en' | 'hi' = 'en') =>
  termsDraft({ ...emptySite, ...emptyTerms, ...answers }, language, today)

/** Things that are true of BitKit and must never be said about somebody else's site. */
const ABOUT_BITKIT = /on your device|in your browser|do not ask for an account|डिवाइस पर रहती/i

describe('privacy draft', () => {
  it('writes nothing until the owner says what the site collects', () => {
    expect(privacy(site).text).toBeNull()
    expect(privacy({ ...site, cookies: 'none', shares: 'no', keeps: 'a year' }).text).toBeNull()
  })

  it('never describes the site as if it were BitKit, whatever is ticked', () => {
    const all = Object.fromEntries(COLLECTED.map((key) => [key, '']))
    for (const language of ['en', 'hi'] as const) {
      for (const answers of [
        { nothing: true },
        { collects: all },
        ...COLLECTED.map((key) => ({ collects: { [key]: '' } })),
      ]) {
        expect(privacy({ ...site, ...answers }, language).text).not.toMatch(ABOUT_BITKIT)
      }
    }
  })

  it('only claims that nothing is collected when the owner says so', () => {
    const claim = 'We do not collect personal information through this site.'
    expect(privacy({ ...site, nothing: true }).text).toContain(claim)
    for (const key of COLLECTED) {
      expect(privacy({ ...site, collects: { [key]: '' }, nothing: true }).text).not.toContain(claim)
    }
  })

  it('mentions each thing that is ticked and nothing that is not', () => {
    const { text } = privacy({ ...site, collects: { contact: 'name and email address' } })
    expect(text).toContain('Contact form. When you write to us, we receive name and email address.')
    expect(text).not.toMatch(/Newsletter|Accounts|Orders|statistics|Adverts|Server logs/)
  })

  it('marks every unanswered question in brackets and lists it', () => {
    const { text, toDo } = privacy({ collects: { analytics: '' } })
    expect(toDo).toEqual([
      'your name or business',
      'the name of the statistics service',
      'whether the site sets cookies, and what for',
      'who else receives this information',
      'how long you keep each kind of information',
      'your contact address',
    ])
    for (const item of toDo) expect(text).toContain(`[${item}]`)
    expect(text).not.toMatch(/does not set cookies|do not pass/)
  })

  it('has no gaps left once everything is answered', () => {
    const { text, toDo } = privacy({
      ...site,
      collects: { contact: 'name and message.' },
      cookies: 'none',
      shares: 'no',
      keeps: 'We delete messages after a year.',
    })
    expect(toDo).toEqual([])
    expect(text).not.toContain('[')
    expect(text).toContain('We do not pass your information to anyone else.')
    expect(text).toContain('We delete messages after a year.')
    expect(text).not.toContain('..')
    expect(text).toContain('Last updated: December 23, 2026')
  })

  it('does not say "no one else" next to a service run by another company', () => {
    for (const key of ['orders', 'analytics', 'ads', 'embeds', 'logs'] as const) {
      const { text, conflicts } = privacy({ ...site, collects: { [key]: 'Somebody' }, shares: 'no' })
      expect(conflicts).toEqual(['shares'])
      expect(text).not.toContain('We do not pass your information to anyone else.')
    }
  })
})

describe('cookies in the privacy draft', () => {
  const line = (answers: Partial<PrivacyAnswers>) => {
    const draft = privacy({ ...site, ...answers })
    return { ...draft, cookies: draft.text!.split('\n\nCookies\n\n')[1].split('\n\n')[0] }
  }

  it('never mentions statistics or adverts that the rest of the note says are not there', () => {
    for (const answers of [{ nothing: true }, { collects: { contact: 'name' } }]) {
      const { cookies, conflicts, toDo } = line({ ...answers, cookies: 'more' })
      expect(cookies).toBe('[whether the site sets cookies, and what for]')
      expect(conflicts).toEqual(['cookies'])
      expect(toDo).toContain('whether the site sets cookies, and what for')
    }
    expect(line({ collects: { ads: 'AdSense' }, cookies: 'more' }).conflicts).toEqual([])
  })

  it('does not promise a cookie-free site when other companies load content on it', () => {
    expect(line({ nothing: true, cookies: 'none' }).cookies).toBe('This site does not set cookies.')
    for (const key of ['analytics', 'ads', 'embeds'] as const) {
      expect(line({ collects: { [key]: 'Somebody' }, cookies: 'none' }).cookies).toMatch(
        /of its own\. The services from other companies named above may set their own\.$/,
      )
      expect(line({ collects: { [key]: 'Somebody' }, cookies: 'needed' }).cookies).toMatch(/may set their own\.$/)
    }
  })
})

describe('terms draft', () => {
  it('waits for what the site offers', () => {
    expect(terms(site).text).toBeNull()
  })

  it('fits the terms to the answers', () => {
    const article = terms({ ...site, offers: ['information'], reuse: 'credit' })
    expect(article.text).toContain('You may reuse text and images from this site if you credit Northwind Studio.')
    expect(article.text).not.toMatch(/Tools\.|Buying|What you post|You keep what you make/)
    expect(article.toDo).toEqual([])
    const shop = terms({ ...site, offers: ['shop'] })
    expect(shop.text).toContain('Buying from us. [')
    expect(shop.toDo).toHaveLength(2)
  })

  it('never describes the site as if it were BitKit', () => {
    for (const language of ['en', 'hi'] as const) {
      expect(terms({ ...site, offers: [...OFFERS] }, language).text).not.toMatch(ABOUT_BITKIT)
    }
  })
})
