import { CaptureError, captureProblem, type CaptureProblem } from './capture'

/** Logic behind the camera and microphone tests, kept apart from the browser so it can be tested. */

export type TestedDevice = 'camera' | 'microphone'

/**
 * Why a test did not start or stopped. The first five come from the browser;
 * the rest split "not allowed" into the cases that need different advice.
 */
export type DeviceTrouble = CaptureProblem | 'blocked' | 'system' | 'gone' | 'insecure'

/**
 * @param permission what the browser remembers for this site, if it says
 * @param picked true when the visitor chose one device from the list
 */
export function deviceTrouble(err: unknown, permission: PermissionState | null, picked: boolean): DeviceTrouble {
  const problem = err instanceof CaptureError ? err.problem : captureProblem(err)
  if (problem === 'refused') {
    // Chrome says "Permission denied by system" when macOS or Windows is the one refusing.
    if (/system/i.test((err as { message?: string }).message ?? '')) return 'system'
    return permission === 'denied' ? 'blocked' : 'refused'
  }
  return problem === 'missing' && picked ? 'gone' : problem
}

export type DeviceChoice = { id: string; name: string }

/** Devices of one kind. Browsers hide the names until access is allowed, so those get a number. */
export function deviceChoices(all: readonly MediaDeviceInfo[], device: TestedDevice, unnamed: string): DeviceChoice[] {
  const kind = device === 'camera' ? 'videoinput' : 'audioinput'
  const found = all.filter((item) => item.kind === kind && item.deviceId)
  return found.map((item, index) => ({ id: item.deviceId, name: item.label || `${unnamed} ${index + 1}` }))
}

/** Frames a second from the last second or so of frame times, or null until there are enough. */
export function frameRate(times: readonly number[]): number | null {
  if (times.length < 4) return null
  const span = times[times.length - 1] - times[0]
  return span > 250 ? Math.round(((times.length - 1) / span) * 1000) : null
}

/** Level bar position, 0 to 100, from -60 dB (silence in a quiet room) to 0 dB (as loud as it can record). */
export function levelPercent(db: number): number {
  return Math.min(100, Math.max(0, ((db + 60) / 60) * 100))
}

export type MicTally = {
  elapsed: number
  /** The signal was something other than pure zeros at least once. */
  alive: boolean
  heard: boolean
  /** Time since the sound last hit the top, in milliseconds. */
  sinceClip: number
}

export const EMPTY_TALLY: MicTally = { elapsed: 0, alive: false, heard: false, sinceClip: Infinity }

const HEARD_DB = -38
const CLIP_DB = -0.5

export function tallyLevel(tally: MicTally, peakDb: number, silent: boolean, ms: number): MicTally {
  return {
    elapsed: tally.elapsed + ms,
    alive: tally.alive || !silent,
    heard: tally.heard || peakDb > HEARD_DB,
    sinceClip: peakDb >= CLIP_DB ? 0 : tally.sinceClip + ms,
  }
}

/** 'dead' is a microphone that is open but sends only zeros, which is what a mute switch looks like. */
export type MicVerdict = 'waiting' | 'heard' | 'loud' | 'dead' | 'quiet'

export function micVerdict(tally: MicTally): MicVerdict {
  if (tally.sinceClip < 1500) return 'loud'
  if (tally.heard) return 'heard'
  if (!tally.alive && tally.elapsed > 2500) return 'dead'
  return tally.elapsed > 5000 ? 'quiet' : 'waiting'
}
