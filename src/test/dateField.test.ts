import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DateField } from '../components/DateField'
import { dateAfterKey } from '../lib/dates'

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => (run(), 0))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

const pop = () => document.querySelector<HTMLElement>('.date-pop')
const trigger = () => host.querySelector<HTMLButtonElement>('.date-trigger')!
const press = (key: string) =>
  act(async () => {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })

describe('the date picker', () => {
  it('moves by day, week and month, over the ends', () => {
    expect(dateAfterKey('2026-12-31', 'ArrowRight')).toBe('2027-01-01')
    expect(dateAfterKey('2026-03-03', 'ArrowUp')).toBe('2026-02-24')
    expect(dateAfterKey('2026-01-31', 'PageDown')).toBe('2026-02-28')
    expect(dateAfterKey('2026-01-31', 'a')).toBeNull()
  })

  it('works by keyboard, and gives the focus back', async () => {
    const onChange = vi.fn()
    await act(async () => root.render(createElement(DateField, { value: '2026-12-31', onChange, label: 'Start' })))
    expect(trigger().getAttribute('aria-label')).toMatch(/^Start: .*2026/)
    await act(async () => trigger().click())
    expect((document.activeElement as HTMLElement).dataset.iso).toBe('2026-12-31')
    await press('ArrowRight')
    expect((document.activeElement as HTMLElement).dataset.iso).toBe('2027-01-01')
    await act(async () => (document.activeElement as HTMLElement).click())
    expect(onChange).toHaveBeenCalledWith('2027-01-01')
    expect(pop()).toBeNull()
    expect(document.activeElement).toBe(trigger())
  })

  it('reaches a birth year without a hundred presses', async () => {
    await act(async () =>
      root.render(createElement(DateField, { value: '2026-05-02', onChange: vi.fn(), label: 'Born' })),
    )
    await act(async () => trigger().click())
    await act(async () => pop()!.querySelector<HTMLElement>('.date-title')!.click())
    const year = pop()!.querySelector<HTMLInputElement>('.date-year')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(year, '1958')
      year.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => pop()!.querySelector<HTMLElement>('.date-month')!.click())
    expect(pop()!.querySelector('[data-iso="1958-01-15"]')).not.toBeNull()
  })
})
