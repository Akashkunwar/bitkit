import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../app/I18nProvider'
import { firstIn, instalmentBy, usualFirstPayment } from '../lib/loanDates'
import { checkedElectricityCost } from '../lib/salary'
import { fromFinance } from '../lib/taxSettings'
import { findTools } from '../lib/toolSearch'
import { getTool, tools } from '../registry'
import FinanceTool from '../tools/finance/FinanceTool'
import IncomeTaxTool from '../tools/incometax/IncomeTaxTool'
import MortgageTool from '../tools/mortgage/MortgageTool'
import SavingsTool from '../tools/savings/SavingsTool'
import SalaryTool from '../tools/salary/SalaryTool'

let root: Root
let host: HTMLElement

const Address = () => createElement('output', null, useLocation().pathname)
const open = async (address: string) =>
  act(async () =>
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: [address] },
        createElement(Address),
        createElement(
          I18nProvider,
          null,
          createElement(
            Routes,
            null,
            createElement(Route, { path: '/finance', element: createElement(FinanceTool) }),
            createElement(Route, { path: '/income-tax', element: createElement(IncomeTaxTool) }),
            createElement(Route, { path: '/mortgage-calculator', element: createElement(MortgageTool) }),
            createElement(Route, { path: '/savings-calculator', element: createElement(SavingsTool) }),
            createElement(Route, { path: '/salary', element: createElement(SalaryTool) }),
          ),
        ),
      ),
    ),
  )
const language = (code: 'en' | 'hi') => localStorage.setItem('bitkit-language', code)
const currency = (code: string) => localStorage.setItem('bitkit-currency', code)
const text = () => host.textContent ?? ''

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  language('en')
  currency('INR')
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

describe('money pages', () => {
  it('shows cents in dollars and whole rupees', async () => {
    currency('USD')
    await open('/finance?mode=emi')
    expect(text()).toContain('$8,678.23')
    await act(async () => root.unmount())
    root = createRoot(host)
    currency('INR')
    await open('/finance?mode=emi')
    expect(text()).toContain('₹8,678')
    expect(text()).not.toContain('₹8,678.23')
  })

  it('sends the old income tax tab to its own page', async () => {
    await open('/finance?mode=tax')
    expect(host.querySelector('output')?.textContent).toBe('/income-tax')
    expect(text()).toContain('2025-26')
  })

  it('writes Indian tax in rupees whatever the currency', async () => {
    currency('USD')
    await open('/income-tax')
    expect(text()).toContain('₹1,40,400')
    expect(text()).not.toContain('$')
  })

  it.each([
    ['/finance?mode=emi', 'Monthly EMI'],
    ['/finance?mode=sip&plan=withdraw', 'Left at the end'],
    ['/finance?mode=sip&plan=goal', 'Invest every month'],
    ['/income-tax', 'New regime'],
    ['/mortgage-calculator', 'Monthly payment'],
    ['/savings-calculator?mode=rd', 'You get at the end'],
    ['/savings-calculator?mode=epf', 'PF at the age of 58'],
  ])('%s keeps the answer in the bar above the settings', async (address, label) => {
    await open(address)
    const bar = host.querySelector('.peek-bar .peek-text')
    expect(bar?.textContent).toContain(label)
    expect(bar?.querySelector('strong')?.textContent).toMatch(/₹/)
    expect(host.querySelector('[data-result]')).not.toBeNull()
  })

  it.each([
    '/finance?mode=compare',
    '/finance?mode=sip',
    '/income-tax',
    '/mortgage-calculator',
    '/savings-calculator?mode=ssy',
    '/salary?mode=power',
  ])('%s is in Hindi when Hindi is chosen', async (address) => {
    language('hi')
    await open(address)
    const labels = [...host.querySelectorAll('label, summary, h2, .stat-label, th')]
      .map((item) => item.querySelector('span')?.textContent ?? item.textContent ?? '')
      .filter((label) => /[a-z]{4,}/.test(label))
    expect(labels).toEqual([])
  })

  it('are found by the names people use', () => {
    const top = (query: string) => findTools(tools, query).tools[0]?.id
    for (const query of ['income tax', 'आयकर', 'old regime', 'tax']) expect(top(query), query).toBe('incometax')
    for (const query of ['fd', 'rd calculator', 'ppf', 'epf', 'sukanya', 'पीपीएफ'])
      expect(top(query), query).toBe('savings')
    for (const query of ['mortgage calculator', 'prepayment', 'pmi']) expect(top(query), query).toBe('mortgage')
    expect(getTool('incometax')?.path).toBe('/income-tax')
  })
})

describe('what is behind them', () => {
  it('reads the tax numbers the finance page kept, and nothing else', () => {
    const old = { mode: 'tax', gross: 4_000_000, metro: false, age: 'senior', loan: 5, rent: -3 }
    expect(fromFinance(old)).toEqual({ gross: 4_000_000, age: 'senior', city: 'other' })
    expect(fromFinance({ gross: 1, metro: true })).toEqual({ gross: 1, city: 'first' })
    for (const none of [null, 'text', {}, { loan: 5 }]) expect(fromFinance(none)).toBeNull()
  })

  it('finds the instalment an extra payment goes with', () => {
    const first = new Date(2027, 0, 31)
    expect(instalmentBy(first, '2026-05-01')).toBe(1)
    expect(instalmentBy(first, '2027-01-31')).toBe(1)
    expect(instalmentBy(first, '2027-02-28')).toBe(2)
    expect(instalmentBy(first, '2027-03-30')).toBe(2)
    expect(instalmentBy(first, 'soon')).toBeNull()
    expect(firstIn(first, 0)).toBe(1)
    expect(firstIn(first, 3)).toBe(4)
    expect(usualFirstPayment(new Date(2026, 11, 31))).toBe('2027-01-01')
  })

  it('does not turn a slip in the electricity table into a zero bill', () => {
    const fan = { id: '1', name: 'Fan', watts: 75, hoursPerDay: 10, daysPerMonth: 30, quantity: 1 }
    const tariff = { kind: 'flat', rate: 8, fixed: 0 } as const
    expect(checkedElectricityCost([fan], tariff).monthly).toBeCloseTo(180)
    expect(() => checkedElectricityCost([{ ...fan, watts: Number.NaN }], tariff)).toThrow('Fan')
    expect(() => checkedElectricityCost([{ ...fan, hoursPerDay: 25 }], tariff)).toThrow('24')
    expect(() => checkedElectricityCost([{ ...fan, daysPerMonth: 32 }], tariff)).toThrow('31')
    expect(() => checkedElectricityCost([fan], { ...tariff, rate: Number.NaN })).toThrow('tariff')
  })
})
