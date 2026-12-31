import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import SensorsTool from '../tools/sensors/SensorsTool'
import SoundMeterTool from '../tools/soundmeter/SoundMeterTool'

let host: HTMLDivElement
let root: Root | null
let allow: (stream: unknown) => void
const getUserMedia = vi.fn()

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  getUserMedia.mockReset()
  getUserMedia.mockImplementation(() => new Promise((resolve) => (allow = resolve)))
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root?.unmount())
  host.remove()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'mediaDevices')
})

it.each([
  ['the camera test', SensorsTool, '/sensors?mode=camera', 'video'],
  ['the microphone test', SensorsTool, '/sensors?mode=mic', 'audio'],
  ['the sound meter', SoundMeterTool, '/soundmeter', 'audio'],
])('%s switches off a device that is allowed after the visitor left', async (_, tool, address, kind) => {
  await act(async () => root!.render(createElement(MemoryRouter, { initialEntries: [address] }, createElement(tool))))
  const start = [...host.querySelectorAll('button')].find((item) => /^start /i.test(item.textContent ?? ''))!
  await act(async () => start.click())
  expect(getUserMedia).toHaveBeenCalledTimes(1)
  expect(getUserMedia.mock.calls[0][0][kind]).toBeTruthy()

  await act(async () => (root?.unmount(), (root = null)))
  const track = { kind, readyState: 'live', stop: () => void (track.readyState = 'ended') }
  const only = (wanted: string) => () => (wanted === kind ? [track] : [])
  await act(async () =>
    allow({ getTracks: () => [track], getVideoTracks: only('video'), getAudioTracks: only('audio') }),
  )
  expect(track.readyState).toBe('ended')
})
