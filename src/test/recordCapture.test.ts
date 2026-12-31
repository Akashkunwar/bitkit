import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CaptureError, captureProblem, openCapture } from '../lib/capture'
import { trimMedia } from '../lib/media'

class FakeTrack extends EventTarget {
  readyState: 'live' | 'ended' = 'live'
  constructor(readonly kind: 'audio' | 'video') {
    super()
  }
  stop() {
    this.readyState = 'ended'
  }
  /** The visitor ends it from the browser's own bar. */
  endOutside() {
    this.readyState = 'ended'
    this.dispatchEvent(new Event('ended'))
  }
}

class FakeStream {
  constructor(readonly tracks: FakeTrack[]) {}
  getTracks = () => this.tracks
  getVideoTracks = () => this.tracks.filter((track) => track.kind === 'video')
  getAudioTracks = () => this.tracks.filter((track) => track.kind === 'audio')
}

const contexts: FakeContext[] = []
class FakeContext {
  state = 'running'
  mixed = 0
  constructor() {
    contexts.push(this)
  }
  createMediaStreamDestination = () => ({ stream: new FakeStream([new FakeTrack('audio')]) })
  createMediaStreamSource = () => ({ connect: () => (this.mixed += 1) })
  close = async () => {
    this.state = 'closed'
  }
}

class FakeRecorder {
  static isTypeSupported = () => true
  state = 'inactive'
  mimeType = 'video/webm'
  ondataavailable: ((event: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  start() {
    this.state = 'recording'
  }
  stop() {
    this.state = 'inactive'
    queueMicrotask(() => {
      this.ondataavailable?.({ data: new Blob(['clip']) })
      this.onstop?.()
    })
  }
}

const refused = () => new DOMException('Permission denied', 'NotAllowedError')
const screen = (sound = true) => new FakeStream([new FakeTrack('video'), ...(sound ? [new FakeTrack('audio')] : [])])
const camera = () => new FakeStream([new FakeTrack('video')])
const mic = () => new FakeStream([new FakeTrack('audio')])
const states = (...streams: FakeStream[]) => streams.flatMap((s) => s.tracks.map((track) => track.readyState))

const getDisplayMedia = vi.fn()
const getUserMedia = vi.fn()

/** An answer the test gives later, like a permission question left open. */
function later<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  contexts.length = 0
  getDisplayMedia.mockReset()
  getUserMedia.mockReset()
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getDisplayMedia, getUserMedia },
  })
  vi.stubGlobal('AudioContext', FakeContext)
  vi.stubGlobal('MediaRecorder', FakeRecorder)
  vi.stubGlobal('MediaStream', FakeStream)
})

afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'mediaDevices')
})

describe('opening the screen, camera and microphone', () => {
  it('ends the screen share when the microphone is refused', async () => {
    const shared = screen()
    getDisplayMedia.mockResolvedValue(shared)
    getUserMedia.mockRejectedValue(refused())
    await expect(openCapture({ picture: 'screen', microphone: true })).rejects.toMatchObject({
      device: 'microphone',
      problem: 'refused',
    })
    expect(states(shared)).toEqual(['ended', 'ended'])
  })

  it('switches the camera off when there is no microphone', async () => {
    const filmed = camera()
    getUserMedia.mockResolvedValueOnce(filmed)
    getUserMedia.mockRejectedValueOnce(new DOMException('Requested device not found', 'NotFoundError'))
    await expect(openCapture({ picture: 'camera', microphone: true })).rejects.toMatchObject({
      device: 'microphone',
      problem: 'missing',
    })
    expect(states(filmed)).toEqual(['ended'])
  })

  it('ends everything when the sound cannot be mixed', async () => {
    const shared = screen()
    const voice = mic()
    getDisplayMedia.mockResolvedValue(shared)
    getUserMedia.mockResolvedValue(voice)
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new DOMException('too many', 'NotSupportedError')
        }
      },
    )
    await expect(openCapture({ picture: 'screen', microphone: true })).rejects.toThrow()
    expect(states(shared, voice)).toEqual(['ended', 'ended', 'ended'])
  })

  it('ends the share as soon as the visitor leaves, and the microphone if it is allowed afterwards', async () => {
    const shared = screen()
    const voice = mic()
    const answer = later<FakeStream>()
    getDisplayMedia.mockResolvedValue(shared)
    getUserMedia.mockReturnValue(answer.promise)
    const run = new AbortController()
    const opening = openCapture({ picture: 'screen', microphone: true }, run.signal)
    const outcome = expect(opening).rejects.toMatchObject({ name: 'AbortError' })
    await vi.waitFor(() => expect(getUserMedia).toHaveBeenCalled())
    run.abort()
    expect(states(shared)).toEqual(['ended', 'ended'])
    answer.resolve(voice)
    await outcome
    expect(states(voice)).toEqual(['ended'])
  })

  it('does not ask for the microphone when the visitor left before sharing the screen', async () => {
    const shared = screen()
    const answer = later<FakeStream>()
    getDisplayMedia.mockReturnValue(answer.promise)
    const run = new AbortController()
    const opening = openCapture({ picture: 'screen', microphone: true }, run.signal)
    run.abort()
    answer.resolve(shared)
    await expect(opening).rejects.toMatchObject({ name: 'AbortError' })
    expect(states(shared)).toEqual(['ended', 'ended'])
    expect(getUserMedia).not.toHaveBeenCalled()
  })

  it('reports a share that ended while the microphone question was open', async () => {
    const shared = screen(false)
    const voice = mic()
    getDisplayMedia.mockResolvedValue(shared)
    getUserMedia.mockImplementation(async () => {
      shared.tracks[0].endOutside()
      return voice
    })
    await expect(openCapture({ picture: 'screen', microphone: true })).rejects.toMatchObject({
      device: 'screen',
      problem: 'ended',
    })
    expect(states(voice)).toEqual(['ended'])
  })

  it('mixes screen sound with the voice, and stop() switches off all of it', async () => {
    const shared = screen()
    const voice = mic()
    getDisplayMedia.mockResolvedValue(shared)
    getUserMedia.mockResolvedValue(voice)
    const capture = await openCapture({ picture: 'screen', microphone: true })
    expect(capture.tracks.map((track) => track.kind)).toEqual(['video', 'audio'])
    expect(contexts[0].mixed).toBe(2)
    expect(states(shared, voice)).toEqual(['live', 'live', 'live'])
    capture.stop()
    capture.stop()
    expect(states(shared, voice)).toEqual(['ended', 'ended', 'ended'])
    expect(contexts[0].state).toBe('closed')
  })

  it('names the reason a device did not open', () => {
    expect(captureProblem(refused())).toBe('refused')
    expect(captureProblem(new DOMException('', 'NotReadableError'))).toBe('busy')
    expect(captureProblem('odd')).toBe('failed')
    expect(new CaptureError('camera', 'busy')).toBeInstanceOf(Error)
  })
})

describe('exporting a clip', () => {
  afterEach(() => void vi.restoreAllMocks())

  it('stops capturing the picture when the encoder does not start', async () => {
    const drawn = camera()
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:clip'), revokeObjectURL: vi.fn() })
    const video = {
      duration: 4,
      videoWidth: 64,
      videoHeight: 48,
      pause: () => undefined,
      load: () => undefined,
      removeAttribute: () => undefined,
      set onloadedmetadata(ready: () => void) {
        queueMicrotask(ready)
      },
    }
    const canvas = { getContext: () => ({}), captureStream: () => drawn }
    vi.spyOn(document, 'createElement').mockImplementation(
      (name: string) => (name === 'canvas' ? canvas : video) as unknown as HTMLElement,
    )
    vi.stubGlobal(
      'MediaRecorder',
      class {
        static isTypeSupported = () => true
        constructor() {
          throw new DOMException('no encoder', 'NotSupportedError')
        }
      },
    )
    const file = new File(['x'], 'clip.mp4', { type: 'video/mp4' })
    await expect(trimMedia(file, { start: 0, end: 2, mute: true })).rejects.toThrow('no encoder')
    expect(states(drawn)).toEqual(['ended'])
  })
})

describe('the recorder page', () => {
  let host: HTMLDivElement
  let root: Root

  const button = (text: string) =>
    [...host.querySelectorAll('button')].find((item) => item.textContent?.includes(text)) ?? null
  const press = async (text: string) => {
    await act(async () => button(text)!.click())
  }

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:clip'), revokeObjectURL: vi.fn() })
    // The page checks for screen sharing when it is first loaded.
    vi.resetModules()
    const { default: RecordTool } = await import('../tools/record/RecordTool')
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root.render(createElement(MemoryRouter, null, createElement(RecordTool))))
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    host.remove()
    vi.restoreAllMocks()
  })

  it('is not sharing the screen while it says nothing was recorded', async () => {
    const shared = screen()
    getDisplayMedia.mockResolvedValue(shared)
    getUserMedia.mockRejectedValue(refused())
    await press('Start recording')
    expect(host.textContent).toContain('nothing was recorded')
    expect(states(shared)).toEqual(['ended', 'ended'])
  })

  it('switches off what was allowed when the visitor leaves with a question open', async () => {
    const shared = screen()
    const voice = mic()
    const answer = later<FakeStream>()
    getDisplayMedia.mockResolvedValue(shared)
    getUserMedia.mockReturnValue(answer.promise)
    await press('Start recording')
    await act(async () => root.render(null))
    await act(async () => answer.resolve(voice))
    expect(states(shared, voice)).toEqual(['ended', 'ended', 'ended'])
  })

  it('asks once when Start is pressed twice', async () => {
    getDisplayMedia.mockReturnValue(later<FakeStream>().promise)
    await act(async () => {
      const start = button('Start recording')!
      start.click()
      start.click()
    })
    expect(getDisplayMedia).toHaveBeenCalledTimes(1)
  })

  it('can cancel while the browser is asking, then start again', async () => {
    const first = screen()
    const answer = later<FakeStream>()
    getDisplayMedia.mockResolvedValue(first)
    getUserMedia.mockReturnValueOnce(answer.promise)
    await press('Start recording')
    await press('Cancel')
    expect(states(first)).toEqual(['ended', 'ended'])

    const second = screen()
    getDisplayMedia.mockResolvedValue(second)
    getUserMedia.mockResolvedValueOnce(mic())
    await press('Start recording')
    // The late answer to the cancelled attempt must not disturb the new one.
    await act(async () => answer.reject(refused()))
    expect(button('Stop')).not.toBeNull()
    expect(states(second)).toEqual(['live', 'live'])
  })

  it('offers to record without the microphone, and keeps the last recording until then', async () => {
    getDisplayMedia.mockImplementation(async () => screen())
    getUserMedia.mockResolvedValueOnce(mic())
    await press('Start recording')
    await press('Stop')
    expect(button('Save')).not.toBeNull()

    getUserMedia.mockRejectedValueOnce(refused())
    await press('Start recording')
    expect(button('Save')).not.toBeNull()

    await press('Record without the microphone')
    expect(getUserMedia).toHaveBeenCalledTimes(2)
    expect(button('Stop')).not.toBeNull()
  })
})
