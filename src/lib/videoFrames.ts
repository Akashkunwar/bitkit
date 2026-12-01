/**
 * Helpers for pulling stills out of a video. The time lists, timestamps,
 * contact-sheet layout and frame-rate guess are pure and tested; the seek
 * helpers at the bottom need a real <video>.
 */

/** N times spread over the clip, each in the middle of its slice, so none lands on a black first or last frame. */
export function evenTimes(duration: number, count: number): number[] {
  const n = Math.max(1, Math.floor(count))
  if (!(duration > 0)) return [0]
  return Array.from({ length: n }, (_, i) => round3(((i + 0.5) * duration) / n))
}

/** Every `step` seconds from the start, capped so a long clip cannot queue thousands of frames. */
export function intervalTimes(duration: number, step: number, max = 300): { times: number[]; capped: boolean } {
  if (!(duration > 0) || !(step > 0)) return { times: [0], capped: false }
  const times: number[] = []
  for (let i = 0; ; i += 1) {
    const t = round3(i * step)
    if (t >= duration) break
    if (times.length >= max) return { times, capped: true }
    times.push(t)
  }
  return { times, capped: false }
}

/** Moves by `delta` seconds and keeps the time inside the clip. */
export function stepTime(current: number, delta: number, duration: number): number {
  const end = duration > 0 ? Math.max(0, duration - 0.001) : 0
  return round3(Math.min(end, Math.max(0, current + delta)))
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}

/** 75.25 → "1:15.250"; 3725.5 → "1:02:05.500". `decimals` 0 drops the fraction. */
export function formatTimestamp(seconds: number, decimals = 3): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0
  const scale = 10 ** decimals
  const total = Math.round(safe * scale)
  const whole = Math.floor(total / scale)
  const frac = total % scale
  const h = Math.floor(whole / 3600)
  const m = Math.floor((whole % 3600) / 60)
  const s = whole % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  const tail = decimals ? `.${String(frac).padStart(decimals, '0')}` : ''
  return h ? `${h}:${pad(m)}:${pad(s)}${tail}` : `${m}:${pad(s)}${tail}`
}

/** A timestamp safe for file names: 75.25 → "00-01-15-250". */
export function fileTimestamp(seconds: number): string {
  const ms = Math.round((Number.isFinite(seconds) && seconds > 0 ? seconds : 0) * 1000)
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  const s = Math.floor((ms % 60_000) / 1000)
  const pad = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${pad(h)}-${pad(m)}-${pad(s)}-${pad(ms % 1000, 3)}`
}

export type SheetOptions = {
  count: number
  columns: number
  /** Total width of the sheet in pixels. */
  width: number
  /** Video width / height. */
  aspect: number
  gap: number
  /** Height of the title strip at the top; 0 for none. */
  header: number
}

export type SheetCell = { x: number; y: number; width: number; height: number }
export type SheetLayout = { width: number; height: number; cells: SheetCell[] }

/** A grid of equal cells with an even gap around and between them. */
export function contactSheetLayout(options: SheetOptions): SheetLayout {
  const count = Math.max(1, Math.floor(options.count))
  const columns = Math.max(1, Math.min(count, Math.floor(options.columns)))
  const rows = Math.ceil(count / columns)
  const gap = Math.max(0, Math.round(options.gap))
  const width = Math.max(columns * 8 + gap * (columns + 1), Math.round(options.width))
  const cellW = Math.floor((width - gap * (columns + 1)) / columns)
  const cellH = Math.max(1, Math.round(cellW / (options.aspect > 0 ? options.aspect : 16 / 9)))
  const header = Math.max(0, Math.round(options.header))
  const cells: SheetCell[] = []
  // Centre the grid when the cell width rounding leaves a few spare pixels.
  const spare = Math.floor((width - (cellW * columns + gap * (columns + 1))) / 2)
  for (let i = 0; i < count; i += 1) {
    const col = i % columns
    const row = Math.floor(i / columns)
    cells.push({
      x: spare + gap + col * (cellW + gap),
      y: header + gap + row * (cellH + gap),
      width: cellW,
      height: cellH,
    })
  }
  return { width, height: header + gap + rows * (cellH + gap), cells }
}

const COMMON_RATES = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 90, 120]

/**
 * A frame rate from presented-frame media times (from requestVideoFrameCallback).
 * Uses the median gap so a dropped frame does not skew it, and snaps to a
 * common rate within 1.5%.
 */
export function estimateFps(mediaTimes: number[]): number | null {
  const gaps: number[] = []
  for (let i = 1; i < mediaTimes.length; i += 1) {
    const gap = mediaTimes[i] - mediaTimes[i - 1]
    if (gap > 0.002 && gap < 1) gaps.push(gap)
  }
  if (gaps.length < 3) return null
  gaps.sort((a, b) => a - b)
  const mid = Math.floor(gaps.length / 2)
  const median = gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2
  const fps = 1 / median
  let snap: number | null = null
  for (const rate of COMMON_RATES) {
    const off = Math.abs(rate - fps) / rate
    if (off < 0.015 && (snap === null || off < Math.abs(snap - fps) / snap)) snap = rate
  }
  return snap ?? Math.round(fps * 100) / 100
}

/** "MP4", "WebM", "QuickTime"… from the MIME type or the extension. */
export function videoTypeLabel(name: string, mime: string): string {
  const known: Record<string, string> = {
    'video/mp4': 'MP4',
    'video/webm': 'WebM',
    'video/quicktime': 'QuickTime (MOV)',
    'video/x-matroska': 'Matroska (MKV)',
    'video/ogg': 'Ogg',
    'video/3gpp': '3GP',
    'video/x-msvideo': 'AVI',
  }
  const base = mime.split(';')[0].trim().toLowerCase()
  if (known[base]) return known[base]
  const ext = name.split('.').pop()?.toLowerCase()
  if (ext && ext !== name.toLowerCase()) return ext.toUpperCase()
  return base || 'Unknown'
}

/* ---- DOM helpers: these need a real video element. ---- */

/** Seeks and waits for `seeked`. Rejects after `timeoutMs` so a stuck decoder cannot hang the job. */
export function seekVideo(video: HTMLVideoElement, time: number, timeoutMs = 8000): Promise<void> {
  return new Promise((resolve, reject) => {
    let timer = 0
    const finish = (error?: Error) => {
      window.clearTimeout(timer)
      video.removeEventListener('seeked', onSeeked)
      video.removeEventListener('error', onError)
      if (error) reject(error)
      else resolve()
    }
    const onSeeked = () => finish()
    const onError = () => finish(new Error('The browser could not decode this part of the video.'))
    timer = window.setTimeout(
      () => finish(new Error(`Seeking to ${formatTimestamp(time, 2)} took too long.`)),
      timeoutMs,
    )
    video.addEventListener('seeked', onSeeked)
    video.addEventListener('error', onError)
    video.currentTime = time
  })
}

type FrameCallbackVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number
  cancelVideoFrameCallback?: (handle: number) => void
}

/**
 * After a seek, some browsers fire `seeked` before the new picture is ready to
 * draw. Wait for the next presented frame when the API exists, or a short beat.
 */
export function settleFrame(video: HTMLVideoElement, timeoutMs = 250): Promise<void> {
  const v = video as FrameCallbackVideo
  return new Promise((resolve) => {
    let handle = 0
    const timer = window.setTimeout(() => {
      if (handle && v.cancelVideoFrameCallback) v.cancelVideoFrameCallback(handle)
      resolve()
    }, timeoutMs)
    if (v.requestVideoFrameCallback) {
      handle = v.requestVideoFrameCallback(() => {
        window.clearTimeout(timer)
        resolve()
      })
    }
  })
}

/** Seek, then settle. One retry with a nudge, since a seek to the exact end can stall. */
export async function seekForFrame(video: HTMLVideoElement, time: number): Promise<void> {
  const target = Math.max(0, Math.min(time, (video.duration || time) - 0.001))
  try {
    await seekVideo(video, target)
  } catch {
    await seekVideo(video, Math.max(0, target - 0.05), 12000)
  }
  await settleFrame(video)
}

/**
 * Plays a muted copy briefly and records presented frame times. Resolves to
 * null when the browser lacks requestVideoFrameCallback or nothing played.
 */
export function measureFps(url: string, sampleMs = 1200): Promise<number | null> {
  const video = document.createElement('video') as FrameCallbackVideo
  if (!video.requestVideoFrameCallback) return Promise.resolve(null)
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = url
  const times: number[] = []
  return new Promise((resolve) => {
    let done = false
    const stop = () => {
      if (done) return
      done = true
      video.pause()
      video.removeAttribute('src')
      video.load()
      resolve(estimateFps(times))
    }
    const onFrame = (_now: number, meta: { mediaTime: number }) => {
      times.push(meta.mediaTime)
      if (!done) video.requestVideoFrameCallback?.(onFrame)
    }
    video.requestVideoFrameCallback?.(onFrame)
    video.onerror = stop
    window.setTimeout(stop, sampleMs + 3000)
    video
      .play()
      .then(() => window.setTimeout(stop, sampleMs))
      .catch(stop)
  })
}
