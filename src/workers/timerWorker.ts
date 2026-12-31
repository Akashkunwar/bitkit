/// <reference lib="webworker" />
/**
 * The clock of the timers. A browser lets a page in a hidden tab look at its
 * own timers once a minute at most, but it does not slow down a worker.
 */

type Order = {
  /** When to say so, in the time of Date.now(), or null for nothing to wait for. */
  at: number | null
  /** Whether something on the page counts every second. */
  beat: boolean
}

/** The longest wait a browser takes. */
const LONGEST_WAIT = 2 ** 31 - 1

let alarm: ReturnType<typeof setTimeout> | undefined
let beat: ReturnType<typeof setInterval> | undefined

self.onmessage = ({ data }: MessageEvent<Order>) => {
  clearTimeout(alarm)
  if (data.at !== null) {
    // A wait that is cut short here is asked for again by the page.
    alarm = setTimeout(() => self.postMessage('due'), Math.min(LONGEST_WAIT, Math.max(0, data.at - Date.now())))
  }
  if (data.beat && beat === undefined) beat = setInterval(() => self.postMessage('beat'), 1000)
  if (!data.beat && beat !== undefined) {
    clearInterval(beat)
    beat = undefined
  }
}
