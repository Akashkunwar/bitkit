import { describe, expect, it } from 'vitest'
import { MOVED, MOVED_IDS } from '../catalog/moved'
import { oldTextAddress } from '../lib/oldTextLinks'
import { CATEGORY_META, tools } from '../registry'

const paths = new Set([...tools.map((tool) => tool.path), ...Object.values(CATEGORY_META).map((meta) => meta.path)])

/** Every mode the three text tools had before they were split up, by the address that now answers for the tool. */
const OLD_MODES: Record<string, string[]> = {
  '/case-converter': ['shape', 'count', 'csv', 'dummy', 'lines', 'format'],
  '/codes': ['density', 'html'],
  '/text-extract': [
    ...['accents', 'points', 'chars', 'nfc', 'nfd', 'nfkc', 'marks', 'format', 'pig', 'leet'],
    ...['palindrome', 'acronym', 'anagram', 'emails', 'urls'],
  ],
}

describe('addresses that moved', () => {
  it('lead to a page there is, in one step', () => {
    for (const [from, to] of Object.entries(MOVED)) {
      expect(paths, from).toContain(to.split('?')[0])
      expect(paths, from).not.toContain(from)
    }
  })

  it('turn a pin on a removed tool into a pin on the one that does its job', () => {
    const ids = new Set(tools.map((tool) => tool.id))
    for (const [from, to] of Object.entries(MOVED_IDS)) {
      expect(ids, from).toContain(to)
      expect(ids, from).not.toContain(from)
    }
  })

  it('open the same job for a saved link to one part of an old text tool', () => {
    for (const [path, modes] of Object.entries(OLD_MODES))
      for (const mode of modes) {
        const to = oldTextAddress(path, mode)
        expect(to, `${path}?mode=${mode}`).not.toBeNull()
        expect(paths, to!).toContain(to!.split('?')[0])
        // Never back to an address that would send the visitor on again.
        const next = new URL(to!, 'https://bitkit.test')
        expect(oldTextAddress(next.pathname, next.searchParams.get('mode')), to!).toBeNull()
      }
  })

  it('leave every other mode to the page itself', () => {
    expect(oldTextAddress('/codes', 'morse')).toBeNull()
    expect(oldTextAddress('/codes', null)).toBeNull()
  })
})
