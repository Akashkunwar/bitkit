/** Making subtitles by tapping while the words are spoken. */

import type { Cue } from './captions'

/** Nobody leaves one subtitle up for longer than this on purpose. */
const LONGEST = 7
const SHORTEST = 0.3

/** One subtitle for each line of a pasted text. Empty lines only separate, and list markers are dropped. */
export function linesToTime(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-•*]\s+/, '').trim())
    .filter(Boolean)
}

/** The subtitle for a line that was opened at `start` and ends now. */
export function closeLine(start: number, now: number, text: string): Cue {
  const end = Math.min(start + LONGEST, Math.max(start + SHORTEST, now))
  return { start, end, text }
}

/** Puts a new subtitle in time order, and shortens the one before it when they would overlap. */
export function addTapped<T extends Cue>(cues: T[], cue: T): T[] {
  const at = cues.findIndex((other) => other.start > cue.start)
  const index = at < 0 ? cues.length : at
  const before = cues[index - 1]
  const earlier = cues.slice(0, index)
  if (before && before.end > cue.start && before.start < cue.start) earlier[index - 1] = { ...before, end: cue.start }
  return [...earlier, cue, ...cues.slice(index)]
}
