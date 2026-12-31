/** The counting behind the metronome: which click comes when, and how strong it is. */

export type Signature = '2/4' | '3/4' | '4/4' | '5/4' | '6/8' | '7/8' | '9/8' | '12/8' | 'none'

type Bar = {
  /** Beats in a bar, as the BPM counts them. */
  beats: number
  /** Beats, counted from 0, where a group of notes starts inside the bar. */
  groups: number[]
  /** Clicks to a beat that this kind of bar usually has. */
  parts: number
}

/**
 * In 6/8, 9/8 and 12/8 a beat is a dotted quarter note, three eighths, which is how sheet music gives the tempo. In 7/8
 * the groups are uneven, so there the BPM counts eighths.
 */
export const BARS: Record<Signature, Bar> = {
  '2/4': { beats: 2, groups: [], parts: 1 },
  '3/4': { beats: 3, groups: [], parts: 1 },
  '4/4': { beats: 4, groups: [], parts: 1 },
  '5/4': { beats: 5, groups: [3], parts: 1 },
  '6/8': { beats: 2, groups: [], parts: 3 },
  '7/8': { beats: 7, groups: [2, 4], parts: 1 },
  '9/8': { beats: 3, groups: [], parts: 3 },
  '12/8': { beats: 4, groups: [], parts: 3 },
  none: { beats: 1, groups: [], parts: 1 },
}

export const SIGNATURES = Object.keys(BARS) as Signature[]

export const SLOWEST = 20
export const FASTEST = 400

export const usableBpm = (bpm: number) => Math.min(FASTEST, Math.max(SLOWEST, bpm || 0))

export type Click = {
  /** From 0, inside the bar. */
  beat: number
  /** From 0, inside the beat; 0 is the beat itself. */
  part: number
  strength: 'first' | 'group' | 'beat' | 'part'
}

/** The nth click since the start, for a bar whose beats are split into `parts`. */
export function clickAt(n: number, signature: Signature, parts: number, accent: boolean): Click {
  const { beats, groups } = BARS[signature]
  const part = n % parts
  const beat = Math.floor(n / parts) % beats
  if (part) return { beat, part, strength: 'part' }
  // A bar of one beat has no first beat to bring out.
  if (accent && beats > 1 && beat === 0) return { beat, part, strength: 'first' }
  return { beat, part, strength: accent && groups.includes(beat) ? 'group' : 'beat' }
}

export const secondsPerClick = (bpm: number, parts: number) => 60 / usableBpm(bpm) / parts

/** Pitch and loudness, so that the first beat is easy to pick out without looking. */
export const CLICK_SOUND: Record<Click['strength'], { hz: number; level: number }> = {
  first: { hz: 1568, level: 1 },
  group: { hz: 1175, level: 0.8 },
  beat: { hz: 880, level: 0.65 },
  part: { hz: 659, level: 0.3 },
}

/** A pause this long starts a new count of taps, in milliseconds. */
const FRESH = 2500

/** Adds a tap. `bpm` is null until there are two. */
export function tapTempo(taps: number[], now: number): { taps: number[]; bpm: number | null } {
  const last = taps[taps.length - 1]
  const next = last !== undefined && now - last < FRESH ? [...taps, now].slice(-8) : [now]
  if (next.length < 2) return { taps: next, bpm: null }
  const gap = (next[next.length - 1] - next[0]) / (next.length - 1)
  return { taps: next, bpm: gap > 0 ? Math.round(usableBpm(60_000 / gap)) : null }
}
