import { afterEach, describe, expect, it } from 'vitest'
import { initialLanguage, LANGUAGE_KEY } from '../lib/i18n'

afterEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/')
})

describe('the language of a calculator on another site', () => {
  it('is the one in its address, whatever the visitor reads elsewhere', () => {
    localStorage.setItem(LANGUAGE_KEY, 'hi')
    history.replaceState(null, '', '/embed/bmi?theme=dark')
    expect(initialLanguage()).toBe('en')
    history.replaceState(null, '', '/hi/embed/bmi')
    expect(initialLanguage()).toBe('hi')
  })

  it('leaves the page about embedding to the visitor', () => {
    localStorage.setItem(LANGUAGE_KEY, 'hi')
    history.replaceState(null, '', '/embed')
    expect(initialLanguage()).toBe('hi')
  })
})
