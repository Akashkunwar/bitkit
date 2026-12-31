import { act, createElement, useState, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DraftNotice } from '../components/DraftNotice'
import { DropZone } from '../components/DropZone'
import { ErrorText } from '../components/ErrorText'
import { JobProgress } from '../components/JobProgress'
import { SendTo } from '../components/SendTo'
import { ShareButton } from '../components/ShareButton'
import { StatusText } from '../components/StatusText'
import { announce, bindAnnouncer } from '../lib/announce'
import { draftPreview, dropAllDrafts, isBlank, readDraft, useDraft, writeDraft } from '../lib/drafts'
import { feedbackIssue, feedbackMailto, feedbackText, MAX_MESSAGE, pageDetails, type Feedback } from '../lib/feedback'
import { acceptsFile, pickDropTarget, registerDropTarget } from '../lib/pageDrop'
import { sampleKindFor } from '../lib/sampleKinds'
import { orderTargets, textShape } from '../lib/sendOrder'
import { shareOut } from '../lib/share'
import { hasUnsavedWork, noteWorkSaved, useUnsavedWork } from '../lib/unsaved'
import { usePageFocus } from '../lib/usePageFocus'

let host: HTMLDivElement
let root: Root

const show = (element: ReactElement, at = '/json') =>
  act(async () => root.render(createElement(MemoryRouter, { initialEntries: [at] }, element)))

const button = (name: RegExp) => [...host.querySelectorAll('button')].find((el) => name.test(el.textContent ?? ''))

const file = (name: string, type = '') => new File(['x'], name, { type })

function stubMedia(coarse: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: coarse && query.includes('coarse'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  stubMedia(false)
  sessionStorage.clear()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('files dropped outside the box', () => {
  const at = (accept: string, left: number) => {
    const element = document.createElement('div')
    element.getBoundingClientRect = () => new DOMRect(left, 0, 100, 100)
    const take = vi.fn()
    return { take, element: () => element, accept }
  }

  it('reads an accept list like the browser does', () => {
    expect(acceptsFile('image/*', file('a.png', 'image/png'))).toBe(true)
    expect(acceptsFile('image/*', file('IMG_1.HEIC'))).toBe(true)
    expect(acceptsFile('image/*', file('a.pdf', 'application/pdf'))).toBe(false)
    expect(acceptsFile('.docx, .MD', file('Plan.DOCX'))).toBe(true)
    expect(acceptsFile('application/pdf', file('scan.pdf'))).toBe(true)
    expect(acceptsFile('', file('anything.xyz'))).toBe(true)
  })

  it('goes to the box that fits, then to the nearest one', () => {
    const pdf = at('application/pdf', 0)
    const near = at('image/*', 200)
    const far = at('image/*', 600)
    const leave = [pdf, near, far].map(registerDropTarget)
    const photo = [file('a.png', 'image/png')]
    expect(pickDropTarget(photo, 10, 10)).toBe(near)
    expect(pickDropTarget(photo, 640, 10)).toBe(far)
    expect(pickDropTarget([file('b.pdf', 'application/pdf')], 640, 10)).toBe(pdf)
    expect(pickDropTarget([file('c.zip', 'application/zip')], 10, 10)).toBeNull()
    leave.forEach((stop) => stop())
    expect(pickDropTarget(photo, 10, 10)).toBeNull()
  })
})

describe('typed text after a refresh', () => {
  function Tool() {
    const [text, setText] = useState('')
    useDraft('json', text, setText)
    return createElement(
      'div',
      null,
      createElement(DraftNotice),
      createElement('output', null, text),
      createElement('button', { type: 'button', onClick: () => setText('{"a":1}') }, 'type'),
    )
  }

  it('is offered back and never put back by itself', async () => {
    vi.useFakeTimers()
    await show(createElement(Tool))
    expect(button(/Restore/)).toBeUndefined()
    await act(async () => button(/type/)!.click())
    await act(async () => vi.advanceTimersByTime(1000))
    expect(readDraft('json')).toBe('{"a":1}')

    await act(async () => root.unmount())
    root = createRoot(host)
    await show(createElement(Tool))
    expect(host.querySelector('output')!.textContent).toBe('')
    expect(host.textContent).toContain('{"a":1}')
    await act(async () => button(/Restore/)!.click())
    expect(host.querySelector('output')!.textContent).toBe('{"a":1}')
    expect(button(/^Restore/)).toBeUndefined()
  })

  it('ignores empty text, settings and anything too long to keep', () => {
    expect(isBlank({ text: '  ', size: 12, bold: true })).toBe(true)
    expect(isBlank({ rows: [{ name: '' }, { name: 'Tea' }] })).toBe(false)
    expect(draftPreview({ size: 3, title: '  Shopping\n list ' })).toBe('Shopping list')
    expect(writeDraft('text', '"short"')).toBe(true)
    expect(writeDraft('text', 'x'.repeat(1_000_001))).toBe(false)
    expect(readDraft('text')).toBeUndefined()
    writeDraft('a', '1')
    sessionStorage.setItem('other', 'kept')
    dropAllDrafts()
    expect(readDraft('a')).toBeUndefined()
    expect(sessionStorage.getItem('other')).toBe('kept')
  })
})

describe('unsaved work', () => {
  function Tool({ work }: { work: unknown }) {
    useUnsavedWork(work)
    return null
  }
  const asks = () => {
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    return event.defaultPrevented
  }

  it('asks once something is made, and not after it is saved', async () => {
    await show(createElement(Tool, { work: [] }))
    expect(asks()).toBe(false)
    await show(createElement(Tool, { work: ['mark'] }))
    expect(hasUnsavedWork()).toBe(true)
    expect(asks()).toBe(true)
    noteWorkSaved()
    expect(asks()).toBe(false)
    await show(createElement(Tool, { work: ['mark', 'another'] }))
    expect(asks()).toBe(true)
    await act(async () => root.unmount())
    root = createRoot(host)
    expect(hasUnsavedWork()).toBe(false)
    expect(asks()).toBe(false)
  })
})

describe('Send to', () => {
  it('orders tools by what the text is', () => {
    expect(textShape('{"a": 1}')).toBe('json')
    expect(textShape('name,age\nAsha,31')).toBe('table')
    expect(textShape('26 years, 11 months')).toBe('short')
    expect(textShape('<svg viewBox="0 0 1 1"/>')).toBe('svg')
    expect(textShape('नमस्ते, आप कैसे हैं?')).toBe('short')
    const tools = ['sqlgen', 'json', 'counter', 'notes'].map((id) => ({ id }))
    const ids = orderTargets(tools, { kinds: ['text'], files: 0, text: '26 years, 11 months' }).map((tool) => tool.id)
    expect(ids).toEqual(['notes', 'counter', 'sqlgen', 'json'])
  })

  it('shows four tools and keeps the rest behind one button', async () => {
    await show(createElement(SendTo, { from: 'counter', text: 'A few plain words.' }))
    const names = () => [...host.querySelectorAll('.send-to-tools button')].map((el) => el.textContent ?? '')
    expect(names()).toHaveLength(5)
    expect(names()[4]).toMatch(/^\d+ more$/)
    const extra = Number.parseInt(names()[4], 10)
    await act(async () => button(/more$/)!.click())
    expect(names()).toHaveLength(5 + extra)
    expect(button(/^Fewer$/)!.getAttribute('aria-expanded')).toBe('true')
  })
})

describe('Share', () => {
  const photo = file('a.png', 'image/png')

  it('is drawn only on a touch device that can share the file', async () => {
    vi.stubGlobal('navigator', { share: vi.fn(), canShare: () => true, userAgent: '' })
    await show(createElement(ShareButton, { files: [photo] }))
    expect(button(/Share/)).toBeUndefined()

    stubMedia(true)
    await act(async () => root.unmount())
    root = createRoot(host)
    await show(createElement(ShareButton, { files: [photo] }))
    expect(button(/Share/)).toBeDefined()

    vi.stubGlobal('navigator', { share: vi.fn(), canShare: () => false, userAgent: '' })
    await act(async () => root.unmount())
    root = createRoot(host)
    await show(createElement(ShareButton, { files: [photo] }))
    expect(button(/Share/)).toBeUndefined()
  })

  it('tells a closed share sheet from a failed one', async () => {
    const share = vi.fn()
    vi.stubGlobal('navigator', { share, canShare: () => true, userAgent: '' })
    share.mockRejectedValueOnce(new DOMException('', 'AbortError'))
    expect(await shareOut({ files: [photo] })).toBe('cancelled')
    share.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'))
    expect(await shareOut({ text: 'x' })).toBe('blocked')
    share.mockRejectedValueOnce(new Error('no'))
    expect(await shareOut({ text: 'x' })).toBe('failed')
    share.mockResolvedValue(undefined)
    // Android turns these endings away, so the same words go as plain text.
    expect(await shareOut({ files: [file('notes.md', 'text/markdown')] })).toBe('shared')
    expect(share.mock.lastCall![0].files[0]).toMatchObject({ name: 'notes.md.txt', type: 'text/plain' })
  })
})

describe('the file box', () => {
  it('knows an example for the common kinds', () => {
    expect(sampleKindFor('image/*')).toBe('photo')
    expect(sampleKindFor('application/pdf,.pdf')).toBe('pdf')
    expect(sampleKindFor('.docx,.md')).toBe('word')
    expect(sampleKindFor('.glb')).toBeNull()
  })

  it('offers the camera on phones for pictures only, and an example unless told not to', async () => {
    stubMedia(true)
    const onFiles = vi.fn()
    await show(createElement(DropZone, { onFiles }))
    expect(button(/Take photo/)).toBeDefined()
    expect(button(/Try with a sample/)).toBeDefined()
    expect(host.querySelector('input[capture]')).not.toBeNull()
    await show(createElement(DropZone, { onFiles, accept: '.json', sample: false }))
    expect(button(/Take photo/)).toBeUndefined()
    expect(button(/Try with a sample/)).toBeUndefined()
  })
})

describe('messages for screen readers', () => {
  it('speaks errors, results and progress', async () => {
    const heard: string[] = []
    const stop = bindAnnouncer((message) => heard.push(message))
    await show(createElement(ErrorText, null, 'Not a PDF.'))
    expect(host.querySelector('[role=alert]')!.textContent).toBe('Not a PDF.')
    await show(createElement(ErrorText, null, null))
    expect(host.textContent).toBe('')

    await show(createElement(StatusText, null, null))
    const box = host.querySelector('[role=status]')
    expect(box).not.toBeNull()
    await show(createElement(StatusText, { busy: 'Working' }, 'Merged 2 files'))
    expect(host.querySelector('[role=status]')).toBe(box)
    expect(box!.textContent).toBe('Working')
    await show(createElement(StatusText, { busy: null }, 'Merged 2 files'))
    expect(box!.textContent).toBe('Merged 2 files')

    for (const value of [0, 0.1, 0.24, 0.3, 1]) await show(createElement(JobProgress, { label: 'Shrinking', value }))
    expect(host.querySelector('[role=progressbar]')!.getAttribute('aria-valuenow')).toBe('100')
    // Once at the start, once at a quarter and once at the end, not at every step.
    expect(heard).toEqual(['Shrinking', 'Shrinking', 'Shrinking'])
    stop()
    announce('nobody is listening')
    expect(heard).toHaveLength(3)
  })
})

describe('focus after moving to another page', () => {
  let go: (to: string) => void
  function Shell() {
    usePageFocus()
    go = useNavigate()
    const { pathname } = useLocation()
    return createElement(
      'main',
      { id: 'main', 'data-at': pathname },
      createElement(
        Routes,
        null,
        createElement(Route, { path: '/json', element: createElement('h1', { key: 'a' }, 'JSON') }),
        createElement(Route, { path: '/text', element: createElement('h1', { key: 'b' }, 'Text') }),
        createElement(Route, { path: '/find', element: createElement('input', { autoFocus: true }) }),
      ),
    )
  }

  it('goes to the title, but leaves the first page and a tool with its own focus alone', async () => {
    await show(createElement(Shell))
    expect(document.activeElement).toBe(document.body)
    await act(async () => go('/text'))
    expect(document.activeElement?.textContent).toBe('Text')
    expect(document.activeElement?.getAttribute('tabindex')).toBe('-1')
    await act(async () => go('/find'))
    expect(document.activeElement?.tagName).toBe('INPUT')
  })

  it('does not move when only the mode changes', async () => {
    await show(createElement(Shell))
    await act(async () => go('/json?mode=format'))
    expect(document.activeElement).toBe(document.body)
  })
})

describe('reports from visitors', () => {
  const report: Feedback = {
    kind: 'problem',
    about: 'Loan & EMI',
    message: 'The total is wrong\nfor 5% + 1 year',
    details: ['Page: /finance'],
  }

  it('fills an email with the tool name, and draws no email link without an address', () => {
    expect(feedbackMailto(report, '')).toBeNull()
    const link = feedbackMailto(report, 'help@example.com')!
    expect(link).toMatch(/^mailto:help@example\.com\?subject=/)
    expect(link).not.toContain('+')
    const parts = new URL(link).searchParams
    expect(parts.get('subject')).toContain('Loan & EMI')
    expect(parts.get('body')).toBe('The total is wrong\r\nfor 5% + 1 year\r\n\r\n---\r\nPage: /finance')
  })

  it('fills a GitHub issue and keeps long messages within what a link can hold', () => {
    const issue = new URL(feedbackIssue(report))
    expect(issue.searchParams.get('title')).toContain('Loan & EMI')
    expect(issue.searchParams.get('body')).toContain('The total is wrong')
    expect(feedbackText({ ...report, message: 'x'.repeat(5000), details: [] })).toHaveLength(MAX_MESSAGE)
  })

  it('never repeats what was typed into the address', () => {
    window.history.replaceState(null, '', '/finance?mode=sip&note=my+salary')
    const page = pageDetails()[0]
    expect(page).toBe('Page: /finance?mode=sip')
    window.history.replaceState(null, '', '/finance?mode=my%20salary%20is%205')
    expect(pageDetails()[0]).toBe('Page: /finance')
    window.history.replaceState(null, '', '/')
  })
})
