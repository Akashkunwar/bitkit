import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import QrTool from '../tools/qr/QrTool'

let host: HTMLDivElement
let root: Root
let allow: (stream: unknown) => void
const getUserMedia = vi.fn()

const camera = () => {
  const track = { kind: 'video', readyState: 'live', stop: () => void (track.readyState = 'ended') }
  return { track, stream: { getTracks: () => [track], getVideoTracks: () => [track], getAudioTracks: () => [] } }
}
const press = (text: string) =>
  act(async () => {
    const all = [...host.querySelectorAll<HTMLElement>('button, label, [role="radio"]')]
    all.find((item) => item.textContent?.trim() === text)!.click()
  })

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  getUserMedia.mockReset()
  getUserMedia.mockImplementation(() => new Promise((resolve) => (allow = resolve)))
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => root.render(createElement(MemoryRouter, null, createElement(QrTool))))
  await press('Scan')
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'mediaDevices')
})

it('leaves the camera off when it is allowed after the visitor left the scanner', async () => {
  const { track, stream } = camera()
  await press('Open camera')
  await press('Generate')
  await act(async () => allow(stream))
  expect(track.readyState).toBe('ended')
})

it('opens the camera once when the button is pressed twice', async () => {
  await press('Open camera')
  await press('Open camera')
  expect(getUserMedia).toHaveBeenCalledTimes(1)
})
