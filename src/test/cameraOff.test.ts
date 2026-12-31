import { act, createElement, type ComponentType } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BarcodeTool from '../tools/barcode/BarcodeTool'
import QrTool from '../tools/qr/QrTool'

let host: HTMLDivElement
let root: Root | null
let answer: { allow: (stream: unknown) => void; refuse: (reason: unknown) => void }
const getUserMedia = vi.fn()

const camera = () => {
  const track = { kind: 'video', readyState: 'live', stop: () => void (track.readyState = 'ended') }
  return { track, stream: { getTracks: () => [track], getVideoTracks: () => [track], getAudioTracks: () => [] } }
}
const buttons = () => [...host.querySelectorAll<HTMLElement>('button, label, [role="radio"]')]
const button = (text: string) => buttons().find((item) => item.textContent?.trim() === text)
const press = (text: string) => act(async () => button(text)!.click())
const leave = () => act(async () => (root?.unmount(), (root = null)))
const open = async (tool: ComponentType) => {
  await act(async () => root!.render(createElement(MemoryRouter, null, createElement(tool))))
  await press('Scan')
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('MediaStream', class {})
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  getUserMedia.mockReset()
  getUserMedia.mockImplementation(() => new Promise((allow, refuse) => (answer = { allow, refuse })))
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})

afterEach(async () => {
  await leave()
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'mediaDevices')
})

describe.each([
  ['QR code', QrTool],
  ['Barcode', BarcodeTool],
])('%s scanner', (_, tool) => {
  it('switches the camera off when it is allowed after the visitor left the page', async () => {
    const { track, stream } = camera()
    await open(tool)
    await press('Open camera')
    await leave()
    await act(async () => answer.allow(stream))
    expect(track.readyState).toBe('ended')
  })

  it('switches a running camera off when the visitor stops it or leaves', async () => {
    const [first, second] = [camera(), camera()]
    await open(tool)
    await press('Open camera')
    await act(async () => answer.allow(first.stream))
    expect(first.track.readyState).toBe('live')
    await press('Stop camera')
    expect(first.track.readyState).toBe('ended')
    await press('Open camera')
    await act(async () => answer.allow(second.stream))
    await leave()
    expect(second.track.readyState).toBe('ended')
  })

  it('says so and offers the camera again when it is refused or there is none', async () => {
    await open(tool)
    await press('Open camera')
    await act(async () => answer.refuse(new DOMException('no', 'NotAllowedError')))
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/camera/i)
    expect(button('Open camera')).toBeTruthy()

    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined })
    await press('Open camera')
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/camera/i)
    expect(button('Open camera')).toBeTruthy()
  })
})

it.each([
  ['QR code', QrTool],
  ['Barcode', BarcodeTool],
])('%s scanner switches the camera off when a link closes the scanner', async (_, tool) => {
  let go: NavigateFunction = () => undefined
  const Here = () => ((go = useNavigate()), createElement(tool))
  const [running, late] = [camera(), camera()]
  const show = () =>
    root!.render(createElement(MemoryRouter, { initialEntries: ['/x?mode=scan'] }, createElement(Here)))
  await act(async () => show())
  await press('Open camera')
  await act(async () => answer.allow(running.stream))
  expect(running.track.readyState).toBe('live')
  await act(async () => go('/x'))
  expect(running.track.readyState).toBe('ended')

  await act(async () => go('/x?mode=scan'))
  await press('Open camera')
  await act(async () => go('/x'))
  await act(async () => answer.allow(late.stream))
  expect(late.track.readyState).toBe('ended')
})

it('switches the QR camera off when its picture cannot be played', async () => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new DOMException('no', 'NotSupportedError'))
  const { track, stream } = camera()
  await open(QrTool)
  await press('Open camera')
  await act(async () => answer.allow(stream))
  expect(track.readyState).toBe('ended')
  expect(host.querySelector('[role="alert"]')).toBeTruthy()
})
