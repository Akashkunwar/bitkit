import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TimerDock } from '../app/TimerDock'
import { TIMERS_KEY } from '../lib/timerEngine'
import { emptyTimers, newCountdown } from '../lib/timers'
import MonthTool from '../tools/month/MonthTool'

let host: HTMLDivElement
let root: Root

const show = (element: ReactElement) => act(async () => root.render(createElement(MemoryRouter, null, element)))

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('the message when a timer is over', () => {
  it('goes into an open window, because the page behind it cannot be pressed', async () => {
    const timer = { ...newCountdown(1000, 'Rice'), ringing: Date.now() }
    localStorage.setItem(TIMERS_KEY, JSON.stringify({ ...emptyTimers(), timers: [timer] }))
    await show(createElement(TimerDock, { onTimers: false }))
    const alert = () => document.querySelector('.timer-alerts')
    expect(alert()?.textContent).toContain('Rice')
    expect(alert()?.parentElement).toBe(document.body)

    const dialog = document.createElement('dialog')
    await act(async () => {
      host.append(dialog)
      dialog.setAttribute('open', '')
      await new Promise((resolve) => setTimeout(resolve))
    })
    expect(alert()?.parentElement).toBe(dialog)

    await act(async () => {
      dialog.remove()
      await new Promise((resolve) => setTimeout(resolve))
    })
    expect(alert()?.parentElement).toBe(document.body)
    expect(alert()?.textContent).toContain('Rice')
  })
})

describe('the calendar at its first year', () => {
  it('stays there instead of going on to 1999', async () => {
    await show(createElement(MonthTool))
    const press = (name: string) =>
      act(async () => {
        const all = [...host.querySelectorAll<HTMLElement>('button')]
        all.find((button) => (button.getAttribute('aria-label') ?? button.textContent) === name)!.click()
      })
    const year = [...host.querySelectorAll<HTMLInputElement>('.month-jump input')][0]
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(year, '100')
      year.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      ;[...host.querySelectorAll<HTMLElement>('.month-tools [role=radio], .month-tools button, .month-tools label')]
        .find((option) => option.textContent === 'Year')!
        .click()
    })
    await press('Previous year')
    expect(host.querySelector('.month-head h2')?.textContent).toBe('100')
    await press('Next year')
    expect(host.querySelector('.month-head h2')?.textContent).toBe('101')
  })
})
