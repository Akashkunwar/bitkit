import { describe, expect, it } from 'vitest'
import { currencies, findCurrencies } from '../lib/exchange'

const first = (typed: string, language: 'en' | 'hi' = 'en') => findCurrencies(currencies(language), typed)[0]?.code

describe('finding a currency by where it is used', () => {
  it('knows the countries that share one', () => {
    expect(first('germany')).toBe('EUR')
    expect(first('senegal')).toBe('XOF')
    expect(first('ecuador')).toBe('USD')
  })

  it('knows the everyday names of places', () => {
    expect(first('america')).toBe('USD')
    expect(first('अमेरिका', 'hi')).toBe('USD')
    expect(first('uk')).toBe('GBP')
    expect(first('dubai')).toBe('AED')
    expect(first('दुबई', 'hi')).toBe('AED')
  })

  it('still puts the own currency of a country first', () => {
    expect(first('switzerland')).toBe('CHF')
    expect(first('australia')).toBe('AUD')
    expect(first('usd')).toBe('USD')
    expect(first('nepal')).toBe('NPR')
  })
})
