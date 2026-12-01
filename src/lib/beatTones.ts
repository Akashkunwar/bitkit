/**
 * Test tones for the Beat tool: frequency sweeps, binaural pairs and DTMF.
 * Pure maths and sample rendering; Web Audio playback lives in the tool.
 */

export type Wave = 'sine' | 'square' | 'sawtooth' | 'triangle'

/** One period of a waveform, for a phase measured in cycles. */
export function waveSample(cycles: number, wave: Wave): number {
  const p = cycles - Math.floor(cycles)
  switch (wave) {
    case 'sine':
      return Math.sin(2 * Math.PI * p)
    case 'square':
      return p < 0.5 ? 1 : -1
    case 'sawtooth':
      return 2 * p - 1
    case 'triangle':
      return p < 0.5 ? 4 * p - 1 : 3 - 4 * p
  }
}

export type SweepOptions = {
  startHz: number
  endHz: number
  duration: number
  curve: 'linear' | 'log'
}

/** Instantaneous frequency at time t seconds. */
export function sweepFrequencyAt(t: number, o: SweepOptions): number {
  const x = Math.max(0, Math.min(1, t / o.duration))
  if (o.curve === 'linear' || o.startHz === o.endHz) return o.startHz + (o.endHz - o.startHz) * x
  return o.startHz * (o.endHz / o.startHz) ** x
}

/**
 * Phase in cycles at time t: the integral of the instantaneous frequency,
 * so the sweep is continuous with no clicks.
 */
export function sweepPhaseAt(t: number, o: SweepOptions): number {
  const T = o.duration
  const time = Math.max(0, Math.min(T, t))
  if (o.curve === 'linear' || o.startHz === o.endHz) {
    return o.startHz * time + ((o.endHz - o.startHz) * time * time) / (2 * T)
  }
  const k = Math.log(o.endHz / o.startHz)
  return ((o.startHz * T) / k) * (Math.exp((k * time) / T) - 1)
}

/** Short raised-cosine ramps at both ends stop the speaker clicking. */
function ramp(i: number, n: number, rampFrames: number): number {
  if (rampFrames <= 0) return 1
  if (i < rampFrames) return 0.5 - 0.5 * Math.cos((Math.PI * i) / rampFrames)
  if (i >= n - rampFrames) return 0.5 - 0.5 * Math.cos((Math.PI * (n - 1 - i)) / rampFrames)
  return 1
}

export function renderSweep(o: SweepOptions & { wave: Wave; volume: number }, sampleRate: number): Float32Array {
  const n = Math.max(1, Math.round(o.duration * sampleRate))
  const out = new Float32Array(n)
  const edge = Math.round(sampleRate * 0.01)
  for (let i = 0; i < n; i += 1) {
    out[i] = waveSample(sweepPhaseAt(i / sampleRate, o), o.wave) * o.volume * ramp(i, n, edge)
  }
  return out
}

export type BinauralPreset = { id: string; label: string; beat: number; note: string }

export const BINAURAL_PRESETS: BinauralPreset[] = [
  { id: 'delta', label: 'Delta', beat: 2, note: '2 Hz' },
  { id: 'theta', label: 'Theta', beat: 6, note: '6 Hz' },
  { id: 'alpha', label: 'Alpha', beat: 10, note: '10 Hz' },
  { id: 'beta', label: 'Beta', beat: 20, note: '20 Hz' },
]

/** The left ear plays the base tone; the right plays it plus the beat. */
export function binauralFrequencies(baseHz: number, beatHz: number): { left: number; right: number } {
  return { left: baseHz, right: baseHz + beatHz }
}

export const DTMF_KEYS = ['1', '2', '3', 'A', '4', '5', '6', 'B', '7', '8', '9', 'C', '*', '0', '#', 'D'] as const

export type DtmfKey = (typeof DTMF_KEYS)[number]

const ROWS = [697, 770, 852, 941]
const COLS = [1209, 1336, 1477, 1633]

/** Low (row) and high (column) frequency of a keypad key. */
export function dtmfFrequencies(key: string): [number, number] | null {
  const index = DTMF_KEYS.indexOf(key.toUpperCase() as DtmfKey)
  if (index < 0) return null
  return [ROWS[Math.floor(index / 4)], COLS[index % 4]]
}

export type DtmfOptions = { toneMs: number; gapMs: number; volume: number }

/** Keys from typed text: keypad characters kept, everything else dropped, a comma is a pause. */
export function dtmfTokens(text: string): string[] {
  return [...text.toUpperCase()].filter((ch) => ch === ',' || dtmfFrequencies(ch) !== null)
}

/**
 * Renders a dialling sequence: each key's two tones for `toneMs`, then
 * `gapMs` of silence. A comma inserts a pause as long as one tone plus gap.
 */
export function renderDtmf(text: string, o: DtmfOptions, sampleRate: number): Float32Array {
  const tokens = dtmfTokens(text)
  const tone = Math.max(1, Math.round((o.toneMs / 1000) * sampleRate))
  const gap = Math.max(0, Math.round((o.gapMs / 1000) * sampleRate))
  const out = new Float32Array(tokens.length * (tone + gap))
  const edge = Math.min(Math.round(sampleRate * 0.004), Math.floor(tone / 4))
  tokens.forEach((token, index) => {
    const pair = dtmfFrequencies(token)
    if (!pair) return
    const start = index * (tone + gap)
    for (let i = 0; i < tone; i += 1) {
      const t = i / sampleRate
      const v = (Math.sin(2 * Math.PI * pair[0] * t) + Math.sin(2 * Math.PI * pair[1] * t)) / 2
      out[start + i] = v * o.volume * ramp(i, tone, edge)
    }
  })
  return out
}
