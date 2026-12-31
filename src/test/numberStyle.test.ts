import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { regionFrom } from '../lib/region'

const device = (timeZone: string, languages: string[]) => {
  const real = Intl.DateTimeFormat.prototype.resolvedOptions
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (this: Intl.DateTimeFormat) {
    return { ...real.call(this), timeZone }
  })
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages)
}

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
})
afterEach(() => vi.restoreAllMocks())

describe('the country a device is set up for', () => {
  it('trusts the clock before the language', () => {
    expect(regionFrom('Asia/Kolkata', ['en-US'])).toBe('IN')
    expect(regionFrom('Asia/Calcutta', ['en-GB', 'en'])).toBe('IN')
    expect(regionFrom('Europe/London', ['en-US'])).toBe('GB')
    expect(regionFrom('America/Indiana/Knox', [])).toBe('US')
  })

  it('falls back to the language, and to nothing', () => {
    expect(regionFrom('UTC', ['hi-Deva-IN'])).toBe('IN')
    expect(regionFrom('', ['hi'])).toBe('IN')
    expect(regionFrom('UTC', ['en', 'de-DE'])).toBe('DE')
    expect(regionFrom('UTC', ['en'])).toBeNull()
  })
})

describe('numbers and dates', () => {
  it('follow the device until the visitor chooses', async () => {
    device('Asia/Kolkata', ['en-US'])
    const { showNumber, showDate, setNumberStyle, moneyLocale } = await import('../lib/numberStyle')
    const day = new Date(Date.UTC(2026, 11, 31))
    const numeric = { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' } as const
    expect(showNumber(1234567.5)).toBe('12,34,567.5')
    expect(showDate(day, numeric)).toBe('31/12/2026')
    setNumberStyle('international')
    expect(showNumber(1234567.5)).toBe('1,234,567.5')
    expect(moneyLocale('en-IN')).toBe('en-US')
    setNumberStyle('indian')
    expect(moneyLocale('en-US')).toBe('en-IN')
    setNumberStyle('auto')
    expect(showNumber(12345678901234567890n)).toBe('1,23,45,67,89,01,23,45,67,890')
  })

  it('writes thousands and month first in the United States', async () => {
    device('America/New_York', ['en-US'])
    const { showNumber, showDate } = await import('../lib/numberStyle')
    expect(showNumber(1234567)).toBe('1,234,567')
    expect(showDate(new Date(Date.UTC(2026, 11, 31)), { dateStyle: 'short', timeZone: 'UTC' })).toBe('12/31/26')
  })

  it('ignores a saved value it does not know', async () => {
    localStorage.setItem('bitkit-numbers', 'roman')
    const { numberStyle } = await import('../lib/numberStyle')
    expect(numberStyle()).toBe('auto')
  })
})

describe('the currency money tools start in', () => {
  const all = ['INR', 'USD', 'EUR', 'GBP', 'NONE'] as const

  it('comes from the device, for every tool alike', async () => {
    device('Asia/Kolkata', ['en-US'])
    const { startCurrency, startSymbol } = await import('../lib/currency')
    expect(startCurrency(all)).toBe('INR')
    expect(startSymbol()).toBe('₹')
  })

  it('is the one chosen last, where the tool has it', async () => {
    device('Europe/Berlin', ['de-DE'])
    const { startCurrency, saveCurrency } = await import('../lib/currency')
    expect(startCurrency(all)).toBe('EUR')
    saveCurrency('GBP')
    expect(startCurrency(all)).toBe('GBP')
    expect(['INR', 'USD']).toContain(startCurrency(['INR', 'USD']))
  })
})

describe('no tool writes numbers its own way', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) return name === 'test' ? [] : files(path)
      return /\.tsx?$/.test(name) ? [path] : []
    })

  it('leaves plain numbers and dates to numberStyle.ts', () => {
    const bare = files('src').flatMap((path) =>
      readFileSync(path, 'utf8')
        .split('\n')
        .flatMap((line, i) =>
          /\.toLocale(Date|Time)?String\(\s*\)|\.toLocale(Date|Time)?String\(\s*(undefined|\[\])/.test(line)
            ? [`${path}:${i + 1} ${line.trim()}`]
            : [],
        ),
    )
    expect(bare).toEqual([])
  })
})
