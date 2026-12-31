import { describe, expect, it } from 'vitest'
import { CaptureError } from '../lib/capture'
import {
  deviceChoices,
  deviceTrouble,
  EMPTY_TALLY,
  frameRate,
  levelPercent,
  micVerdict,
  tallyLevel,
} from '../lib/deviceTest'

const failure = (name: string, message = '') => new DOMException(message, name)

describe('why a camera or microphone did not start', () => {
  it('tells not found, in use and not allowed apart', () => {
    expect(deviceTrouble(failure('NotFoundError'), null, false)).toBe('missing')
    expect(deviceTrouble(failure('NotReadableError'), null, false)).toBe('busy')
    expect(deviceTrouble(failure('NotAllowedError'), 'prompt', false)).toBe('refused')
    expect(deviceTrouble(failure('NotAllowedError'), null, false)).toBe('refused')
  })

  it('says when the site is blocked for good, and when the system is the one refusing', () => {
    expect(deviceTrouble(failure('NotAllowedError'), 'denied', false)).toBe('blocked')
    expect(deviceTrouble(failure('NotAllowedError', 'Permission denied by system'), 'granted', false)).toBe('system')
  })

  it('says a chosen device has gone rather than that there is none', () => {
    expect(deviceTrouble(failure('OverconstrainedError'), 'granted', true)).toBe('gone')
    expect(deviceTrouble(failure('NotFoundError'), 'granted', true)).toBe('gone')
  })

  it('reads the reason from an error that was already named', () => {
    const busy = new CaptureError('camera', 'busy')
    expect(deviceTrouble(busy, null, false)).toBe('busy')
  })
})

describe('the list of devices', () => {
  const item = (kind: MediaDeviceKind, deviceId: string, label: string) =>
    ({ kind, deviceId, label }) as MediaDeviceInfo
  const all = [
    item('audioinput', 'a', 'Desk mic'),
    item('videoinput', 'b', ''),
    item('videoinput', 'c', 'Webcam'),
    item('audiooutput', 'd', 'Speakers'),
    item('videoinput', '', ''),
  ]

  it('keeps one kind, numbers the ones without a name, and drops hidden ones', () => {
    expect(deviceChoices(all, 'camera', 'Camera')).toEqual([
      { id: 'b', name: 'Camera 1' },
      { id: 'c', name: 'Webcam' },
    ])
    expect(deviceChoices(all, 'microphone', 'Microphone')).toEqual([{ id: 'a', name: 'Desk mic' }])
  })
})

describe('frames a second', () => {
  it('counts gaps, not frames', () => {
    const times = Array.from({ length: 31 }, (_, i) => i * (1000 / 30))
    expect(frameRate(times)).toBe(30)
  })

  it('says nothing until there is enough to go on', () => {
    expect(frameRate([])).toBeNull()
    expect(frameRate([0, 16, 33, 50])).toBeNull()
  })
})

describe('the microphone verdict', () => {
  const run = (peakDb: number, silent: boolean, ms: number) => {
    let tally = EMPTY_TALLY
    for (let i = 0; i < ms; i += 50) tally = tallyLevel(tally, peakDb, silent, 50)
    return tally
  }

  it('keeps the bar between empty and full', () => {
    expect(levelPercent(-140)).toBe(0)
    expect(levelPercent(-60)).toBe(0)
    expect(levelPercent(-30)).toBe(50)
    expect(levelPercent(3)).toBe(100)
  })

  it('waits before it judges', () => {
    expect(micVerdict(EMPTY_TALLY)).toBe('waiting')
    expect(micVerdict(run(-140, true, 1000))).toBe('waiting')
    expect(micVerdict(run(-55, false, 3000))).toBe('waiting')
  })

  it('tells a muted microphone from a quiet one', () => {
    expect(micVerdict(run(-140, true, 3000))).toBe('dead')
    expect(micVerdict(run(-55, false, 6000))).toBe('quiet')
  })

  it('remembers that it heard something, and warns only for a moment when it was too loud', () => {
    const heard = tallyLevel(run(-20, false, 200), -80, false, 8000)
    expect(micVerdict(heard)).toBe('heard')
    const loud = run(0, false, 100)
    expect(micVerdict(loud)).toBe('loud')
    expect(micVerdict(tallyLevel(loud, -60, false, 2000))).toBe('heard')
  })
})
