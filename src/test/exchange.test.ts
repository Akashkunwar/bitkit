import { describe, expect, it, vi } from 'vitest'
import {
  EXCHANGE_CODES,
  convertAmount,
  currencies,
  findCurrencies,
  formatAmount,
  keepRate,
  readRates,
  savedRate,
  type SavedRate,
} from '../lib/exchange'
import { mergePref } from '../lib/backupMerge'
import { fetchRate } from '../lib/liveRate'

const typed = (rate: number, day = '2026-12-31'): SavedRate => ({ rate, day, from: 'typed' })
const answer = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }))

describe('currencies', () => {
  it('has every one once, with a name in both languages', () => {
    expect(new Set(EXCHANGE_CODES).size).toBe(EXCHANGE_CODES.length)
    expect(EXCHANGE_CODES.length).toBeGreaterThan(150)
    expect(EXCHANGE_CODES.every((code) => /^[A-Z]{3}$/.test(code))).toBe(true)
    expect(currencies('en').filter(({ code, name }) => !name || name === code)).toEqual([])
  })

  it('finds one by code, name or country, in English or Hindi', () => {
    const list = currencies('en')
    const first = (text: string) => findCurrencies(list, text)[0]?.code
    expect(first('usd')).toBe('USD')
    expect(first('Nepal')).toBe('NPR')
    expect(first('baht')).toBe('THB')
    expect(first('Thailand')).toBe('THB')
    expect(first('sri lanka')).toBe('LKR')
    expect(findCurrencies(list, 'rupee').map(({ code }) => code)).toEqual(
      expect.arrayContaining(['INR', 'NPR', 'PKR', 'LKR', 'MUR', 'SCR']),
    )
    expect(findCurrencies(list, 'zzz')).toEqual([])
    expect(findCurrencies(list, '  ')).toHaveLength(list.length)
  })

  it('writes small answers with four figures and dinars with three places', () => {
    expect(formatAmount(0.0117, 'USD', 'en')).toBe('0.0117 USD')
    expect(formatAmount(0.000020359, 'BHD', 'en')).toBe('0.00002036 BHD')
    expect(formatAmount(12.3456, 'KWD', 'en')).toBe('12.346 KWD')
    expect(() => convertAmount(Number.NaN, 2)).toThrow(/amount/)
  })
})

describe('kept rates', () => {
  it('serves both directions of a pair and keeps one entry for it', () => {
    let rates = keepRate({}, 'USD', 'INR', typed(80))
    expect(savedRate(rates, 'USD', 'INR')?.rate).toBe(80)
    expect(savedRate(rates, 'INR', 'USD')).toEqual(typed(0.0125))
    rates = keepRate(rates, 'INR', 'USD', typed(0.01))
    expect(Object.keys(rates)).toEqual(['INR/USD'])
    expect(savedRate(rates, 'USD', 'INR')?.rate).toBe(100)
    expect(keepRate(rates, 'USD', 'INR', null)).toEqual({})
    expect(savedRate(rates, 'EUR', 'INR')).toBeNull()
  })

  it('drops anything that is not a rate', () => {
    const good = typed(80)
    expect(readRates({ 'USD/INR': good, a: { rate: -1, day: '2026-01-01', from: 'typed' }, b: null, c: 'x' })).toEqual({
      'USD/INR': good,
    })
    for (const wrong of [null, [], 'x', 4]) expect(readRates(wrong)).toEqual({})
  })

  it('takes the later rate from a backup', () => {
    const mine = { 'USD/INR': typed(80, '2026-01-01'), 'EUR/INR': typed(95, '2026-12-01') }
    const theirs = { 'USD/INR': typed(93, '2026-12-30'), 'EUR/INR': typed(90, '2026-02-01'), 'GBP/INR': { rate: 'x' } }
    expect(mergePref('exchange-rates', mine, theirs).value).toEqual({
      'USD/INR': typed(93, '2026-12-30'),
      'EUR/INR': typed(95, '2026-12-01'),
    })
  })
})

describe('the fetched rate', () => {
  it('sends the pair and nothing else', async () => {
    const request = answer({ date: '2026-12-30', base: 'USD', quote: 'INR', rate: 93.51 })
    await expect(fetchRate('USD', 'INR', request)).resolves.toEqual({ rate: 93.51, day: '2026-12-30' })
    const [address, options] = request.mock.calls[0] as unknown as [string, RequestInit]
    expect(address).toBe('https://api.frankfurter.dev/v2/rate/USD/INR')
    expect(options).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' })
    expect(options.body).toBeUndefined()
  })

  it('says what went wrong', async () => {
    await expect(fetchRate('USD', 'XXX', answer({ status: 422 }, 422))).rejects.toThrow(/no rate for USD and XXX/)
    await expect(fetchRate('USD', 'INR', answer({}, 500))).rejects.toThrow(/did not answer/)
    await expect(fetchRate('USD', 'INR', answer({ rate: 0, date: '2026-12-30' }))).rejects.toThrow(/did not answer/)
    await expect(
      fetchRate(
        'USD',
        'INR',
        vi.fn(async () => new Response('<html>')),
      ),
    ).rejects.toThrow(/did not answer/)
    await expect(
      fetchRate(
        'USD',
        'INR',
        vi.fn(async () => Promise.reject(new TypeError('offline'))),
      ),
    ).rejects.toThrow(/connection/)
  })
})
