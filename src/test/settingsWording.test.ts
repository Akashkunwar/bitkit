import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { installSteps } from '../lib/install'
import { describeLine } from '../tools/settings/restoreLabels'

describe('words in Data & settings', () => {
  it('names the body details a plain backup leaves out', () => {
    const line = { key: 'tool-settings:health', outcome: 'kept' as const, count: 1, names: [] }
    expect(describeLine(line, 'en')).toMatch(/body details/)
    expect(describeLine(line, 'hi')).toMatch(/शरीर/)
    expect(describeLine({ ...line, key: 'tool-settings:finance' }, 'en')).toMatch(/settings$/)
    expect(describeLine({ ...line, key: 'constructor' }, 'en')).toBe('Other setting (constructor)')
  })

  it('does not send people inside a chat app to a menu it does not have', () => {
    const phone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
    expect(installSteps(`${phone} Mobile/15E148 Instagram 400.0`, 5).en).toMatch(/inside another app/)
    expect(installSteps(`${phone} Version/19.0 Mobile/15E148 Safari/604.1`, 5).en).toMatch(/Add to Home Screen/)
  })
})

it('lets the extension settings give their own answer to an address without https', () => {
  const page = readFileSync(join(process.cwd(), 'extension/options.html'), 'utf8')
  // Without this the browser refuses "bitkit.example.com" before the extension can read it.
  expect(page).toMatch(/<form id="form" novalidate>/)
})
