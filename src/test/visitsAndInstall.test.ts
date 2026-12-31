import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../lib/db'
import { insideAnotherApp, installSteps, isIos } from '../lib/install'
import { clearHistory, historyOn, readRecents, readUsage, recordVisit, setHistoryOn } from '../lib/prefs'

beforeEach(async () => {
  await db.prefs.clear()
  localStorage.clear()
})

describe('the list of opened tools', () => {
  it('puts the latest first and counts each one', async () => {
    for (const id of ['json', 'pdf', 'json']) await recordVisit(id)
    expect(await readRecents()).toEqual(['json', 'pdf'])
    expect((await readUsage()).json.count).toBe(2)
  })

  it('writes nothing once it is switched off', async () => {
    expect(historyOn()).toBe(true)
    setHistoryOn(false)
    expect(historyOn()).toBe(false)
    await recordVisit('json')
    expect(await readRecents()).toEqual([])
    expect(await readUsage()).toEqual({})
    setHistoryOn(true)
    expect(historyOn()).toBe(true)
  })

  it('can be cleared, and brought back', async () => {
    await recordVisit('json')
    localStorage.setItem('bitkit-seen-tools', '["json"]')
    const undo = await clearHistory()
    expect(await readRecents()).toEqual([])
    expect(await readUsage()).toEqual({})
    expect(localStorage.getItem('bitkit-seen-tools')).toBeNull()
    await undo()
    expect(await readRecents()).toEqual(['json'])
    expect((await readUsage()).json.count).toBe(1)
    expect(localStorage.getItem('bitkit-seen-tools')).toBe('["json"]')
  })
})

describe('installing', () => {
  const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)'

  it('tells an iPad from a Mac', () => {
    expect(isIos(`${MAC} Version/18.0 Safari/605.1.15`, 5)).toBe(true)
    expect(isIos(`${MAC} Version/18.0 Safari/605.1.15`, 0)).toBe(false)
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe(true)
  })

  it('knows when the page was opened inside another app', () => {
    const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
    expect(insideAnotherApp(`${PHONE} Version/26.0 Mobile/15E148 Safari/604.1`)).toBe(false)
    expect(insideAnotherApp(`${PHONE} CriOS/140.0 Mobile/15E148 Safari/604.1`)).toBe(false)
    expect(insideAnotherApp(`${PHONE} Mobile/15E148`)).toBe(true)
    expect(insideAnotherApp(`${PHONE} Mobile/15E148 Instagram 400.0`)).toBe(true)
    expect(insideAnotherApp(`${MAC} Version/18.0 Safari/605.1.15`)).toBe(false)
  })

  it('gives the steps for the browser in use', () => {
    const en = (agent: string, touch = 0) => installSteps(agent, touch).en
    expect(en(`${MAC} Version/18.0 Safari/605.1.15`, 5)).toContain('Add to Home Screen')
    expect(en(`${MAC} Version/18.0 Safari/605.1.15`)).toContain('Add to Dock')
    expect(en('Mozilla/5.0 (Linux; Android 15) Chrome/140.0 Mobile Safari/537.36', 5)).toContain('Install app')
    expect(en('Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0')).toContain('Windows')
    expect(en(`${MAC} Chrome/140.0 Safari/537.36`)).toContain('address bar')
  })

  it('holds on to the offer the browser makes, and uses it once', async () => {
    vi.resetModules()
    const { install, installState } = await import('../lib/install')
    expect(installState()).toBe('manual')
    const prompt = vi.fn(() => Promise.resolve())
    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    })
    window.dispatchEvent(offer)
    expect(offer.defaultPrevented).toBe(true)
    expect(installState()).toBe('ready')
    expect(await install()).toBe(true)
    expect(installState()).toBe('installed')
    expect(await install()).toBe(false)
    expect(prompt).toHaveBeenCalledTimes(1)
  })
})
