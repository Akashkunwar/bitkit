import { act, createElement, type ComponentType } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ConvertTool from '../tools/convert/ConvertTool'
import MeetTool from '../tools/meet/MeetTool'
import SalaryTool from '../tools/salary/SalaryTool'

let root: Root
let host: HTMLElement

const show = async (tool: ComponentType) =>
  act(async () => root.render(createElement(MemoryRouter, null, createElement(tool))))
const press = async (name: string) => {
  const button = [...document.querySelectorAll<HTMLElement>('button, [role=radio], [role=tab]')].find(
    (item) => item.textContent?.trim() === name,
  )
  if (!button) throw new Error(`No button called ${name}`)
  await act(async () => button.click())
}
const type = async (label: string, value: string) => {
  const field = [...host.querySelectorAll('label')].find((item) => item.textContent?.trim() === label)
  // The label is around its box, or names it by id when a ± button stands beside the box.
  const input = (field as HTMLLabelElement | undefined)?.control as HTMLInputElement | null | undefined
  if (!input) throw new Error(`No field called ${label}`)
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  localStorage.setItem('bitkit-language', 'en')
  localStorage.setItem('bitkit-currency', 'INR')
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

describe('amounts on the page', () => {
  it('salary gives back the pay that was typed, paise included', async () => {
    await show(SalaryTool)
    await type('Amount', '1234567.89')
    expect(host.textContent).toContain('₹12,34,567.89')
    await type('Amount', '100')
    expect(host.textContent).toContain('Daily₹0.38')
  })

  it('bill split says which box is wrong', async () => {
    await show(ConvertTool)
    await press('Percent')
    await type('Total', 'abc')
    const wrong = host.querySelectorAll('[role=alert]')
    expect(wrong).toHaveLength(1)
    expect(wrong[0].textContent).toMatch(/Type a number/)
    expect(host.querySelector('[aria-invalid=true]')?.getAttribute('aria-describedby')).toBe(wrong[0].id)
    await type('Total', '90')
    await type('People', '0')
    expect(host.querySelector('[role=alert]')?.textContent).toMatch(/one person/)
  })
})

describe('meeting planner', () => {
  it('goes back to today when the date is cleared, so the times stay real', async () => {
    await show(MeetTool)
    const before = host.querySelector('.zone-grid')?.textContent
    const date = host.querySelector<HTMLElement>('[aria-labelledby*="meet-date"]')
    await act(async () => date?.click())
    await press('Clear')
    expect(host.querySelector('.zone-grid')?.textContent).toBe(before)
  })
})
