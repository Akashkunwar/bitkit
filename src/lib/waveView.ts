/** The arithmetic behind the zoomable waveform. */

import type { PeakIndex } from './editorEngine'

export type View = { start: number; end: number }

/** The closest look: a hundredth of a second across the screen is already single waves. */
const CLOSEST = 0.02

export const clampView = (view: View, duration: number): View => {
  const span = Math.min(duration, Math.max(Math.min(CLOSEST, duration), view.end - view.start))
  const start = Math.max(0, Math.min(duration - span, view.start))
  return { start, end: start + span }
}

/** Zooms by `factor` (above 1 is closer) and keeps the moment `around` where it is on the screen. */
export function zoomView(view: View, factor: number, around: number, duration: number): View {
  const span = (view.end - view.start) / factor
  const share = (around - view.start) / Math.max(1e-9, view.end - view.start)
  const wanted = Math.min(duration, Math.max(Math.min(CLOSEST, duration), span))
  return clampView({ start: around - share * wanted, end: around - share * wanted + wanted }, duration)
}

export const panView = (view: View, seconds: number, duration: number): View =>
  clampView({ start: view.start + seconds, end: view.end + seconds }, duration)

/** Lowest and highest sample for each pixel column between two frames. */
export function columnsFrom(index: PeakIndex, from: number, to: number, columns: number) {
  const min = new Float32Array(columns)
  const max = new Float32Array(columns)
  const perColumn = (to - from) / columns / index.size
  const first = from / index.size
  const count = index.max.length
  for (let x = 0; x < columns; x += 1) {
    const a = Math.max(0, Math.floor(first + x * perColumn))
    const b = Math.min(count, Math.max(a + 1, Math.ceil(first + (x + 1) * perColumn)))
    let low = 0
    let high = 0
    for (let i = a; i < b; i += 1) {
      if (index.min[i] < low) low = index.min[i]
      if (index.max[i] > high) high = index.max[i]
    }
    min[x] = low
    max[x] = high
  }
  return { min, max }
}

/** Sections between markers. The first begins at the start; markers outside the sound are left out. */
export function partsOf(times: number[], duration: number): View[] {
  const cuts = [...new Set(times.filter((time) => time > 0.001 && time < duration - 0.001))].sort((a, b) => a - b)
  return [0, ...cuts].map((start, i) => ({ start, end: cuts[i] ?? duration }))
}
