import {
  formatHz,
  freqToFraction,
  frequencyToNote,
  logFloor,
  logTicks,
  niceTicks,
  noteFrequency,
  paintSpectrogram,
  type FreqScale,
  type Peaks,
} from '../../lib/audioDsp'
import { colormapLut, type ColormapId } from '../../lib/audioColormap'
import type { SpectrogramResult } from '../../lib/audioJobs'

export type WaveStyle = 'mirrored' | 'bars'

export type WaveImage = {
  width: number
  height: number
  style: WaveStyle
  color: string
  /** null leaves the background transparent. */
  background: string | null
  barWidth: number
  barGap: number
}

/** Draws a waveform picture from per-column peaks (one column per pixel, or per bar). */
export function drawWaveImage(ctx: CanvasRenderingContext2D, peaks: Peaks, o: WaveImage): void {
  ctx.clearRect(0, 0, o.width, o.height)
  if (o.background) {
    ctx.fillStyle = o.background
    ctx.fillRect(0, 0, o.width, o.height)
  }
  ctx.fillStyle = o.color
  const mid = o.height / 2
  const count = peaks.max.length
  let loudest = 0
  for (let i = 0; i < count; i += 1) loudest = Math.max(loudest, peaks.max[i], -peaks.min[i])
  const scale = loudest > 0 ? 1 / loudest : 1
  if (o.style === 'mirrored') {
    const step = o.width / count
    for (let i = 0; i < count; i += 1) {
      const amp = Math.max(peaks.max[i], -peaks.min[i]) * scale
      const h = Math.max(1, amp * mid * 0.96)
      ctx.fillRect(i * step, mid - h, Math.max(1, step), h * 2)
    }
    return
  }
  const pitch = o.barWidth + o.barGap
  const radius = Math.min(o.barWidth / 2, 4)
  for (let i = 0; i < count; i += 1) {
    // Bars use RMS blended with peak so quiet passages still show shape.
    const amp = Math.min(1, (peaks.rms[i] * 0.6 + Math.max(peaks.max[i], -peaks.min[i]) * 0.4) * scale * 1.2)
    const h = Math.max(o.barWidth, amp * o.height * 0.94)
    const x = i * pitch
    const y = mid - h / 2
    ctx.beginPath()
    if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, o.barWidth, h, radius)
    else ctx.rect(x, y, o.barWidth, h)
    ctx.fill()
  }
}

export type AxisColors = { background: string; text: string; tick: string }

export const SPEC_MARGIN = { left: 52, right: 10, top: 10, bottom: 30 }

export type SpectrogramDraw = {
  result: SpectrogramResult
  sampleRate: number
  fftSize: number
  duration: number
  plotHeight: number
  scale: FreqScale
  rangeDb: number
  colormap: ColormapId
  colors: AxisColors
}

function timeLabel(t: number, span: number): string {
  if (span < 10) return `${t.toFixed(t % 1 ? 1 : 0)}s`
  const m = Math.floor(t / 60)
  const s = Math.round(t % 60)
  return m ? `${m}:${String(s).padStart(2, '0')}` : `${s}s`
}

/** Spectrogram with labelled time and frequency axes. The canvas is sized here. */
export function drawSpectrogram(canvas: HTMLCanvasElement, o: SpectrogramDraw): void {
  const { result, plotHeight } = o
  const plotWidth = result.columns
  const width = plotWidth + SPEC_MARGIN.left + SPEC_MARGIN.right
  const height = plotHeight + SPEC_MARGIN.top + SPEC_MARGIN.bottom
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = o.colors.background
  ctx.fillRect(0, 0, width, height)
  const pixels = paintSpectrogram(result.data, result.columns, result.bins, o.sampleRate, o.fftSize, {
    height: plotHeight,
    scale: o.scale,
    floorDb: -o.rangeDb,
    ceilingDb: 0,
    lut: colormapLut(o.colormap),
  })
  const image = new ImageData(new Uint8ClampedArray(pixels), plotWidth, plotHeight)
  ctx.putImageData(image, SPEC_MARGIN.left, SPEC_MARGIN.top)

  ctx.fillStyle = o.colors.text
  ctx.strokeStyle = o.colors.tick
  ctx.font = '11px system-ui, sans-serif'
  ctx.lineWidth = 1
  // Frequency axis.
  const nyquist = o.sampleRate / 2
  const minFreq = o.scale === 'log' ? logFloor(o.sampleRate, o.fftSize) : 0
  const freqTicks = o.scale === 'log' ? logTicks(minFreq, nyquist) : niceTicks(0, nyquist, Math.max(3, plotHeight / 50))
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (const f of freqTicks) {
    const y = SPEC_MARGIN.top + plotHeight * (1 - freqToFraction(f, o.scale, minFreq, nyquist))
    if (y < SPEC_MARGIN.top - 0.5 || y > SPEC_MARGIN.top + plotHeight + 0.5) continue
    ctx.beginPath()
    ctx.moveTo(SPEC_MARGIN.left - 5, Math.round(y) + 0.5)
    ctx.lineTo(SPEC_MARGIN.left, Math.round(y) + 0.5)
    ctx.stroke()
    ctx.fillText(formatHz(f), SPEC_MARGIN.left - 7, y)
  }
  ctx.save()
  ctx.translate(11, SPEC_MARGIN.top + plotHeight / 2)
  ctx.rotate(-Math.PI / 2)
  ctx.textAlign = 'center'
  ctx.fillText('Hz', 0, 0)
  ctx.restore()
  // Time axis.
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  const timeTicks = niceTicks(0, o.duration, Math.max(2, Math.floor(plotWidth / 90)))
  for (const t of timeTicks) {
    const x = SPEC_MARGIN.left + (t / Math.max(1e-9, o.duration)) * plotWidth
    if (x > SPEC_MARGIN.left + plotWidth + 0.5) continue
    ctx.beginPath()
    ctx.moveTo(Math.round(x) + 0.5, SPEC_MARGIN.top + plotHeight)
    ctx.lineTo(Math.round(x) + 0.5, SPEC_MARGIN.top + plotHeight + 5)
    ctx.stroke()
    ctx.fillText(timeLabel(t, o.duration), x, SPEC_MARGIN.top + plotHeight + 8)
  }
  ctx.strokeRect(SPEC_MARGIN.left - 0.5, SPEC_MARGIN.top - 0.5, plotWidth + 1, plotHeight + 1)
}

export type PitchChart = {
  times: Float32Array
  freqs: Float32Array
  duration: number
  width: number
  height: number
  a4: number
  colors: { text: string; grid: string; line: string; background: string }
}

/** Pitch over time on a log axis labelled with C notes. */
export function drawPitchChart(canvas: HTMLCanvasElement, o: PitchChart): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  canvas.width = Math.round(o.width * dpr)
  canvas.height = Math.round(o.height * dpr)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = o.colors.background
  ctx.fillRect(0, 0, o.width, o.height)
  const left = 44
  const bottom = 24
  const top = 8
  const plotW = Math.max(10, o.width - left - 8)
  const plotH = Math.max(10, o.height - top - bottom)
  const voiced = [...o.freqs].filter((f) => Number.isFinite(f))
  if (!voiced.length) {
    ctx.fillStyle = o.colors.text
    ctx.font = '13px system-ui, sans-serif'
    ctx.fillText('No steady pitch found.', left, top + 20)
    return
  }
  const sorted = voiced.slice().sort((a, b) => a - b)
  const lo = Math.max(20, sorted[Math.floor(sorted.length * 0.02)] / 1.25)
  const hi = Math.max(lo * 2, sorted[Math.ceil(sorted.length * 0.98) - 1] * 1.25)
  const yOf = (f: number) => top + plotH * (1 - Math.log(f / lo) / Math.log(hi / lo))
  ctx.font = '11px system-ui, sans-serif'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  const lowNote = frequencyToNote(lo, o.a4)
  const highNote = frequencyToNote(hi, o.a4)
  if (lowNote && highNote) {
    const span = highNote.midi - lowNote.midi
    const stepNotes = span > 30 ? 12 : span > 12 ? 6 : span > 6 ? 2 : 1
    for (let midi = lowNote.midi; midi <= highNote.midi; midi += 1) {
      if ((midi - 60) % stepNotes !== 0) continue
      const f = noteFrequency(midi, o.a4)
      if (f < lo || f > hi) continue
      const y = Math.round(yOf(f)) + 0.5
      ctx.strokeStyle = o.colors.grid
      ctx.beginPath()
      ctx.moveTo(left, y)
      ctx.lineTo(left + plotW, y)
      ctx.stroke()
      ctx.fillStyle = o.colors.text
      ctx.fillText(frequencyToNote(f, o.a4)?.label ?? '', left - 6, y)
    }
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  for (const t of niceTicks(0, o.duration, Math.max(2, Math.floor(plotW / 90)))) {
    const x = left + (t / Math.max(1e-9, o.duration)) * plotW
    ctx.fillStyle = o.colors.text
    ctx.fillText(timeLabel(t, o.duration), x, top + plotH + 6)
  }
  ctx.fillStyle = o.colors.line
  for (let i = 0; i < o.times.length; i += 1) {
    const f = o.freqs[i]
    if (!Number.isFinite(f) || f < lo || f > hi) continue
    const x = left + (o.times[i] / Math.max(1e-9, o.duration)) * plotW
    ctx.fillRect(x - 1, yOf(f) - 1, 2.5, 2.5)
  }
}
