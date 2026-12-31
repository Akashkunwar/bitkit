/**
 * Opens the screen, camera and microphone for a recording.
 *
 * Each one is a separate question to the visitor, so any of them can fail after
 * an earlier one was allowed. Everything granted so far is held here from the
 * moment it arrives, and is switched off if the rest does not work out.
 */

export type CaptureDevice = 'screen' | 'camera' | 'microphone'

export type CaptureProblem = 'refused' | 'missing' | 'busy' | 'ended' | 'failed'

export class CaptureError extends Error {
  readonly device: CaptureDevice
  readonly problem: CaptureProblem

  constructor(device: CaptureDevice, problem: CaptureProblem, detail = '') {
    super(detail || `${device}: ${problem}`)
    this.name = 'CaptureError'
    this.device = device
    this.problem = problem
  }
}

export type CaptureRequest = {
  picture: 'screen' | 'camera' | 'none'
  /** `true` for the default microphone, or constraints to pick a certain one. */
  microphone: boolean | MediaTrackConstraints
  camera?: MediaTrackConstraints
}

export type Capture = {
  /** One picture track at most, and one sound track at most. */
  tracks: MediaStreamTrack[]
  /** Switches everything off. Safe to call more than once. */
  stop: () => void
}

export function captureProblem(err: unknown): CaptureProblem {
  const name = err instanceof Error || err instanceof DOMException ? err.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'refused'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'missing'
  if (name === 'NotReadableError' || name === 'AbortError') return 'busy'
  return 'failed'
}

const cancelled = () => new DOMException('The recording was cancelled.', 'AbortError')

/**
 * Rejects with a `CaptureError`, or with an `AbortError` once `signal` fires.
 * Either way nothing is left running, including a device the visitor allows
 * after the signal: the browser's question cannot be withdrawn, only its answer.
 */
export async function openCapture(request: CaptureRequest, signal?: AbortSignal): Promise<Capture> {
  const devices = navigator.mediaDevices
  const streams: MediaStream[] = []
  let context: AudioContext | null = null

  const stop = () => {
    signal?.removeEventListener('abort', stop)
    for (const stream of streams.splice(0)) {
      for (const track of stream.getTracks()) track.stop()
    }
    void context?.close().catch(() => undefined)
    context = null
  }
  signal?.addEventListener('abort', stop)

  const open = async (device: CaptureDevice, ask: () => Promise<MediaStream>): Promise<MediaStream> => {
    if (signal?.aborted) throw cancelled()
    let stream: MediaStream
    try {
      stream = await ask()
    } catch (err) {
      if (signal?.aborted) throw cancelled()
      throw new CaptureError(device, captureProblem(err), err instanceof Error ? err.message : '')
    }
    streams.push(stream)
    if (signal?.aborted) throw cancelled()
    return stream
  }

  try {
    const tracks: MediaStreamTrack[] = []
    const sounds: MediaStream[] = []

    if (request.picture === 'screen') {
      const screen = await open('screen', () => devices.getDisplayMedia({ video: true, audio: true }))
      tracks.push(...screen.getVideoTracks())
      if (screen.getAudioTracks().length) sounds.push(screen)
    } else if (request.picture === 'camera') {
      const camera = await open('camera', () => devices.getUserMedia({ video: request.camera ?? true, audio: false }))
      tracks.push(...camera.getVideoTracks())
    }

    if (request.microphone) {
      sounds.push(await open('microphone', () => devices.getUserMedia({ audio: request.microphone })))
    }

    // The share can be ended from the browser's own bar while the microphone question is open.
    if (tracks.some((track) => track.readyState === 'ended')) {
      throw new CaptureError(request.picture === 'screen' ? 'screen' : 'camera', 'ended')
    }

    // A recorder takes one sound track, so the screen's sound and the voice are mixed.
    if (sounds.length === 1) {
      tracks.push(...sounds[0].getAudioTracks())
    } else if (sounds.length > 1) {
      const mixer = new AudioContext()
      context = mixer
      if (mixer.state === 'suspended') void mixer.resume().catch(() => undefined)
      const mix = mixer.createMediaStreamDestination()
      for (const sound of sounds) mixer.createMediaStreamSource(sound).connect(mix)
      tracks.push(...mix.stream.getAudioTracks())
    }

    return { tracks, stop }
  } catch (err) {
    stop()
    throw err
  }
}
